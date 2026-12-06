const Notification = require('../models/Notification');
const User = require('../models/User');

function shortenAddress(address = '') {
  if (!address || address.length <= 13) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function normalizePreferences(rawPrefs = {}) {
  return {
    analysisCompleted: rawPrefs.analysisCompleted !== false,
    highRisk: rawPrefs.highRisk !== false,
    reportGenerated: rawPrefs.reportGenerated !== false,
  };
}

async function getUserNotificationPreferences(userId) {
  if (!userId) {
    return normalizePreferences();
  }
  const user = await User.findById(userId).select('notificationPreferences').lean();
  return normalizePreferences(user?.notificationPreferences || {});
}

async function createNotificationSafe(payload) {
  if (payload.dedupKey) {
    const existing = await Notification.findOne({ dedupKey: payload.dedupKey }).lean();
    if (existing) {
      return null;
    }
  }

  try {
    return await Notification.create(payload);
  } catch (err) {
    if (err && err.code === 11000) {
      return null;
    }
    throw err;
  }
}

/**
 * Create an `analysis_completed` notification for a persisted wallet analysis.
 */
async function notifyAnalysisCompleted({ userId, analysis, preferences = null }) {
  if (!userId || !analysis || !analysis._id) {
    return null;
  }

  const prefs = preferences || (await getUserNotificationPreferences(userId));
  if (!prefs.analysisCompleted) {
    return null;
  }

  const analysisIdStr = analysis._id.toString();
  const shortAddr = shortenAddress(analysis.walletAddress);
  const riskCategory = analysis.riskCategory || 'Low';

  return createNotificationSafe({
    userId,
    type: 'analysis_completed',
    title: 'Wallet Analysis Completed',
    message: `Analysis of wallet ${shortAddr} has been completed. Risk Score: ${analysis.riskScore}/100 – ${riskCategory} Risk.`,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.blockchain,
    analysisId: analysis._id,
    dedupKey: `${userId.toString()}:analysis_completed:${analysisIdStr}`,
    metadata: {
      walletAddress: analysis.walletAddress,
      blockchain: analysis.blockchain,
      riskScore: analysis.riskScore,
      riskCategory,
      riskLevel: analysis.riskLevel,
      totalTransactions: analysis.totalTransactions,
      link: `/results/${analysisIdStr}`,
    },
  });
}

/**
 * Create a `high_risk` notification when the actual risk assessment is High or Critical
 * (or contains critical-severity behavioral indicators).
 */
async function notifyHighRiskDetected({ userId, analysis, preferences = null }) {
  if (!userId || !analysis || !analysis._id) {
    return null;
  }

  const actualIndicators = Array.isArray(analysis.suspiciousIndicators)
    ? analysis.suspiciousIndicators.filter(
        (ind) => ind && ind.id !== 'ind-baseline-normal' && ind.id !== 'ind-no-activity'
      )
    : [];

  const hasCriticalIndicator = actualIndicators.some((ind) => ind.severity === 'critical');
  const isHighOrCritical =
    analysis.riskCategory === 'High' ||
    analysis.riskCategory === 'Critical' ||
    analysis.riskLevel === 'HIGH' ||
    analysis.riskLevel === 'CRITICAL' ||
    hasCriticalIndicator;

  if (!isHighOrCritical) {
    return null;
  }

  const prefs = preferences || (await getUserNotificationPreferences(userId));
  if (!prefs.highRisk) {
    return null;
  }

  const analysisIdStr = analysis._id.toString();
  const shortAddr = shortenAddress(analysis.walletAddress);
  const indicatorTitles = actualIndicators.map((ind) => ind.title).filter(Boolean);

  let message;
  if (actualIndicators.length > 1) {
    message = `Multiple suspicious transaction patterns were identified in wallet ${shortAddr} (${analysis.riskCategory} Risk, Score: ${analysis.riskScore}/100).`;
  } else if (actualIndicators.length === 1) {
    message = `${actualIndicators[0].title} detected in wallet ${shortAddr} (${analysis.riskCategory} Risk, Score: ${analysis.riskScore}/100).`;
  } else {
    message = `${analysis.riskCategory}-risk activity profile detected in wallet ${shortAddr} (Risk Score: ${analysis.riskScore}/100).`;
  }

  return createNotificationSafe({
    userId,
    type: 'high_risk',
    title: 'High-Risk Indicators Detected',
    message,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.blockchain,
    analysisId: analysis._id,
    dedupKey: `${userId.toString()}:high_risk:${analysisIdStr}`,
    metadata: {
      walletAddress: analysis.walletAddress,
      blockchain: analysis.blockchain,
      riskScore: analysis.riskScore,
      riskCategory: analysis.riskCategory,
      riskLevel: analysis.riskLevel,
      indicators: actualIndicators.map((ind) => ({
        id: ind.id,
        title: ind.title,
        severity: ind.severity,
        evidence: ind.evidence,
      })),
      indicatorTitles,
      link: `/results/${analysisIdStr}`,
    },
  });
}

/**
 * Trigger analysis-related notifications after a wallet analysis is saved to MongoDB.
 */
async function handleAnalysisNotifications({ userId, analysis }) {
  if (!userId || !analysis || !analysis._id) {
    return { analysisCompleted: null, highRisk: null };
  }

  const prefs = await getUserNotificationPreferences(userId);
  const analysisCompleted = await notifyAnalysisCompleted({
    userId,
    analysis,
    preferences: prefs,
  });
  const highRisk = await notifyHighRiskDetected({
    userId,
    analysis,
    preferences: prefs,
  });

  return { analysisCompleted, highRisk };
}

/**
 * Create a `report_generated` notification after a PDF report is confirmed generated and saved.
 */
async function notifyReportGenerated({ userId, analysis, report }) {
  if (!userId || !analysis || !analysis._id || !report || !report._id) {
    return null;
  }

  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.reportGenerated) {
    return null;
  }

  const analysisIdStr = analysis._id.toString();
  const reportIdStr = report._id.toString();
  const shortAddr = shortenAddress(analysis.walletAddress);
  const reportType = (report.reportType || 'pdf').toUpperCase();
  const generatedAt = new Date().toISOString();

  return createNotificationSafe({
    userId,
    type: 'report_generated',
    title: 'Report Generated Successfully',
    message: `Your ${reportType} analysis report for wallet ${shortAddr} is ready.`,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.blockchain,
    analysisId: analysis._id,
    reportId: report._id,
    dedupKey: `${userId.toString()}:report_generated:${reportIdStr}`,
    metadata: {
      walletAddress: analysis.walletAddress,
      blockchain: analysis.blockchain,
      reportType: report.reportType || 'pdf',
      reportName: report.reportName,
      generatedAt,
      analysisId: analysisIdStr,
      reportId: reportIdStr,
      link: `/results/${analysisIdStr}`,
      downloadUrl: `/api/wallet/report/${analysisIdStr}`,
    },
  });
}

module.exports = {
  normalizePreferences,
  getUserNotificationPreferences,
  notifyAnalysisCompleted,
  notifyHighRiskDetected,
  handleAnalysisNotifications,
  notifyReportGenerated,
};
