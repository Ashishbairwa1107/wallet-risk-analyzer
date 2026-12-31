const fs = require('fs');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId } = require('../utils/validators');
const { generateWalletPdfReport } = require('../services/reportService');
const { notifyReportGenerated } = require('../services/notificationService');

/**
 * GET /api/wallet/reports
 * List report records available for the authenticated user's analyses.
 */
async function listReports(req, res, next) {
  try {
    const analyses = await WalletAnalysis.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const records = analyses.map((doc) => ({
      reportId: `rep-${doc._id.toString()}`,
      analysisId: doc._id.toString(),
      reportName: `Risk Assessment — ${doc.walletAddress.slice(0, 8)}...${doc.walletAddress.slice(-4)}`,
      walletAddress: doc.walletAddress,
      chain: doc.blockchain,
      analyzedAt: new Date(doc.createdAt).toISOString(),
      riskScore: doc.riskScore,
      riskCategory: doc.riskCategory,
      dataSource: 'backend',
    }));

    return res.status(200).json(records);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet/report/:analysisId
 * Generate and stream a genuine PDF risk assessment report for the owner.
 */
async function downloadReport(req, res, next) {
  try {
    const { analysisId } = req.params;
    if (!isValidObjectId(analysisId)) {
      return next(new AppError('Invalid analysis ID format.', 400));
    }

    const analysis = await WalletAnalysis.findById(analysisId);
    if (!analysis) {
      return next(new AppError('Wallet analysis record not found.', 404));
    }

    if (analysis.userId.toString() !== req.user._id.toString()) {
      return next(new AppError('You do not have permission to generate a report for this analysis.', 403));
    }

    const transactions = await Transaction.find({ analysisId: analysis._id })
      .sort({ timestamp: -1 })
      .limit(50)
      .lean();

    const { report, filePath, fileName } = await generateWalletPdfReport({
      analysis,
      transactions,
      userId: req.user._id,
    });

    if (report && filePath && fs.existsSync(filePath)) {
      try {
        await notifyReportGenerated({
          userId: req.user._id,
          analysis,
          report,
        });
      } catch (notifErr) {
        if (process.env.NODE_ENV !== 'test') {
          console.error('[Notification Error] Report notification failed:', notifErr.message);
        }
      }
    }

    const { assertPathInsideStorage } = require('../utils/walletIdentity');
    const env = require('../config/environment');
    if (!assertPathInsideStorage(filePath, env.REPORTS_STORAGE_DIR)) {
      return next(new AppError('Invalid report file path.', 400));
    }

    const safeFileName = String(fileName || 'wallet-report.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    return res.sendFile(filePath);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReports,
  downloadReport,
};
