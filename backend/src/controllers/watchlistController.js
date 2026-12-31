const mongoose = require('mongoose');
const Watchlist = require('../models/Watchlist');
const WalletAnalysis = require('../models/WalletAnalysis');
const ContractAnalysis = require('../models/ContractAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isValidObjectId,
  isValidWalletAddress,
} = require('../utils/validators');

const RECENTLY_ADDED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Joins saved watchlist documents with the authenticated user's latest completed
 * WalletAnalysis record and total analysis count per (walletAddress, blockchain).
 */
async function attachLatestAnalyses(entries, userId) {
  if (!entries.length) {
    return [];
  }

  const pairs = entries.map((entry) => ({
    walletAddress: entry.walletAddress.toLowerCase(),
    blockchain: entry.blockchain,
  }));

  const analysisStats = await WalletAnalysis.aggregate([
    {
      $match: {
        userId: new mongoose.Types.ObjectId(userId),
        $or: pairs,
      },
    },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: {
          walletAddress: '$walletAddress',
          blockchain: '$blockchain',
        },
        analysisCount: { $sum: 1 },
        latestId: { $first: '$_id' },
        riskScore: { $first: '$riskScore' },
        riskLevel: { $first: '$riskLevel' },
        riskCategory: { $first: '$riskCategory' },
        analyzedAt: { $first: '$createdAt' },
        totalTransactions: { $first: '$totalTransactions' },
        analysisSource: { $first: '$analysisSource' },
      },
    },
  ]);

  const statsMap = new Map();
  for (const row of analysisStats) {
    const key = `${row._id.walletAddress}:${row._id.blockchain}`;
    statsMap.set(key, {
      analysisCount: row.analysisCount,
      latestAnalysis: {
        analysisId: row.latestId.toString(),
        riskScore: row.riskScore,
        riskLevel: row.riskLevel,
        riskCategory: row.riskCategory,
        analyzedAt: new Date(row.analyzedAt).toISOString(),
        totalTransactions: row.totalTransactions,
        analysisSource: row.analysisSource,
      },
    });
  }

  const contractEntries = entries.filter((e) => e.addressType === 'contract');
  const contractStatsMap = new Map();
  if (contractEntries.length > 0) {
    const contractPairs = contractEntries.map((entry) => ({
      normalizedAddress: entry.walletAddress.toLowerCase(),
      blockchain: entry.blockchain,
    }));
    const contractStats = await ContractAnalysis.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(userId),
          $or: contractPairs,
        },
      },
      { $sort: { generatedAt: -1 } },
      {
        $group: {
          _id: {
            normalizedAddress: '$normalizedAddress',
            blockchain: '$blockchain',
          },
          analysisCount: { $sum: 1 },
          latestId: { $first: '$_id' },
          riskScore: { $first: '$riskScore' },
          riskLevel: { $first: '$riskLevel' },
          riskCategory: { $first: '$riskCategory' },
          analyzedAt: { $first: '$generatedAt' },
          verificationStatus: { $first: '$verificationStatus' },
        },
      },
    ]);
    for (const row of contractStats) {
      const key = `${row._id.normalizedAddress}:${row._id.blockchain}`;
      contractStatsMap.set(key, {
        analysisCount: row.analysisCount,
        latestAnalysis: {
          analysisId: row.latestId.toString(),
          riskScore: row.riskScore,
          riskLevel: row.riskLevel,
          riskCategory: row.riskCategory,
          analyzedAt: new Date(row.analyzedAt).toISOString(),
          totalTransactions: 0,
          analysisSource: 'contract',
          verificationStatus: row.verificationStatus,
        },
      });
    }
  }

  return entries.map((doc) => {
    const key = `${doc.walletAddress.toLowerCase()}:${doc.blockchain}`;
    const isContract = doc.addressType === 'contract';
    const stats = isContract ? contractStatsMap.get(key) || statsMap.get(key) : statsMap.get(key);
    const latestAnalysis = stats ? stats.latestAnalysis : null;

    return {
      id: doc._id.toString(),
      userId: doc.userId.toString(),
      walletAddress: doc.walletAddress,
      addressType: doc.addressType || 'wallet',
      contractName: doc.contractName || '',
      blockchain: doc.blockchain,
      chain: doc.blockchain,
      label: doc.label || '',
      notes: doc.notes || '',
      monitoringStatus: doc.monitoringStatus || 'manual',
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
      addedAt: new Date(doc.createdAt).toISOString(),
      analysisCount: stats ? stats.analysisCount : 0,
      lastAnalyzedAt: latestAnalysis ? latestAnalysis.analyzedAt : null,
      latestRiskScore: latestAnalysis ? latestAnalysis.riskScore : null,
      latestRiskCategory: latestAnalysis ? latestAnalysis.riskCategory : null,
      latestAnalysisId: latestAnalysis ? latestAnalysis.analysisId : null,
      latestAnalysis,
      status: latestAnalysis ? 'Analyzed' : 'Not Analyzed',
    };
  });
}

function buildSummary(items) {
  const cutoffMs = Date.now() - RECENTLY_ADDED_WINDOW_MS;
  let highCriticalRisk = 0;
  let notAnalyzed = 0;
  let recentlyAdded = 0;

  for (const item of items) {
    if (item.latestRiskCategory === 'High' || item.latestRiskCategory === 'Critical') {
      highCriticalRisk += 1;
    }
    if (!item.latestAnalysis) {
      notAnalyzed += 1;
    }
    if (new Date(item.createdAt).getTime() >= cutoffMs) {
      recentlyAdded += 1;
    }
  }

  return {
    totalSaved: items.length,
    highCriticalRisk,
    notAnalyzed,
    recentlyAdded,
  };
}

/**
 * POST /api/watchlist
 * Add a wallet address to the authenticated user's personal watchlist.
 */
async function createWatchlistEntry(req, res, next) {
  try {
    const rawAddress = req.body.walletAddress ?? req.body.wallet_address;
    const rawChain = req.body.blockchain ?? req.body.chain ?? 'ethereum';
    const blockchain = typeof rawChain === 'string' ? rawChain.trim().toLowerCase() : 'ethereum';
    const label = typeof req.body.label === 'string' ? req.body.label.trim() : '';
    const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
    const addressType = req.body.addressType === 'contract' ? 'contract' : 'wallet';
    const contractName = typeof req.body.contractName === 'string' ? req.body.contractName.trim() : '';

    const validation = isValidWalletAddress(rawAddress, blockchain);
    if (!validation.valid) {
      return next(new AppError(validation.error, 400));
    }

    const existing = await Watchlist.findOne({
      userId: req.user._id,
      walletAddress: validation.normalized,
      blockchain,
    }).lean();

    if (existing) {
      return next(
        new AppError(
          'This wallet is already saved in your watchlist for the selected blockchain network.',
          409
        )
      );
    }

    let created;
    try {
      created = await Watchlist.create({
        userId: req.user._id,
        walletAddress: validation.normalized,
        blockchain,
        addressType,
        contractName,
        label,
        notes,
        monitoringStatus: 'manual',
      });
    } catch (err) {
      if (err && err.code === 11000) {
        return next(
          new AppError(
            'This wallet is already saved in your watchlist for the selected blockchain network.',
            409
          )
        );
      }
      throw err;
    }

    const [item] = await attachLatestAnalyses([created.toObject()], req.user._id);

    return res.status(201).json({
      success: true,
      message: 'Wallet added to watchlist.',
      item,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/watchlist
 * Retrieve all saved wallets for the authenticated user, with optional filtering and sorting.
 */
async function listWatchlist(req, res, next) {
  try {
    const docs = await Watchlist.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    const enrichedAll = await attachLatestAnalyses(docs, req.user._id);
    const summary = buildSummary(enrichedAll);

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const rawChain =
      typeof (req.query.blockchain || req.query.chain) === 'string'
        ? (req.query.blockchain || req.query.chain).trim().toLowerCase()
        : '';
    const riskCategory =
      typeof req.query.riskCategory === 'string' ? req.query.riskCategory.trim() : '';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy.trim() : 'createdAt';
    const order = req.query.order === 'asc' ? 1 : -1;

    let filtered = enrichedAll.filter((item) => {
      if (rawChain && rawChain !== 'all' && SUPPORTED_CHAINS.includes(rawChain)) {
        if (item.blockchain !== rawChain) return false;
      }
      if (riskCategory && riskCategory !== 'All') {
        if (riskCategory === 'Not Analyzed') {
          if (item.latestAnalysis !== null) return false;
        } else if (item.latestRiskCategory !== riskCategory) {
          return false;
        }
      }
      if (search) {
        const matchesAddr = item.walletAddress.toLowerCase().includes(search);
        const matchesLabel = item.label.toLowerCase().includes(search);
        if (!matchesAddr && !matchesLabel) return false;
      }
      return true;
    });

    filtered = [...filtered].sort((a, b) => {
      if (sortBy === 'riskScore' || sortBy === 'latestRiskScore') {
        if (a.latestRiskScore === null && b.latestRiskScore === null) return 0;
        if (a.latestRiskScore === null) return 1;
        if (b.latestRiskScore === null) return -1;
        return (a.latestRiskScore - b.latestRiskScore) * order;
      }

      if (sortBy === 'lastAnalyzed' || sortBy === 'lastAnalyzedAt') {
        if (!a.lastAnalyzedAt && !b.lastAnalyzedAt) return 0;
        if (!a.lastAnalyzedAt) return 1;
        if (!b.lastAnalyzedAt) return -1;
        return (
          (new Date(a.lastAnalyzedAt).getTime() - new Date(b.lastAnalyzedAt).getTime()) * order
        );
      }

      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * order;
    });

    return res.status(200).json({
      success: true,
      total: filtered.length,
      summary,
      items: filtered,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/watchlist/:id
 * Retrieve a single saved wallet entry along with its latest and recent analyses.
 */
async function getWatchlistEntryById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid watchlist entry ID format.', 400));
    }

    const entry = await Watchlist.findById(id).lean();
    if (!entry) {
      return next(new AppError('Watchlist entry not found.', 404));
    }

    if (entry.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to access this watchlist entry.', 403)
      );
    }

    const [item] = await attachLatestAnalyses([entry], req.user._id);

    const recentDocs = await WalletAnalysis.find({
      userId: req.user._id,
      walletAddress: entry.walletAddress,
      blockchain: entry.blockchain,
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select(
        '_id walletAddress blockchain riskScore riskLevel riskCategory totalTransactions analysisSource createdAt'
      )
      .lean();

    const recentAnalyses = recentDocs.map((doc) => ({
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

    return res.status(200).json({
      success: true,
      item,
      recentAnalyses,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/watchlist/:id
 * Update custom label and notes for an owned watchlist entry.
 */
async function updateWatchlistEntry(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid watchlist entry ID format.', 400));
    }

    const entry = await Watchlist.findById(id);
    if (!entry) {
      return next(new AppError('Watchlist entry not found.', 404));
    }

    if (entry.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to modify this watchlist entry.', 403)
      );
    }

    if (req.body.label !== undefined) {
      entry.label = typeof req.body.label === 'string' ? req.body.label.trim() : '';
    }
    if (req.body.notes !== undefined) {
      entry.notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';
    }
    if (req.body.addressType !== undefined && ['wallet', 'contract'].includes(req.body.addressType)) {
      entry.addressType = req.body.addressType;
    }
    if (req.body.contractName !== undefined) {
      entry.contractName = typeof req.body.contractName === 'string' ? req.body.contractName.trim() : '';
    }

    await entry.save();

    const [item] = await attachLatestAnalyses([entry.toObject()], req.user._id);

    return res.status(200).json({
      success: true,
      message: 'Watchlist entry updated.',
      item,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/watchlist/:id
 * Remove a wallet from the authenticated user's watchlist without deleting historical analyses.
 */
async function deleteWatchlistEntry(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid watchlist entry ID format.', 400));
    }

    const entry = await Watchlist.findById(id);
    if (!entry) {
      return next(new AppError('Watchlist entry not found.', 404));
    }

    if (entry.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to delete this watchlist entry.', 403)
      );
    }

    await Watchlist.deleteOne({ _id: entry._id });

    return res.status(200).json({
      success: true,
      message: 'Wallet removed from watchlist.',
      id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createWatchlistEntry,
  listWatchlist,
  getWatchlistEntryById,
  updateWatchlistEntry,
  deleteWatchlistEntry,
};
