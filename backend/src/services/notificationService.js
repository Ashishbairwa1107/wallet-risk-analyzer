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

/**
 * Trigger notifications after a Smart Contract Risk Analysis is persisted.
 * Avoids duplicate notifications on identical retries and emits `contract_findings_changed`
 * only when findings or risk score genuinely differ from the prior analysis.
 */
async function handleContractAnalysisNotifications({
  userId,
  contractAnalysis,
  previousAnalysis = null,
}) {
  if (!userId || !contractAnalysis || !contractAnalysis._id) {
    return { analysisCompleted: null, highRisk: null, findingsChanged: null };
  }

  const prefs = await getUserNotificationPreferences(userId);
  const idStr = contractAnalysis._id.toString();
  const addr = contractAnalysis.normalizedAddress || contractAnalysis.contractAddress;
  const shortAddr = shortenAddress(addr);
  const contractLabel = contractAnalysis.contractMetadata?.contractName
    ? `${contractAnalysis.contractMetadata.contractName} (${shortAddr})`
    : shortAddr;

  let analysisCompleted = null;
  if (prefs.analysisCompleted) {
    analysisCompleted = await createNotificationSafe({
      userId,
      type: 'contract_analysis_completed',
      title: 'Smart Contract Analysis Completed',
      message: `Security screening of contract ${contractLabel} completed. Risk Score: ${contractAnalysis.riskScore}/100 – ${contractAnalysis.riskCategory}.`,
      contractAddress: addr,
      blockchain: contractAnalysis.blockchain,
      contractAnalysisId: contractAnalysis._id,
      dedupKey: `${userId.toString()}:contract_analysis_completed:${idStr}`,
      metadata: {
        contractAddress: addr,
        blockchain: contractAnalysis.blockchain,
        riskScore: contractAnalysis.riskScore,
        riskCategory: contractAnalysis.riskCategory,
        verificationStatus: contractAnalysis.verificationStatus,
        contractAnalysisId: idStr,
        link: `/contracts/${idStr}`,
      },
    });
  }

  let highRisk = null;
  const isHighOrCritical =
    contractAnalysis.riskCategory === 'High Risk' ||
    contractAnalysis.riskCategory === 'Critical Risk' ||
    contractAnalysis.riskLevel === 'HIGH' ||
    contractAnalysis.riskLevel === 'CRITICAL';

  if (prefs.highRisk && isHighOrCritical) {
    highRisk = await createNotificationSafe({
      userId,
      type: 'contract_high_risk',
      title: 'High or Critical Contract Risk Detected',
      message: `${contractAnalysis.riskCategory} (${contractAnalysis.riskScore}/100) detected for smart contract ${contractLabel}.`,
      contractAddress: addr,
      blockchain: contractAnalysis.blockchain,
      contractAnalysisId: contractAnalysis._id,
      dedupKey: `${userId.toString()}:contract_high_risk:${idStr}`,
      metadata: {
        contractAddress: addr,
        blockchain: contractAnalysis.blockchain,
        riskScore: contractAnalysis.riskScore,
        riskCategory: contractAnalysis.riskCategory,
        contractAnalysisId: idStr,
        link: `/contracts/${idStr}`,
      },
    });
  }

  let findingsChanged = null;
  if (previousAnalysis && prefs.analysisCompleted) {
    const prevIds = new Set(
      (previousAnalysis.vulnerabilityFindings || []).map((f) => f.id || f.vulnerabilityName)
    );
    const currIds = new Set(
      (contractAnalysis.vulnerabilityFindings || []).map((f) => f.id || f.vulnerabilityName)
    );
    const idsDiffer =
      prevIds.size !== currIds.size || [...currIds].some((fid) => !prevIds.has(fid));
    const scoreChanged = previousAnalysis.riskScore !== contractAnalysis.riskScore;

    if (idsDiffer || scoreChanged) {
      findingsChanged = await createNotificationSafe({
        userId,
        type: 'contract_findings_changed',
        title: 'Contract Analysis Findings Changed',
        message: `New analysis for ${contractLabel} differs from prior scan (Score: ${previousAnalysis.riskScore} → ${contractAnalysis.riskScore}, Findings: ${prevIds.size} → ${currIds.size}).`,
        contractAddress: addr,
        blockchain: contractAnalysis.blockchain,
        contractAnalysisId: contractAnalysis._id,
        dedupKey: `${userId.toString()}:contract_findings_changed:${idStr}`,
        metadata: {
          contractAddress: addr,
          blockchain: contractAnalysis.blockchain,
          previousScore: previousAnalysis.riskScore,
          riskScore: contractAnalysis.riskScore,
          previousFindingCount: prevIds.size,
          findingCount: currIds.size,
          contractAnalysisId: idStr,
          link: `/contracts/${idStr}`,
        },
      });
    }
  }

  return { analysisCompleted, highRisk, findingsChanged };
}

/**
 * Create an `xai_explanation_generated` notification once per (user, analysis, modelVersion).
 */
async function notifyXaiExplanationGenerated({ userId, explanation }) {
  if (!userId || !explanation || !explanation.walletAnalysisId) {
    return null;
  }

  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.analysisCompleted) {
    return null;
  }

  const analysisIdStr = explanation.walletAnalysisId.toString();
  const shortAddr = shortenAddress(explanation.walletAddress);
  const modelVer = explanation.modelVersion || 'unknown';

  return createNotificationSafe({
    userId,
    type: 'xai_explanation_generated',
    title: 'XAI Risk Explanation Generated',
    message: `Explainable AI breakdown generated for wallet ${shortAddr} (${explanation.riskCategory} Risk, ${explanation.riskScore}/100) using ${explanation.explanationMethod}.`,
    walletAddress: explanation.walletAddress,
    blockchain: explanation.blockchain,
    analysisId: explanation.walletAnalysisId,
    dedupKey: `${userId.toString()}:xai_explanation:${analysisIdStr}:${modelVer}`,
    metadata: {
      walletAddress: explanation.walletAddress,
      blockchain: explanation.blockchain,
      riskScore: explanation.riskScore,
      riskCategory: explanation.riskCategory,
      modelVersion: modelVer,
      explanationMethod: explanation.explanationMethod,
      analysisId: analysisIdStr,
      link: `/xai/${analysisIdStr}`,
    },
  });
}

/**
 * Create a `relationship_alert` notification only when actual configured alert conditions are met
 * (connected High/Critical risk wallet observed or High-severity interaction pattern detected).
 * Deduplicated per user and relationship analysis ID.
 */
async function notifyRelationshipAlerts({ userId, analysis }) {
  if (!userId || !analysis || !analysis._id) {
    return null;
  }

  const metrics = analysis.overviewMetrics || {};
  const highRiskConnected = Number(metrics.highRiskConnectedWallets || 0);
  const highPatterns = Array.isArray(analysis.detectedPatterns)
    ? analysis.detectedPatterns.filter((p) => p && p.severity === 'High')
    : [];

  if (highRiskConnected === 0 && highPatterns.length === 0) {
    return null;
  }

  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.highRisk) {
    return null;
  }

  const idStr = analysis._id.toString();
  const rootAddr = analysis.rootWalletAddress;
  const shortAddr = shortenAddress(rootAddr);
  const parts = [];
  if (highRiskConnected > 0) {
    parts.push(`${highRiskConnected} high/critical-risk connected wallet(s)`);
  }
  if (highPatterns.length > 0) {
    parts.push(`${highPatterns.length} high-severity interaction pattern(s)`);
  }

  return createNotificationSafe({
    userId,
    type: 'relationship_alert',
    title: 'Suspicious Wallet Relationship Alert',
    message: `Relationship scan for ${shortAddr} detected ${parts.join(' and ')}. Review evidence before drawing conclusions.`,
    walletAddress: rootAddr,
    blockchain: analysis.blockchain,
    relationshipAnalysisId: analysis._id,
    dedupKey: `${userId.toString()}:relationship_alert:${idStr}`,
    metadata: {
      walletAddress: rootAddr,
      blockchain: analysis.blockchain,
      highRiskConnectedWallets: highRiskConnected,
      highSeverityPatterns: highPatterns.length,
      relationshipAnalysisId: idStr,
      link: `/suspicious-wallets/${idStr}`,
    },
  });
}

async function notifyCenterReportGenerated({
  userId,
  reportDoc,
  reportTitle,
  reportType,
  walletAddress = null,
  blockchain = null,
  caseId = null,
}) {
  if (!userId || !reportDoc || !reportDoc._id) return null;
  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.reportGenerated) return null;

  const idStr = reportDoc.reportId || reportDoc._id.toString();
  const typeLabel = String(reportType || 'investigation').replace(/_/g, ' ');
  return createNotificationSafe({
    userId,
    type: 'report_generated',
    title: 'Report Generated Successfully',
    message: `Your ${typeLabel} report "${reportTitle || idStr}" is ready.`,
    walletAddress: walletAddress ? String(walletAddress).toLowerCase() : undefined,
    blockchain: blockchain || undefined,
    caseId: caseId || undefined,
    reportId: reportDoc._id,
    dedupKey: `${userId.toString()}:report_generated:${idStr}`,
    metadata: {
      reportId: idStr,
      reportObjectId: reportDoc._id.toString(),
      reportType: reportType || 'investigation',
      reportTitle: reportTitle || idStr,
      caseId: caseId || undefined,
      walletAddress: walletAddress ? String(walletAddress).toLowerCase() : undefined,
      blockchain: blockchain || undefined,
      generatedAt: new Date().toISOString(),
      link: caseId ? `/investigations/${encodeURIComponent(caseId)}` : '/report-center',
    },
  });
}

async function notifyContractReportGenerated({ userId, contractAnalysis }) {
  if (!userId || !contractAnalysis || !contractAnalysis._id) return null;
  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.reportGenerated) return null;

  const idStr = contractAnalysis._id.toString();
  const addr = contractAnalysis.normalizedAddress || contractAnalysis.contractAddress;
  const shortAddr = shortenAddress(addr);
  return createNotificationSafe({
    userId,
    type: 'contract_report_generated',
    title: 'Smart Contract Report Generated',
    message: `Your PDF security report for contract ${shortAddr} is ready.`,
    contractAddress: addr,
    contractAnalysisId: contractAnalysis._id,
    blockchain: contractAnalysis.blockchain,
    dedupKey: `${userId.toString()}:contract_report_generated:${idStr}:${Date.now().toString().slice(0, -4)}`,
    metadata: {
      contractAddress: addr,
      contractAnalysisId: idStr,
      blockchain: contractAnalysis.blockchain,
      generatedAt: new Date().toISOString(),
      link: `/contracts/${idStr}`,
    },
  });
}

async function notifyInvestigationUpdated({
  userId,
  caseDoc,
  actionTitle = 'Investigation Case Updated',
  actionMessage = '',
  eventKey = '',
}) {
  if (!userId || !caseDoc || !caseDoc._id) return null;
  const prefs = await getUserNotificationPreferences(userId);
  if (!prefs.analysisCompleted) return null;

  const caseCode = caseDoc.caseId || caseDoc._id.toString();
  const dedupSuffix = eventKey || `${caseDoc.updatedAt ? new Date(caseDoc.updatedAt).getTime() : Date.now()}`;
  return createNotificationSafe({
    userId,
    type: 'investigation_updated',
    title: actionTitle,
    message: actionMessage || `Investigation case ${caseCode} ("${caseDoc.title}") was updated.`,
    caseId: caseCode,
    investigationCaseId: caseDoc._id,
    dedupKey: `${userId.toString()}:investigation_updated:${caseCode}:${dedupSuffix}`,
    metadata: {
      caseId: caseCode,
      investigationCaseId: caseDoc._id.toString(),
      title: caseDoc.title,
      status: caseDoc.status,
      link: `/investigations/${encodeURIComponent(caseCode)}`,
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
  notifyCenterReportGenerated,
  notifyContractReportGenerated,
  notifyInvestigationUpdated,
  handleContractAnalysisNotifications,
  notifyXaiExplanationGenerated,
  notifyRelationshipAlerts,
};
