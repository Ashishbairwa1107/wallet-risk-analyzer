const { listAvailableSources, buildReportPayload } = require('../services/reportDataService');
const reportCenterService = require('../services/reportCenterService');
const { AppError } = require('../middleware/errorMiddleware');

/**
 * GET /api/reports
 * Retrieve the authenticated user's report history and summary counts.
 */
async function listReports(req, res, next) {
  try {
    const result = await reportCenterService.listUserReports(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/sources
 * Retrieve real, user-owned source records for Report Generation Wizard Step 2.
 */
async function listSources(req, res, next) {
  try {
    const sources = await listAvailableSources(req.user._id);
    return res.status(200).json({
      success: true,
      ...sources,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/reports/preview
 * Build a live preview payload from real data without writing a PDF file.
 */
async function previewReport(req, res, next) {
  try {
    const { reportType, sourceId, transactionHash, blockchain, sections, dateRange } = req.body;
    const payload = await buildReportPayload({
      reportType,
      sourceId,
      transactionHash,
      blockchain,
      sections,
      dateRange,
      userId: req.user._id,
    });
    return res.status(200).json({
      success: true,
      preview: payload,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/reports/generate
 * Generate a report PDF server-side, compute SHA-256 hash, and persist metadata.
 */
async function generateReport(req, res, next) {
  try {
    const {
      reportType,
      sourceId,
      transactionHash,
      blockchain,
      sections,
      dateRange,
      customTitle,
      registerIntegrity,
    } = req.body;

    const result = await reportCenterService.generateReport({
      user: req.user,
      reportType,
      sourceId,
      transactionHash,
      blockchain,
      sections,
      dateRange,
      customTitle,
      registerIntegrity: registerIntegrity !== false,
    });

    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/:id
 * Retrieve report metadata and evidence references (owner only, no filePath exposed).
 */
async function getReport(req, res, next) {
  try {
    const report = await reportCenterService.getReportById(req.params.id, req.user._id);
    return res.status(200).json({
      success: true,
      report,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/:id/download
 * Stream the generated PDF file (owner only).
 */
async function downloadReport(req, res, next) {
  try {
    const descriptor = await reportCenterService.getReportDownloadDescriptor(
      req.params.id,
      req.user._id
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${descriptor.fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (descriptor.sha256Hash) {
      res.setHeader('X-Report-SHA256', descriptor.sha256Hash);
    }

    return res.sendFile(descriptor.filePath, (err) => {
      if (err && !res.headersSent) {
        next(new AppError('Failed to stream report file.', 500));
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/:id/verify
 * Verify SHA-256 integrity of the stored report PDF file (owner only).
 */
async function verifyReport(req, res, next) {
  try {
    const result = await reportCenterService.verifyReportIntegrity(req.params.id, req.user._id);
    return res.status(200).json({
      success: true,
      verification: result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/reports/:id/regenerate
 * Regenerate a new versioned report from current source data, preserving previous version.
 */
async function regenerateReport(req, res, next) {
  try {
    const result = await reportCenterService.regenerateReport(req.params.id, req.user);
    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/reports/:id
 * Delete a report owned by the authenticated user.
 */
async function deleteReport(req, res, next) {
  try {
    const result = await reportCenterService.deleteUserReport(req.params.id, req.user._id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReports,
  listSources,
  previewReport,
  generateReport,
  getReport,
  downloadReport,
  verifyReport,
  regenerateReport,
  deleteReport,
};
