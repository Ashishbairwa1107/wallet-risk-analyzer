const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const Report = require('../models/Report');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId } = require('../utils/validators');
const { formatAnalysisResponse } = require('../services/walletAnalysisService');
const { buildBehavioralTimeline } = require('../services/behavioralTimelineService');

/**
 * GET /api/wallet/history
 * Returns authenticated user's wallet analyses with filtering, search, sorting, and pagination.
 * Returns a JSON array by default to stay directly compatible with the React frontend,
 * and sets pagination metadata headers (X-Total-Count, X-Page, X-Limit), or returns a
 * paginated envelope when ?paginated=true is requested.
 */
async function getHistory(req, res, next) {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const search = (req.query.search || '').trim().toLowerCase();
    const chain = (req.query.chain || '').trim().toLowerCase();
    const riskCategory = (req.query.riskCategory || '').trim();
    const sortBy = req.query.sortBy === 'riskScore' ? 'riskScore' : 'createdAt';
    const order = req.query.order === 'asc' ? 1 : -1;

    const query = { userId: req.user._id };

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.walletAddress = { $regex: escaped, $options: 'i' };
    }
    if (chain && ['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(chain)) {
      query.blockchain = chain;
    }
    if (riskCategory && ['Low', 'Medium', 'High', 'Critical'].includes(riskCategory)) {
      query.riskCategory = riskCategory;
    }

    const total = await WalletAnalysis.countDocuments(query);
    const records = await WalletAnalysis.find(query)
      .sort({ [sortBy]: order })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    const items = records.map((doc) => ({
      analysisId: doc._id.toString(),
      walletAddress: doc.walletAddress,
      chain: doc.blockchain,
      blockchain: doc.blockchain,
      riskScore: doc.riskScore,
      riskLevel: doc.riskLevel,
      riskCategory: doc.riskCategory,
      analyzedAt: new Date(doc.createdAt).toISOString(),
      totalTransactions: doc.totalTransactions,
      analysisSource: doc.analysisSource,
      dataSource: 'backend',
    }));

    res.set('X-Total-Count', String(total));
    res.set('X-Page', String(page));
    res.set('X-Limit', String(limit));

    if (req.query.paginated === 'true') {
      return res.status(200).json({
        success: true,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        items,
      });
    }

    return res.status(200).json(items);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet/:analysisId
 * Retrieve a specific analysis record belonging to the authenticated user.
 */
async function getAnalysisById(req, res, next) {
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
      return next(new AppError('You do not have permission to access this analysis record.', 403));
    }

    const transactions = await Transaction.find({ analysisId: analysis._id })
      .sort({ timestamp: -1 })
      .limit(200)
      .lean();

    return res.status(200).json(formatAnalysisResponse(analysis, transactions));
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet/:analysisId/timeline
 * Aggregate transactions and detect behavioral timeline anomalies for a persisted analysis.
 */
async function getAnalysisTimeline(req, res, next) {
  try {
    const { analysisId } = req.params;
    if (!isValidObjectId(analysisId)) {
      return next(new AppError('Invalid analysis ID format.', 400));
    }

    const analysis = await WalletAnalysis.findById(analysisId).lean();
    if (!analysis) {
      return next(new AppError('Wallet analysis record not found.', 404));
    }

    if (analysis.userId.toString() !== req.user._id.toString()) {
      return next(new AppError('You do not have permission to access this analysis record.', 403));
    }

    const range = ['24h', '7d', '30d', '90d', 'custom'].includes(req.query.range)
      ? req.query.range
      : '30d';
    const txFilter = ['all', 'incoming', 'outgoing', 'suspicious'].includes(req.query.txFilter)
      ? req.query.txFilter
      : 'all';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const transactions = await Transaction.find({ analysisId: analysis._id })
      .sort({ timestamp: 1 })
      .lean();

    const timelineResult = buildBehavioralTimeline({
      transactions,
      chain: analysis.blockchain,
      range,
      startDate,
      endDate,
      txFilter,
    });

    return res.status(200).json({
      success: true,
      analysisId,
      walletAddress: analysis.walletAddress,
      chain: analysis.blockchain,
      ...timelineResult,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/wallet/:analysisId
 * Delete a user's own saved analysis and associated transactions/report metadata.
 */
async function deleteAnalysis(req, res, next) {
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
      return next(new AppError('You do not have permission to delete this analysis record.', 403));
    }

    await Promise.all([
      Transaction.deleteMany({ analysisId: analysis._id }),
      Report.deleteMany({ analysisId: analysis._id, userId: req.user._id }),
      WalletAnalysis.deleteOne({ _id: analysis._id }),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Analysis record deleted successfully.',
      analysisId,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getHistory,
  getAnalysisById,
  getAnalysisTimeline,
  deleteAnalysis,
};
