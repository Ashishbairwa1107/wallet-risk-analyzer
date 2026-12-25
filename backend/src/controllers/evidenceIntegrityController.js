const env = require('../config/environment');
const { parseMultipartUpload } = require('../utils/multipartStream');
const evidenceService = require('../services/evidenceIntegrityService');
const { AppError } = require('../middleware/errorMiddleware');

async function getStats(req, res, next) {
  try {
    const stats = await evidenceService.getEvidenceStats(req.user);
    return res.status(200).json({
      success: true,
      stats,
      categories: evidenceService.EVIDENCE_CATEGORIES,
      allowedExtensions: evidenceService.ALLOWED_EXTENSIONS,
      maxFileBytes: env.EVIDENCE_MAX_FILE_BYTES,
      disclaimer: evidenceService.INTEGRITY_DISCLAIMER,
    });
  } catch (err) {
    return next(err);
  }
}

async function listEvidence(req, res, next) {
  try {
    const result = await evidenceService.listEvidenceRecords(req.user, req.query);
    return res.status(200).json({
      ...result,
      categories: evidenceService.EVIDENCE_CATEGORIES,
      allowedExtensions: evidenceService.ALLOWED_EXTENSIONS,
      maxFileBytes: env.EVIDENCE_MAX_FILE_BYTES,
    });
  } catch (err) {
    return next(err);
  }
}

async function registerEvidence(req, res, next) {
  try {
    const { fields, file } = await parseMultipartUpload(req, {
      maxFileBytes: env.EVIDENCE_MAX_FILE_BYTES,
    });
    const result = await evidenceService.registerUploadedEvidence({
      user: req.user,
      file,
      fields,
    });
    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyLookup(req, res, next) {
  try {
    const { fields, file } = await parseMultipartUpload(req, {
      maxFileBytes: env.EVIDENCE_MAX_FILE_BYTES,
    });
    const result = await evidenceService.lookupAndVerifyByFile({
      user: req.user,
      file,
      notes: fields.notes || '',
    });
    return res.status(200).json({
      success: true,
      verificationResult: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getEvidenceById(req, res, next) {
  try {
    const result = await evidenceService.getEvidenceDetails(req.params.id, req.user);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyEvidence(req, res, next) {
  try {
    const { fields, file } = await parseMultipartUpload(req, {
      maxFileBytes: env.EVIDENCE_MAX_FILE_BYTES,
    });
    const result = await evidenceService.verifyEvidenceFile({
      idParam: req.params.id,
      user: req.user,
      file,
      notes: fields.notes || '',
    });
    return res.status(200).json({
      success: true,
      verificationResult: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getEvidenceHistory(req, res, next) {
  try {
    const result = await evidenceService.getEvidenceVerificationHistory(
      req.params.id,
      req.user,
      req.query
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function listAllHistory(req, res, next) {
  try {
    const result = await evidenceService.listAllVerificationHistory(req.user, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getEvidenceAudit(req, res, next) {
  try {
    const result = await evidenceService.getEvidenceAuditLogs(
      req.params.id,
      req.user,
      req.query
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function downloadEvidence(req, res, next) {
  try {
    const descriptor = await evidenceService.getEvidenceDownloadDescriptor(
      req.params.id,
      req.user
    );

    res.setHeader('Content-Type', descriptor.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${descriptor.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Evidence-SHA256', descriptor.originalHash);

    return res.sendFile(descriptor.filePath, (err) => {
      if (err && !res.headersSent) {
        next(new AppError('Failed to stream stored evidence file.', 500));
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function archiveEvidence(req, res, next) {
  try {
    const evidence = await evidenceService.archiveEvidenceRecord(
      req.params.id,
      req.user,
      req.body?.reason || ''
    );
    return res.status(200).json({
      success: true,
      message: 'Evidence record archived. Original hash and audit history are preserved.',
      evidence,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStats,
  listEvidence,
  registerEvidence,
  verifyLookup,
  getEvidenceById,
  verifyEvidence,
  getEvidenceHistory,
  listAllHistory,
  getEvidenceAudit,
  downloadEvidence,
  archiveEvidence,
};
