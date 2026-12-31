const fs = require('fs');
const crypto = require('crypto');
const Report = require('../models/Report');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId } = require('../utils/validators');
const { sanitizeText } = require('../utils/investigationValidation');
const {
  CENTER_REPORT_TYPES,
  REPORT_TYPE_LABELS,
  buildReportPayload,
} = require('./reportDataService');
const {
  renderReportPdf,
  computeFileSha256,
  assertPathInsideStorage,
} = require('./reportPdfService');
const { hashesEqualConstantTime } = require('../utils/evidenceCrypto');
const { registerFromExistingFile } = require('./evidenceIntegrityService');

const REPORT_TYPE_PREFIX = {
  wallet_analysis: 'WA',
  transaction_analysis: 'TX',
  fund_flow: 'FF',
  complete_investigation: 'INV',
};

const REPORT_TYPE_TO_EVIDENCE_CATEGORY = {
  wallet_analysis: 'Wallet Analysis Report',
  transaction_analysis: 'Transaction Analysis Report',
  fund_flow: 'Fund Flow Report',
  complete_investigation: 'Investigation Report',
};

function generateUniqueReportId(reportType, version) {
  const prefix = REPORT_TYPE_PREFIX[reportType] || 'RPT';
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RPT-${prefix}-${datePart}-${rand}-V${version}`;
}

async function findOwnedReport(reportIdParam, userId) {
  const trimmed = String(reportIdParam || '').trim();
  if (!trimmed) {
    throw new AppError('Report ID is required.', 400);
  }

  const query = isValidObjectId(trimmed) ? { _id: trimmed } : { reportId: trimmed };
  const doc = await Report.findOne(query);
  if (!doc) {
    throw new AppError('Report not found.', 404);
  }

  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this report.', 403);
  }

  return doc;
}

/**
 * Generate a report PDF and persist metadata + SHA-256 hash in the Report collection.
 * Preserves previous reports as separate versioned records when regenerating.
 */
async function generateReport({
  user,
  reportType,
  sourceId,
  transactionHash,
  blockchain,
  sections,
  dateRange,
  previousReportId = null,
  customTitle = '',
  registerIntegrity = true,
}) {
  if (!CENTER_REPORT_TYPES.includes(reportType)) {
    throw new AppError(
      `Invalid reportType "${reportType}". Allowed: ${CENTER_REPORT_TYPES.join(', ')}`,
      400
    );
  }

  // First build & validate real source payload BEFORE creating a generating record
  const payload = await buildReportPayload({
    reportType,
    sourceId,
    transactionHash,
    blockchain,
    sections,
    dateRange,
    userId: user._id,
  });

  // Determine version by checking existing reports for the same user + reportType + sourceId
  const latest = await Report.findOne({
    userId: user._id,
    reportType,
    sourceId: payload.sourceId,
  })
    .sort({ version: -1 })
    .lean();

  const version = latest ? Number(latest.version || 1) + 1 : 1;
  const resolvedPreviousId = previousReportId || (latest ? latest.reportId || latest._id.toString() : null);
  const reportId = generateUniqueReportId(reportType, version);
  const safeCustomTitle = sanitizeText(customTitle || '', 180);
  const reportTitle = safeCustomTitle || payload.title;
  const generatedAt = new Date();

  const reportDoc = await Report.create({
    userId: user._id,
    analysisId: payload.analysisId || null,
    reportId,
    reportName: reportTitle,
    reportTitle,
    reportType,
    fileFormat: 'pdf',
    status: 'generating',
    version,
    previousReportId: resolvedPreviousId,
    sourceId: payload.sourceId,
    sourceType: payload.sourceType,
    sourceRefId: payload.sourceRefId || null,
    caseId: payload.caseId || null,
    walletAddress: payload.walletAddress || null,
    transactionHash: payload.transactionHash || null,
    blockchain: payload.blockchain || null,
    selectedSections: payload.selectedSections,
    dateRange: payload.dateRange,
    generatedAt,
    generatedBy: user._id,
    generatedByName: user.fullName || user.email || 'Investigator',
    evidenceSummary: payload.evidenceSummary,
    evidenceItems: payload.evidenceItems,
    metadataSnapshot: payload.metadataSnapshot,
  });

  try {
    const pdfInfo = await renderReportPdf({
      reportId,
      version,
      payload: {
        ...payload,
        title: reportTitle,
        generatedAt: generatedAt.toISOString(),
      },
    });

    reportDoc.status = 'completed';
    reportDoc.fileName = pdfInfo.fileName;
    reportDoc.filePath = pdfInfo.filePath;
    reportDoc.fileSizeBytes = pdfInfo.fileSizeBytes;
    reportDoc.sha256Hash = pdfInfo.sha256Hash;
    reportDoc.hashAlgorithm = 'SHA-256';
    reportDoc.errorMessage = null;

    let evidenceRecord = null;
    if (registerIntegrity) {
      let previousEvidenceId = null;
      if (resolvedPreviousId) {
        const prevReport = await Report.findOne({ reportId: resolvedPreviousId, userId: user._id })
          .select('evidenceId')
          .lean();
        if (prevReport && prevReport.evidenceId) {
          previousEvidenceId = prevReport.evidenceId;
        }
      }

      try {
        evidenceRecord = await registerFromExistingFile({
          user,
          filePath: pdfInfo.filePath,
          fileName: pdfInfo.fileName,
          title: reportTitle,
          description: `Auto-registered ${REPORT_TYPE_LABELS[reportType]} (${reportId}, v${version}).`,
          category: REPORT_TYPE_TO_EVIDENCE_CATEGORY[reportType] || 'Investigation Report',
          caseId: payload.caseId || null,
          investigationCaseId: payload.sourceType === 'InvestigationCase' ? payload.sourceRefId : null,
          reportId,
          reportObjectId: reportDoc._id,
          reportVersion: version,
          previousEvidenceId,
          source: 'report_center',
        });

        reportDoc.evidenceId = evidenceRecord.evidenceId;
      } catch (evErr) {
        if (process.env.NODE_ENV !== 'test') {
          console.error('[Evidence Integrity] Auto-registration skipped for report center:', evErr.message);
        }
      }
    }

    await reportDoc.save();

    try {
      const { notifyCenterReportGenerated } = require('./notificationService');
      await notifyCenterReportGenerated({
        userId: user._id,
        reportDoc,
        reportTitle,
        reportType,
        walletAddress: payload.walletAddresses?.[0] || payload.walletAddress || null,
        blockchain: payload.blockchain || null,
        caseId: payload.caseId || null,
      });
    } catch (notifErr) {
      if (process.env.NODE_ENV !== 'test') {
        console.error('[Notification Error] Report center notification failed:', notifErr.message);
      }
    }

    return {
      report: reportDoc.toClientJSON(),
      evidence: evidenceRecord ? evidenceRecord.toClientJSON() : null,
      previewSummary: {
        reportTypeLabel: REPORT_TYPE_LABELS[reportType],
        sectionCount: payload.selectedSections.length,
        evidenceSummary: payload.evidenceSummary,
      },
    };
  } catch (err) {
    reportDoc.status = 'failed';
    reportDoc.errorMessage = sanitizeText(err.message || 'PDF generation failed.', 500);
    await reportDoc.save();
    throw new AppError(`Report generation failed: ${err.message}`, 500);
  }
}

/**
 * List authenticated user's report history with filters, pagination, and stats.
 */
async function listUserReports(userId, query = {}) {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 25, 1), 100);
  const reportType = String(query.reportType || '').trim();
  const status = String(query.status || '').trim();
  const search = String(query.search || '').trim();

  const filter = {
    userId,
    reportType: { $in: CENTER_REPORT_TYPES },
  };

  if (reportType && CENTER_REPORT_TYPES.includes(reportType)) {
    filter.reportType = reportType;
  }
  if (status && ['pending', 'generating', 'completed', 'failed'].includes(status)) {
    filter.status = status;
  }
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { reportId: { $regex: escaped, $options: 'i' } },
      { reportTitle: { $regex: escaped, $options: 'i' } },
      { reportName: { $regex: escaped, $options: 'i' } },
      { walletAddress: { $regex: escaped, $options: 'i' } },
      { transactionHash: { $regex: escaped, $options: 'i' } },
      { caseId: { $regex: escaped, $options: 'i' } },
    ];
  }

  const [total, docs, allUserStats] = await Promise.all([
    Report.countDocuments(filter),
    Report.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Report.aggregate([
      { $match: { userId, reportType: { $in: CENTER_REPORT_TYPES } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          generating: { $sum: { $cond: [{ $eq: ['$status', 'generating'] }, 1, 0] } },
          walletReports: { $sum: { $cond: [{ $eq: ['$reportType', 'wallet_analysis'] }, 1, 0] } },
          txReports: { $sum: { $cond: [{ $eq: ['$reportType', 'transaction_analysis'] }, 1, 0] } },
          fundFlowReports: { $sum: { $cond: [{ $eq: ['$reportType', 'fund_flow'] }, 1, 0] } },
          investigationReports: { $sum: { $cond: [{ $eq: ['$reportType', 'complete_investigation'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const stats = allUserStats[0] || {
    total: 0,
    completed: 0,
    failed: 0,
    generating: 0,
    walletReports: 0,
    txReports: 0,
    fundFlowReports: 0,
    investigationReports: 0,
  };
  delete stats._id;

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

/**
 * Retrieve single report metadata (strictly strips internal filePath).
 */
async function getReportById(reportIdParam, userId) {
  const doc = await findOwnedReport(reportIdParam, userId);
  return doc.toClientJSON();
}

/**
 * Validate and return safe download file descriptor (owner only).
 */
async function getReportDownloadDescriptor(reportIdParam, userId) {
  const doc = await findOwnedReport(reportIdParam, userId);
  if (doc.status !== 'completed') {
    throw new AppError(`Report is not ready for download (status: ${doc.status}).`, 409);
  }
  if (!doc.filePath) {
    throw new AppError('Report file reference is missing.', 404);
  }

  let safePath;
  try {
    safePath = assertPathInsideStorage(doc.filePath);
  } catch {
    throw new AppError('Invalid report file location.', 400);
  }

  if (!fs.existsSync(safePath)) {
    throw new AppError('Stored PDF file could not be found on the server.', 404);
  }

  const downloadName = (doc.fileName || `${doc.reportId || 'report'}.pdf`).replace(
    /[^a-zA-Z0-9._-]/g,
    '_'
  );

  return {
    filePath: safePath,
    fileName: downloadName,
    sha256Hash: doc.sha256Hash || null,
    reportId: doc.reportId || doc._id.toString(),
  };
}

/**
 * Verify SHA-256 integrity of a stored PDF file against recorded metadata.
 */
async function verifyReportIntegrity(reportIdParam, userId) {
  const doc = await findOwnedReport(reportIdParam, userId);
  const checkedAt = new Date().toISOString();

  if (doc.status !== 'completed' || !doc.filePath) {
    return {
      reportId: doc.reportId || doc._id.toString(),
      verified: false,
      status: 'unavailable',
      algorithm: 'SHA-256',
      storedHash: doc.sha256Hash || null,
      computedHash: null,
      fileSizeBytes: doc.fileSizeBytes ?? null,
      checkedAt,
      note: 'Report PDF is not completed or file is unavailable for verification.',
    };
  }

  let safePath;
  try {
    safePath = assertPathInsideStorage(doc.filePath);
  } catch {
    throw new AppError('Invalid report file location.', 400);
  }

  if (!fs.existsSync(safePath)) {
    return {
      reportId: doc.reportId || doc._id.toString(),
      verified: false,
      status: 'file_missing',
      algorithm: 'SHA-256',
      storedHash: doc.sha256Hash || null,
      computedHash: null,
      fileSizeBytes: doc.fileSizeBytes ?? null,
      checkedAt,
      note: 'Stored PDF file is missing from storage.',
    };
  }

  const computedHash = await computeFileSha256(safePath);
  const stats = fs.statSync(safePath);
  const storedHash = doc.sha256Hash || null;
  const matches = Boolean(storedHash && hashesEqualConstantTime(computedHash, storedHash));

  return {
    reportId: doc.reportId || doc._id.toString(),
    verified: matches,
    status: !storedHash ? 'no_baseline_hash' : matches ? 'intact' : 'hash_mismatch',
    algorithm: 'SHA-256',
    storedHash,
    computedHash,
    fileSizeBytes: stats.size,
    checkedAt,
    note: matches
      ? 'Stored PDF matches the SHA-256 digest recorded at generation time. This detects post-generation file changes; it does not independently prove authenticity of upstream blockchain data.'
      : !storedHash
        ? 'No baseline SHA-256 hash was stored for this legacy report record.'
        : 'WARNING: Computed SHA-256 digest does not match the recorded baseline hash. The file may have been altered.',
  };
}

/**
 * Regenerate a new versioned report from current source data, preserving the prior report.
 */
async function regenerateReport(reportIdParam, user) {
  const existing = await findOwnedReport(reportIdParam, user._id);
  if (!CENTER_REPORT_TYPES.includes(existing.reportType)) {
    throw new AppError('Only Report Center reports can be regenerated via this endpoint.', 400);
  }

  return generateReport({
    user,
    reportType: existing.reportType,
    sourceId: existing.sourceId,
    transactionHash: existing.transactionHash,
    blockchain: existing.blockchain,
    sections: existing.selectedSections,
    dateRange: existing.dateRange,
    previousReportId: existing.reportId || existing._id.toString(),
    customTitle: existing.reportTitle || '',
  });
}

/**
 * Delete a report owned by the authenticated user and clean up its PDF file safely.
 */
async function deleteUserReport(reportIdParam, userId) {
  const doc = await findOwnedReport(reportIdParam, userId);

  if (doc.filePath) {
    try {
      const safePath = assertPathInsideStorage(doc.filePath);
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
    } catch {
      // Ignore file removal error if path was already gone
    }
  }

  await Report.deleteOne({ _id: doc._id });

  return {
    success: true,
    message: 'Report deleted successfully.',
    reportId: doc.reportId || doc._id.toString(),
  };
}

module.exports = {
  generateReport,
  listUserReports,
  getReportById,
  getReportDownloadDescriptor,
  verifyReportIntegrity,
  regenerateReport,
  deleteUserReport,
};
