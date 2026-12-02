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

/**
 * Extract quantitative behavioral features from normalized transactions.
 */
function extractBehavioralFeatures(walletAddress, transactions) {
  const totalTransactions = transactions.length;
  if (totalTransactions === 0) {
    return {
      totalTransactions: 0,
      incomingTransactions: 0,
      outgoingTransactions: 0,
      incomingValue: 0,
      outgoingValue: 0,
      averageTransactionValue: 0,
      maxTransactionValue: 0,
      uniqueCounterparties: 0,
      failedTransactions: 0,
      failedRatio: 0,
      windowDays: 0,
      txPerDay: 0,
      passThroughRatio: 0,
      rapidTurnaroundCount: 0,
      topCounterpartyShare: 0,
      firstTransactionDate: '',
      lastTransactionDate: '',
    };
  }

  const sorted = [...transactions].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  let incomingTransactions = 0;
  let outgoingTransactions = 0;
  let incomingValue = 0;
  let outgoingValue = 0;
  let maxTransactionValue = 0;
  let failedTransactions = 0;

  const counterpartyCounts = new Map();
  const walletLower = walletAddress.toLowerCase();

  for (const tx of sorted) {
    const val = Number(tx.valueEth) || 0;
    if (val > maxTransactionValue) maxTransactionValue = val;
    if (tx.status === 'failed') failedTransactions += 1;

    if (tx.direction === 'incoming') {
      incomingTransactions += 1;
      incomingValue += val;
      if (tx.from && tx.from.toLowerCase() !== walletLower) {
        const cp = tx.from.toLowerCase();
        counterpartyCounts.set(cp, (counterpartyCounts.get(cp) || 0) + 1);
      }
    } else {
      outgoingTransactions += 1;
      outgoingValue += val;
      if (tx.to && tx.to.toLowerCase() !== walletLower) {
        const cp = tx.to.toLowerCase();
        counterpartyCounts.set(cp, (counterpartyCounts.get(cp) || 0) + 1);
      }
    }
  }

  // Rapid turnaround: outgoing tx occurring within 1 hour after an incoming tx
  let rapidTurnaroundCount = 0;
  let lastIncomingMs = null;
  for (const tx of sorted) {
    const ts = new Date(tx.timestamp).getTime();
    if (tx.direction === 'incoming') {
      lastIncomingMs = ts;
    } else if (lastIncomingMs !== null && ts - lastIncomingMs <= 3600 * 1000 && ts >= lastIncomingMs) {
      rapidTurnaroundCount += 1;
    }
  }

  const firstMs = new Date(sorted[0].timestamp).getTime();
  const lastMs = new Date(sorted[sorted.length - 1].timestamp).getTime();
  const windowDays = Math.max(1, Number(((lastMs - firstMs) / (1000 * 60 * 60 * 24)).toFixed(2)));
  const totalVolume = incomingValue + outgoingValue;
  const averageTransactionValue = Number((totalVolume / totalTransactions).toFixed(6));
  const txPerDay = Number((totalTransactions / windowDays).toFixed(2));
  const passThroughRatio =
    incomingValue > 0 ? Number((outgoingValue / incomingValue).toFixed(3)) : 0;

  let maxCpCount = 0;
  for (const count of counterpartyCounts.values()) {
    if (count > maxCpCount) maxCpCount = count;
  }
  const topCounterpartyShare = Number((maxCpCount / totalTransactions).toFixed(3));
  const failedRatio = Number((failedTransactions / totalTransactions).toFixed(3));

  return {
    totalTransactions,
    incomingTransactions,
    outgoingTransactions,
    incomingValue: Number(incomingValue.toFixed(6)),
    outgoingValue: Number(outgoingValue.toFixed(6)),
    averageTransactionValue,
    maxTransactionValue: Number(maxTransactionValue.toFixed(6)),
    uniqueCounterparties: counterpartyCounts.size,
    failedTransactions,
    failedRatio,
    windowDays,
    txPerDay,
    passThroughRatio,
    rapidTurnaroundCount,
    topCounterpartyShare,
    firstTransactionDate: sorted[0].timestamp,
    lastTransactionDate: sorted[sorted.length - 1].timestamp,
  };
}

/**
 * Compute an evidence-backed rule-based behavioral risk assessment.
 * Explicitly labeled as rule-based baseline when no calibrated ML model is active.
 */
function calculateBehavioralRiskAssessment(walletAddress, transactions, thresholds = env.RISK_THRESHOLDS) {
  const features = extractBehavioralFeatures(walletAddress, transactions);
  const indicators = [];
  const breakdown = [];
  let score = 0;

  const periodLabel =
    features.firstTransactionDate && features.lastTransactionDate
      ? `${features.firstTransactionDate.slice(0, 10)} to ${features.lastTransactionDate.slice(0, 10)}`
      : 'No observed activity';

  if (features.totalTransactions === 0) {
    const classification = classifyRisk(5, thresholds);
    return {
      riskScore: 5,
      ...classification,
      features,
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
  if (features.txPerDay >= 15) {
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
  } else if (features.txPerDay >= 4) {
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
    observation: `${features.txPerDay} tx/day (${features.totalTransactions} total)`,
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
  } else if (features.rapidTurnaroundCount >= 2 || (features.passThroughRatio >= 0.85 && features.outgoingTransactions >= 3)) {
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
      evidence: `Max transfer ${features.maxTransactionValue} ETH is ${spikeRatio}x the wallet average (${features.averageTransactionValue} ETH).`,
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
    observation: `Avg ${features.averageTransactionValue} ETH, Max ${features.maxTransactionValue} ETH (${spikeRatio}x)`,
    status: valueStatus,
    explanation: 'Detects irregular value spikes relative to typical transaction sizes.',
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
      evidence: `Top counterparty represents ${(features.topCounterpartyShare * 100).toFixed(1)}% of ${features.totalTransactions} transactions (${features.uniqueCounterparties} unique).`,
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
    observation: `${features.uniqueCounterparties} unique counterparties (top share ${(features.topCounterpartyShare * 100).toFixed(0)}%)`,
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
    suspiciousIndicators: indicators,
    riskBreakdown: breakdown,
    summaryNote:
      `Rule-based behavioral baseline evaluated ${features.totalTransactions} observed transactions across ${features.uniqueCounterparties} unique counterparties. Automated scores highlight statistical patterns and are not proof of wrongdoing.`,
  };
}

module.exports = {
  clampScore,
  classifyRisk,
  extractBehavioralFeatures,
  calculateBehavioralRiskAssessment,
};
