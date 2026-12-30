const crypto = require('crypto');
const WalletIntelligenceProfile = require('../models/WalletIntelligenceProfile');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidWalletAddress, isValidObjectId } = require('../utils/validators');
const { getNativeSymbol } = require('../utils/walletIdentity');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DORMANCY_DAYS = 90;
const HIGH_VOLUME_THRESHOLD_ETH = 100;
const MAX_STORED_COUNTERPARTIES = 50;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

function shortenAddress(address, startChars = 6, endChars = 4) {
  if (!address) return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

function roundEth(val, decimals = 6) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
  return Number(Number(val).toFixed(decimals));
}

function calculateMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return roundEth(med);
}

function calculateStdDev(values, meanValue) {
  if (!values || values.length < 2 || meanValue === null) return 0;
  const variance = values.reduce((acc, v) => acc + (v - meanValue) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function formatDurationLabel(spanMs, validCount) {
  if (validCount === 0) return 'Unavailable';
  if (validCount === 1 || spanMs <= 0) return 'Single observed transaction';

  const totalHours = spanMs / (60 * 60 * 1000);
  if (totalHours < 24) {
    const hrs = Math.max(1, Math.round(totalHours));
    return `${hrs} hour${hrs === 1 ? '' : 's'}`;
  }

  const totalDays = Math.floor(spanMs / DAY_MS);
  if (totalDays < 30) {
    return `${totalDays} day${totalDays === 1 ? '' : 's'}`;
  }

  const years = Math.floor(totalDays / 365);
  const remAfterYears = totalDays % 365;
  const months = Math.floor(remAfterYears / 30);
  const days = remAfterYears % 30;

  const parts = [];
  if (years > 0) parts.push(`${years} yr${years > 1 ? 's' : ''}`);
  if (months > 0) parts.push(`${months} mo${months > 1 ? 's' : ''}`);
  if (years === 0 && days > 0) parts.push(`${days} day${days > 1 ? 's' : ''}`);
  return `${parts.join(', ')} (${totalDays} days)`;
}

function parseDateRange(dateRange) {
  if (!dateRange || typeof dateRange !== 'object') {
    return { preset: 'all', startDate: null, endDate: null, startMs: null, endMs: null };
  }

  const preset = typeof dateRange.preset === 'string' ? dateRange.preset.trim().toLowerCase() : 'all';
  const nowMs = Date.now();

  if (preset === '7d') {
    return {
      preset: '7d',
      startDate: new Date(nowMs - 7 * DAY_MS).toISOString(),
      endDate: new Date(nowMs).toISOString(),
      startMs: nowMs - 7 * DAY_MS,
      endMs: nowMs,
    };
  }
  if (preset === '30d') {
    return {
      preset: '30d',
      startDate: new Date(nowMs - 30 * DAY_MS).toISOString(),
      endDate: new Date(nowMs).toISOString(),
      startMs: nowMs - 30 * DAY_MS,
      endMs: nowMs,
    };
  }
  if (preset === '90d') {
    return {
      preset: '90d',
      startDate: new Date(nowMs - 90 * DAY_MS).toISOString(),
      endDate: new Date(nowMs).toISOString(),
      startMs: nowMs - 90 * DAY_MS,
      endMs: nowMs,
    };
  }
  if (preset === '1y') {
    return {
      preset: '1y',
      startDate: new Date(nowMs - 365 * DAY_MS).toISOString(),
      endDate: new Date(nowMs).toISOString(),
      startMs: nowMs - 365 * DAY_MS,
      endMs: nowMs,
    };
  }
  if (preset === 'custom' || dateRange.startDate || dateRange.endDate) {
    let startMs = null;
    let endMs = null;
    if (dateRange.startDate) {
      const parsed = Date.parse(dateRange.startDate);
      if (Number.isNaN(parsed)) {
        throw new AppError('Invalid dateRange.startDate value.', 400);
      }
      startMs = parsed;
    }
    if (dateRange.endDate) {
      const parsed = Date.parse(dateRange.endDate);
      if (Number.isNaN(parsed)) {
        throw new AppError('Invalid dateRange.endDate value.', 400);
      }
      // If date-only string YYYY-MM-DD, include entire end day
      endMs = /^\d{4}-\d{2}-\d{2}$/.test(String(dateRange.endDate).trim())
        ? parsed + DAY_MS - 1
        : parsed;
    }
    if (startMs !== null && endMs !== null && startMs > endMs) {
      throw new AppError('dateRange.startDate cannot be after dateRange.endDate.', 400);
    }
    return {
      preset: 'custom',
      startDate: startMs !== null ? new Date(startMs).toISOString() : null,
      endDate: endMs !== null ? new Date(endMs).toISOString() : null,
      startMs,
      endMs,
    };
  }

  return { preset: 'all', startDate: null, endDate: null, startMs: null, endMs: null };
}

/**
 * Normalize and deduplicate transaction records without mixing native and ERC-20 transfers.
 */
function normalizeProfileTransactions(rawNative = [], rawTokens = [], walletLower, blockchain = 'ethereum') {
  const nativeMap = new Map();
  let duplicateNativeSkipped = 0;

  for (const tx of rawNative) {
    if (!tx || typeof tx !== 'object') continue;
    if (tx.assetType === 'erc20') continue;

    const hash = String(tx.hash || tx.transactionHash || '').toLowerCase().trim();
    const from = String(tx.from || tx.fromAddress || '').toLowerCase().trim();
    const to = String(tx.to || tx.toAddress || '').toLowerCase().trim();
    const network = String(tx.network || blockchain || 'ethereum').toLowerCase().trim();
    const direction =
      tx.direction === 'incoming' || tx.direction === 'outgoing'
        ? tx.direction
        : to === walletLower && from !== walletLower
          ? 'incoming'
          : 'outgoing';

    const rawTs = tx.rawTimestamp !== undefined ? tx.rawTimestamp : tx.timestamp;
    const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN;
    const timestampMissing = Boolean(tx.timestampMissing) || Number.isNaN(parsedMs);
    const validIso = timestampMissing ? null : new Date(parsedMs).toISOString();

    const dedupKey = hash
      ? `${network}:${hash}`
      : `${network}:${from}:${to}:${validIso || 'no-ts'}:${tx.valueEth ?? tx.value ?? 0}`;
    if (nativeMap.has(dedupKey)) {
      duplicateNativeSkipped += 1;
      continue;
    }

    const numericVal = Number(typeof tx.valueEth === 'number' ? tx.valueEth : tx.value ?? 0);
    const valueEth = !Number.isFinite(numericVal) ? 0 : Math.max(0, Number(numericVal.toFixed(8)));
    const status = tx.status === 'failed' ? 'failed' : 'confirmed';

    nativeMap.set(dedupKey, {
      hash: hash || dedupKey,
      network,
      from,
      to,
      direction,
      valueEth,
      status,
      timestamp: validIso,
      timestampMs: timestampMissing ? null : parsedMs,
      timestampMissing,
      blockNumber: Number(tx.blockNumber) || 0,
      isContractInteraction: Boolean(tx.isContractInteraction),
      isContractDeployment: Boolean(tx.isContractDeployment),
    });
  }

  const tokenMap = new Map();
  let duplicateTokenSkipped = 0;

  for (const tr of rawTokens) {
    if (!tr || typeof tr !== 'object') continue;
    const hash = String(tr.hash || tr.transactionHash || '').toLowerCase().trim();
    const from = String(tr.from || tr.fromAddress || '').toLowerCase().trim();
    const to = String(tr.to || tr.toAddress || '').toLowerCase().trim();
    const network = String(tr.network || blockchain || 'ethereum').toLowerCase().trim();
    const tokenAddress = String(tr.tokenAddress || '').toLowerCase().trim();
    const rawTokenVal = Number(tr.tokenValue ?? tr.value ?? 0);
    const tokenValue = Number.isFinite(rawTokenVal) ? Math.max(0, rawTokenVal) : 0;
    const dedupKey = `${network}:${hash}:${tokenAddress}:${from}:${to}:${tokenValue}`;
    if (tokenMap.has(dedupKey)) {
      duplicateTokenSkipped += 1;
      continue;
    }
    const rawTs = tr.rawTimestamp !== undefined ? tr.rawTimestamp : tr.timestamp;
    const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN;
    const timestampMissing = Boolean(tr.timestampMissing) || Number.isNaN(parsedMs);
    const direction =
      tr.direction === 'incoming' || tr.direction === 'outgoing'
        ? tr.direction
        : to === walletLower && from !== walletLower
          ? 'incoming'
          : 'outgoing';

    tokenMap.set(dedupKey, {
      hash,
      network,
      from,
      to,
      direction,
      tokenSymbol: (tr.tokenSymbol || tr.asset || 'ERC20').trim(),
      tokenAddress,
      tokenValue: Number(tokenValue.toFixed(8)),
      timestamp: timestampMissing ? null : new Date(parsedMs).toISOString(),
      timestampMs: timestampMissing ? null : parsedMs,
      timestampMissing,
    });
  }

  return {
    nativeTransactions: Array.from(nativeMap.values()),
    erc20Transfers: Array.from(tokenMap.values()),
    duplicateNativeSkipped,
    duplicateTokenSkipped,
  };
}

function buildValueDistribution(confirmedTxs, unit = 'ETH') {
  const buckets = [
    { range: `0 ${unit}`, min: 0, max: 0, inclusiveZero: true, count: 0, volumeEth: 0 },
    { range: `>0 – 0.01 ${unit}`, min: 0, max: 0.01, count: 0, volumeEth: 0 },
    { range: `0.01 – 0.1 ${unit}`, min: 0.01, max: 0.1, count: 0, volumeEth: 0 },
    { range: `0.1 – 1 ${unit}`, min: 0.1, max: 1, count: 0, volumeEth: 0 },
    { range: `1 – 10 ${unit}`, min: 1, max: 10, count: 0, volumeEth: 0 },
    { range: `10 – 100 ${unit}`, min: 10, max: 100, count: 0, volumeEth: 0 },
    { range: `> 100 ${unit}`, min: 100, max: Number.POSITIVE_INFINITY, count: 0, volumeEth: 0 },
  ];

  for (const tx of confirmedTxs) {
    const v = tx.valueEth;
    if (v === 0) {
      buckets[0].count += 1;
      continue;
    }
    for (let i = 1; i < buckets.length; i += 1) {
      const b = buckets[i];
      if (v > b.min && v <= b.max) {
        b.count += 1;
        b.volumeEth = Number((b.volumeEth + v).toFixed(6));
        break;
      }
    }
  }

  return buckets.map(({ range, count, volumeEth }) => ({ range, count, volumeEth }));
}

function buildTimeSeriesAndFrequency(validTimestampTxs, avgTxPerDay) {
  if (validTimestampTxs.length === 0) {
    return {
      activityOverTime: [],
      volumeOverTime: [],
      activityFrequency: [],
      activeDaysCount: 0,
      inactiveDaysCount: 0,
      longestGapDays: 0,
      inactiveGapsCount: 0,
      activePeriods: [],
      inactivePeriods: [],
      recentWindowComparison: {
        available: false,
        currentPeriodCount: 0,
        previousPeriodCount: null,
        changePct: null,
        basis: 'insufficient_history',
      },
    };
  }

  const sorted = [...validTimestampTxs].sort((a, b) => a.timestampMs - b.timestampMs);
  const byDay = new Map();

  for (const tx of sorted) {
    const dayKey = tx.timestamp.slice(0, 10);
    const existing = byDay.get(dayKey) || {
      date: dayKey,
      txCount: 0,
      incomingCount: 0,
      outgoingCount: 0,
      totalVolumeEth: 0,
      incomingEth: 0,
      outgoingEth: 0,
    };

    existing.txCount += 1;
    existing.totalVolumeEth = Number((existing.totalVolumeEth + tx.valueEth).toFixed(6));
    if (tx.direction === 'incoming') {
      existing.incomingCount += 1;
      existing.incomingEth = Number((existing.incomingEth + tx.valueEth).toFixed(6));
    } else {
      existing.outgoingCount += 1;
      existing.outgoingEth = Number((existing.outgoingEth + tx.valueEth).toFixed(6));
    }
    byDay.set(dayKey, existing);
  }

  const dailySeries = Array.from(byDay.values());
  const firstMs = sorted[0].timestampMs;
  const lastMs = sorted[sorted.length - 1].timestampMs;
  const totalCalendarDays = Math.max(
    1,
    Math.floor((Date.parse(`${dailySeries[dailySeries.length - 1].date}T00:00:00Z`) - Date.parse(`${dailySeries[0].date}T00:00:00Z`)) / DAY_MS) + 1
  );
  const activeDaysCount = dailySeries.length;
  const inactiveDaysCount = Math.max(0, totalCalendarDays - activeDaysCount);

  // Detect inactive gaps between consecutive transactions
  let longestGapDays = 0;
  let longestGapStart = null;
  let longestGapEnd = null;
  const inactivePeriods = [];

  for (let i = 1; i < sorted.length; i += 1) {
    const gapDays = (sorted[i].timestampMs - sorted[i - 1].timestampMs) / DAY_MS;
    if (gapDays > longestGapDays) {
      longestGapDays = Number(gapDays.toFixed(1));
      longestGapStart = sorted[i - 1].timestamp;
      longestGapEnd = sorted[i].timestamp;
    }
    if (gapDays >= 7) {
      inactivePeriods.push({
        start: sorted[i - 1].timestamp,
        end: sorted[i].timestamp,
        gapDays: Number(gapDays.toFixed(1)),
      });
    }
  }

  const topActiveDays = [...dailySeries]
    .sort((a, b) => b.txCount - a.txCount)
    .slice(0, 5)
    .map((d) => ({ date: d.date, txCount: d.txCount, volumeEth: d.totalVolumeEth }));

  // Build frequency series (daily if span <= 60 days, else weekly buckets) for clear visualization
  const spanDays = (lastMs - firstMs) / DAY_MS;
  const useWeekly = spanDays > 60;
  const freqMap = new Map();

  if (!useWeekly) {
    const startDayMs = Date.parse(`${dailySeries[0].date}T00:00:00Z`);
    const endDayMs = Date.parse(`${dailySeries[dailySeries.length - 1].date}T00:00:00Z`);
    const maxBuckets = Math.min(61, Math.floor((endDayMs - startDayMs) / DAY_MS) + 1);
    for (let i = 0; i < maxBuckets; i += 1) {
      const dIso = new Date(startDayMs + i * DAY_MS).toISOString().slice(0, 10);
      const dayEntry = byDay.get(dIso);
      freqMap.set(dIso, {
        period: dIso,
        label: dIso.slice(5),
        txCount: dayEntry ? dayEntry.txCount : 0,
        avgBaseline: avgTxPerDay ?? 0,
      });
    }
  } else {
    for (const dayEntry of dailySeries) {
      const ms = Date.parse(`${dayEntry.date}T00:00:00Z`);
      const weekStartMs = ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS;
      const weekKey = new Date(weekStartMs).toISOString().slice(0, 10);
      const cur = freqMap.get(weekKey) || {
        period: weekKey,
        label: weekKey,
        txCount: 0,
        avgBaseline: Number(((avgTxPerDay || 0) * 7).toFixed(2)),
      };
      cur.txCount += dayEntry.txCount;
      freqMap.set(weekKey, cur);
    }
  }

  // Recent vs previous observation window comparison (split observed span in half when >= 2 days & >= 4 txs)
  let recentWindowComparison = {
    available: false,
    currentPeriodCount: sorted.length,
    previousPeriodCount: null,
    changePct: null,
    basis: 'insufficient_history',
  };

  if (sorted.length >= 4 && spanDays >= 2) {
    const midpointMs = firstMs + (lastMs - firstMs) / 2;
    let firstHalf = 0;
    let secondHalf = 0;
    for (const tx of sorted) {
      if (tx.timestampMs < midpointMs) firstHalf += 1;
      else secondHalf += 1;
    }
    if (firstHalf > 0) {
      const changePct = Number((((secondHalf - firstHalf) / firstHalf) * 100).toFixed(1));
      recentWindowComparison = {
        available: true,
        currentPeriodCount: secondHalf,
        previousPeriodCount: firstHalf,
        changePct,
        basis: 'observed_window_halves',
      };
    }
  }

  return {
    activityOverTime: dailySeries.map((d) => ({
      date: d.date,
      txCount: d.txCount,
      incomingCount: d.incomingCount,
      outgoingCount: d.outgoingCount,
    })),
    volumeOverTime: dailySeries.map((d) => ({
      date: d.date,
      totalVolumeEth: d.totalVolumeEth,
      incomingEth: d.incomingEth,
      outgoingEth: d.outgoingEth,
    })),
    activityFrequency: Array.from(freqMap.values()),
    activeDaysCount,
    inactiveDaysCount,
    longestGapDays,
    longestGapStart,
    longestGapEnd,
    inactiveGapsCount: inactivePeriods.length,
    activePeriods: topActiveDays,
    inactivePeriods: inactivePeriods.sort((a, b) => b.gapDays - a.gapDays).slice(0, 5),
    recentWindowComparison,
  };
}

function classifyWalletBehavior({
  totalTransactions,
  totalCounterparties,
  incomingTransactions,
  outgoingTransactions,
  totalTransactionVolume,
  incomingVolume,
  outgoingVolume,
  avgTransactionsPerDay,
  observedDays,
  activeDaysCount,
  daysSinceLastTransaction,
  lastTransactionDate,
  contractInteractionCount,
  erc20TransferCount,
  dormancyDays = DEFAULT_DORMANCY_DAYS,
  unit = 'ETH',
}) {
  if (totalTransactions < 3) {
    return {
      status: 'insufficient_data',
      primaryLabel: 'Insufficient Data for Classification',
      dormancyThresholdDays: dormancyDays,
      highVolumeThresholdEth: HIGH_VOLUME_THRESHOLD_ETH,
      classifications: [],
      reason: `Only ${totalTransactions} confirmed transaction${totalTransactions === 1 ? '' : 's'} observed; at least 3 confirmed transactions are required for behavioral classification.`,
    };
  }

  const classifications = [];
  const txPerDay = avgTransactionsPerDay ?? 0;

  // 1. Highly Active Wallet
  const isHighlyActive = txPerDay >= 5 || (totalTransactions >= 50 && observedDays <= 30);
  if (isHighlyActive) {
    classifications.push({
      id: 'highly_active',
      label: 'Highly Active Wallet',
      category: 'Activity Cadence',
      reason: `Recorded ${txPerDay} tx/day across ${totalTransactions} confirmed transactions over ${observedDays} observed day(s) (threshold: >= 5 tx/day or >= 50 txs within 30 days).`,
    });
  }

  // 4. Dormant Wallet
  const isDormant =
    lastTransactionDate !== null &&
    daysSinceLastTransaction !== null &&
    daysSinceLastTransaction >= dormancyDays;
  if (isDormant) {
    classifications.push({
      id: 'dormant',
      label: 'Dormant Wallet',
      category: 'Recency',
      reason: `Most recent transaction occurred ${daysSinceLastTransaction} days ago (${lastTransactionDate.slice(0, 10)}), exceeding the ${dormancyDays}-day inactivity threshold.`,
    });
  }

  // 2. Regular Wallet
  const isRegular =
    !isHighlyActive &&
    !isDormant &&
    (txPerDay >= 0.2 || (activeDaysCount >= 5 && totalTransactions >= 10));
  if (isRegular) {
    classifications.push({
      id: 'regular',
      label: 'Regular Wallet',
      category: 'Activity Cadence',
      reason: `Maintains steady activity at ${txPerDay} tx/day across ${activeDaysCount} active calendar day(s) without prolonged recent dormancy.`,
    });
  }

  // 3. Occasional Wallet
  const isOccasional = !isHighlyActive && !isRegular;
  if (isOccasional) {
    classifications.push({
      id: 'occasional',
      label: 'Occasional Wallet',
      category: 'Activity Cadence',
      reason: `Infrequent transfer cadence averaging ${txPerDay} tx/day across ${totalTransactions} confirmed transactions over ${observedDays} observed day(s) (below 0.2 tx/day regular threshold).`,
    });
  }

  // 5. High-Volume Wallet
  if (totalTransactionVolume >= HIGH_VOLUME_THRESHOLD_ETH) {
    classifications.push({
      id: 'high_volume',
      label: 'High-Volume Wallet',
      category: 'Volume Profile',
      reason: `Cumulative native transfer volume of ${totalTransactionVolume.toFixed(4)} ${unit} (${incomingVolume.toFixed(4)} ${unit} in, ${outgoingVolume.toFixed(4)} ${unit} out) exceeds the documented ${HIGH_VOLUME_THRESHOLD_ETH} ${unit} threshold.`,
    });
  }

  // 6. Exchange-Like Activity
  if (
    totalCounterparties >= 25 &&
    totalTransactions >= 50 &&
    txPerDay >= 3 &&
    incomingTransactions >= 5 &&
    outgoingTransactions >= 5
  ) {
    classifications.push({
      id: 'exchange_like',
      label: 'Exchange-Like Activity',
      category: 'Structural Pattern',
      reason: `High counterparty breadth (${totalCounterparties} unique addresses >= 25) with bidirectional throughput (${incomingTransactions} incoming, ${outgoingTransactions} outgoing at ${txPerDay} tx/day). Note: Structural pattern only; does not attribute real-world ownership or confirm an exchange.`,
    });
  }

  // 7. Contract-Interacting Wallet
  const contractShare = totalTransactions > 0 ? contractInteractionCount / totalTransactions : 0;
  if (
    contractInteractionCount >= 3 &&
    (contractShare >= 0.3 || erc20TransferCount >= 5)
  ) {
    classifications.push({
      id: 'contract_interacting',
      label: 'Contract-Interacting Wallet',
      category: 'Execution Profile',
      reason: `${contractInteractionCount} native transactions (${(contractShare * 100).toFixed(1)}%) involve smart contract calls or deployments${erc20TransferCount > 0 ? `, alongside ${erc20TransferCount} ERC-20 token transfers` : ''}.`,
    });
  }

  return {
    status: 'classified',
    primaryLabel: classifications[0]?.label || 'Occasional Wallet',
    dormancyThresholdDays: dormancyDays,
    highVolumeThresholdEth: HIGH_VOLUME_THRESHOLD_ETH,
    classifications,
    reason: `Evaluated ${classifications.length} behavioral classification rule${classifications.length === 1 ? '' : 's'} over ${totalTransactions} confirmed transactions.`,
  };
}

function generateBehavioralInsights({
  totalTransactions,
  failedTransactions,
  totalCounterparties,
  incomingTransactions,
  outgoingTransactions,
  incomingVolume,
  outgoingVolume,
  netFlow,
  averageTransactionValue,
  medianTransactionValue,
  topCounterparties,
  largeTransactions,
  recentWindowComparison,
  longestGapDays,
  daysSinceLastTransaction,
  contractInteractionCount,
  erc20TransferCount,
  partialHistory,
  provider,
  unit,
}) {
  const insights = [];

  if (totalTransactions === 0) {
    insights.push({
      id: 'insight-empty',
      title: 'No Confirmed Native Transfers Observed',
      category: 'Coverage',
      statement:
        failedTransactions > 0
          ? `No confirmed native ${unit} transfers were found; ${failedTransactions} failed transaction(s) were excluded from transfer metrics.`
          : 'No confirmed native transactions were returned for the selected wallet and date filter.',
      explanation: 'Calculated directly from filtered provider transaction records.',
      metricValue: `0 confirmed (${failedTransactions} failed)`,
    });
    return insights;
  }

  // 1. Unique counterparties & concentration
  insights.push({
    id: 'insight-counterparties',
    title: 'Counterparty Network Breadth',
    category: 'Counterparties',
    statement: `This wallet has interacted with ${totalCounterparties} unique address${totalCounterparties === 1 ? '' : 'es'} across ${totalTransactions} confirmed native transactions.`,
    explanation:
      'Unique addresses are counted by normalizing sender/recipient addresses across confirmed native transfers (excluding the wallet itself).',
    metricValue: `${totalCounterparties} unique addresses`,
  });

  if (topCounterparties.length > 0 && totalTransactions >= 4) {
    const top3Count = topCounterparties
      .slice(0, 3)
      .reduce((acc, cp) => acc + cp.transactionCount, 0);
    const top3Pct = Number(((top3Count / totalTransactions) * 100).toFixed(1));
    const top1 = topCounterparties[0];
    const top1Pct = Number(((top1.transactionCount / totalTransactions) * 100).toFixed(1));

    if (top3Pct >= 60) {
      insights.push({
        id: 'insight-concentration',
        title: 'Concentrated Counterparty Group',
        category: 'Counterparties',
        statement: `The wallet frequently interacts with a small group of counterparties: its top ${Math.min(3, topCounterparties.length)} addresses account for ${top3Pct}% (${top3Count} of ${totalTransactions}) of native transactions.`,
        explanation: `Top address ${top1.shortAddress} alone accounts for ${top1.transactionCount} transactions (${top1Pct}%). Frequent interaction reflects usage pattern, not suspicious intent.`,
        metricValue: `${top3Pct}% in top 3`,
      });
    } else {
      insights.push({
        id: 'insight-distributed-cp',
        title: 'Distributed Counterparty Pattern',
        category: 'Counterparties',
        statement: `Interactions are spread across ${totalCounterparties} counterparties, with the most frequent address (${top1.shortAddress}) representing ${top1Pct}% (${top1.transactionCount} of ${totalTransactions}) of transactions.`,
        explanation: 'Calculated as (transactions with top counterparty / total confirmed native transactions).',
        metricValue: `${top1Pct}% top share`,
      });
    }
  }

  // 2. Incoming vs outgoing share
  const inPct = Number(((incomingTransactions / totalTransactions) * 100).toFixed(1));
  const outPct = Number(((outgoingTransactions / totalTransactions) * 100).toFixed(1));
  if (outgoingTransactions > incomingTransactions) {
    insights.push({
      id: 'insight-direction',
      title: 'Outgoing-Dominant Transaction Share',
      category: 'Flow Direction',
      statement: `Outgoing transactions account for ${outPct}% of the total transaction count (${outgoingTransactions} outgoing vs ${incomingTransactions} incoming).`,
      explanation: 'Calculated as (outgoing confirmed transfers / total confirmed transfers) * 100.',
      metricValue: `${outPct}% outgoing`,
    });
  } else if (incomingTransactions > outgoingTransactions) {
    insights.push({
      id: 'insight-direction',
      title: 'Incoming-Dominant Transaction Share',
      category: 'Flow Direction',
      statement: `Incoming transactions account for ${inPct}% of the total transaction count (${incomingTransactions} incoming vs ${outgoingTransactions} outgoing).`,
      explanation: 'Calculated as (incoming confirmed transfers / total confirmed transfers) * 100.',
      metricValue: `${inPct}% incoming`,
    });
  } else {
    insights.push({
      id: 'insight-direction',
      title: 'Balanced Incoming and Outgoing Count',
      category: 'Flow Direction',
      statement: `Transaction counts are evenly split between incoming (${incomingTransactions}, 50%) and outgoing (${outgoingTransactions}, 50%) transfers.`,
      explanation: 'Calculated from confirmed native transaction direction counts.',
      metricValue: '50% / 50%',
    });
  }

  // 3. Net flow
  const flowSign = netFlow >= 0 ? '+' : '';
  insights.push({
    id: 'insight-netflow',
    title: 'Native Asset Net Flow',
    category: 'Volume',
    statement: `Net native flow over the observed period is ${flowSign}${netFlow.toFixed(4)} ${unit} (${incomingVolume.toFixed(4)} ${unit} received vs ${outgoingVolume.toFixed(4)} ${unit} sent).`,
    explanation: `Calculated as incoming ${unit} volume minus outgoing ${unit} volume across confirmed native transfers.`,
    metricValue: `${flowSign}${netFlow.toFixed(4)} ${unit}`,
  });

  // 4. Activity frequency shift
  if (recentWindowComparison.available && recentWindowComparison.changePct !== null) {
    const pct = recentWindowComparison.changePct;
    const directionWord = pct > 10 ? 'increased' : pct < -10 ? 'decreased' : 'remained relatively steady';
    insights.push({
      id: 'insight-cadence-shift',
      title: 'Observation Period Cadence Comparison',
      category: 'Activity Frequency',
      statement:
        pct > 10 || pct < -10
          ? `The wallet's activity has ${directionWord} by ${Math.abs(pct)}% compared with the earlier half of the observed window (${recentWindowComparison.currentPeriodCount} vs ${recentWindowComparison.previousPeriodCount} transactions).`
          : `The wallet's activity has remained steady across both halves of the observed window (${recentWindowComparison.currentPeriodCount} vs ${recentWindowComparison.previousPeriodCount} transactions, ${pct}% change).`,
      explanation: 'Compares confirmed transaction counts in the second half vs first half of the observed timestamp span.',
      metricValue: `${pct >= 0 ? '+' : ''}${pct}%`,
    });
  }

  // 5. Large transaction vs wallet history
  if (largeTransactions.length > 0 && averageTransactionValue !== null) {
    const largest = largeTransactions[0];
    insights.push({
      id: 'insight-large-tx',
      title: 'Historically Large Transfer Observed',
      category: 'Transaction Values',
      statement: `A large transaction of ${largest.valueEth.toFixed(4)} ${unit} was detected compared with the wallet's historical average (${averageTransactionValue.toFixed(4)} ${unit}) and median (${(medianTransactionValue ?? 0).toFixed(4)} ${unit}).`,
      explanation: `Flagged purely as a statistical outlier (>= 3x mean and >= 5x median within this wallet's own history); this does not indicate fraudulent activity.`,
      metricValue: `${largest.valueEth.toFixed(4)} ${unit}`,
    });
  }

  // 6. Contract interactions / ERC-20 separation / dormancy / failed txs / partial history
  if (contractInteractionCount > 0 || erc20TransferCount > 0) {
    const share = ((contractInteractionCount / totalTransactions) * 100).toFixed(1);
    insights.push({
      id: 'insight-contracts',
      title: 'Smart Contract & Token Activity',
      category: 'Execution Profile',
      statement: `${contractInteractionCount} native transaction(s) (${share}%) involved smart contract interactions${erc20TransferCount > 0 ? `, and ${erc20TransferCount} ERC-20 token transfers were observed separately` : ''}.`,
      explanation: `Contract calls are identified from non-empty calldata or contract deployments; ERC-20 token quantities are never summed into ${unit} totals.`,
      metricValue: `${share}% contract calls`,
    });
  }

  if (daysSinceLastTransaction !== null && daysSinceLastTransaction >= DEFAULT_DORMANCY_DAYS) {
    insights.push({
      id: 'insight-dormancy',
      title: 'Extended Recent Inactivity',
      category: 'Activity Frequency',
      statement: `No transactions have been observed in the last ${daysSinceLastTransaction} days (longest historical gap between transfers: ${longestGapDays} days).`,
      explanation: 'Measured from the latest valid transaction timestamp to profile generation time.',
      metricValue: `${daysSinceLastTransaction} days inactive`,
    });
  }

  if (failedTransactions > 0) {
    insights.push({
      id: 'insight-failed',
      title: 'Failed Transactions Excluded from Volume',
      category: 'Data Hygiene',
      statement: `${failedTransactions} failed/reverted transaction(s) were excluded from successful transfer volume, average, and median calculations.`,
      explanation: 'Only confirmed transactions contribute to transferred value and counterparty volume totals.',
      metricValue: `${failedTransactions} failed`,
    });
  }

  if (partialHistory) {
    insights.push({
      id: 'insight-partial',
      title: 'Partial Historical Coverage',
      category: 'Coverage',
      statement: `This profile reflects partial transaction history due to provider pagination limits (${provider}). Metrics describe the retrieved window only.`,
      explanation: 'Blockchain providers cap per-query transfer counts; older transactions beyond the cap are not reflected.',
      metricValue: 'Partial history',
    });
  }

  return insights;
}

/**
 * Pure computation engine: builds a complete Wallet Intelligence Profile from transaction arrays.
 */
function buildWalletIntelligenceProfile({
  walletAddress,
  blockchain = 'ethereum',
  nativeTransactions = [],
  erc20Transfers = [],
  provider = 'etherscan',
  truncated = false,
  tokenStatus = 'ok',
  tokenTruncated = false,
  dateRange = null,
  dormancyDays = DEFAULT_DORMANCY_DAYS,
}) {
  const walletLower = walletAddress.toLowerCase();
  const unit = CHAIN_SYMBOLS[blockchain] || 'ETH';
  const parsedRange = parseDateRange(dateRange);

  const normalized = normalizeProfileTransactions(
    nativeTransactions,
    erc20Transfers,
    walletLower,
    blockchain
  );

  // Apply date range filter if requested (records missing timestamps are excluded from ranged windows)
  const inRangeNative =
    parsedRange.startMs !== null || parsedRange.endMs !== null
      ? normalized.nativeTransactions.filter((tx) => {
          if (tx.timestampMs === null) return false;
          if (parsedRange.startMs !== null && tx.timestampMs < parsedRange.startMs) return false;
          if (parsedRange.endMs !== null && tx.timestampMs > parsedRange.endMs) return false;
          return true;
        })
      : normalized.nativeTransactions;

  const inRangeTokens =
    parsedRange.startMs !== null || parsedRange.endMs !== null
      ? normalized.erc20Transfers.filter((tr) => {
          if (tr.timestampMs === null) return false;
          if (parsedRange.startMs !== null && tr.timestampMs < parsedRange.startMs) return false;
          if (parsedRange.endMs !== null && tr.timestampMs > parsedRange.endMs) return false;
          return true;
        })
      : normalized.erc20Transfers;

  const failedTransactionsList = inRangeNative.filter((tx) => tx.status === 'failed');
  const confirmedNative = inRangeNative.filter((tx) => tx.status !== 'failed');
  const missingTimestampTxs = confirmedNative.filter((tx) => tx.timestampMissing || tx.timestampMs === null);
  const validTimestampTxs = confirmedNative.filter((tx) => !tx.timestampMissing && tx.timestampMs !== null);

  let incomingTransactions = 0;
  let outgoingTransactions = 0;
  let incomingVolume = 0;
  let outgoingVolume = 0;
  let contractInteractionCount = 0;
  const allValues = [];
  const incomingValues = [];
  const outgoingValues = [];

  const cpMap = new Map();
  const incomingCpSet = new Set();
  const outgoingCpSet = new Set();

  for (const tx of confirmedNative) {
    const val = tx.valueEth;
    allValues.push(val);
    if (tx.isContractInteraction) contractInteractionCount += 1;

    const isIncoming = tx.direction === 'incoming';
    const cpAddress = isIncoming ? tx.from : tx.to;

    if (isIncoming) {
      incomingTransactions += 1;
      incomingVolume += val;
      incomingValues.push(val);
      if (cpAddress && cpAddress !== walletLower) incomingCpSet.add(cpAddress);
    } else {
      outgoingTransactions += 1;
      outgoingVolume += val;
      outgoingValues.push(val);
      if (cpAddress && cpAddress !== walletLower) outgoingCpSet.add(cpAddress);
    }

    if (cpAddress && cpAddress !== walletLower) {
      const existing = cpMap.get(cpAddress) || {
        walletAddress: cpAddress,
        shortAddress: shortenAddress(cpAddress),
        transactionCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        totalInteractionVolume: 0,
        incomingVolume: 0,
        outgoingVolume: 0,
        firstInteractionDate: null,
        lastInteractionDate: null,
        _firstMs: null,
        _lastMs: null,
        isContractInteraction: false,
        erc20InteractionCount: 0,
      };

      existing.transactionCount += 1;
      existing.totalInteractionVolume = Number((existing.totalInteractionVolume + val).toFixed(6));
      if (isIncoming) {
        existing.incomingCount += 1;
        existing.incomingVolume = Number((existing.incomingVolume + val).toFixed(6));
      } else {
        existing.outgoingCount += 1;
        existing.outgoingVolume = Number((existing.outgoingVolume + val).toFixed(6));
      }
      if (tx.isContractInteraction) existing.isContractInteraction = true;

      if (tx.timestampMs !== null) {
        if (existing._firstMs === null || tx.timestampMs < existing._firstMs) {
          existing._firstMs = tx.timestampMs;
          existing.firstInteractionDate = tx.timestamp;
        }
        if (existing._lastMs === null || tx.timestampMs > existing._lastMs) {
          existing._lastMs = tx.timestampMs;
          existing.lastInteractionDate = tx.timestamp;
        }
      }

      cpMap.set(cpAddress, existing);
    }
  }

  // Summarize ERC-20 token activity completely separate from native ETH
  const tokenSummaryMap = new Map();
  for (const tr of inRangeTokens) {
    const cpAddress = tr.direction === 'incoming' ? tr.from : tr.to;
    if (cpAddress && cpAddress !== walletLower && cpMap.has(cpAddress)) {
      cpMap.get(cpAddress).erc20InteractionCount += 1;
    }

    const tokenKey = tr.tokenAddress || tr.tokenSymbol;
    const tok = tokenSummaryMap.get(tokenKey) || {
      tokenSymbol: tr.tokenSymbol,
      tokenAddress: tr.tokenAddress || null,
      transferCount: 0,
      incomingCount: 0,
      outgoingCount: 0,
      incomingAmount: 0,
      outgoingAmount: 0,
    };
    tok.transferCount += 1;
    if (tr.direction === 'incoming') {
      tok.incomingCount += 1;
      tok.incomingAmount = Number((tok.incomingAmount + tr.tokenValue).toFixed(6));
    } else {
      tok.outgoingCount += 1;
      tok.outgoingAmount = Number((tok.outgoingAmount + tr.tokenValue).toFixed(6));
    }
    tokenSummaryMap.set(tokenKey, tok);
  }

  const totalTransactions = confirmedNative.length;
  const totalCounterparties = cpMap.size;
  const totalTransactionVolume = Number((incomingVolume + outgoingVolume).toFixed(6));
  const incomingVolumeRounded = Number(incomingVolume.toFixed(6));
  const outgoingVolumeRounded = Number(outgoingVolume.toFixed(6));
  const netFlow = Number((incomingVolume - outgoingVolume).toFixed(6));

  const averageTransactionValue =
    totalTransactions > 0 ? roundEth(totalTransactionVolume / totalTransactions) : null;
  const averageIncomingValue =
    incomingTransactions > 0 ? roundEth(incomingVolume / incomingTransactions) : null;
  const averageOutgoingValue =
    outgoingTransactions > 0 ? roundEth(outgoingVolume / outgoingTransactions) : null;
  const medianTransactionValue = calculateMedian(allValues);
  const maxTransactionValue = allValues.length > 0 ? roundEth(Math.max(...allValues)) : null;
  const minTransactionValue = allValues.length > 0 ? roundEth(Math.min(...allValues)) : null;

  // Safe ratio handling (never divide by zero)
  const txRatio =
    outgoingTransactions > 0
      ? Number((incomingTransactions / outgoingTransactions).toFixed(2))
      : null;
  const volumeRatio =
    outgoingVolume > 0 ? Number((incomingVolume / outgoingVolume).toFixed(2)) : null;

  // Timestamps & duration
  const sortedValid = [...validTimestampTxs].sort((a, b) => a.timestampMs - b.timestampMs);
  const firstTransactionDate = sortedValid.length > 0 ? sortedValid[0].timestamp : null;
  const lastTransactionDate =
    sortedValid.length > 0 ? sortedValid[sortedValid.length - 1].timestamp : null;

  const spanMs =
    sortedValid.length >= 2
      ? sortedValid[sortedValid.length - 1].timestampMs - sortedValid[0].timestampMs
      : 0;
  const observedDays =
    sortedValid.length > 0 ? Math.max(1, Number((spanMs / DAY_MS).toFixed(2))) : null;
  const observedWeeks =
    sortedValid.length > 0 ? Math.max(1, Number((spanMs / (7 * DAY_MS)).toFixed(2))) : null;

  const avgTransactionsPerDay =
    observedDays !== null ? Number((sortedValid.length / observedDays).toFixed(2)) : null;
  const avgTransactionsPerWeek =
    observedWeeks !== null ? Number((sortedValid.length / observedWeeks).toFixed(2)) : null;

  const daysSinceLastTransaction =
    sortedValid.length > 0
      ? Math.max(
          0,
          Math.floor((Date.now() - sortedValid[sortedValid.length - 1].timestampMs) / DAY_MS)
        )
      : null;

  const timeSeries = buildTimeSeriesAndFrequency(sortedValid, avgTransactionsPerDay);

  // Unusually large transactions relative to wallet's own history
  const stdDev = calculateStdDev(allValues, averageTransactionValue);
  const largeTransactions = [];
  if (totalTransactions >= 4 && averageTransactionValue !== null && averageTransactionValue > 0) {
    const outlierThreshold = Math.max(
      averageTransactionValue * 3,
      (medianTransactionValue ?? 0) * 5,
      averageTransactionValue + 2 * stdDev
    );
    for (const tx of confirmedNative) {
      if (tx.valueEth > 0 && tx.valueEth >= outlierThreshold) {
        largeTransactions.push({
          hash: tx.hash,
          timestamp: tx.timestamp,
          direction: tx.direction,
          valueEth: tx.valueEth,
          counterparty: tx.direction === 'incoming' ? tx.from : tx.to,
          ratioToAverage: Number((tx.valueEth / averageTransactionValue).toFixed(2)),
          ratioToMedian:
            medianTransactionValue && medianTransactionValue > 0
              ? Number((tx.valueEth / medianTransactionValue).toFixed(2))
              : null,
        });
      }
    }
    largeTransactions.sort((a, b) => b.valueEth - a.valueEth);
  }

  // Sort counterparties by tx count desc, then volume desc
  const topCounterparties = Array.from(cpMap.values())
    .sort(
      (a, b) =>
        b.transactionCount - a.transactionCount ||
        b.totalInteractionVolume - a.totalInteractionVolume
    )
    .slice(0, MAX_STORED_COUNTERPARTIES)
    .map(({ _firstMs, _lastMs, ...rest }) => rest);

  const partialReasons = [];
  if (truncated) {
    partialReasons.push(
      `Provider response reached the configured limit (${normalized.nativeTransactions.length} native transactions); earlier history is not included.`
    );
  }
  if (tokenTruncated) {
    partialReasons.push('ERC-20 token transfer history was capped at the provider page limit.');
  }
  if (tokenStatus === 'rate_limited') {
    partialReasons.push('ERC-20 token transfer lookup was skipped due to provider rate limits.');
  }
  if (missingTimestampTxs.length > 0) {
    partialReasons.push(
      `${missingTimestampTxs.length} transaction(s) lacked valid provider timestamps and were excluded from time-series metrics.`
    );
  }
  if (parsedRange.preset !== 'all') {
    partialReasons.push(`Filtered to custom/preset observation window (${parsedRange.preset}).`);
  }

  const partialHistory = Boolean(truncated || tokenTruncated || missingTimestampTxs.length > 0);

  const activityClassification = classifyWalletBehavior({
    totalTransactions,
    totalCounterparties,
    incomingTransactions,
    outgoingTransactions,
    totalTransactionVolume,
    incomingVolume: incomingVolumeRounded,
    outgoingVolume: outgoingVolumeRounded,
    avgTransactionsPerDay,
    observedDays: observedDays ?? 0,
    activeDaysCount: timeSeries.activeDaysCount,
    daysSinceLastTransaction,
    lastTransactionDate,
    contractInteractionCount,
    erc20TransferCount: inRangeTokens.length,
    dormancyDays,
    unit,
  });

  const behavioralInsights = generateBehavioralInsights({
    totalTransactions,
    failedTransactions: failedTransactionsList.length,
    totalCounterparties,
    incomingTransactions,
    outgoingTransactions,
    incomingVolume: incomingVolumeRounded,
    outgoingVolume: outgoingVolumeRounded,
    netFlow,
    averageTransactionValue,
    medianTransactionValue,
    topCounterparties,
    largeTransactions,
    recentWindowComparison: timeSeries.recentWindowComparison,
    longestGapDays: timeSeries.longestGapDays,
    daysSinceLastTransaction,
    contractInteractionCount,
    erc20TransferCount: inRangeTokens.length,
    partialHistory,
    provider,
    unit,
  });

  const valueDistribution = buildValueDistribution(confirmedNative, unit);

  const chartData = {
    activityOverTime: timeSeries.activityOverTime,
    incomingVsOutgoing: {
      counts: [
        { name: 'Incoming', value: incomingTransactions, color: '#14B8A6' },
        { name: 'Outgoing', value: outgoingTransactions, color: '#38BDF8' },
      ],
      volume: [
        { name: 'Incoming', value: incomingVolumeRounded, color: '#14B8A6' },
        { name: 'Outgoing', value: outgoingVolumeRounded, color: '#38BDF8' },
      ],
    },
    volumeOverTime: timeSeries.volumeOverTime,
    topCounterparties: topCounterparties.slice(0, 10).map((cp) => ({
      walletAddress: cp.walletAddress,
      shortAddress: cp.shortAddress,
      transactionCount: cp.transactionCount,
      incomingCount: cp.incomingCount,
      outgoingCount: cp.outgoingCount,
      totalInteractionVolume: cp.totalInteractionVolume,
    })),
    valueDistribution,
    activityFrequency: timeSeries.activityFrequency,
  };

  const activityDuration = {
    days: observedDays !== null ? Math.floor(spanMs / DAY_MS) : null,
    hours: sortedValid.length > 0 ? Math.floor(spanMs / (60 * 60 * 1000)) : null,
    observedWindowDays: observedDays,
    label: formatDurationLabel(spanMs, sortedValid.length),
  };

  const activityFrequency = {
    avgTransactionsPerDay,
    avgTransactionsPerWeek,
    activeDaysCount: timeSeries.activeDaysCount,
    inactiveDaysCount: timeSeries.inactiveDaysCount,
    longestGapDays: timeSeries.longestGapDays,
    longestGapStart: timeSeries.longestGapStart,
    longestGapEnd: timeSeries.longestGapEnd,
    inactiveGapsCount: timeSeries.inactiveGapsCount,
    daysSinceLastTransaction,
    activePeriods: timeSeries.activePeriods,
    inactivePeriods: timeSeries.inactivePeriods,
    recentWindowComparison: timeSeries.recentWindowComparison,
  };

  const valueStatistics = {
    unit,
    averageIncomingValue,
    averageOutgoingValue,
    overallAverageValue: averageTransactionValue,
    medianTransactionValue,
    maxTransactionValue,
    minTransactionValue,
    largeTransactions: largeTransactions.slice(0, 10),
  };

  const counterpartySummary = {
    totalUniqueCounterparties: totalCounterparties,
    incomingCounterpartiesCount: incomingCpSet.size,
    outgoingCounterpartiesCount: outgoingCpSet.size,
    mostFrequentCounterparty: topCounterparties[0] || null,
  };

  const flowAnalysis = {
    unit,
    incomingTransactions,
    outgoingTransactions,
    incomingVolume: incomingVolumeRounded,
    outgoingVolume: outgoingVolumeRounded,
    totalTransactionVolume,
    netFlow,
    txRatio,
    txRatioLabel:
      txRatio !== null
        ? `${txRatio}:1`
        : incomingTransactions > 0
          ? 'All Incoming (0 outgoing)'
          : 'N/A',
    volumeRatio,
    volumeRatioLabel:
      volumeRatio !== null
        ? `${volumeRatio}:1`
        : incomingVolume > 0
          ? 'All Incoming (0 outgoing)'
          : 'N/A',
    incomingTxSharePct:
      totalTransactions > 0 ? Number(((incomingTransactions / totalTransactions) * 100).toFixed(1)) : null,
    outgoingTxSharePct:
      totalTransactions > 0 ? Number(((outgoingTransactions / totalTransactions) * 100).toFixed(1)) : null,
    incomingVolumeSharePct:
      totalTransactionVolume > 0
        ? Number(((incomingVolume / totalTransactionVolume) * 100).toFixed(1))
        : null,
    outgoingVolumeSharePct:
      totalTransactionVolume > 0
        ? Number(((outgoingVolume / totalTransactionVolume) * 100).toFixed(1))
        : null,
  };

  const dataCoverage = {
    provider,
    partialHistory,
    truncated,
    tokenTruncated,
    tokenStatus,
    reasons: partialReasons,
    totalRetrievedNative: normalized.nativeTransactions.length,
    inRangeNativeCount: inRangeNative.length,
    confirmedNativeCount: totalTransactions,
    failedTransactionsCount: failedTransactionsList.length,
    missingTimestampCount: missingTimestampTxs.length,
    erc20TransferCount: inRangeTokens.length,
    contractInteractionCount,
    duplicateNativeSkipped: normalized.duplicateNativeSkipped,
    duplicateTokenSkipped: normalized.duplicateTokenSkipped,
    dateRangeApplied: {
      preset: parsedRange.preset,
      startDate: parsedRange.startDate,
      endDate: parsedRange.endDate,
    },
  };

  const tokenActivity = {
    totalTransfers: inRangeTokens.length,
    uniqueTokens: tokenSummaryMap.size,
    tokens: Array.from(tokenSummaryMap.values())
      .sort((a, b) => b.transferCount - a.transferCount)
      .slice(0, 20),
    note:
      inRangeTokens.length > 0
        ? `ERC-20 token transfer quantities are tracked per token symbol and never added to native ${unit} volume.`
        : `No ERC-20 token transfers observed in this window; metrics reflect native ${unit} transactions.`,
  };

  const generatedAt = new Date().toISOString();

  return {
    walletAddress: walletLower,
    shortAddress: shortenAddress(walletLower),
    blockchain,
    unit,
    totalTransactions,
    failedTransactions: failedTransactionsList.length,
    totalCounterparties,
    incomingTransactions,
    outgoingTransactions,
    incomingVolume: incomingVolumeRounded,
    outgoingVolume: outgoingVolumeRounded,
    totalTransactionVolume,
    netFlow,
    averageTransactionValue,
    medianTransactionValue,
    firstTransactionDate,
    lastTransactionDate,
    activityDuration,
    activityFrequency,
    valueStatistics,
    flowAnalysis,
    counterpartySummary,
    topCounterparties,
    activityClassification,
    behavioralInsights,
    chartData,
    tokenActivity,
    dataCoverage,
    generatedAt,
  };
}

function buildRiskSummaryFromAnalysis(analysisDoc) {
  if (!analysisDoc) return null;
  return {
    analysisId: analysisDoc._id ? analysisDoc._id.toString() : null,
    riskScore: analysisDoc.riskScore ?? null,
    riskCategory: analysisDoc.riskCategory || null,
    riskLevel: analysisDoc.riskLevel || null,
    modelVersion: analysisDoc.modelVersion || null,
    mlStatus: analysisDoc.mlStatus || null,
    totalObservedTransactions: analysisDoc.totalTransactions ?? null,
    analysisTimestamp:
      analysisDoc.analysisDate instanceof Date
        ? analysisDoc.analysisDate.toISOString()
        : analysisDoc.analysisDate || null,
    source: 'wallet_analysis',
  };
}

function buildProfileContentHash({
  walletAddress,
  blockchain,
  parsedRange,
  dormancyDays,
  analysisId,
  nativeTransactions,
  erc20Transfers,
}) {
  const txKeys = (nativeTransactions || [])
    .map((tx) => `${tx.hash || tx.transactionHash || ''}:${tx.valueEth ?? tx.value ?? 0}:${tx.status || ''}`)
    .sort();
  const tokenKeys = (erc20Transfers || [])
    .map((tr) => `${tr.hash || tr.transactionHash || ''}:${tr.tokenAddress || ''}:${tr.tokenValue ?? tr.value ?? 0}`)
    .sort();
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        walletAddress,
        blockchain,
        preset: parsedRange.preset,
        startDate: parsedRange.startDate,
        endDate: parsedRange.endDate,
        dormancyDays,
        analysisId: analysisId ? String(analysisId) : null,
        txKeys,
        tokenKeys,
      })
    )
    .digest('hex');
}

function formatProfileDocument(doc) {
  const m = doc.profileMetrics || {};
  return {
    success: true,
    profileId: doc._id ? doc._id.toString() : doc.profileId,
    analysisId: doc.analysisId ? doc.analysisId.toString() : null,
    riskSummary: doc.riskSummary || null,
    version: doc.version || 1,
    isLatest: doc.isLatest !== false,
    walletAddress: doc.walletAddress,
    shortAddress: shortenAddress(doc.walletAddress),
    blockchain: doc.blockchain,
    unit: m.unit || getNativeSymbol(doc.blockchain),
    dataSource: 'backend',
    totalTransactions: m.totalTransactions ?? 0,
    failedTransactions: m.failedTransactions ?? 0,
    totalCounterparties: m.totalCounterparties ?? 0,
    incomingTransactions: m.incomingTransactions ?? 0,
    outgoingTransactions: m.outgoingTransactions ?? 0,
    incomingVolume: m.incomingVolume ?? 0,
    outgoingVolume: m.outgoingVolume ?? 0,
    totalTransactionVolume: m.totalTransactionVolume ?? 0,
    netFlow: m.netFlow ?? 0,
    averageTransactionValue: m.averageTransactionValue ?? null,
    medianTransactionValue: m.medianTransactionValue ?? null,
    firstTransactionDate: m.firstTransactionDate ?? null,
    lastTransactionDate: m.lastTransactionDate ?? null,
    activityDuration: m.activityDuration || { days: null, hours: null, observedWindowDays: null, label: 'Unavailable' },
    activityFrequency: m.activityFrequency || {},
    valueStatistics: m.valueStatistics || {},
    flowAnalysis: m.flowAnalysis || {},
    counterpartySummary: m.counterpartySummary || {},
    topCounterparties: doc.topCounterparties || [],
    activityClassification: doc.activityClassification || {},
    behavioralInsights: doc.behavioralInsights || [],
    chartData: doc.chartData || {},
    tokenActivity: doc.tokenActivity || {},
    dataCoverage: doc.dataCoverage || {},
    dateRange: doc.dateRange || { preset: 'all', startDate: null, endDate: null },
    generatedAt:
      doc.generatedAt instanceof Date
        ? doc.generatedAt.toISOString()
        : doc.generatedAt || new Date().toISOString(),
  };
}

/**
 * Fetch live blockchain transactions (or reuse stored analysis transactions if requested),
 * compute the intelligence profile, and persist to MongoDB for authenticated users.
 */
async function generateAndPersistIntelligenceProfile({
  walletAddress,
  blockchain = 'ethereum',
  dateRange = null,
  analysisId = null,
  useStoredAnalysis = false,
  dormancyDays = DEFAULT_DORMANCY_DAYS,
  userId = null,
}) {
  const check = isValidWalletAddress(walletAddress, blockchain);
  if (!check.valid) {
    throw new AppError(check.error, 400);
  }
  const normalizedAddress = check.normalized;
  // Validate dateRange upfront before calling external provider
  const parsedRange = parseDateRange(dateRange);

  let fetched;
  let linkedAnalysis = null;

  if (analysisId) {
    if (!isValidObjectId(analysisId)) {
      throw new AppError('Invalid analysisId format.', 400);
    }
    if (userId) {
      const existingAnalysis = await WalletAnalysis.findById(analysisId).lean();
      if (!existingAnalysis) {
        throw new AppError('Referenced wallet analysis not found.', 404);
      }
      if (existingAnalysis.userId.toString() !== userId.toString()) {
        throw new AppError('You do not have permission to access this wallet analysis.', 403);
      }
      if (
        existingAnalysis.walletAddress === normalizedAddress &&
        existingAnalysis.blockchain === blockchain
      ) {
        linkedAnalysis = existingAnalysis;
        const storedTxs = await Transaction.find({ analysisId: existingAnalysis._id })
          .sort({ timestamp: -1 })
          .lean();
        const shouldUseStored =
          useStoredAnalysis || dateRange?.source === 'stored_analysis';
        if (storedTxs.length > 0 && shouldUseStored) {
          const nativeDocs = storedTxs.filter((tx) => tx.assetType !== 'erc20');
          const erc20Docs = storedTxs.filter((tx) => tx.assetType === 'erc20');
          fetched = {
            provider: existingAnalysis.featureSummary?.provider || 'stored_analysis',
            transactions: nativeDocs,
            truncated: Boolean(existingAnalysis.featureSummary?.truncated),
            tokenTransfers: erc20Docs,
            tokenStatus: erc20Docs.length > 0 ? 'available' : 'unavailable',
            tokenTruncated: false,
          };
        }
      }
    }
  } else if (userId) {
    // Automatically link the latest matching WalletAnalysis for canonical wallet identity
    linkedAnalysis = await WalletAnalysis.findOne({
      userId,
      walletAddress: normalizedAddress,
      blockchain,
    })
      .sort({ analysisDate: -1 })
      .lean();
  }

  if (!fetched) {
    fetched = await fetchWalletTransactionsDetailed(normalizedAddress, blockchain, {
      includeTokenTransfers: true,
    });
  }

  const profile = buildWalletIntelligenceProfile({
    walletAddress: normalizedAddress,
    blockchain,
    nativeTransactions: fetched.transactions,
    erc20Transfers: fetched.tokenTransfers,
    provider: fetched.provider,
    truncated: fetched.truncated,
    tokenStatus: fetched.tokenStatus,
    tokenTruncated: fetched.tokenTruncated,
    dateRange: parsedRange,
    dormancyDays,
  });

  const riskSummary = buildRiskSummaryFromAnalysis(linkedAnalysis);
  const linkedAnalysisId = linkedAnalysis ? linkedAnalysis._id : null;

  if (userId) {
    const contentHash = buildProfileContentHash({
      walletAddress: profile.walletAddress,
      blockchain: profile.blockchain,
      parsedRange,
      dormancyDays,
      analysisId: linkedAnalysisId,
      nativeTransactions: fetched.transactions,
      erc20Transfers: fetched.tokenTransfers,
    });

    const existingIdentical = await WalletIntelligenceProfile.findOne({
      userId,
      walletAddress: profile.walletAddress,
      blockchain: profile.blockchain,
      'dateRange.preset': parsedRange.preset,
      'dateRange.startDate': parsedRange.startDate,
      'dateRange.endDate': parsedRange.endDate,
      contentHash,
    })
      .sort({ generatedAt: -1 })
      .lean();

    if (existingIdentical) {
      return {
        ...formatProfileDocument(existingIdentical),
        duplicatePrevented: true,
      };
    }

    const latestExisting = await WalletIntelligenceProfile.findOne({
      userId,
      walletAddress: profile.walletAddress,
      blockchain: profile.blockchain,
    })
      .sort({ version: -1, generatedAt: -1 })
      .select('version')
      .lean();
    const nextVersion = (latestExisting?.version || 0) + 1;

    await WalletIntelligenceProfile.updateMany(
      {
        userId,
        walletAddress: profile.walletAddress,
        blockchain: profile.blockchain,
        isLatest: true,
      },
      { $set: { isLatest: false } }
    );

    const saved = await WalletIntelligenceProfile.create({
      userId,
      walletAddress: profile.walletAddress,
      blockchain: profile.blockchain,
      analysisId: linkedAnalysisId,
      riskSummary,
      contentHash,
      version: nextVersion,
      isLatest: true,
      dateRange: {
        preset: parsedRange.preset,
        startDate: parsedRange.startDate,
        endDate: parsedRange.endDate,
      },
      profileMetrics: {
        unit: profile.unit,
        totalTransactions: profile.totalTransactions,
        failedTransactions: profile.failedTransactions,
        totalCounterparties: profile.totalCounterparties,
        incomingTransactions: profile.incomingTransactions,
        outgoingTransactions: profile.outgoingTransactions,
        incomingVolume: profile.incomingVolume,
        outgoingVolume: profile.outgoingVolume,
        totalTransactionVolume: profile.totalTransactionVolume,
        netFlow: profile.netFlow,
        averageTransactionValue: profile.averageTransactionValue,
        medianTransactionValue: profile.medianTransactionValue,
        firstTransactionDate: profile.firstTransactionDate,
        lastTransactionDate: profile.lastTransactionDate,
        activityDuration: profile.activityDuration,
        activityFrequency: profile.activityFrequency,
        valueStatistics: profile.valueStatistics,
        flowAnalysis: profile.flowAnalysis,
        counterpartySummary: profile.counterpartySummary,
      },
      activityClassification: profile.activityClassification,
      topCounterparties: profile.topCounterparties,
      behavioralInsights: profile.behavioralInsights,
      chartData: profile.chartData,
      tokenActivity: profile.tokenActivity,
      dataCoverage: profile.dataCoverage,
      generatedAt: new Date(profile.generatedAt),
    });

    return {
      success: true,
      profileId: saved._id.toString(),
      analysisId: linkedAnalysisId ? linkedAnalysisId.toString() : null,
      riskSummary,
      version: nextVersion,
      isLatest: true,
      duplicatePrevented: false,
      dataSource: 'backend',
      dateRange: {
        preset: parsedRange.preset,
        startDate: parsedRange.startDate,
        endDate: parsedRange.endDate,
      },
      ...profile,
    };
  }

  return {
    success: true,
    profileId: `ephem-prof-${crypto.randomBytes(6).toString('hex')}`,
    analysisId: null,
    riskSummary: null,
    version: 1,
    isLatest: true,
    dataSource: 'backend',
    dateRange: {
      preset: parsedRange.preset,
      startDate: parsedRange.startDate,
      endDate: parsedRange.endDate,
    },
    ...profile,
  };
}

module.exports = {
  buildWalletIntelligenceProfile,
  generateAndPersistIntelligenceProfile,
  formatProfileDocument,
  normalizeProfileTransactions,
  classifyWalletBehavior,
  parseDateRange,
  DEFAULT_DORMANCY_DAYS,
  HIGH_VOLUME_THRESHOLD_ETH,
};
