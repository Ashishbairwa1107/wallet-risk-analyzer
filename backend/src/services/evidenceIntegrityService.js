const fs = require('fs');
const path = require('path');
const env = require('../config/environment');
const EvidenceIntegrityRecord = require('../models/EvidenceIntegrityRecord');
const { EVIDENCE_CATEGORIES, VERIFICATION_STATUSES } = EvidenceIntegrityRecord;
const EvidenceVerificationHistory = require('../models/EvidenceVerificationHistory');
const EvidenceAuditLog = require('../models/EvidenceAuditLog');
const InvestigationCase = require('../models/InvestigationCase');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId } = require('../utils/validators');
const { sanitizeText } = require('../utils/investigationValidation');
const {
  ALLOWED_EXTENSIONS,
  ensureEvidenceStorageDirs,
  assertPathInsideDir,
  assertPathInsideManagedStorage,
  sanitizeOriginalFilename,
  extractSafeExtension,
  validateFileHeaderBytes,
  validateJsonFileStrict,
  generateStorageKey,
  generateEvidenceId,
  generateVerificationId,
  generateAuditEventId,
  computeFileSha256,
  hashesEqualConstantTime,
  safeUnlink,
} = require('../utils/evidenceCrypto');

const SORTABLE_FIELDS = Object.freeze({
  registeredAt: 'registeredAt',
  lastVerifiedAt: 'lastVerifiedAt',
  fileName: 'fileName',
  fileSize: 'fileSize',
  latestVerificationStatus: 'latestVerificationStatus',
  evidenceId: 'evidenceId',
  category: 'category',
});

const INTEGRITY_DISCLAIMER =
  'A matching SHA-256 digest confirms only that the compared file bytes are identical to the registered digest. It does not independently prove who created the file, when it was originally created, or the trustworthiness of the original content.';

const AUDIT_DISCLAIMER =
  'Activity records are append-only at the application layer in MongoDB. They are not independently notarized and do not constitute a tamper-proof or legally admissible chain of custody.';

function isAdminUser(user) {
  return Boolean(user && user.role === 'admin');
}

function assertRecordAccess(record, user) {
  if (!user) {
    throw new AppError('Authentication required.', 401);
  }
  if (isAdminUser(user)) return;
  if (record.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to access this evidence record.', 403);
  }
}

async function resolveOptionalCase(caseRef, user) {
  if (!caseRef || !String(caseRef).trim()) return { investigationCaseId: null, caseId: null };
  const trimmed = String(caseRef).trim();

  const query = isValidObjectId(trimmed)
    ? { _id: trimmed, isDeleted: { $ne: true } }
    : { caseId: trimmed.toUpperCase(), isDeleted: { $ne: true } };

  const found = await InvestigationCase.findOne(query).lean();
  if (!found) {
    throw new AppError(`Associated investigation case "${trimmed}" was not found.`, 404);
  }
  if (!isAdminUser(user) && found.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to associate evidence with that investigation case.', 403);
  }

  return {
    investigationCaseId: found._id,
    caseId: found.caseId,
  };
}

async function findEvidenceRecordByIdOrCode(idParam, user, { includeInternalPaths = false } = {}) {
  const trimmed = String(idParam || '').trim();
  if (!trimmed) {
    throw new AppError('Evidence ID is required.', 400);
  }

  const query = isValidObjectId(trimmed)
    ? { _id: trimmed }
    : { evidenceId: trimmed.toUpperCase() };

  let dbQuery = EvidenceIntegrityRecord.findOne(query);
  if (includeInternalPaths) {
    dbQuery = dbQuery.select('+storedFilePath +storageKey +storageScope');
  }

  const record = await dbQuery;
  if (!record) {
    return null;
  }

  assertRecordAccess(record, user);
  return record;
}

async function writeAuditEvent({
  evidenceId = null,
  evidenceObjectId = null,
  user,
  caseId = null,
  eventType,
  timestamp = new Date(),
  relevantHash = null,
  verificationResult = null,
  metadata = {},
}) {
  return EvidenceAuditLog.create({
    eventId: generateAuditEventId(),
    evidenceId,
    evidenceObjectId,
    userId: user._id,
    performedByName: user.fullName || user.email || 'Investigator',
    caseId: caseId || null,
    eventType,
    timestamp,
    relevantHash: relevantHash ? String(relevantHash).toLowerCase() : null,
    verificationResult,
    metadata,
  });
}

function validateAndClassifyUploadedFile(uploadedFile) {
  if (!uploadedFile || !uploadedFile.tempPath) {
    throw new AppError('No evidence file was uploaded. Please attach a supported file.', 400);
  }
  if (uploadedFile.size <= 0) {
    safeUnlink(uploadedFile.tempPath);
    throw new AppError('Uploaded file is empty (0 bytes).', 400);
  }
  if (uploadedFile.size > env.EVIDENCE_MAX_FILE_BYTES) {
    safeUnlink(uploadedFile.tempPath);
    throw new AppError(
      `Uploaded file exceeds the maximum allowed size of ${Math.round(env.EVIDENCE_MAX_FILE_BYTES / (1024 * 1024))} MB.`,
      413
    );
  }

  const safeName = sanitizeOriginalFilename(uploadedFile.originalName);
  const extCheck = extractSafeExtension(safeName);
  if (!extCheck.valid) {
    safeUnlink(uploadedFile.tempPath);
    throw new AppError(extCheck.reason, 400);
  }

  const contentCheck = validateFileHeaderBytes(
    extCheck.extension,
    uploadedFile.headerBuffer,
    uploadedFile.size
  );
  if (!contentCheck.valid) {
    safeUnlink(uploadedFile.tempPath);
    throw new AppError(contentCheck.reason, 400);
  }

  if (extCheck.extension === '.json') {
    const jsonCheck = validateJsonFileStrict(uploadedFile.tempPath, uploadedFile.size);
    if (!jsonCheck.valid) {
      safeUnlink(uploadedFile.tempPath);
      throw new AppError(jsonCheck.reason, 400);
    }
  }

  return {
    fileName: safeName,
    fileExtension: extCheck.extension,
    mimeType: contentCheck.mimeType,
    label: contentCheck.label,
    fileSize: uploadedFile.size,
  };
}

/**
 * Register a manually uploaded evidence file:
 * - Validates extension, content magic bytes, and size (ignores client-supplied MIME/hash).
 * - Uses server-side streaming SHA-256 hash computed during upload.
 * - Moves file to controlled storage outside the public frontend directory.
 * - Persists EvidenceIntegrityRecord and append-only audit logs.
 */
async function registerUploadedEvidence({ user, file, fields = {} }) {
  let finalPath = null;
  try {
    const meta = validateAndClassifyUploadedFile(file);

    const titleRaw = sanitizeText(fields.title || '', 200);
    const title = titleRaw.length >= 2 ? titleRaw : meta.fileName.replace(/\.[^.]+$/, '').slice(0, 200) || meta.fileName;
    if (title.length < 2) {
      throw new AppError('Evidence title must be at least 2 characters.', 400);
    }

    const description = sanitizeText(fields.description || '', 2000);
    const categoryInput = String(fields.category || 'Supporting Document').trim();
    const category = EVIDENCE_CATEGORIES.includes(categoryInput) ? categoryInput : null;
    if (!category) {
      throw new AppError(
        `Invalid evidence category "${categoryInput}". Allowed: ${EVIDENCE_CATEGORIES.join(', ')}`,
        400
      );
    }

    const caseRef = fields.caseId || fields.investigationCaseId || '';
    const { investigationCaseId, caseId } = await resolveOptionalCase(caseRef, user);

    // Server-side SHA-256 only — client-supplied hash values are strictly ignored
    const originalHash = file.sha256Hash || (await computeFileSha256(file.tempPath));
    if (!/^[a-f0-9]{64}$/.test(originalHash)) {
      throw new AppError('Failed to compute a valid SHA-256 digest for the uploaded file.', 500);
    }

    const { filesDir } = ensureEvidenceStorageDirs();
    const storageKey = generateStorageKey(meta.fileExtension);
    finalPath = assertPathInsideDir(filesDir, path.join(filesDir, storageKey));

    // Move temp file atomically into controlled storage (fallback to copy+unlink across devices)
    try {
      fs.renameSync(file.tempPath, finalPath);
    } catch {
      fs.copyFileSync(file.tempPath, finalPath);
      safeUnlink(file.tempPath);
    }

    const evidenceId = generateEvidenceId();
    const registeredAt = new Date();

    const record = await EvidenceIntegrityRecord.create({
      evidenceId,
      userId: user._id,
      investigationCaseId,
      caseId,
      title,
      description,
      category,
      fileName: meta.fileName,
      storedFilePath: finalPath,
      storageKey,
      storageScope: 'evidence',
      mimeType: meta.mimeType,
      fileExtension: meta.fileExtension,
      fileSize: meta.fileSize,
      hashAlgorithm: 'SHA-256',
      originalHash,
      registeredAt,
      registeredBy: user._id,
      registeredByName: user.fullName || user.email || 'Investigator',
      latestVerificationStatus: 'pending',
      version: 1,
      source: 'manual_upload',
    });

    await Promise.all([
      writeAuditEvent({
        evidenceId: record.evidenceId,
        evidenceObjectId: record._id,
        user,
        caseId: record.caseId,
        eventType: 'evidence_registered',
        timestamp: registeredAt,
        relevantHash: record.originalHash,
        metadata: {
          fileName: record.fileName,
          fileSize: record.fileSize,
          mimeType: record.mimeType,
          category: record.category,
          source: 'manual_upload',
        },
      }),
      writeAuditEvent({
        evidenceId: record.evidenceId,
        evidenceObjectId: record._id,
        user,
        caseId: record.caseId,
        eventType: 'original_hash_generated',
        timestamp: registeredAt,
        relevantHash: record.originalHash,
        metadata: {
          algorithm: 'SHA-256',
          fileSize: record.fileSize,
        },
      }),
    ]);

    return {
      evidence: record.toClientJSON(),
      disclaimer: INTEGRITY_DISCLAIMER,
    };
  } catch (err) {
    safeUnlink(file?.tempPath);
    safeUnlink(finalPath);
    throw err;
  }
}

/**
 * Register an already-generated server-side report PDF (Report Center or Investigation Report)
 * without duplicating the file on disk. Always hashes the final PDF file bytes on disk.
 */
async function registerFromExistingFile({
  user,
  filePath,
  fileName,
  title,
  description = '',
  category = 'Investigation Report',
  caseId = null,
  investigationCaseId = null,
  reportId = null,
  reportObjectId = null,
  reportVersion = 1,
  previousEvidenceId = null,
  source = 'report_center',
}) {
  const safePath = assertPathInsideManagedStorage(filePath);
  if (!fs.existsSync(safePath)) {
    throw new AppError('Generated report file could not be located for integrity registration.', 500);
  }

  const stats = fs.statSync(safePath);
  const originalHash = await computeFileSha256(safePath);
  const safeName = sanitizeOriginalFilename(fileName || path.basename(safePath));
  const ext = path.extname(safeName).toLowerCase() || '.pdf';

  let resolvedCaseObjId = investigationCaseId || null;
  let resolvedCaseId = caseId ? String(caseId).trim().toUpperCase() : null;
  if (!resolvedCaseObjId && resolvedCaseId) {
    const foundCase = await InvestigationCase.findOne({
      caseId: resolvedCaseId,
      userId: user._id,
      isDeleted: { $ne: true },
    })
      .select('_id caseId')
      .lean();
    if (foundCase) {
      resolvedCaseObjId = foundCase._id;
      resolvedCaseId = foundCase.caseId;
    }
  }

  const evidenceId = generateEvidenceId();
  const registeredAt = new Date();
  const resolvedCategory = EVIDENCE_CATEGORIES.includes(category) ? category : 'Investigation Report';

  // Link to previous report version's evidence record if regenerating
  let prevEvId = previousEvidenceId || null;
  if (!prevEvId && reportVersion > 1 && reportId) {
    const prevRecord = await EvidenceIntegrityRecord.findOne({
      userId: user._id,
      source,
      caseId: resolvedCaseId,
      title: sanitizeText(title || safeName, 200),
    })
      .sort({ version: -1 })
      .select('evidenceId')
      .lean();
    if (prevRecord) prevEvId = prevRecord.evidenceId;
  }

  const record = await EvidenceIntegrityRecord.create({
    evidenceId,
    userId: user._id,
    investigationCaseId: resolvedCaseObjId,
    caseId: resolvedCaseId,
    reportId: reportId || null,
    reportObjectId: reportObjectId || null,
    reportVersion: reportVersion || 1,
    title: sanitizeText(title || safeName, 200),
    description: sanitizeText(description, 2000),
    category: resolvedCategory,
    fileName: safeName,
    storedFilePath: safePath,
    storageKey: path.basename(safePath),
    storageScope: 'reports',
    mimeType: ext === '.pdf' ? 'application/pdf' : 'application/octet-stream',
    fileExtension: ext,
    fileSize: stats.size,
    hashAlgorithm: 'SHA-256',
    originalHash,
    registeredAt,
    registeredBy: user._id,
    registeredByName: user.fullName || user.email || 'Investigator',
    latestVerificationStatus: 'pending',
    version: reportVersion || 1,
    previousEvidenceId: prevEvId,
    source,
  });

  const isNewVersion = Number(reportVersion || 1) > 1;
  await Promise.all([
    writeAuditEvent({
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      user,
      caseId: record.caseId,
      eventType: isNewVersion ? 'new_evidence_version_registered' : 'evidence_registered',
      timestamp: registeredAt,
      relevantHash: record.originalHash,
      metadata: {
        fileName: record.fileName,
        fileSize: record.fileSize,
        reportId: record.reportId,
        reportVersion: record.reportVersion,
        previousEvidenceId: record.previousEvidenceId,
        source,
      },
    }),
    writeAuditEvent({
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      user,
      caseId: record.caseId,
      eventType: 'original_hash_generated',
      timestamp: registeredAt,
      relevantHash: record.originalHash,
      metadata: {
        algorithm: 'SHA-256',
        fileSize: record.fileSize,
        reportId: record.reportId,
      },
    }),
  ]);

  return record;
}

/**
 * Verify an uploaded file against a specific registered evidence record.
 * Uses crypto.timingSafeEqual() for constant-time comparison.
 * NEVER modifies the originalHash. Always deletes the uploaded verification file after hashing.
 */
async function verifyEvidenceFile({ idParam, user, file, notes = '' }) {
  try {
    if (!file || !file.tempPath) {
      throw new AppError('Please upload a file to verify its integrity.', 400);
    }
    if (file.size <= 0) {
      throw new AppError('Uploaded file is empty (0 bytes).', 400);
    }

    const record = await findEvidenceRecordByIdOrCode(idParam, user);
    const verifiedAt = new Date();
    const safeNotes = sanitizeText(notes || '', 1000);
    const calculatedHash = file.sha256Hash || (await computeFileSha256(file.tempPath));
    const comparedFileName = sanitizeOriginalFilename(file.originalName);

    if (!record) {
      // Do NOT auto-register unrecognized evidence!
      const historyDoc = await EvidenceVerificationHistory.create({
        verificationId: generateVerificationId(),
        evidenceId: null,
        evidenceObjectId: null,
        userId: user._id,
        performedByName: user.fullName || user.email || 'Investigator',
        originalHash: null,
        calculatedHash,
        comparedFileName,
        comparedFileSize: file.size,
        verificationStatus: 'not_found',
        verifiedAt,
        notes: safeNotes || 'Requested evidence record was not found.',
      });

      await writeAuditEvent({
        evidenceId: null,
        evidenceObjectId: null,
        user,
        eventType: 'evidence_not_found_check',
        timestamp: verifiedAt,
        relevantHash: calculatedHash,
        verificationResult: 'not_found',
        metadata: {
          requestedId: sanitizeText(String(idParam || ''), 100),
          comparedFileName,
          comparedFileSize: file.size,
        },
      });

      return {
        status: 'not_found',
        badge: 'EVIDENCE NOT FOUND',
        matched: false,
        algorithm: 'SHA-256',
        evidence: null,
        originalHash: null,
        calculatedHash,
        comparedFileName,
        comparedFileSize: file.size,
        verifiedAt: verifiedAt.toISOString(),
        verification: historyDoc.toClientJSON(),
        message: 'No matching registered evidence record was found. The file was NOT automatically registered.',
        disclaimer: INTEGRITY_DISCLAIMER,
      };
    }

    const matches = hashesEqualConstantTime(record.originalHash, calculatedHash);
    const status = matches ? 'verified' : 'mismatch';

    const historyDoc = await EvidenceVerificationHistory.create({
      verificationId: generateVerificationId(),
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      userId: user._id,
      performedByName: user.fullName || user.email || 'Investigator',
      originalHash: record.originalHash,
      calculatedHash,
      comparedFileName,
      comparedFileSize: file.size,
      verificationStatus: status,
      verifiedAt,
      notes: safeNotes,
    });

    // Explicitly update ONLY latest verification summary fields — NEVER touch originalHash
    await EvidenceIntegrityRecord.updateOne(
      { _id: record._id },
      {
        $set: {
          latestVerificationStatus: status,
          latestCalculatedHash: calculatedHash,
          lastVerifiedAt: verifiedAt,
        },
        $inc: { verificationCount: 1 },
      }
    );

    await writeAuditEvent({
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      user,
      caseId: record.caseId,
      eventType: matches ? 'file_verified' : 'integrity_mismatch_detected',
      timestamp: verifiedAt,
      relevantHash: calculatedHash,
      verificationResult: status,
      metadata: {
        verificationId: historyDoc.verificationId,
        comparedFileName,
        comparedFileSize: file.size,
        fileNameChanged: comparedFileName.toLowerCase() !== record.fileName.toLowerCase(),
        originalHash: record.originalHash,
        calculatedHash,
      },
    });

    const refreshed = await EvidenceIntegrityRecord.findById(record._id);

    return {
      status,
      badge: matches ? 'INTEGRITY VERIFIED' : 'INTEGRITY MISMATCH',
      matched: matches,
      algorithm: 'SHA-256',
      evidence: refreshed.toClientJSON(),
      originalHash: record.originalHash,
      calculatedHash,
      comparedFileName,
      comparedFileSize: file.size,
      verifiedAt: verifiedAt.toISOString(),
      verification: historyDoc.toClientJSON(),
      message: matches
        ? 'The newly calculated SHA-256 hash matches the original registered hash. The file bytes are unchanged.'
        : 'WARNING: The newly calculated SHA-256 hash differs from the originally registered hash. The file content has changed since registration.',
      disclaimer: INTEGRITY_DISCLAIMER,
    };
  } finally {
    safeUnlink(file?.tempPath);
  }
}

/**
 * Lookup & verify an uploaded file by its calculated SHA-256 hash without specifying an evidence ID.
 * If no matching record exists, does NOT auto-register it and returns EVIDENCE NOT FOUND.
 */
async function lookupAndVerifyByFile({ user, file, notes = '' }) {
  try {
    if (!file || !file.tempPath) {
      throw new AppError('Please upload a file to verify.', 400);
    }
    if (file.size <= 0) {
      throw new AppError('Uploaded file is empty (0 bytes).', 400);
    }

    const calculatedHash = file.sha256Hash || (await computeFileSha256(file.tempPath));
    const comparedFileName = sanitizeOriginalFilename(file.originalName);
    const verifiedAt = new Date();
    const safeNotes = sanitizeText(notes || '', 1000);

    const filter = isAdminUser(user)
      ? { originalHash: calculatedHash }
      : { userId: user._id, originalHash: calculatedHash };

    const record = await EvidenceIntegrityRecord.findOne(filter).sort({ registeredAt: -1 });

    if (!record) {
      const historyDoc = await EvidenceVerificationHistory.create({
        verificationId: generateVerificationId(),
        evidenceId: null,
        evidenceObjectId: null,
        userId: user._id,
        performedByName: user.fullName || user.email || 'Investigator',
        originalHash: null,
        calculatedHash,
        comparedFileName,
        comparedFileSize: file.size,
        verificationStatus: 'not_found',
        verifiedAt,
        notes: safeNotes || 'Hash lookup found no matching registered evidence record.',
      });

      await writeAuditEvent({
        evidenceId: null,
        evidenceObjectId: null,
        user,
        eventType: 'evidence_not_found_check',
        timestamp: verifiedAt,
        relevantHash: calculatedHash,
        verificationResult: 'not_found',
        metadata: {
          mode: 'hash_lookup',
          comparedFileName,
          comparedFileSize: file.size,
        },
      });

      return {
        status: 'not_found',
        badge: 'EVIDENCE NOT FOUND',
        matched: false,
        algorithm: 'SHA-256',
        evidence: null,
        originalHash: null,
        calculatedHash,
        comparedFileName,
        comparedFileSize: file.size,
        verifiedAt: verifiedAt.toISOString(),
        verification: historyDoc.toClientJSON(),
        message: 'No registered evidence record matches the SHA-256 hash of this file. The file was NOT automatically registered.',
        disclaimer: INTEGRITY_DISCLAIMER,
      };
    }

    // Double-check match using constant-time comparison
    const matches = hashesEqualConstantTime(record.originalHash, calculatedHash);
    const status = matches ? 'verified' : 'mismatch';

    const historyDoc = await EvidenceVerificationHistory.create({
      verificationId: generateVerificationId(),
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      userId: user._id,
      performedByName: user.fullName || user.email || 'Investigator',
      originalHash: record.originalHash,
      calculatedHash,
      comparedFileName,
      comparedFileSize: file.size,
      verificationStatus: status,
      verifiedAt,
      notes: safeNotes,
    });

    await EvidenceIntegrityRecord.updateOne(
      { _id: record._id },
      {
        $set: {
          latestVerificationStatus: status,
          latestCalculatedHash: calculatedHash,
          lastVerifiedAt: verifiedAt,
        },
        $inc: { verificationCount: 1 },
      }
    );

    await writeAuditEvent({
      evidenceId: record.evidenceId,
      evidenceObjectId: record._id,
      user,
      caseId: record.caseId,
      eventType: matches ? 'file_verified' : 'integrity_mismatch_detected',
      timestamp: verifiedAt,
      relevantHash: calculatedHash,
      verificationResult: status,
      metadata: {
        mode: 'hash_lookup',
        verificationId: historyDoc.verificationId,
        comparedFileName,
        comparedFileSize: file.size,
        fileNameChanged: comparedFileName.toLowerCase() !== record.fileName.toLowerCase(),
      },
    });

    const refreshed = await EvidenceIntegrityRecord.findById(record._id);

    return {
      status,
      badge: matches ? 'INTEGRITY VERIFIED' : 'INTEGRITY MISMATCH',
      matched: matches,
      algorithm: 'SHA-256',
      evidence: refreshed.toClientJSON(),
      originalHash: record.originalHash,
      calculatedHash,
      comparedFileName,
      comparedFileSize: file.size,
      verifiedAt: verifiedAt.toISOString(),
      verification: historyDoc.toClientJSON(),
      message: matches
        ? `Matched registered evidence ${record.evidenceId} ("${record.fileName}"). File bytes are identical to the registered SHA-256 digest.`
        : 'Hash mismatch detected.',
      disclaimer: INTEGRITY_DISCLAIMER,
    };
  } finally {
    safeUnlink(file?.tempPath);
  }
}

async function getEvidenceStats(user) {
  const scopeFilter = isAdminUser(user) ? {} : { userId: user._id };
  const activeFilter = { ...scopeFilter, archivedAt: null };

  const [recordAgg, totalArchived, totalVerificationAttempts, totalHashesGenerated] =
    await Promise.all([
      EvidenceIntegrityRecord.aggregate([
        { $match: activeFilter },
        {
          $group: {
            _id: null,
            totalRegistered: { $sum: 1 },
            totalVerified: {
              $sum: { $cond: [{ $eq: ['$latestVerificationStatus', 'verified'] }, 1, 0] },
            },
            totalMismatches: {
              $sum: { $cond: [{ $eq: ['$latestVerificationStatus', 'mismatch'] }, 1, 0] },
            },
            totalPending: {
              $sum: { $cond: [{ $eq: ['$latestVerificationStatus', 'pending'] }, 1, 0] },
            },
          },
        },
      ]),
      EvidenceIntegrityRecord.countDocuments({ ...scopeFilter, archivedAt: { $ne: null } }),
      EvidenceVerificationHistory.countDocuments(scopeFilter),
      // Original hashes (all records including archived) + verification hash calculations
      EvidenceIntegrityRecord.countDocuments(scopeFilter),
    ]);

  const counts = recordAgg[0] || {
    totalRegistered: 0,
    totalVerified: 0,
    totalMismatches: 0,
    totalPending: 0,
  };

  return {
    totalRegistered: counts.totalRegistered,
    totalVerified: counts.totalVerified,
    totalMismatches: counts.totalMismatches,
    totalPending: counts.totalPending,
    totalArchived,
    totalVerificationAttempts,
    totalHashesGenerated: totalHashesGenerated + totalVerificationAttempts,
  };
}

async function listEvidenceRecords(user, query = {}) {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 15, 1), 100);
  const search = String(query.search || '').trim();
  const status = String(query.status || '').trim().toLowerCase();
  const category = String(query.category || '').trim();
  const caseId = String(query.caseId || '').trim().toUpperCase();
  const fileType = String(query.fileType || '').trim().toLowerCase();
  const includeArchived = String(query.includeArchived || 'false').toLowerCase() === 'true';
  const sortBy = SORTABLE_FIELDS[String(query.sortBy || '')] || 'registeredAt';
  const order = String(query.order || 'desc').toLowerCase() === 'asc' ? 1 : -1;

  const filter = isAdminUser(user) ? {} : { userId: user._id };

  if (!includeArchived) {
    filter.archivedAt = null;
  }
  if (status && VERIFICATION_STATUSES.includes(status)) {
    filter.latestVerificationStatus = status;
  }
  if (category && EVIDENCE_CATEGORIES.includes(category)) {
    filter.category = category;
  }
  if (caseId) {
    filter.caseId = caseId;
  }
  if (fileType) {
    const ext = fileType.startsWith('.') ? fileType : `.${fileType}`;
    if (ALLOWED_EXTENSIONS.includes(ext)) {
      filter.fileExtension = ext;
    }
  }
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { evidenceId: { $regex: escaped, $options: 'i' } },
      { title: { $regex: escaped, $options: 'i' } },
      { fileName: { $regex: escaped, $options: 'i' } },
      { originalHash: { $regex: escaped, $options: 'i' } },
      { caseId: { $regex: escaped, $options: 'i' } },
      { reportId: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [total, docs, stats] = await Promise.all([
    EvidenceIntegrityRecord.countDocuments(filter),
    EvidenceIntegrityRecord.find(filter)
      .sort({ [sortBy]: order, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    getEvidenceStats(user),
  ]);

  return {
    success: true,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    stats,
    items: docs.map((d) => d.toClientJSON()),
  };
}

async function getEvidenceDetails(idParam, user) {
  const record = await findEvidenceRecordByIdOrCode(idParam, user);
  if (!record) {
    throw new AppError('Evidence integrity record not found.', 404);
  }

  const [historyDocs, auditDocs] = await Promise.all([
    EvidenceVerificationHistory.find({ evidenceObjectId: record._id })
      .sort({ verifiedAt: -1 })
      .limit(100),
    EvidenceAuditLog.find({ evidenceObjectId: record._id })
      .sort({ timestamp: -1 })
      .limit(150),
  ]);

  return {
    evidence: record.toClientJSON(),
    verificationHistory: historyDocs.map((h) => h.toClientJSON()),
    auditLogs: auditDocs.map((a) => a.toClientJSON()),
    disclaimer: INTEGRITY_DISCLAIMER,
    auditDisclaimer: AUDIT_DISCLAIMER,
  };
}

async function getEvidenceVerificationHistory(idParam, user, query = {}) {
  const record = await findEvidenceRecordByIdOrCode(idParam, user);
  if (!record) {
    throw new AppError('Evidence integrity record not found.', 404);
  }

  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 25, 1), 100);

  const [total, docs] = await Promise.all([
    EvidenceVerificationHistory.countDocuments({ evidenceObjectId: record._id }),
    EvidenceVerificationHistory.find({ evidenceObjectId: record._id })
      .sort({ verifiedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);

  return {
    success: true,
    evidenceId: record.evidenceId,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    items: docs.map((h) => h.toClientJSON()),
  };
}

async function listAllVerificationHistory(user, query = {}) {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  const status = String(query.status || '').trim().toLowerCase();

  const filter = isAdminUser(user) ? {} : { userId: user._id };
  if (status && ['verified', 'mismatch', 'not_found'].includes(status)) {
    filter.verificationStatus = status;
  }

  const [total, docs] = await Promise.all([
    EvidenceVerificationHistory.countDocuments(filter),
    EvidenceVerificationHistory.find(filter)
      .sort({ verifiedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
  ]);

  return {
    success: true,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    items: docs.map((h) => h.toClientJSON()),
  };
}

async function getEvidenceAuditLogs(idParam, user, query = {}) {
  const record = await findEvidenceRecordByIdOrCode(idParam, user);
  if (!record) {
    throw new AppError('Evidence integrity record not found.', 404);
  }

  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 100, 1), 300);
  const docs = await EvidenceAuditLog.find({ evidenceObjectId: record._id })
    .sort({ timestamp: -1 })
    .limit(limit);

  return {
    success: true,
    evidenceId: record.evidenceId,
    auditDisclaimer: AUDIT_DISCLAIMER,
    items: docs.map((a) => a.toClientJSON()),
  };
}

async function getEvidenceDownloadDescriptor(idParam, user) {
  const record = await findEvidenceRecordByIdOrCode(idParam, user, { includeInternalPaths: true });
  if (!record) {
    throw new AppError('Evidence integrity record not found.', 404);
  }
  if (!record.storedFilePath) {
    throw new AppError('Stored evidence file reference is unavailable.', 404);
  }

  let safePath;
  try {
    safePath = assertPathInsideManagedStorage(record.storedFilePath);
  } catch {
    throw new AppError('Stored evidence file path failed security validation.', 400);
  }

  if (!fs.existsSync(safePath)) {
    throw new AppError('Stored evidence file is currently unavailable on the server.', 404);
  }

  await writeAuditEvent({
    evidenceId: record.evidenceId,
    evidenceObjectId: record._id,
    user,
    caseId: record.caseId,
    eventType: 'evidence_downloaded',
    relevantHash: record.originalHash,
    metadata: {
      fileName: record.fileName,
      fileSize: record.fileSize,
    },
  });

  const downloadName = sanitizeOriginalFilename(record.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');

  return {
    filePath: safePath,
    fileName: downloadName || `${record.evidenceId}${record.fileExtension}`,
    mimeType: record.mimeType || 'application/octet-stream',
    originalHash: record.originalHash,
    evidenceId: record.evidenceId,
  };
}

async function archiveEvidenceRecord(idParam, user, reason = '') {
  const record = await findEvidenceRecordByIdOrCode(idParam, user);
  if (!record) {
    throw new AppError('Evidence integrity record not found.', 404);
  }
  if (record.archivedAt) {
    throw new AppError('This evidence record is already archived.', 409);
  }

  const archivedAt = new Date();
  await EvidenceIntegrityRecord.updateOne(
    { _id: record._id },
    {
      $set: {
        archivedAt,
        archivedBy: user._id,
      },
    }
  );

  await writeAuditEvent({
    evidenceId: record.evidenceId,
    evidenceObjectId: record._id,
    user,
    caseId: record.caseId,
    eventType: 'evidence_archived',
    timestamp: archivedAt,
    relevantHash: record.originalHash,
    metadata: {
      reason: sanitizeText(reason || '', 500) || 'Archived by authorized user.',
    },
  });

  const updated = await EvidenceIntegrityRecord.findById(record._id);
  return updated.toClientJSON();
}

module.exports = {
  EVIDENCE_CATEGORIES,
  ALLOWED_EXTENSIONS,
  INTEGRITY_DISCLAIMER,
  AUDIT_DISCLAIMER,
  registerUploadedEvidence,
  registerFromExistingFile,
  verifyEvidenceFile,
  lookupAndVerifyByFile,
  getEvidenceStats,
  listEvidenceRecords,
  getEvidenceDetails,
  getEvidenceVerificationHistory,
  listAllVerificationHistory,
  getEvidenceAuditLogs,
  getEvidenceDownloadDescriptor,
  archiveEvidenceRecord,
};
