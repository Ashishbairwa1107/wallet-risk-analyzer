const env = require('../config/environment');

function clampScore(score) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

function classifyRisk(score, thresholds = env.RISK_THRESHOLDS) {
  if (score <= thresholds.lowMax) {
    return { riskCategory: 'Low', riskLevel: 'LOW' };
  }
  if (score <= thresholds.mediumMax) {
    return { riskCategory: 'Medium', riskLevel: 'MEDIUM' };
  }
  if (score <= thresholds.highMax) {
    return { riskCategory: 'High', riskLevel: 'HIGH' };
  }
  return { riskCategory: 'Critical', riskLevel: 'CRITICAL' };
}

function computeMedian(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw =
    sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Number(raw.toFixed(6));
}

function computeStdDev(values, meanValue) {
  if (values.length <= 1) return 0;
  const sumSq = values.reduce((acc, v) => acc + (v - meanValue) ** 2, 0);
  return Number(Math.sqrt(sumSq / values.length).toFixed(6));
}

/**
 * Extract quantitative wallet-level behavioral features from normalized native transactions.
 *
 * Asset-unit invariant:
 *   ERC-20 token transfers (`assetType === 'erc20'`) are strictly excluded from native ETH
 *   value sums, averages, medians, and variance metrics so units are never mixed.
 *
 * Feature definitions:
 *   1. totalTransactions: Count of normalized native transactions analyzed (sampleSize).
 *   2. incomingTransactions / outgoingTransactions: Count by direction relative to target wallet.
 *   3. incomingValue / outgoingValue: Sum of native value transferred in/out (ETH).
 *   4. averageTransactionValue: (incomingValue + outgoingValue) / totalTransactions.
 *   5. medianTransactionValue: Statistical median of native transaction values.
 *   6. minTransactionValue / maxTransactionValue: Extremes of native transaction values.
 *   7. volumeStdDev / volumeCoefficientOfVariation: Population std dev and stdDev/mean (0 if mean=0).
 *   8. uniqueCounterparties: Distinct non-self counterparty addresses interacted with.
 *   9. repeatedCounterpartiesCount / repeatedCounterpartyInteractions: Counterparties with >= 2 txs.
 *  10. topCounterpartyShare: (max single-counterparty tx count) / totalTransactions.
 *  11. firstTransactionDate / lastTransactionDate: Earliest & latest valid observed timestamps.
 *  12. windowDays / txPerDay / txPerWeek: Observed span (min 1 day) and transfer cadence.
 *  13. activeDaysCount / dailyActivityDistribution / hourlyActivityDistribution: Temporal distribution.
 *  14. failedTransactions / failedRatio: Reverted or failed native tx count and share.
 *  15. passThroughRatio: outgoingValue / incomingValue (0 if incomingValue=0).
 *  16. rapidTurnaroundCount: Outgoing txs occurring within 1h after a preceding incoming tx.
 */
function extractBehavioralFeatures(walletAddress, transactions = [], options = {}) {
  const assetUnit = options.assetUnit || 'ETH';
  const inputList = Array.isArray(transactions) ? transactions : [];

  // Strictly separate native currency transactions from ERC-20 token transfers
  const nativeTxs = inputList.filter((tx) => tx && tx.assetType !== 'erc20');
  const excludedNonNativeCount = inputList.length - nativeTxs.length;
  const totalTransactions = nativeTxs.length;

  if (totalTransactions === 0) {
    return {
      assetUnit,
      sampleSize: 0,
      excludedNonNativeCount,
      validTimestampCount: 0,
      missingTimestampCount: 0,
      totalTransactions: 0,
      incomingTransactions: 0,
      outgoingTransactions: 0,
      incomingValue: 0,
      outgoingValue: 0,
      averageTransactionValue: 0,
      medianTransactionValue: 0,
      minTransactionValue: 0,
      maxTransactionValue: 0,
      volumeStdDev: 0,
      volumeCoefficientOfVariation: 0,
      uniqueCounterparties: 0,
      repeatedCounterpartiesCount: 0,
      repeatedCounterpartyInteractions: [],
      failedTransactions: 0,
      failedRatio: 0,
      windowDays: 0,
      activeDaysCount: 0,
      txPerDay: 0,
      txPerWeek: 0,
      passThroughRatio: 0,
      rapidTurnaroundCount: 0,
      topCounterpartyShare: 0,
      firstTransactionDate: '',
      lastTransactionDate: '',
      dailyActivityDistribution: [],
      hourlyActivityDistribution: Array(24).fill(0),
    };
  }

  let incomingTransactions = 0;
  let outgoingTransactions = 0;
  let incomingValue = 0;
  let outgoingValue = 0;
  let minTransactionValue = Infinity;
  let maxTransactionValue = 0;
  let failedTransactions = 0;

  const values = [];
  const counterpartyStats = new Map();
  const walletLower = String(walletAddress || '').toLowerCase();

  const datedTxs = [];
  let missingTimestampCount = 0;
  const byDay = new Map();
  const hourlyActivityDistribution = Array(24).fill(0);

  for (const tx of nativeTxs) {
    const rawVal = tx.value !== undefined ? tx.value : tx.valueEth;
    const val = Number.isFinite(Number(rawVal)) && Number(rawVal) >= 0 ? Number(rawVal) : 0;
    values.push(val);

    if (val < minTransactionValue) minTransactionValue = val;
    if (val > maxTransactionValue) maxTransactionValue = val;

    const status = tx.transactionStatus || tx.status;
    if (status === 'failed') failedTransactions += 1;

    const direction = tx.transactionDirection || tx.direction;
    const fromAddr = String(tx.fromAddress || tx.from || '').toLowerCase();
    const toAddr = String(tx.toAddress || tx.to || '').toLowerCase();

    let counterparty = '';
    if (direction === 'incoming') {
      incomingTransactions += 1;
      incomingValue += val;
      if (fromAddr && fromAddr !== walletLower) counterparty = fromAddr;
    } else {
      outgoingTransactions += 1;
      outgoingValue += val;
      if (toAddr && toAddr !== walletLower) counterparty = toAddr;
    }

    if (counterparty) {
      const existing = counterpartyStats.get(counterparty) || {
        address: counterparty,
        count: 0,
        incomingCount: 0,
        outgoingCount: 0,
        volumeEth: 0,
      };
      existing.count += 1;
      if (direction === 'incoming') existing.incomingCount += 1;
      else existing.outgoingCount += 1;
      existing.volumeEth = Number((existing.volumeEth + val).toFixed(6));
      counterpartyStats.set(counterparty, existing);
    }

    const hasObservedTimestamp =
      !tx.timestampMissing &&
      tx.rawTimestamp !== null &&
      tx.timestamp !== undefined &&
      tx.timestamp !== null &&
      !Number.isNaN(new Date(tx.timestamp).getTime());

    if (hasObservedTimestamp) {
      const ms = new Date(tx.timestamp).getTime();
      const iso = new Date(ms).toISOString();
      datedTxs.push({ ms, iso, direction });

      const dayKey = iso.slice(0, 10);
      const dayEntry = byDay.get(dayKey) || { date: dayKey, txCount: 0, volumeEth: 0 };
      dayEntry.txCount += 1;
      dayEntry.volumeEth = Number((dayEntry.volumeEth + val).toFixed(6));
      byDay.set(dayKey, dayEntry);

      const utcHour = new Date(ms).getUTCHours();
      if (utcHour >= 0 && utcHour < 24) {
        hourlyActivityDistribution[utcHour] += 1;
      }
    } else {
      missingTimestampCount += 1;
    }
  }

  datedTxs.sort((a, b) => a.ms - b.ms);

  // Rapid turnaround: outgoing tx occurring within 1 hour after an incoming tx
  let rapidTurnaroundCount = 0;
  let lastIncomingMs = null;
  for (const item of datedTxs) {
    if (item.direction === 'incoming') {
      lastIncomingMs = item.ms;
    } else if (
      lastIncomingMs !== null &&
      item.ms - lastIncomingMs <= 3600 * 1000 &&
      item.ms >= lastIncomingMs
    ) {
      rapidTurnaroundCount += 1;
    }
  }

  const validTimestampCount = datedTxs.length;
  const firstTransactionDate = validTimestampCount > 0 ? datedTxs[0].iso : '';
  const lastTransactionDate = validTimestampCount > 0 ? datedTxs[validTimestampCount - 1].iso : '';
  const windowDays =
    validTimestampCount > 0
      ? Math.max(
          1,
          Number(((datedTxs[validTimestampCount - 1].ms - datedTxs[0].ms) / (1000 * 60 * 60 * 24)).toFixed(2))
        )
      : 0;

  const totalVolume = incomingValue + outgoingValue;
  const averageTransactionValue = Number((totalVolume / totalTransactions).toFixed(6));
  const medianTransactionValue = computeMedian(values);
  const volumeStdDev = computeStdDev(values, averageTransactionValue);
  const volumeCoefficientOfVariation =
    averageTransactionValue > 0
      ? Number((volumeStdDev / averageTransactionValue).toFixed(4))
      : 0;

  const txPerDay = windowDays > 0 ? Number((totalTransactions / windowDays).toFixed(2)) : 0;
  const txPerWeek =
    windowDays > 0 ? Number(((totalTransactions / Math.max(windowDays, 1)) * 7).toFixed(2)) : 0;
  const passThroughRatio =
    incomingValue > 0 ? Number((outgoingValue / incomingValue).toFixed(3)) : 0;

  let maxCpCount = 0;
  const repeatedCounterpartyInteractions = [];
  for (const cp of counterpartyStats.values()) {
    if (cp.count > maxCpCount) maxCpCount = cp.count;
    if (cp.count >= 2) {
      repeatedCounterpartyInteractions.push(cp);
    }
  }
  repeatedCounterpartyInteractions.sort((a, b) => b.count - a.count || b.volumeEth - a.volumeEth);

  const topCounterpartyShare = Number((maxCpCount / totalTransactions).toFixed(3));
  const failedRatio = Number((failedTransactions / totalTransactions).toFixed(3));
  const dailyActivityDistribution = Array.from(byDay.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return {
    assetUnit,
    sampleSize: totalTransactions,
    excludedNonNativeCount,
    validTimestampCount,
    missingTimestampCount,
    totalTransactions,
    incomingTransactions,
    outgoingTransactions,
    incomingValue: Number(incomingValue.toFixed(6)),
    outgoingValue: Number(outgoingValue.toFixed(6)),
    averageTransactionValue,
    medianTransactionValue,
    minTransactionValue: Number.isFinite(minTransactionValue)
      ? Number(minTransactionValue.toFixed(6))
      : 0,
    maxTransactionValue: Number(maxTransactionValue.toFixed(6)),
    volumeStdDev,
    volumeCoefficientOfVariation,
    uniqueCounterparties: counterpartyStats.size,
    repeatedCounterpartiesCount: repeatedCounterpartyInteractions.length,
    repeatedCounterpartyInteractions: repeatedCounterpartyInteractions.slice(0, 15),
    failedTransactions,
    failedRatio,
    windowDays,
    activeDaysCount: dailyActivityDistribution.length,
    txPerDay,
    txPerWeek,
    passThroughRatio,
    rapidTurnaroundCount,
    topCounterpartyShare,
    firstTransactionDate,
    lastTransactionDate,
    dailyActivityDistribution,
    hourlyActivityDistribution,
  };
}

/**
 * Compute an evidence-backed rule-based behavioral risk assessment.
 * Explicitly labeled as rule-based baseline — NOT machine learning and NOT a calibrated
 * probability of criminal or fraudulent activity.
 */
function calculateBehavioralRiskAssessment(
  walletAddress,
  transactions,
  thresholds = env.RISK_THRESHOLDS
) {
  const features = extractBehavioralFeatures(walletAddress, transactions);
  const indicators = [];
  const breakdown = [];
  let score = 0;

  const periodLabel =
    features.firstTransactionDate && features.lastTransactionDate
      ? `${features.firstTransactionDate.slice(0, 10)} to ${features.lastTransactionDate.slice(0, 10)}`
      : 'No observed activity';

  const riskMethodology = {
    type: 'rule_based_behavioral_baseline',
    version: 'rule-based-baseline-v1',
    isCalibratedProbability: false,
    scoreRange: '0-100',
    dimensions: [
      { name: 'Transaction Frequency', maxPoints: 24, description: 'Elevated/high daily transfer burst cadence.' },
      { name: 'Rapid Pass-Through Flow', maxPoints: 26, description: 'Outgoing transfers within 1h of receipt with near-parity volume.' },
      { name: 'Transfer Value Distribution', maxPoints: 18, description: 'Large value outliers relative to wallet average.' },
      { name: 'Counterparty Concentration', maxPoints: 16, description: 'Concentration on a single counterparty or broad high-velocity fan-out.' },
      { name: 'Execution Reliability', maxPoints: 14, description: 'Elevated reverted/failed transaction ratio.' },
    ],
    note: 'Composite 0–100 score is a transparent heuristic indicator summing five behavioral dimensions, not a calibrated probability of fraud or criminal activity.',
  };

  const dataLimitations = [
    'Automated risk indicators reflect statistical and behavioral patterns in public on-chain transfers and do not prove wrongdoing.',
    'ERC-20 token transfer quantities are tracked separately and excluded from native ETH volume calculations.',
  ];
  if (features.missingTimestampCount > 0) {
    dataLimitations.push(
      `${features.missingTimestampCount} transaction(s) lacked verified block timestamps and were excluded from temporal velocity metrics.`
    );
  }

  if (features.totalTransactions === 0) {
    const classification = classifyRisk(5, thresholds);
    dataLimitations.push('0 native transactions were retrieved for the queried window; insufficient data for behavioral risk scoring.');
    return {
      riskScore: 5,
      ...classification,
      features,
      riskMethodology,
      dataLimitations,
      suspiciousIndicators: [
        {
          id: 'ind-no-activity',
          title: 'No Observed On-Chain Transfers',
          severity: 'low',
          description: 'No normal transactions were returned in the queried history window.',
          evidence: '0 transactions retrieved from blockchain data provider.',
          observedPeriod: 'Queried window',
        },
      ],
      riskBreakdown: [
        {
          factor: 'Transaction Activity',
          category: 'Frequency',
          observation: '0 transactions observed',
          status: 'normal',
          explanation: 'Insufficient transaction volume to identify anomalous behavioral patterns.',
        },
      ],
      summaryNote:
        'Rule-based behavioral baseline: No transactions observed in the queried window. Automated scores are indicators, not proof of wrongdoing.',
    };
  }

  // 1. Transaction Frequency / Burst Cadence
  let freqStatus = 'normal';
  if (features.txPerDay >= 15 && features.totalTransactions >= 5) {
    score += 24;
    freqStatus = 'high_attention';
    indicators.push({
      id: 'ind-high-frequency',
      title: 'High-Frequency Transfer Burst',
      severity: 'high',
      description: 'Observed transaction cadence exceeds typical interactive wallet usage.',
      evidence: `${features.txPerDay} tx/day across ${features.totalTransactions} transactions over ${features.windowDays} days.`,
      observedPeriod: periodLabel,
    });
  } else if (features.txPerDay >= 4 && features.totalTransactions >= 4) {
    score += 12;
    freqStatus = 'elevated';
    indicators.push({
      id: 'ind-elevated-frequency',
      title: 'Elevated Transfer Cadence',
      severity: 'medium',
      description: 'Moderately elevated daily transaction frequency observed.',
      evidence: `${features.txPerDay} tx/day (${features.totalTransactions} transfers).`,
      observedPeriod: periodLabel,
    });
  } else {
    score += 4;
  }
  breakdown.push({
    factor: 'Transaction Frequency',
    category: 'Temporal Velocity',
    observation: `${features.txPerDay} tx/day (${features.txPerWeek} tx/week, ${features.totalTransactions} total across ${features.activeDaysCount} active day(s))`,
    status: freqStatus,
    explanation: 'Measures transfer cadence across the observed active time span.',
  });

  // 2. Rapid Pass-Through / Fund Relay Behavior
  const rapidShare = features.rapidTurnaroundCount / features.totalTransactions;
  let flowStatus = 'normal';
  if (
    features.rapidTurnaroundCount >= 3 &&
    rapidShare >= 0.2 &&
    features.passThroughRatio >= 0.75 &&
    features.passThroughRatio <= 1.25
  ) {
    score += 26;
    flowStatus = 'high_attention';
    indicators.push({
      id: 'ind-rapid-passthrough',
      title: 'Rapid Pass-Through Fund Movement',
      severity: 'high',
      description:
        'Incoming funds are frequently forwarded within one hour with near-parity outgoing volume.',
      evidence: `${features.rapidTurnaroundCount} outgoing transfers within 1h of receipt; outgoing/incoming value ratio ${features.passThroughRatio}.`,
      observedPeriod: periodLabel,
    });
  } else if (
    features.rapidTurnaroundCount >= 2 ||
    (features.passThroughRatio >= 0.85 && features.outgoingTransactions >= 3)
  ) {
    score += 13;
    flowStatus = 'elevated';
  } else {
    score += 3;
  }
  breakdown.push({
    factor: 'Incoming vs Outgoing Flow Symmetry',
    category: 'Flow Dynamics',
    observation: `Out/In value ratio ${features.passThroughRatio}, ${features.rapidTurnaroundCount} rapid (<1h) turnarounds`,
    status: flowStatus,
    explanation: 'Evaluates pass-through forwarding behavior and short fund retention windows.',
  });

  // 3. Value Distribution & Outliers
  const spikeRatio =
    features.averageTransactionValue > 0
      ? Number((features.maxTransactionValue / features.averageTransactionValue).toFixed(2))
      : 0;
  let valueStatus = 'normal';
  if (spikeRatio >= 8 && features.maxTransactionValue >= 1) {
    score += 18;
    valueStatus = 'high_attention';
    indicators.push({
      id: 'ind-value-outlier',
      title: 'Large Transfer Value Outlier',
      severity: 'medium',
      description: 'Single transfer value significantly exceeds the wallet average transaction size.',
      evidence: `Max transfer ${features.maxTransactionValue} ${features.assetUnit} is ${spikeRatio}x the wallet average (${features.averageTransactionValue} ${features.assetUnit}, median ${features.medianTransactionValue} ${features.assetUnit}).`,
      observedPeriod: periodLabel,
    });
  } else if (spikeRatio >= 4) {
    score += 9;
    valueStatus = 'elevated';
  } else {
    score += 3;
  }
  breakdown.push({
    factor: 'Transfer Value Distribution',
    category: 'Volume',
    observation: `Avg ${features.averageTransactionValue} ${features.assetUnit}, Median ${features.medianTransactionValue} ${features.assetUnit}, Max ${features.maxTransactionValue} ${features.assetUnit} (σ=${features.volumeStdDev})`,
    status: valueStatus,
    explanation: 'Detects irregular value spikes relative to typical transaction sizes and dispersion.',
  });

  // 4. Counterparty Concentration & Network Breadth
  let cpStatus = 'normal';
  if (features.totalTransactions >= 8 && features.topCounterpartyShare >= 0.6) {
    score += 16;
    cpStatus = 'elevated';
    indicators.push({
      id: 'ind-counterparty-concentration',
      title: 'High Counterparty Concentration',
      severity: 'medium',
      description: 'A single counterparty accounts for the majority of observed wallet interactions.',
      evidence: `Top counterparty represents ${(features.topCounterpartyShare * 100).toFixed(1)}% of ${features.totalTransactions} transactions (${features.uniqueCounterparties} unique, ${features.repeatedCounterpartiesCount} repeated).`,
      observedPeriod: periodLabel,
    });
  } else if (features.uniqueCounterparties >= 30 && features.txPerDay >= 5) {
    score += 14;
    cpStatus = 'elevated';
  } else {
    score += 4;
  }
  breakdown.push({
    factor: 'Counterparty Network Structure',
    category: 'Graph Behavior',
    observation: `${features.uniqueCounterparties} unique counterparties, ${features.repeatedCounterpartiesCount} repeated (top share ${(features.topCounterpartyShare * 100).toFixed(0)}%)`,
    status: cpStatus,
    explanation: 'Inspects concentration versus broad fan-out across distinct addresses.',
  });

  // 5. Failed Transaction Ratio
  let failStatus = 'normal';
  if (features.failedRatio >= 0.25 && features.failedTransactions >= 3) {
    score += 14;
    failStatus = 'high_attention';
    indicators.push({
      id: 'ind-high-failures',
      title: 'Elevated Failed Transaction Rate',
      severity: 'medium',
      description: 'High proportion of reverted or failed transactions, often seen in automated probing or contested contract calls.',
      evidence: `${features.failedTransactions} failed out of ${features.totalTransactions} transactions (${(features.failedRatio * 100).toFixed(1)}%).`,
      observedPeriod: periodLabel,
    });
  } else if (features.failedTransactions > 0) {
    score += 5;
    failStatus = 'elevated';
  }
  breakdown.push({
    factor: 'Execution Reliability',
    category: 'On-Chain Status',
    observation: `${features.failedTransactions} failed / ${features.totalTransactions} total`,
    status: failStatus,
    explanation: 'Tracks reverted or failed transactions that may indicate automated retry loops.',
  });

  if (indicators.length === 0) {
    indicators.push({
      id: 'ind-baseline-normal',
      title: 'No High-Risk Behavioral Anomalies Detected',
      severity: 'low',
      description: 'Observed transfer cadence, value spread, and counterparty mix fall within typical ranges.',
      evidence: `${features.totalTransactions} transactions across ${features.uniqueCounterparties} counterparties over ${features.windowDays} days.`,
      observedPeriod: periodLabel,
    });
  }

  const finalScore = clampScore(score);
  const classification = classifyRisk(finalScore, thresholds);

  return {
    riskScore: finalScore,
    ...classification,
    features,
    riskMethodology,
    dataLimitations,
    suspiciousIndicators: indicators,
    riskBreakdown: breakdown,
    summaryNote: `Rule-based behavioral baseline evaluated ${features.totalTransactions} observed native transactions across ${features.uniqueCounterparties} unique counterparties. Automated scores highlight statistical patterns and are not proof of wrongdoing.`,
  };
}

module.exports = {
  clampScore,
  classifyRisk,
  extractBehavioralFeatures,
  calculateBehavioralRiskAssessment,
};
