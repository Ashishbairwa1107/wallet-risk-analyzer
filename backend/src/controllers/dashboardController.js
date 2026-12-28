const mongoose = require('mongoose');
const WalletAnalysis = require('../models/WalletAnalysis');
const InvestigationCase = require('../models/InvestigationCase');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { AppError } = require('../middleware/errorMiddleware');
const {
  getDefaultLayout,
  mergeWithDefaults,
  validateSubmittedLayout,
} = require('../config/dashboardWidgets');

const RISK_COLORS = {
  Low: '#22C55E',
  Medium: '#F59E0B',
  High: '#F97316',
  Critical: '#EF4444',
};

const RANGE_DAYS_MAP = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '1y': 365,
};

function parseDateRangeFilter(query = {}) {
  const rawRange = typeof query.range === 'string' ? query.range.trim().toLowerCase() : 'all';
  const rawStart = typeof query.startDate === 'string' ? query.startDate.trim() : '';
  const rawEnd = typeof query.endDate === 'string' ? query.endDate.trim() : '';

  const matchDate = {};
  let startDateIso = null;
  let endDateIso = null;
  let appliedRange = 'all';

  if (rawStart || rawEnd) {
    if (rawStart) {
      const s = new Date(rawStart);
      if (Number.isNaN(s.getTime())) {
        throw new AppError('Invalid startDate query parameter.', 400);
      }
      matchDate.$gte = s;
      startDateIso = s.toISOString();
    }
    if (rawEnd) {
      const e = new Date(rawEnd);
      if (Number.isNaN(e.getTime())) {
        throw new AppError('Invalid endDate query parameter.', 400);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) {
        e.setUTCHours(23, 59, 59, 999);
      }
      matchDate.$lte = e;
      endDateIso = e.toISOString();
    }
    appliedRange = 'custom';
  } else if (RANGE_DAYS_MAP[rawRange]) {
    const days = RANGE_DAYS_MAP[rawRange];
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    matchDate.$gte = start;
    startDateIso = start.toISOString();
    appliedRange = rawRange;
  }

  return {
    matchDate: Object.keys(matchDate).length > 0 ? matchDate : null,
    range: appliedRange,
    startDate: startDateIso,
    endDate: endDateIso,
  };
}

/**
 * GET /api/dashboard/metrics
 * Computes live dashboard KPIs and chart data using MongoDB aggregation pipelines
 * strictly scoped to the authenticated user's real (non-demo) records.
 * Deduplicates per (walletAddress, blockchain) using the latest analysis for wallet-tier KPIs
 * so re-analyzing the same wallet does not inflate wallet or transaction counts.
 */
async function getDashboardMetrics(req, res, next) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return next(
        new AppError(
          'Database is currently unavailable. Live dashboard metrics cannot be loaded.',
          503
        )
      );
    }

    const userId = new mongoose.Types.ObjectId(req.user._id);
    const dateFilter = parseDateRangeFilter(req.query);

    const baseMatch = {
      userId,
      analysisSource: { $ne: 'demo' },
    };
    if (dateFilter.matchDate) {
      baseMatch.createdAt = dateFilter.matchDate;
    }

    const indicatorCountExpr = {
      $size: {
        $filter: {
          input: { $ifNull: ['$suspiciousIndicators', []] },
          as: 'ind',
          cond: {
            $and: [
              { $ne: ['$$ind.severity', 'low'] },
              { $ne: ['$$ind.id', 'ind-baseline-normal'] },
              { $ne: ['$$ind.id', 'ind-no-activity'] },
            ],
          },
        },
      },
    };

    const [aggResult, activeInvestigations, unreadNotifications] = await Promise.all([
      WalletAnalysis.aggregate([
        { $match: baseMatch },
        { $sort: { createdAt: -1 } },
        {
          $addFields: {
            flaggedIndicatorCount: indicatorCountExpr,
            dayKey: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' },
            },
          },
        },
        {
          $facet: {
            // Total analyses & completed ML analyses (all runs in window)
            analysisTotals: [
              {
                $group: {
                  _id: null,
                  totalAnalyses: { $sum: 1 },
                  completedMlAnalyses: {
                    $sum: { $cond: [{ $eq: ['$mlStatus', 'trained_model'] }, 1, 0] },
                  },
                },
              },
            ],
            // Deduplicate by (walletAddress, blockchain) keeping the latest run
            latestPerWallet: [
              {
                $group: {
                  _id: {
                    walletAddress: '$walletAddress',
                    blockchain: '$blockchain',
                  },
                  riskCategory: { $first: '$riskCategory' },
                  totalTransactions: { $first: { $ifNull: ['$totalTransactions', 0] } },
                  flaggedIndicatorCount: { $first: '$flaggedIndicatorCount' },
                },
              },
              {
                $group: {
                  _id: null,
                  totalWalletsAnalyzed: { $sum: 1 },
                  lowRiskWallets: {
                    $sum: { $cond: [{ $eq: ['$riskCategory', 'Low'] }, 1, 0] },
                  },
                  mediumRiskWallets: {
                    $sum: { $cond: [{ $eq: ['$riskCategory', 'Medium'] }, 1, 0] },
                  },
                  highOnlyRiskWallets: {
                    $sum: { $cond: [{ $eq: ['$riskCategory', 'High'] }, 1, 0] },
                  },
                  criticalRiskWallets: {
                    $sum: { $cond: [{ $eq: ['$riskCategory', 'Critical'] }, 1, 0] },
                  },
                  totalTransactions: { $sum: '$totalTransactions' },
                  suspiciousTransactions: { $sum: '$flaggedIndicatorCount' },
                },
              },
            ],
            // Time-series trends grouped by UTC day
            dailySeries: [
              {
                $group: {
                  _id: '$dayKey',
                  totalAnalyses: { $sum: 1 },
                  flaggedIndicators: { $sum: '$flaggedIndicatorCount' },
                  incomingTx: { $sum: { $ifNull: ['$incomingTransactions', 0] } },
                  outgoingTx: { $sum: { $ifNull: ['$outgoingTransactions', 0] } },
                  txCount: { $sum: { $ifNull: ['$totalTransactions', 0] } },
                  incomingEth: { $sum: { $ifNull: ['$incomingValue', 0] } },
                  outgoingEth: { $sum: { $ifNull: ['$outgoingValue', 0] } },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),
      InvestigationCase.countDocuments({
        userId,
        isDeleted: { $ne: true },
        status: { $in: ['Open', 'In Progress'] },
      }),
      Notification.countDocuments({
        userId,
        isRead: false,
      }),
    ]);

    const facet = aggResult?.[0] || {};
    const totalsDoc = facet.analysisTotals?.[0] || {};
    const walletDoc = facet.latestPerWallet?.[0] || {};
    const dailyDocs = Array.isArray(facet.dailySeries) ? facet.dailySeries : [];

    const totalAnalyses = totalsDoc.totalAnalyses || 0;
    const completedMlAnalyses = totalsDoc.completedMlAnalyses || 0;
    const totalWalletsAnalyzed = walletDoc.totalWalletsAnalyzed || 0;
    const lowRiskWallets = walletDoc.lowRiskWallets || 0;
    const mediumRiskWallets = walletDoc.mediumRiskWallets || 0;
    const highOnlyRiskWallets = walletDoc.highOnlyRiskWallets || 0;
    const criticalRiskWallets = walletDoc.criticalRiskWallets || 0;
    const highRiskWallets = highOnlyRiskWallets + criticalRiskWallets;
    const totalTransactions = walletDoc.totalTransactions || 0;
    const suspiciousTransactions = walletDoc.suspiciousTransactions || 0;

    return res.status(200).json({
      success: true,
      totalWalletsAnalyzed,
      lowRiskWallets,
      mediumRiskWallets,
      highRiskWallets,
      highOnlyRiskWallets,
      criticalRiskWallets,
      totalTransactions,
      suspiciousTransactions,
      totalAnalyses,
      completedMlAnalyses,
      activeInvestigations,
      unreadNotifications,
      riskDistribution: [
        { name: 'Low', value: lowRiskWallets, color: RISK_COLORS.Low },
        { name: 'Medium', value: mediumRiskWallets, color: RISK_COLORS.Medium },
        { name: 'High', value: highOnlyRiskWallets, color: RISK_COLORS.High },
        { name: 'Critical', value: criticalRiskWallets, color: RISK_COLORS.Critical },
      ],
      activityTrend: dailyDocs.map((d) => ({
        date: d._id,
        totalAnalyses: d.totalAnalyses,
        flaggedIndicators: d.flaggedIndicators,
      })),
      volumeByDay: dailyDocs.map((d) => ({
        day: d._id,
        volumeEth: Number(((d.incomingEth || 0) + (d.outgoingEth || 0)).toFixed(4)),
        txCount: d.txCount || 0,
      })),
      incomingVsOutgoing: dailyDocs.map((d) => ({
        date: d._id,
        incomingTx: d.incomingTx || 0,
        outgoingTx: d.outgoingTx || 0,
        incomingEth: Number((d.incomingEth || 0).toFixed(4)),
        outgoingEth: Number((d.outgoingEth || 0).toFixed(4)),
      })),
      dateFilter: {
        range: dateFilter.range,
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
      },
      dataSource: 'backend',
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/dashboard/preferences
 * Returns the authenticated user's persisted dashboard layout merged with defaults.
 */
async function getDashboardPreferences(req, res, next) {
  try {
    const user = await User.findById(req.user._id).select('dashboardPreferences').lean();
    if (!user) {
      return next(new AppError('Authenticated user not found.', 404));
    }

    const savedLayout = user.dashboardPreferences?.layout;
    const isCustom = Array.isArray(savedLayout) && savedLayout.length > 0;
    const layout = mergeWithDefaults(savedLayout);
    const updatedAt = user.dashboardPreferences?.updatedAt
      ? new Date(user.dashboardPreferences.updatedAt).toISOString()
      : null;

    return res.status(200).json({
      success: true,
      layout,
      isDefault: !isCustom,
      updatedAt,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/dashboard/preferences
 * Validates and persists the authenticated user's customized dashboard layout.
 */
async function updateDashboardPreferences(req, res, next) {
  try {
    const validation = validateSubmittedLayout(req.body?.layout);
    if (!validation.valid) {
      return next(new AppError(validation.error, 400));
    }

    const updatedAt = new Date();
    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          dashboardPreferences: {
            layout: validation.layout,
            updatedAt,
          },
        },
      },
      { new: true, runValidators: true }
    ).select('dashboardPreferences');

    if (!user) {
      return next(new AppError('Authenticated user not found.', 404));
    }

    return res.status(200).json({
      success: true,
      message: 'Dashboard preferences saved.',
      layout: user.dashboardPreferences.layout.map((item) => ({
        widgetId: item.widgetId,
        visible: item.visible,
        order: item.order,
        size: item.size,
      })),
      isDefault: false,
      updatedAt: updatedAt.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/dashboard/preferences/reset
 * Resets the authenticated user's dashboard layout back to default settings.
 */
async function resetDashboardPreferences(req, res, next) {
  try {
    const defaultLayout = getDefaultLayout();
    const updatedAt = new Date();

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          dashboardPreferences: {
            layout: defaultLayout,
            updatedAt,
          },
        },
      },
      { new: true, runValidators: true }
    ).select('dashboardPreferences');

    if (!user) {
      return next(new AppError('Authenticated user not found.', 404));
    }

    return res.status(200).json({
      success: true,
      message: 'Dashboard layout reset to default.',
      layout: defaultLayout,
      isDefault: true,
      updatedAt: updatedAt.toISOString(),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardMetrics,
  getDashboardPreferences,
  updateDashboardPreferences,
  resetDashboardPreferences,
};
