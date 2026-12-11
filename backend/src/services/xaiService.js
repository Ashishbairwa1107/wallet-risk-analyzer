const WalletAnalysis = require('../models/WalletAnalysis');
const XAIExplanation = require('../models/XAIExplanation');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId, isValidWalletAddress, SUPPORTED_CHAINS } = require('../utils/validators');
const { analyzeAndPersistWallet } = require('./walletAnalysisService');
const { explainWalletWithMl, getGlobalMlImportance } = require('./mlService');
const { notifyXaiExplanationGenerated } = require('./notificationService');
const env = require('../config/environment');

const FEATURE_DISPLAY_NAMES = {
  total_transactions: 'Total Transactions',
  incoming_transactions: 'Incoming Transactions',
  outgoing_transactions: 'Outgoing Transactions',
  incoming_value: 'Incoming Volume',
  outgoing_value: 'Outgoing Volume',
  average_transaction_value: 'Average Transaction Value',
  max_transaction_value: 'Maximum Transaction Value',
  unique_counterparties: 'Unique Counterparties',
  failed_transactions: 'Failed Transactions',
  tx_per_day: 'Transaction Frequency (tx/day)',
  pass_through_ratio: 'Pass-Through Value Ratio',
  rapid_turnaround_count: 'Rapid Turnaround Transfers (<1h)',
  top_counterparty_share: 'Top Counterparty Concentration Share',
  in_out_tx_ratio: 'Outgoing/Incoming Tx Ratio',
  counterparty_diversity_ratio: 'Counterparty Diversity Ratio',
  failed_ratio: 'Failed Transaction Ratio',
  value_spike_ratio: 'Transfer Value Spike Ratio (Max/Avg)',
  graph_node_count: 'Interaction Graph Node Count',
  graph_edge_count: 'Interaction Graph Edge Count',
  graph_density: 'Interaction Graph Density',
  graph_avg_degree: 'Interaction Graph Avg Degree',
};

const XAI_LIMITATION_NOTICE =
  'Feature contributions explain how the model arrived at its prediction. They do not prove that a wallet is fraudulent or establish real-world intent.';

function formatDisplayName(name) {
  return FEATURE_DISPLAY_NAMES[name] || name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Extract canonical numeric feature summary from a persisted WalletAnalysis document
 * without re-fetching blockchain transactions.
 */
function extractSavedFeatureValues(analysis) {
  const fs = analysis.featureSummary || {};
  const totalTx = Number(fs.totalTransactions ?? analysis.totalTransactions ?? 0);
  const inTx = Number(fs.incomingTransactions ?? analysis.incomingTransactions ?? 0);
  const outTx = Number(fs.outgoingTransactions ?? analysis.outgoingTransactions ?? 0);
  const inVal = Number(fs.incomingValue ?? analysis.incomingValue ?? 0);
  const outVal = Number(fs.outgoingValue ?? analysis.outgoingValue ?? 0);
  const avgVal = Number(fs.averageTransactionValue ?? analysis.averageTransactionValue ?? 0);
  const maxVal = Number(fs.maxTransactionValue ?? 0);
  const uniqueCp = Number(fs.uniqueCounterparties ?? analysis.uniqueCounterparties ?? 0);
  const failedTx = Number(fs.failedTransactions ?? 0);
  const txPerDay = Number(fs.txPerDay ?? 0);
  const passThrough = Number(fs.passThroughRatio ?? (inVal > 0 ? Number((outVal / inVal).toFixed(3)) : 0));
  const rapidCount = Number(fs.rapidTurnaroundCount ?? 0);
  const topCpShare = Number(fs.topCounterpartyShare ?? 0);
  const failedRatio = Number(fs.failedRatio ?? (totalTx > 0 ? Number((failedTx / totalTx).toFixed(4)) : 0));
  const valueSpikeRatio =
    avgVal > 0 ? Number((maxVal / avgVal).toFixed(4)) : 0;
  const inOutTxRatio = Number((outTx / Math.max(inTx, 1)).toFixed(4));
  const cpDiversityRatio = totalTx > 0 ? Number((uniqueCp / totalTx).toFixed(4)) : 0;

  const nodes = Array.isArray(analysis.networkGraph?.nodes) ? analysis.networkGraph.nodes.length : 0;
  const edges = Array.isArray(analysis.networkGraph?.edges) ? analysis.networkGraph.edges.length : 0;
  const density = nodes > 1 ? Number((edges / (nodes * (nodes - 1))).toFixed(4)) : 0;
  const avgDeg = nodes > 0 ? Number(((2 * edges) / nodes).toFixed(4)) : 0;

  return {
    total_transactions: totalTx,
    incoming_transactions: inTx,
    outgoing_transactions: outTx,
    incoming_value: inVal,
    outgoing_value: outVal,
    average_transaction_value: avgVal,
    max_transaction_value: maxVal,
    unique_counterparties: uniqueCp,
    failed_transactions: failedTx,
    tx_per_day: txPerDay,
    pass_through_ratio: passThrough,
    rapid_turnaround_count: rapidCount,
    top_counterparty_share: topCpShare,
    in_out_tx_ratio: inOutTxRatio,
    counterparty_diversity_ratio: cpDiversityRatio,
    failed_ratio: failedRatio,
    value_spike_ratio: valueSpikeRatio,
    graph_node_count: nodes,
    graph_edge_count: edges,
    graph_density: density,
    graph_avg_degree: avgDeg,
  };
}

/**
 * Deterministic attribution for the rule-based baseline (riskCalculator.js) when no trained ML model
 * is available. Computes exact point contributions matching riskCalculator.js rules without
 * fabricating SHAP values.
 */
function computeRuleBasedAttribution(analysis, reasonNote) {
  const features = extractSavedFeatureValues(analysis);
  const totalTx = features.total_transactions;

  if (totalTx === 0) {
    return {
      modelName: 'rule-based-behavioral-baseline',
      modelVersion: analysis.modelVersion || 'rule-based-baseline-v1',
      modelArchitecture: 'Deterministic Rule Engine (5-Dimension Behavioral Scoring)',
      featureSchemaVersion: 'wallet-features-v1',
      explanationMethod: 'Rule-Based Score Attribution (ML Model Unavailable)',
      explainerType: 'RuleAttribution',
      explanationStatus: 'rule_based_fallback',
      mlModelAvailable: false,
      isRuleBasedFallback: true,
      predictedClass: analysis.riskCategory,
      explainedClass: `${analysis.riskCategory} Risk`,
      classLabels: ['Low', 'Medium', 'High', 'Critical'],
      classProbabilities: {},
      baseValue: 5,
      modelOutput: analysis.riskScore,
      reconstructedOutput: 5,
      outputSpace: 'rule_score_0_100',
      additivityVerified: true,
      additivityError: 0,
      featureContributions: [
        {
          rank: 1,
          featureName: 'total_transactions',
          displayName: formatDisplayName('total_transactions'),
          featureValue: 0,
          contributionValue: 0,
          absContribution: 0,
          direction: 'neutral',
          relativeImportance: 1,
          explanation: 'No on-chain transactions were observed in the queried window (baseline score 5/100).',
        },
      ],
      topRiskFactors: [],
      riskReducingFactors: [],
      explanationCoverage: {
        expectedFeatures: 21,
        providedFeatures: 21,
        missingFeatures: [],
        coverageRatio: 1,
        transformedFeatureCount: 1,
      },
      limitations: [
        XAI_LIMITATION_NOTICE,
        reasonNote || 'No trained Scikit-learn ML model (.joblib) is currently loaded; showing deterministic rule-based attribution instead of SHAP.',
      ],
    };
  }

  // Exact rule evaluations from riskCalculator.js (neutral floor = 4 + 3 + 3 + 4 + 0 = 14)
  const baseValue = 14;
  const rawItems = [];

  // 1. Frequency (tx_per_day): floor = 4
  let freqPts = 4;
  let freqReason = `Observed transfer cadence (${features.tx_per_day} tx/day) stayed within the standard baseline threshold (< 4 tx/day).`;
  if (features.tx_per_day >= 15) {
    freqPts = 24;
    freqReason = `Transaction frequency (${features.tx_per_day} tx/day) exceeded the high-attention rule threshold (>= 15 tx/day), adding +20 pts above baseline.`;
  } else if (features.tx_per_day >= 4) {
    freqPts = 12;
    freqReason = `Transaction frequency (${features.tx_per_day} tx/day) exceeded the elevated rule threshold (>= 4 tx/day), adding +8 pts above baseline.`;
  }
  rawItems.push({
    featureName: 'tx_per_day',
    featureValue: features.tx_per_day,
    contributionValue: freqPts - 4,
    explanation: freqReason,
  });

  // 2. Rapid pass-through & flow symmetry: floor = 3
  const rapidShare = features.rapid_turnaround_count / Math.max(totalTx, 1);
  let flowPts = 3;
  let flowReason = `Rapid turnaround count (${features.rapid_turnaround_count}) and pass-through ratio (${features.pass_through_ratio}) remained within typical flow bounds.`;
  if (
    features.rapid_turnaround_count >= 3 &&
    rapidShare >= 0.2 &&
    features.pass_through_ratio >= 0.75 &&
    features.pass_through_ratio <= 1.25
  ) {
    flowPts = 26;
    flowReason = `Rapid turnaround transfers (${features.rapid_turnaround_count} within 1h) paired with near-parity pass-through ratio (${features.pass_through_ratio}) triggered the rapid pass-through rule (+23 pts above baseline).`;
  } else if (
    features.rapid_turnaround_count >= 2 ||
    (features.pass_through_ratio >= 0.85 && features.outgoing_transactions >= 3)
  ) {
    flowPts = 13;
    flowReason = `Elevated flow forwarding indicator (${features.rapid_turnaround_count} rapid turnarounds, pass-through ratio ${features.pass_through_ratio}) added +10 pts above baseline.`;
  }
  rawItems.push({
    featureName: 'rapid_turnaround_count',
    featureValue: features.rapid_turnaround_count,
    contributionValue: flowPts - 3,
    explanation: flowReason,
  });

  // 3. Value spike ratio: floor = 3
  let valPts = 3;
  let valReason = `Transfer value spike ratio (${features.value_spike_ratio}x mean) remained below the 4x outlier threshold.`;
  if (features.value_spike_ratio >= 8 && features.max_transaction_value >= 1) {
    valPts = 18;
    valReason = `Maximum transfer (${features.max_transaction_value} ETH) is ${features.value_spike_ratio}x the wallet mean, triggering the large value outlier rule (+15 pts above baseline).`;
  } else if (features.value_spike_ratio >= 4) {
    valPts = 9;
    valReason = `Transfer value spike ratio (${features.value_spike_ratio}x mean) exceeded the 4x threshold (+6 pts above baseline).`;
  }
  rawItems.push({
    featureName: 'value_spike_ratio',
    featureValue: features.value_spike_ratio,
    contributionValue: valPts - 3,
    explanation: valReason,
  });

  // 4. Counterparty concentration / breadth: floor = 4
  let cpPts = 4;
  let cpFeature = 'top_counterparty_share';
  let cpVal = features.top_counterparty_share;
  let cpReason = `Counterparty concentration (${(features.top_counterparty_share * 100).toFixed(1)}% top share across ${features.unique_counterparties} counterparties) remained within baseline range.`;
  if (totalTx >= 8 && features.top_counterparty_share >= 0.6) {
    cpPts = 16;
    cpReason = `Top counterparty share (${(features.top_counterparty_share * 100).toFixed(1)}%) exceeded the 60% concentration rule (+12 pts above baseline).`;
  } else if (features.unique_counterparties >= 30 && features.tx_per_day >= 5) {
    cpPts = 14;
    cpFeature = 'unique_counterparties';
    cpVal = features.unique_counterparties;
    cpReason = `Broad counterparty fan-out (${features.unique_counterparties} unique addresses at ${features.tx_per_day} tx/day) triggered the high-breadth rule (+10 pts above baseline).`;
  }
  rawItems.push({
    featureName: cpFeature,
    featureValue: cpVal,
    contributionValue: cpPts - 4,
    explanation: cpReason,
  });

  // 5. Failed ratio: floor = 0
  let failPts = 0;
  let failReason = 'No failed or reverted transactions were observed (0 risk penalty).';
  if (features.failed_ratio >= 0.25 && features.failed_transactions >= 3) {
    failPts = 14;
    failReason = `Failed transaction ratio (${(features.failed_ratio * 100).toFixed(1)}%, ${features.failed_transactions} failed) exceeded the 25% threshold (+14 pts above baseline).`;
  } else if (features.failed_transactions > 0) {
    failPts = 5;
    failReason = `Observed ${features.failed_transactions} failed transaction(s), adding +5 pts above baseline.`;
  }
  rawItems.push({
    featureName: 'failed_ratio',
    featureValue: features.failed_ratio,
    contributionValue: failPts,
    explanation: failReason,
  });

  // Include contextual observed metrics that did not directly trigger rule penalties
  const contextualPairs = [
    ['pass_through_ratio', features.pass_through_ratio, 'Observed outgoing-to-incoming value ratio included in behavioral summary.'],
    ['unique_counterparties', features.unique_counterparties, 'Distinct interacted counterparty count observed in transaction history.'],
    ['incoming_value', features.incoming_value, 'Total observed incoming native value.'],
    ['outgoing_value', features.outgoing_value, 'Total observed outgoing native value.'],
  ];
  for (const [fname, fval, desc] of contextualPairs) {
    if (!rawItems.some((item) => item.featureName === fname)) {
      rawItems.push({
        featureName: fname,
        featureValue: fval,
        contributionValue: 0,
        explanation: desc,
      });
    }
  }

  const totalAbs = rawItems.reduce((acc, item) => acc + Math.abs(item.contributionValue), 0) || 1;
  const sorted = [...rawItems].sort((a, b) => Math.abs(b.contributionValue) - Math.abs(a.contributionValue));

  const featureContributions = sorted.map((item, idx) => ({
    rank: idx + 1,
    featureName: item.featureName,
    displayName: formatDisplayName(item.featureName),
    featureValue: item.featureValue,
    contributionValue: item.contributionValue,
    absContribution: Math.abs(item.contributionValue),
    direction: item.contributionValue > 0 ? 'risk_increasing' : 'neutral',
    relativeImportance: Number((Math.abs(item.contributionValue) / totalAbs).toFixed(4)),
    explanation: item.explanation,
  }));

  const rawTotal = freqPts + flowPts + valPts + cpPts + failPts;
  const clampedTotal = Math.max(0, Math.min(100, Math.round(rawTotal)));

  return {
    modelName: 'rule-based-behavioral-baseline',
    modelVersion: analysis.modelVersion || 'rule-based-baseline-v1',
    modelArchitecture: 'Deterministic Rule Engine (5-Dimension Behavioral Scoring)',
    featureSchemaVersion: 'wallet-features-v1',
    explanationMethod: 'Rule-Based Score Attribution (ML Model Unavailable)',
    explainerType: 'RuleAttribution',
    explanationStatus: 'rule_based_fallback',
    mlModelAvailable: false,
    isRuleBasedFallback: true,
    predictedClass: analysis.riskCategory,
    explainedClass: `${analysis.riskCategory} Risk`,
    classLabels: ['Low', 'Medium', 'High', 'Critical'],
    classProbabilities: {},
    baseValue,
    modelOutput: analysis.riskScore,
    reconstructedOutput: clampedTotal,
    outputSpace: 'rule_score_0_100',
    additivityVerified: clampedTotal === analysis.riskScore,
    additivityError: Math.abs(clampedTotal - analysis.riskScore),
    featureContributions,
    topRiskFactors: featureContributions.filter((c) => c.direction === 'risk_increasing'),
    riskReducingFactors: featureContributions.filter((c) => c.contributionValue === 0).slice(0, 5),
    explanationCoverage: {
      expectedFeatures: 21,
      providedFeatures: 21,
      missingFeatures: [],
      coverageRatio: 1,
      transformedFeatureCount: featureContributions.length,
    },
    limitations: [
      XAI_LIMITATION_NOTICE,
      reasonNote || 'No trained Scikit-learn ML model (.joblib) is currently loaded. Contributions represent deterministic rule-point additions above the 14-point active-wallet floor rather than Shapley values.',
    ],
  };
}

function buildDynamicNarrative(payload) {
  const topInc = (payload.topRiskFactors || []).slice(0, 3);
  const topRed = (payload.riskReducingFactors || []).slice(0, 3);
  const targetLabel = payload.explainedClass || payload.riskCategory;

  const details = [];

  if (topInc.length > 0) {
    for (const item of topInc) {
      details.push(
        `${item.displayName} (observed value: ${item.featureValue}) contributed toward the ${targetLabel} assessment (${item.contributionValue >= 0 ? '+' : ''}${item.contributionValue} in ${payload.outputSpace || 'model output'} space).`
      );
    }
  } else {
    details.push(
      `No individual feature produced a positive risk-increasing contribution above the baseline (${payload.baseValue ?? 'N/A'}).`
    );
  }

  if (topRed.length > 0) {
    for (const item of topRed) {
      if (item.contributionValue < 0) {
        details.push(
          `${item.displayName} (observed value: ${item.featureValue}) moved the model output away from ${targetLabel} (${item.contributionValue}).`
        );
      } else {
        details.push(
          `${item.displayName} (observed value: ${item.featureValue}) remained within normal baseline thresholds without adding risk points.`
        );
      }
    }
  }

  const summary = payload.mlModelAvailable
    ? `Model (${payload.modelName} ${payload.modelVersion}) evaluated ${payload.explanationCoverage?.providedFeatures ?? 0} features using ${payload.explanationMethod}, resulting in a ${payload.riskScore}/100 (${payload.riskCategory} Risk) indicator. Further investigation may be required.`
    : `Rule-based behavioral baseline (${payload.modelVersion}) evaluated observed wallet metrics for a ${payload.riskScore}/100 (${payload.riskCategory} Risk) indicator. No trained ML model is loaded for SHAP attribution; deterministic rule contributions are shown.`;

  return { narrativeSummary: summary, narrativeDetails: details };
}

/**
 * Resolve an existing WalletAnalysis owned by userId, or optionally run a fresh analysis.
 */
async function resolveWalletAnalysis({
  userId,
  walletAnalysisId = null,
  walletAddress = null,
  blockchain = 'ethereum',
  refreshAnalysis = false,
}) {
  if (walletAnalysisId) {
    if (!isValidObjectId(walletAnalysisId)) {
      throw new AppError('Invalid walletAnalysisId format.', 400);
    }
    const doc = await WalletAnalysis.findById(walletAnalysisId);
    if (!doc) {
      throw new AppError('Wallet analysis record not found.', 404);
    }
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to access this wallet analysis record.', 403);
    }
    if (!refreshAnalysis) {
      return doc;
    }
    const fresh = await analyzeAndPersistWallet({
      walletAddress: doc.walletAddress,
      chain: doc.blockchain,
      userId,
    });
    return WalletAnalysis.findById(fresh.analysisId);
  }

  const addrCheck = isValidWalletAddress(walletAddress || '', blockchain);
  if (!addrCheck.valid) {
    throw new AppError(addrCheck.error, 400);
  }

  if (!refreshAnalysis) {
    const existing = await WalletAnalysis.findOne({
      userId,
      walletAddress: addrCheck.normalized,
      blockchain,
    }).sort({ createdAt: -1 });
    if (existing) {
      return existing;
    }
  }

  const fresh = await analyzeAndPersistWallet({
    walletAddress: addrCheck.normalized,
    chain: blockchain,
    userId,
  });
  return WalletAnalysis.findById(fresh.analysisId);
}

/**
 * Generate (or reuse cached) Explainable AI breakdown for a WalletAnalysis.
 */
async function generateWalletExplanation({
  userId,
  walletAnalysisId = null,
  walletAddress = null,
  blockchain = 'ethereum',
  refreshAnalysis = false,
  forceRegenerate = false,
}) {
  const analysis = await resolveWalletAnalysis({
    userId,
    walletAnalysisId,
    walletAddress,
    blockchain,
    refreshAnalysis,
  });

  if (!analysis) {
    throw new AppError('Unable to resolve wallet analysis record.', 404);
  }

  // Return preserved historical explanation for same (analysis, modelVersion) unless forceRegenerate
  if (!forceRegenerate) {
    const existing = await XAIExplanation.findOne({
      userId,
      walletAnalysisId: analysis._id,
      modelVersion: analysis.modelVersion,
    }).sort({ generatedAt: -1 });
    if (existing) {
      return existing.toClientJSON();
    }
  }

  let explanationData;

  if (analysis.mlStatus === 'trained_model' && env.ML_SERVICE_ENABLED) {
    const featureValues = extractSavedFeatureValues(analysis);
    const mlExplain = await explainWalletWithMl({
      analysisId: analysis._id.toString(),
      featureValues,
      blockchain: analysis.blockchain,
      modelVersion: analysis.modelVersion,
    });

    if (mlExplain.modelAvailable && mlExplain.explanationStatus === 'success') {
      explanationData = {
        modelName: mlExplain.modelName,
        modelVersion: mlExplain.modelVersion,
        modelArchitecture: mlExplain.modelArchitecture,
        featureSchemaVersion: mlExplain.featureSchemaVersion,
        explanationMethod: mlExplain.explanationMethod,
        explainerType: mlExplain.explainerType,
        explanationStatus: 'success',
        mlModelAvailable: true,
        isRuleBasedFallback: false,
        predictedClass: mlExplain.predictedClass,
        explainedClass: mlExplain.explainedClass,
        classLabels: mlExplain.classLabels,
        classProbabilities: mlExplain.classProbabilities,
        baseValue: mlExplain.baseValue,
        modelOutput: mlExplain.modelOutput,
        reconstructedOutput: mlExplain.reconstructedOutput,
        outputSpace: mlExplain.outputSpace,
        additivityVerified: mlExplain.additivityVerified,
        additivityError: mlExplain.additivityError,
        featureContributions: mlExplain.featureContributions,
        topRiskFactors: mlExplain.topRiskFactors,
        riskReducingFactors: mlExplain.riskReducingFactors,
        explanationCoverage: mlExplain.explanationCoverage,
        limitations: mlExplain.limitations.length > 0 ? mlExplain.limitations : [XAI_LIMITATION_NOTICE],
      };
    } else if (mlExplain.explanationStatus === 'model_version_mismatch') {
      throw new AppError(mlExplain.message || 'ML model version mismatch detected.', 409);
    } else {
      explanationData = computeRuleBasedAttribution(
        analysis,
        `Trained ML explanation could not be retrieved (${mlExplain.message}). Showing fallback rule-based attribution instead of fabricating SHAP values.`
      );
    }
  } else {
    const reason =
      analysis.mlStatus === 'trained_model'
        ? 'ML microservice is currently disabled (ML_SERVICE_ENABLED=false); cannot run SHAP against the trained model.'
        : 'This analysis was computed by the rule-based behavioral baseline (no trained .joblib wallet model was active).';
    explanationData = computeRuleBasedAttribution(analysis, reason);
  }

  const narrative = buildDynamicNarrative({
    ...explanationData,
    riskScore: analysis.riskScore,
    riskCategory: analysis.riskCategory,
  });

  const saved = await XAIExplanation.create({
    userId,
    walletAnalysisId: analysis._id,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.blockchain,
    riskScore: analysis.riskScore,
    riskCategory: analysis.riskCategory,
    riskLevel: analysis.riskLevel,
    analysisTimestamp: analysis.createdAt,
    generatedAt: new Date(),
    ...explanationData,
    ...narrative,
  });

  try {
    await notifyXaiExplanationGenerated({ userId, explanation: saved });
  } catch (err) {
    if (env.NODE_ENV !== 'test') {
      console.error('[Notification Error] XAI notification failed:', err.message);
    }
  }

  return saved.toClientJSON();
}

/**
 * Retrieve persisted XAI explanation(s) for a specific WalletAnalysis (owner only).
 */
async function getExplanationByAnalysisId({ userId, analysisId, explanationId = null }) {
  if (!isValidObjectId(analysisId)) {
    throw new AppError('Invalid analysisId format.', 400);
  }

  const analysis = await WalletAnalysis.findById(analysisId);
  if (!analysis) {
    throw new AppError('Wallet analysis record not found.', 404);
  }
  if (analysis.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this explanation.', 403);
  }

  const query = { userId, walletAnalysisId: analysis._id };
  if (explanationId && isValidObjectId(explanationId)) {
    query._id = explanationId;
  }

  const docs = await XAIExplanation.find({ userId, walletAnalysisId: analysis._id })
    .sort({ generatedAt: -1 })
    .limit(20);

  if (docs.length === 0) {
    throw new AppError('No XAI explanation has been generated for this analysis yet.', 404);
  }

  const target = explanationId
    ? docs.find((d) => d._id.toString() === explanationId) || docs[0]
    : docs[0];

  return {
    ...target.toClientJSON(),
    historicalVersions: docs.map((d) => ({
      explanationId: d._id.toString(),
      modelVersion: d.modelVersion,
      explanationMethod: d.explanationMethod,
      explanationStatus: d.explanationStatus,
      generatedAt: d.generatedAt.toISOString(),
    })),
  };
}

/**
 * List authenticated user's XAI explanation history.
 */
async function listExplanationHistory({ userId, walletAddress = '', blockchain = '', page = 1, limit = 25 }) {
  const query = { userId };
  if (walletAddress && walletAddress.trim()) {
    query.walletAddress = walletAddress.trim().toLowerCase();
  }
  if (blockchain && SUPPORTED_CHAINS.includes(blockchain.toLowerCase())) {
    query.blockchain = blockchain.toLowerCase();
  }

  const total = await XAIExplanation.countDocuments(query);
  const docs = await XAIExplanation.find(query)
    .sort({ generatedAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    items: docs.map((doc) => ({
      explanationId: doc._id.toString(),
      analysisId: doc.walletAnalysisId.toString(),
      walletAddress: doc.walletAddress,
      blockchain: doc.blockchain,
      riskScore: doc.riskScore,
      riskCategory: doc.riskCategory,
      modelName: doc.modelName,
      modelVersion: doc.modelVersion,
      explanationMethod: doc.explanationMethod,
      explanationStatus: doc.explanationStatus,
      mlModelAvailable: Boolean(doc.mlModelAvailable),
      topRiskFactor: doc.topRiskFactors?.[0]?.displayName || null,
      generatedAt: doc.generatedAt instanceof Date ? doc.generatedAt.toISOString() : doc.generatedAt,
    })),
  };
}

/**
 * Compare two analyzed wallets and their XAI explanations side-by-side.
 */
async function compareWalletsWithXai({
  userId,
  analysisIdA = null,
  analysisIdB = null,
  walletAddressA = null,
  walletAddressB = null,
  blockchain = 'ethereum',
}) {
  const [expA, expB] = await Promise.all([
    generateWalletExplanation({
      userId,
      walletAnalysisId: analysisIdA,
      walletAddress: walletAddressA,
      blockchain,
    }),
    generateWalletExplanation({
      userId,
      walletAnalysisId: analysisIdB,
      walletAddress: walletAddressB,
      blockchain,
    }),
  ]);

  if (expA.analysisId === expB.analysisId) {
    throw new AppError('Select two distinct wallet analyses to compare.', 400);
  }

  const [analysisA, analysisB] = await Promise.all([
    WalletAnalysis.findById(expA.analysisId).lean(),
    WalletAnalysis.findById(expB.analysisId).lean(),
  ]);

  const featA = extractSavedFeatureValues(analysisA);
  const featB = extractSavedFeatureValues(analysisB);

  const sameNetwork = expA.blockchain === expB.blockchain;
  const sameModelVersion = expA.modelVersion === expB.modelVersion;
  const sameSchema = expA.featureSchemaVersion === expB.featureSchemaVersion;
  const compatible = sameNetwork && sameModelVersion && sameSchema;

  const compatibilityWarnings = [];
  if (!sameNetwork) {
    compatibilityWarnings.push(`Wallets were analyzed on different networks (${expA.blockchain} vs ${expB.blockchain}).`);
  }
  if (!sameModelVersion) {
    compatibilityWarnings.push(`Different model versions used (${expA.modelVersion} vs ${expB.modelVersion}); raw model outputs are not directly comparable.`);
  }
  if (!sameSchema) {
    compatibilityWarnings.push(`Different feature schemas (${expA.featureSchemaVersion} vs ${expB.featureSchemaVersion}).`);
  }

  const incSetA = new Set((expA.topRiskFactors || []).map((f) => f.featureName));
  const incSetB = new Set((expB.topRiskFactors || []).map((f) => f.featureName));

  const sharedRiskIndicators = [...incSetA]
    .filter((k) => incSetB.has(k))
    .map((k) => formatDisplayName(k));

  const differentRiskIndicators = [
    ...[...incSetA].filter((k) => !incSetB.has(k)).map((k) => ({
      featureName: k,
      displayName: formatDisplayName(k),
      presentIn: 'Wallet A',
    })),
    ...[...incSetB].filter((k) => !incSetA.has(k)).map((k) => ({
      featureName: k,
      displayName: formatDisplayName(k),
      presentIn: 'Wallet B',
    })),
  ];

  const contribMapA = new Map((expA.featureContributions || []).map((c) => [c.featureName, c]));
  const contribMapB = new Map((expB.featureContributions || []).map((c) => [c.featureName, c]));
  const allFeatures = Array.from(new Set([...contribMapA.keys(), ...contribMapB.keys()]));

  const featureComparisonChart = allFeatures
    .map((fname) => {
      const a = contribMapA.get(fname);
      const b = contribMapB.get(fname);
      return {
        featureName: fname,
        displayName: a?.displayName || b?.displayName || formatDisplayName(fname),
        walletAContribution: a?.contributionValue ?? 0,
        walletBContribution: b?.contributionValue ?? 0,
        walletAValue: a?.featureValue ?? featA[fname] ?? 0,
        walletBValue: b?.featureValue ?? featB[fname] ?? 0,
        maxAbs: Math.max(Math.abs(a?.contributionValue ?? 0), Math.abs(b?.contributionValue ?? 0)),
      };
    })
    .sort((a, b) => b.maxAbs - a.maxAbs)
    .slice(0, 10);

  return {
    compatible,
    compatibilityWarnings,
    walletA: {
      ...expA,
      metrics: {
        riskScore: expA.riskScore,
        riskCategory: expA.riskCategory,
        transactionFrequency: featA.tx_per_day,
        incomingVolume: featA.incoming_value,
        outgoingVolume: featA.outgoing_value,
        uniqueCounterparties: featA.unique_counterparties,
        topRiskFactor: expA.topRiskFactors?.[0]?.displayName || 'None above baseline',
        modelVersion: expA.modelVersion,
      },
    },
    walletB: {
      ...expB,
      metrics: {
        riskScore: expB.riskScore,
        riskCategory: expB.riskCategory,
        transactionFrequency: featB.tx_per_day,
        incomingVolume: featB.incoming_value,
        outgoingVolume: featB.outgoing_value,
        uniqueCounterparties: featB.unique_counterparties,
        topRiskFactor: expB.topRiskFactors?.[0]?.displayName || 'None above baseline',
        modelVersion: expB.modelVersion,
      },
    },
    sharedRiskIndicators,
    differentRiskIndicators,
    featureComparisonChart,
  };
}

/**
 * Retrieve global model intelligence from the FastAPI ML service (never computed from 1 wallet).
 */
async function getGlobalModelIntelligence(modelScope = 'ethereum_wallet') {
  const mlGlobal = await getGlobalMlImportance(modelScope);
  return {
    ...mlGlobal,
    ruleBaselineSpecification: {
      modelVersion: 'rule-based-baseline-v1',
      dimensions: [
        { name: 'tx_per_day', displayName: 'Transaction Frequency', maxPoints: 24, floorPoints: 4 },
        { name: 'rapid_turnaround_count', displayName: 'Rapid Pass-Through Flow', maxPoints: 26, floorPoints: 3 },
        { name: 'value_spike_ratio', displayName: 'Transfer Value Outliers', maxPoints: 18, floorPoints: 3 },
        { name: 'top_counterparty_share', displayName: 'Counterparty Network Structure', maxPoints: 16, floorPoints: 4 },
        { name: 'failed_ratio', displayName: 'Failed Transaction Rate', maxPoints: 14, floorPoints: 0 },
      ],
      note: 'Shown solely as documentation of the active rule-based baseline when no trained ML model artifact is loaded.',
    },
  };
}

module.exports = {
  generateWalletExplanation,
  getExplanationByAnalysisId,
  listExplanationHistory,
  compareWalletsWithXai,
  getGlobalModelIntelligence,
  extractSavedFeatureValues,
  computeRuleBasedAttribution,
};
