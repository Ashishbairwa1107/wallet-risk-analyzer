const fs = require('fs');
const riskHeatmapService = require('../services/riskHeatmapService');

async function getOverview(req, res, next) {
  try {
    const result = await riskHeatmapService.getOverview(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getTimeHeatmap(req, res, next) {
  try {
    const result = await riskHeatmapService.getTimeHeatmap(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getVolumeHeatmap(req, res, next) {
  try {
    const result = await riskHeatmapService.getVolumeHeatmap(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getWalletHeatmap(req, res, next) {
  try {
    const result = await riskHeatmapService.getWalletHeatmap(req.user._id, req.query);
    res.setHeader('X-Total-Count', String(result.pagination.total));
    res.setHeader('X-Page', String(result.pagination.page));
    res.setHeader('X-Limit', String(result.pagination.limit));
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getClusterHeatmap(req, res, next) {
  try {
    const result = await riskHeatmapService.getClusterHeatmap(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getAnomalyHeatmap(req, res, next) {
  try {
    const result = await riskHeatmapService.getAnomalyHeatmap(req.user._id, req.query);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function getCellDetails(req, res, next) {
  try {
    const result = await riskHeatmapService.getCellDetails(req.user._id, req.query);
    res.setHeader('X-Total-Count', String(result.pagination.total));
    res.setHeader('X-Page', String(result.pagination.page));
    res.setHeader('X-Limit', String(result.pagination.limit));
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function exportCsv(req, res, next) {
  try {
    const { fileName, csv } = await riskHeatmapService.exportCsv(req.user._id, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.status(200).send(csv);
  } catch (err) {
    return next(err);
  }
}

async function exportPdf(req, res, next) {
  try {
    const body = req.body || {};
    const mergedQuery = { ...req.query, ...(body.filters || {}) };
    const result = await riskHeatmapService.exportPdf({
      user: req.user,
      query: mergedQuery,
      section: body.section || req.query.section || 'summary',
      registerIntegrity: body.registerIntegrity !== false,
      caseId: body.caseId || null,
    });

    if (body.stream === true || req.query.download === 'true') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
      res.setHeader('X-Report-SHA256', result.sha256Hash);
      if (result.evidenceId) {
        res.setHeader('X-Evidence-SHA256', result.sha256Hash);
      }
      return fs.createReadStream(result.filePath).pipe(res);
    }

    return res.status(201).json({
      success: true,
      report: result.report,
      evidenceId: result.evidenceId,
      sha256Hash: result.sha256Hash,
      fileName: result.fileName,
      fileSizeBytes: result.fileSizeBytes,
      downloadUrl: `/api/reports/${encodeURIComponent(result.report.id)}/download`,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getOverview,
  getTimeHeatmap,
  getVolumeHeatmap,
  getWalletHeatmap,
  getClusterHeatmap,
  getAnomalyHeatmap,
  getCellDetails,
  exportCsv,
  exportPdf,
};
