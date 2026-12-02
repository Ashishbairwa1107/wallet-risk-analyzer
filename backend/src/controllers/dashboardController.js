const WalletAnalysis = require('../models/WalletAnalysis');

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
      };
      dayEntry.totalAnalyses += 1;
      dayEntry.flaggedIndicators += indicatorCount;
      dayEntry.volumeEth = Number(
        (dayEntry.volumeEth + (item.incomingValue || 0) + (item.outgoingValue || 0)).toFixed(4)
      );
      dayEntry.txCount += item.totalTransactions || 0;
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
      dataSource: 'backend',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardMetrics,
};
