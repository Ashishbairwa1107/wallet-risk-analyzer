const WalletAnalysis = require('../models/WalletAnalysis');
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

/**
 * GET /api/dashboard/metrics
 * Computes live dashboard KPIs and chart data from the authenticated user's MongoDB records.
 */
async function getDashboardMetrics(req, res, next) {
  try {
    const analyses = await WalletAnalysis.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const uniqueWallets = new Set();
    let highRiskWallets = 0;
    let suspiciousTransactions = 0;

    const categoryCounts = {
      Low: 0,
      Medium: 0,
      High: 0,
      Critical: 0,
    };

    const byDate = new Map();

    for (const item of analyses) {
      uniqueWallets.add(item.walletAddress);
      if (item.riskCategory === 'High' || item.riskCategory === 'Critical') {
        highRiskWallets += 1;
      }

      const indicatorCount = Array.isArray(item.suspiciousIndicators)
        ? item.suspiciousIndicators.filter((i) => i.severity !== 'low').length
        : 0;
      suspiciousTransactions += indicatorCount;

      if (Object.prototype.hasOwnProperty.call(categoryCounts, item.riskCategory)) {
        categoryCounts[item.riskCategory] += 1;
      }

      const dayKey = new Date(item.createdAt).toISOString().slice(0, 10);
      const dayEntry = byDate.get(dayKey) || {
        date: dayKey,
        totalAnalyses: 0,
        flaggedIndicators: 0,
        volumeEth: 0,
        txCount: 0,
        incomingTx: 0,
        outgoingTx: 0,
        incomingEth: 0,
        outgoingEth: 0,
      };
      dayEntry.totalAnalyses += 1;
      dayEntry.flaggedIndicators += indicatorCount;
      dayEntry.volumeEth = Number(
        (dayEntry.volumeEth + (item.incomingValue || 0) + (item.outgoingValue || 0)).toFixed(4)
      );
      dayEntry.txCount += item.totalTransactions || 0;
      dayEntry.incomingTx += item.incomingTransactions || 0;
      dayEntry.outgoingTx += item.outgoingTransactions || 0;
      dayEntry.incomingEth = Number((dayEntry.incomingEth + (item.incomingValue || 0)).toFixed(4));
      dayEntry.outgoingEth = Number((dayEntry.outgoingEth + (item.outgoingValue || 0)).toFixed(4));
      byDate.set(dayKey, dayEntry);
    }

    const sortedDays = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));

    return res.status(200).json({
      success: true,
      totalWalletsAnalyzed: uniqueWallets.size,
      highRiskWallets,
      suspiciousTransactions,
      totalAnalyses: analyses.length,
      riskDistribution: Object.entries(categoryCounts).map(([name, value]) => ({
        name,
        value,
        color: RISK_COLORS[name],
      })),
      activityTrend: sortedDays.map((d) => ({
        date: d.date,
        totalAnalyses: d.totalAnalyses,
        flaggedIndicators: d.flaggedIndicators,
      })),
      volumeByDay: sortedDays.map((d) => ({
        day: d.date,
        volumeEth: d.volumeEth,
        txCount: d.txCount,
      })),
      incomingVsOutgoing: sortedDays.map((d) => ({
        date: d.date,
        incomingTx: d.incomingTx,
        outgoingTx: d.outgoingTx,
        incomingEth: d.incomingEth,
        outgoingEth: d.outgoingEth,
      })),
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
