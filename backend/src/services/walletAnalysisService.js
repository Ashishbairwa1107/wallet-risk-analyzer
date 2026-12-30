const crypto = require('crypto');
const env = require('../config/environment');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidWalletAddress } = require('../utils/validators');
const { getNativeSymbol } = require('../utils/walletIdentity');
const {
  calculateBehavioralRiskAssessment,
  classifyRisk,
  clampScore,
} = require('../utils/riskCalculator');
const { fetchWalletTransactions } = require('./blockchainService');
const { predictWalletRisk } = require('./mlService');
const { handleAnalysisNotifications } = require('./notificationService');

const MAX_STORED_TRANSACTIONS = 200;
const MAX_GRAPH_NODES = 40;

const DISCLAIMER_TEXT =
  'This automated risk assessment is an indicator based on statistical and behavioral patterns in public transaction data, not proof of wrongdoing.';

function buildTimeline(transactions) {
  const byDay = new Map();
  const dated = transactions.filter(
    (tx) =>
      tx &&
      !tx.timestampMissing &&
      tx.assetType !== 'erc20' &&
      tx.timestamp &&
      !Number.isNaN(new Date(tx.timestamp).getTime())
  );
  const sorted = [...dated].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  for (const tx of sorted) {
    const day = new Date(tx.timestamp).toISOString().slice(0, 10);
    const entry = byDay.get(day) || {
      date: day,
      txCount: 0,
      volumeEth: 0,
      incomingCount: 0,
      outgoingCount: 0,
      incomingEth: 0,
      outgoingEth: 0,
    };

    const val = Number(tx.value !== undefined ? tx.value : tx.valueEth) || 0;
    entry.txCount += 1;
    entry.volumeEth = Number((entry.volumeEth + val).toFixed(6));

    const direction = tx.transactionDirection || tx.direction;
    if (direction === 'incoming') {
      entry.incomingCount += 1;
      entry.incomingEth = Number((entry.incomingEth + val).toFixed(6));
    } else {
      entry.outgoingCount += 1;
      entry.outgoingEth = Number((entry.outgoingEth + val).toFixed(6));
    }
    byDay.set(day, entry);
  }

  return Array.from(byDay.values());
}

function buildNetworkGraph(walletAddress, transactions) {
  const mainLower = walletAddress.toLowerCase();
  const cpMap = new Map();
  let totalMainVol = 0;

  for (const tx of transactions) {
    const val = Number(tx.valueEth) || 0;
    totalMainVol += val;
    const isIncoming = tx.direction === 'incoming';
    const cpAddress = (isIncoming ? tx.from : tx.to) || 'unknown';
    const cpKey = cpAddress.toLowerCase();
    if (!cpKey || cpKey === mainLower) continue;

    const existing = cpMap.get(cpKey) || {
      address: cpAddress,
      inCount: 0,
      outCount: 0,
      totalVol: 0,
      flagged: Boolean(tx.flaggedCounterparty),
      label: tx.counterpartyLabel,
    };

    if (isIncoming) existing.inCount += 1;
    else existing.outCount += 1;

    existing.totalVol += val;
    if (tx.flaggedCounterparty) existing.flagged = true;
    cpMap.set(cpKey, existing);
  }

  const topCounterparties = Array.from(cpMap.entries())
    .sort((a, b) => b[1].totalVol - a[1].totalVol || (b[1].inCount + b[1].outCount) - (a[1].inCount + a[1].outCount))
    .slice(0, MAX_GRAPH_NODES);

  const nodes = [
    {
      id: mainLower,
      label: `${mainLower.slice(0, 6)}...${mainLower.slice(-4)} (Target)`,
      role: 'analyzed',
      txCount: transactions.length,
      totalVolumeEth: Number(totalMainVol.toFixed(4)),
    },
  ];

  const edges = [];

  for (const [cpKey, cp] of topCounterparties) {
    nodes.push({
      id: cpKey,
      label: cp.label
        ? `${cp.label} (${cp.address.slice(0, 6)}...${cp.address.slice(-4)})`
        : `${cp.address.slice(0, 6)}...${cp.address.slice(-4)}`,
      role: cp.flagged ? 'flagged' : 'ordinary',
      txCount: cp.inCount + cp.outCount,
      totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      riskTag: cp.flagged ? 'Flagged Counterparty' : undefined,
    });

    if (cp.inCount > 0 && cp.outCount > 0) {
      edges.push({
        id: `${cpKey}->${mainLower}-bi`,
        source: cpKey,
        target: mainLower,
        direction: 'bidirectional',
        txCount: cp.inCount + cp.outCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    } else if (cp.inCount > 0) {
      edges.push({
        id: `${cpKey}->${mainLower}`,
        source: cpKey,
        target: mainLower,
        direction: 'incoming',
        txCount: cp.inCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    } else {
      edges.push({
        id: `${mainLower}->${cpKey}`,
        source: mainLower,
        target: cpKey,
        direction: 'outgoing',
        txCount: cp.outCount,
        totalVolumeEth: Number(cp.totalVol.toFixed(4)),
      });
    }
  }

  return { nodes, edges };
}

function formatAnalysisResponse(doc, transactions = []) {
  const analysisId = doc._id ? doc._id.toString() : doc.analysisId;
  const formattedTransactions = transactions.map((tx) => ({
    hash: tx.transactionHash || tx.hash,
    transactionHash: tx.transactionHash || tx.hash,
    network: tx.network || doc.blockchain,
    timestamp: tx.timestamp instanceof Date ? tx.timestamp.toISOString() : tx.timestamp,
    timestampMissing: Boolean(tx.timestampMissing),
    from: tx.fromAddress || tx.from,
    to: tx.toAddress || tx.to,
    valueEth: typeof tx.value === 'number' ? tx.value : tx.valueEth,
    asset: tx.asset || tx.tokenSymbol || 'ETH',
    assetType: tx.assetType || 'native',
    gasUsed: tx.gasUsed ?? null,
    direction: tx.direction || tx.transactionDirection,
    blockNumber: tx.blockNumber,
    status: tx.status || tx.transactionStatus,
    counterpartyLabel: tx.counterpartyLabel,
    flaggedCounterparty: Boolean(tx.flaggedCounterparty),
  }));

  return {
    success: true,
    analysisId,
    walletAddress: doc.walletAddress,
    chain: doc.blockchain,
    blockchain: doc.blockchain,
    dataSource: 'backend',
    analysisSource: doc.analysisSource,
    analyzedAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.analyzedAt || new Date().toISOString(),
    firstTransactionDate: doc.analysisPeriod?.firstTransactionDate || '',
    lastTransactionDate: doc.analysisPeriod?.lastTransactionDate || '',
    totalTransactions: doc.totalTransactions,
    incomingTransactions: doc.incomingTransactions,
    outgoingTransactions: doc.outgoingTransactions,
    incomingValue: doc.incomingValue,
    outgoingValue: doc.outgoingValue,
    averageTransactionValue: doc.averageTransactionValue,
    uniqueCounterparties: doc.uniqueCounterparties,
    riskScore: doc.riskScore,
    riskLevel: doc.riskLevel,
    riskCategory: doc.riskCategory,
    modelConfidence: doc.confidence ?? null,
    modelVersion: doc.modelVersion,
    mlStatus: doc.mlStatus,
    summaryNote: doc.summaryNote,
    insights: doc.suspiciousIndicators || [],
    suspiciousIndicators: doc.suspiciousIndicators || [],
    statistics: {
      totalIncomingTx: doc.incomingTransactions,
      totalOutgoingTx: doc.outgoingTransactions,
      totalIncomingValueEth: doc.incomingValue,
      totalOutgoingValueEth: doc.outgoingValue,
      averageTxValueEth: doc.averageTransactionValue,
      medianTxValueEth: doc.featureSummary?.medianTransactionValue ?? null,
      uniqueCounterparties: doc.uniqueCounterparties,
    },
    timeline: doc.timeline || [],
    transactions: formattedTransactions,
    networkGraph: doc.networkGraph || { nodes: [], edges: [] },
    network: doc.networkGraph || { nodes: [], edges: [] },
    riskBreakdown: doc.riskBreakdown || [],
    riskMethodology: doc.riskMethodology || null,
    mlAssessment: doc.mlAssessment || null,
    ruleBasedBaseline: doc.ruleBasedBaseline || null,
    dataCoverage: doc.dataCoverage || null,
    dataLimitations: Array.isArray(doc.dataLimitations) ? doc.dataLimitations : [],
    featureSummary: doc.featureSummary || {},
    disclaimer: doc.disclaimer || DISCLAIMER_TEXT,
  };
}

/**
 * Execute full wallet risk analysis pipeline and persist to MongoDB if userId is provided.
 */
async function analyzeAndPersistWallet({ walletAddress, chain = 'ethereum', userId = null }) {
  const check = isValidWalletAddress(walletAddress, chain);
  if (!check.valid) {
    throw new AppError(check.error, 400);
  }
  const normalizedAddress = check.normalized;

  // 1. Fetch public transactions from configured blockchain provider
  const {
    provider,
    transactions,
    truncated,
    duplicatesRemoved = 0,
    invalidSkipped = 0,
  } = await fetchWalletTransactions(normalizedAddress, chain);

  // 2. Compute behavioral features & transparent rule-based baseline
  const baseline = calculateBehavioralRiskAssessment(
    normalizedAddress,
    transactions,
    env.RISK_THRESHOLDS
  );

  const timeline = buildTimeline(transactions);
  const networkGraph = buildNetworkGraph(normalizedAddress, transactions);

  // 3. Query Python ML microservice (gracefully degrades if disabled/unavailable/invalid)
  const mlResult = await predictWalletRisk(baseline.features, chain, networkGraph.edges);

  const usingMlScore = mlResult.modelAvailable && typeof mlResult.riskScore === 'number';
  const finalScore = usingMlScore ? clampScore(mlResult.riskScore) : baseline.riskScore;
  const classification = classifyRisk(finalScore, env.RISK_THRESHOLDS);

  const modelVersion = usingMlScore ? mlResult.modelVersion : 'rule-based-baseline-v1';

  const mlAssessment = {
    status: mlResult.mlStatus,
    modelAvailable: Boolean(mlResult.modelAvailable),
    modelVersion: usingMlScore ? mlResult.modelVersion : null,
    prediction: mlResult.prediction,
    riskScore: mlResult.riskScore,
    riskLevel: mlResult.riskLevel,
    confidence: mlResult.confidence,
    calibrated: Boolean(mlResult.calibrated),
    explanations: Array.isArray(mlResult.explanations) ? mlResult.explanations : [],
    errorCode: mlResult.errorCode || null,
    message: mlResult.message,
  };

  const ruleBasedBaseline = {
    version: 'rule-based-baseline-v1',
    riskScore: baseline.riskScore,
    riskCategory: baseline.riskCategory,
    riskLevel: baseline.riskLevel,
    isMachineLearning: false,
  };

  const riskMethodology = usingMlScore
    ? {
        type: 'trained_ml_model',
        version: modelVersion,
        isCalibratedProbability: Boolean(mlResult.calibrated),
        scoreRange: '0-100',
        note: mlResult.calibrated
          ? 'Score derived from calibrated probability output of the loaded wallet-level ML model.'
          : 'Score derived from uncalibrated output of the loaded wallet-level ML model scaled to 0–100; interpret as a relative risk indicator, not a calibrated probability of criminal activity.',
      }
    : baseline.riskMethodology;

  const dataCoverage = {
    provider,
    network: chain,
    assetUnit: baseline.features.assetUnit,
    sampleSize: baseline.features.sampleSize,
    totalRetrieved: transactions.length,
    truncated: Boolean(truncated),
    duplicatesRemoved,
    invalidSkipped,
    validTimestampCount: baseline.features.validTimestampCount,
    missingTimestampCount: baseline.features.missingTimestampCount,
    excludedNonNativeCount: baseline.features.excludedNonNativeCount,
    firstTransactionDate: baseline.features.firstTransactionDate || null,
    lastTransactionDate: baseline.features.lastTransactionDate || null,
  };

  const dataLimitations = [...(baseline.dataLimitations || [])];
  if (truncated) {
    dataLimitations.push(
      `History was capped at ${transactions.length} most recent native transactions due to provider fetch limits.`
    );
  }
  if (!usingMlScore) {
    dataLimitations.push(
      'No compatible trained Ethereum wallet ML model was applied; risk score reflects transparent rule-based behavioral indicators rather than ML inference.'
    );
  }

  const summaryNote = usingMlScore
    ? `${mlResult.message} (Provider: ${provider}, Model: ${modelVersion}).`
    : `${baseline.summaryNote} [${mlResult.message}] (Provider: ${provider}${truncated ? `, capped at ${transactions.length} most recent txs` : ''}).`;

  const analysisPayload = {
    userId,
    walletAddress: normalizedAddress,
    blockchain: chain,
    riskScore: finalScore,
    riskLevel: classification.riskLevel,
    riskCategory: classification.riskCategory,
    confidence: usingMlScore ? mlResult.confidence : null,
    analysisSource: 'live',
    totalTransactions: baseline.features.totalTransactions,
    incomingTransactions: baseline.features.incomingTransactions,
    outgoingTransactions: baseline.features.outgoingTransactions,
    incomingValue: baseline.features.incomingValue,
    outgoingValue: baseline.features.outgoingValue,
    averageTransactionValue: baseline.features.averageTransactionValue,
    uniqueCounterparties: baseline.features.uniqueCounterparties,
    suspiciousIndicators: baseline.suspiciousIndicators,
    featureSummary: {
      ...baseline.features,
      provider,
      truncated,
      mlMessage: mlResult.message,
    },
    analysisPeriod: {
      firstTransactionDate: baseline.features.firstTransactionDate,
      lastTransactionDate: baseline.features.lastTransactionDate,
      windowDays: baseline.features.windowDays,
    },
    timeline,
    networkGraph,
    riskBreakdown: baseline.riskBreakdown,
    riskMethodology,
    mlAssessment,
    ruleBasedBaseline,
    dataCoverage,
    dataLimitations,
    summaryNote,
    modelVersion,
    mlStatus: mlResult.mlStatus,
    disclaimer: DISCLAIMER_TEXT,
  };

  if (userId) {
    const savedAnalysis = await WalletAnalysis.create(analysisPayload);

    const cappedTxs = transactions.slice(0, MAX_STORED_TRANSACTIONS);
    if (cappedTxs.length > 0) {
      const txDocs = cappedTxs.map((tx) => ({
        analysisId: savedAnalysis._id,
        transactionHash: tx.transactionHash || tx.hash,
        network: tx.network || chain,
        fromAddress: tx.fromAddress || tx.from,
        toAddress: tx.toAddress || tx.to,
        value: tx.value !== undefined ? tx.value : tx.valueEth,
        asset: tx.asset || tx.tokenSymbol || getNativeSymbol(chain),
        assetType: tx.assetType || 'native',
        gasUsed: tx.gasUsed ?? null,
        timestamp: new Date(tx.timestamp),
        timestampMissing: Boolean(tx.timestampMissing),
        blockNumber: tx.blockNumber,
        direction: tx.direction || tx.transactionDirection,
        status: tx.status || tx.transactionStatus,
        counterpartyLabel: tx.counterpartyLabel,
        flaggedCounterparty: Boolean(tx.flaggedCounterparty),
      }));
      await Transaction.insertMany(txDocs, { ordered: false }).catch((insertErr) => {
        // Ignore duplicate hash edge cases within same batch; log unexpected DB errors
        const isOnlyDuplicates =
          insertErr?.code === 11000 ||
          (Array.isArray(insertErr?.writeErrors) &&
            insertErr.writeErrors.length > 0 &&
            insertErr.writeErrors.every((we) => we.code === 11000));
        if (!isOnlyDuplicates && env.NODE_ENV !== 'test') {
          console.error('[Transaction Persistence Error]:', insertErr.message);
        }
      });
    }

    try {
      await handleAnalysisNotifications({
        userId,
        analysis: savedAnalysis,
      });
    } catch (notifErr) {
      if (env.NODE_ENV !== 'test') {
        console.error('[Notification Error] Analysis notification failed:', notifErr.message);
      }
    }

    return formatAnalysisResponse(
      savedAnalysis,
      cappedTxs.map((tx) => ({
        transactionHash: tx.transactionHash || tx.hash,
        network: tx.network || chain,
        timestamp: tx.timestamp,
        timestampMissing: Boolean(tx.timestampMissing),
        fromAddress: tx.fromAddress || tx.from,
        toAddress: tx.toAddress || tx.to,
        value: tx.value !== undefined ? tx.value : tx.valueEth,
        asset: tx.asset || tx.tokenSymbol || getNativeSymbol(chain),
        assetType: tx.assetType || 'native',
        gasUsed: tx.gasUsed ?? null,
        direction: tx.direction || tx.transactionDirection,
        blockNumber: tx.blockNumber,
        status: tx.status || tx.transactionStatus,
        counterpartyLabel: tx.counterpartyLabel,
        flaggedCounterparty: Boolean(tx.flaggedCounterparty),
      }))
    );
  }

  // Ephemeral non-persisted response for unauthenticated API callers
  const ephemeralId = `ephem-${crypto.randomBytes(6).toString('hex')}`;
  return formatAnalysisResponse(
    {
      ...analysisPayload,
      analysisId: ephemeralId,
      analyzedAt: new Date().toISOString(),
    },
    transactions.slice(0, MAX_STORED_TRANSACTIONS)
  );
}

module.exports = {
  analyzeAndPersistWallet,
  formatAnalysisResponse,
  buildTimeline,
  buildNetworkGraph,
  DISCLAIMER_TEXT,
};
