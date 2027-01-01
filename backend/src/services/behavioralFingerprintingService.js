const crypto = require('crypto');
const mongoose = require('mongoose');
const WalletBehavioralFingerprint = require('../models/WalletBehavioralFingerprint');
const BehavioralDeviation = require('../models/BehavioralDeviation');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isValidWalletAddress,
  isValidObjectId,
} = require('../utils/validators');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');
const { detectBehavioralAnomaliesWithMl } = require('./mlService');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const MONTH_MS = 30 * DAY_MS;
const RAPID_INTERVAL_MS = 15 * 60 * 1000;
const MAX_STORED_TX_REFS = 20;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MIN_TX_FOR_FINGERPRINT = 5;
const MIN_TX_FOR_BASIC_STATS = 3;
const MIN_TX_FOR_ZSCORE = 5;
const MIN_BASE_FOR_PSI = 10;
const MIN_CURR_FOR_PSI = 5;
const MIN_BASE_FOR_JSD = 5;
const MIN_CURR_FOR_JSD = 3;

const DEVIATION_SCORE_WEIGHTS = Object.freeze({
  frequency: 0.2,
  sizeAndVolume: 0.25,
  timing: 0.2,
  directional: 0.15,
  counterparty: 0.2,
});

const DEVIATION_SCORE_FORMULA =
  'Weighted mean of normalized [0-100] behavioral shift components (frequency 0.20, size/volume 0.25, timing JSD 0.20, directional shift 0.15, counterparty novelty 0.20), renormalized across available metrics only and scaled by sample-size damping min(1, sqrt(min(n_baseline, n_current) / 10)). Measures divergence from historical behavior, NOT fraud probability.';

const DISCLAIMER =
  'A behavioral fingerprint describes observed wallet activity, not the identity or intentions of its owner. A behavioral deviation is an investigation signal, not proof of fraud.';

// ---------------------------------------------------------------------------
// Math & Statistical Helpers
// ---------------------------------------------------------------------------

function round(val, decimals = 6) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return null;
  return Number(Number(val).toFixed(decimals));
}

function calcMean(values) {
  if (!values || values.length === 0) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function calcMedian(values) {
  if (!values || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function calcStdDev(values, meanVal = null) {
  if (!values || values.length < 2) return null;
  const m = meanVal !== null ? meanVal : calcMean(values);
  const variance = values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(Math.max(variance, 0));
}

function calcQuantile(sortedValues, q) {
  if (!sortedValues || sortedValues.length === 0) return null;
  if (sortedValues.length === 1) return sortedValues[0];
  const pos = (sortedValues.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedValues[base + 1] !== undefined) {
    return sortedValues[base] + rest * (sortedValues[base + 1] - sortedValues[base]);
  }
  return sortedValues[base];
}

function calcQuartiles(values) {
  if (!values || values.length < 4) {
    return { q1: null, median: calcMedian(values), q3: null, iqr: null };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = calcQuantile(sorted, 0.25);
  const med = calcQuantile(sorted, 0.5);
  const q3 = calcQuantile(sorted, 0.75);
  return {
    q1: round(q1),
    median: round(med),
    q3: round(q3),
    iqr: round(q3 - q1),
  };
}

function calcZScore(value, baselineValues) {
  if (value === null || !Array.isArray(baselineValues) || baselineValues.length < MIN_TX_FOR_ZSCORE) {
    return null;
  }
  const m = calcMean(baselineValues);
  const sd = calcStdDev(baselineValues, m);
  if (sd === null || sd === 0) return null;
  return round((value - m) / sd, 4);
}

function calcNormalizedEntropy(counts) {
  const total = counts.reduce((acc, c) => acc + c, 0);
  if (total === 0 || counts.length < 2) return null;
  let h = 0;
  for (const c of counts) {
    if (c <= 0) continue;
    const p = c / total;
    h -= p * Math.log2(p);
  }
  const maxH = Math.log2(counts.length);
  return maxH > 0 ? round(h / maxH, 4) : null;
}

/**
 * Jensen-Shannon divergence (base-2) between two discrete count arrays -> [0, 1].
 */
function calcJensenShannonDivergence(baseCounts, currCounts) {
  const nBase = baseCounts.reduce((a, b) => a + b, 0);
  const nCurr = currCounts.reduce((a, b) => a + b, 0);
  if (nBase < MIN_BASE_FOR_JSD || nCurr < MIN_CURR_FOR_JSD) return null;
  if (baseCounts.length !== currCounts.length) return null;

  const eps = 1e-12;
  let jsd = 0;
  for (let i = 0; i < baseCounts.length; i += 1) {
    const p = baseCounts[i] / nBase;
    const q = currCounts[i] / nCurr;
    const m = 0.5 * (p + q);
    if (p > 0) jsd += 0.5 * p * Math.log2(p / Math.max(m, eps));
    if (q > 0) jsd += 0.5 * q * Math.log2(q / Math.max(m, eps));
  }
  return round(Math.max(0, Math.min(1, jsd)), 4);
}

/**
 * Population Stability Index (PSI) for numeric distributions using baseline quantile bins.
 */
function calcPsi(baselineValues, currentValues, numBins = 5) {
  if (
    !Array.isArray(baselineValues) ||
    !Array.isArray(currentValues) ||
    baselineValues.length < MIN_BASE_FOR_PSI ||
    currentValues.length < MIN_CURR_FOR_PSI
  ) {
    return null;
  }

  const sorted = [...baselineValues].sort((a, b) => a - b);
  const edges = [];
  for (let i = 1; i < numBins; i += 1) {
    const edge = calcQuantile(sorted, i / numBins);
    if (edges.length === 0 || edge > edges[edges.length - 1]) {
      edges.push(edge);
    }
  }
  if (edges.length === 0) return null;

  const binCount = edges.length + 1;
  const baseBins = new Array(binCount).fill(0);
  const currBins = new Array(binCount).fill(0);

  const assignBin = (v) => {
    for (let i = 0; i < edges.length; i += 1) {
      if (v <= edges[i]) return i;
    }
    return binCount - 1;
  };

  for (const v of baselineValues) baseBins[assignBin(v)] += 1;
  for (const v of currentValues) currBins[assignBin(v)] += 1;

  const eps = 0.0001;
  let psi = 0;
  for (let i = 0; i < binCount; i += 1) {
    const p = Math.max(baseBins[i] / baselineValues.length, eps);
    const q = Math.max(currBins[i] / currentValues.length, eps);
    psi += (q - p) * Math.log(q / p);
  }
  return round(Math.max(0, psi), 4);
}

function pctChange(baselineVal, currentVal) {
  if (baselineVal === null || currentVal === null) return null;
  if (baselineVal === 0) return null;
  return round(((currentVal - baselineVal) / Math.abs(baselineVal)) * 100, 2);
}

function getTrendDirection(baselineVal, currentVal, tolerance = 0.02) {
  if (baselineVal === null || currentVal === null) return 'unavailable';
  const diff = currentVal - baselineVal;
  if (Math.abs(diff) <= Math.max(Math.abs(baselineVal) * tolerance, 1e-9)) return 'stable';
  return diff > 0 ? 'increased' : 'decreased';
}

function validateTimezone(tz) {
  if (!tz || typeof tz !== 'string') return 'UTC';
  const trimmed = tz.trim();
  if (!trimmed || trimmed.toUpperCase() === 'UTC') return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date());
    return trimmed;
  } catch {
    return 'UTC';
  }
}

function getTimePartsInTimezone(timestampMs, timezone = 'UTC') {
  const date = new Date(timestampMs);
  if (timezone === 'UTC') {
    return {
      hour: date.getUTCHours(),
      weekday: date.getUTCDay(),
      dateKey: date.toISOString().slice(0, 10),
      monthKey: date.toISOString().slice(0, 7),
    };
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const rawHour = Number.parseInt(map.hour, 10);
  const hour = Number.isNaN(rawHour) ? date.getUTCHours() : rawHour % 24;
  return {
    hour,
    weekday: weekdayMap[map.weekday] ?? date.getUTCDay(),
    dateKey: `${map.year}-${map.month}-${map.day}`,
    monthKey: `${map.year}-${map.month}`,
  };
}

function getUtcWeekKey(timestampMs) {
  const d = new Date(timestampMs);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const offset = (new Date(dayStart).getUTCDay() + 6) % 7;
  return new Date(dayStart - offset * DAY_MS).toISOString().slice(0, 10);
}

function buildHistogram(values, numBins = 8) {
  if (!values || values.length === 0) return [];
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  if (minVal === maxVal) {
    return [
      {
        label: round(minVal, 4) === 0 ? '0' : `${round(minVal, 4)}`,
        min: round(minVal, 6),
        max: round(maxVal, 6),
        count: values.length,
        percentage: 100,
      },
    ];
  }
  const step = (maxVal - minVal) / numBins;
  const bins = Array.from({ length: numBins }, (_, i) => ({
    min: minVal + i * step,
    max: i === numBins - 1 ? maxVal : minVal + (i + 1) * step,
    count: 0,
  }));
  for (const v of values) {
    let idx = Math.floor((v - minVal) / step);
    if (idx >= numBins) idx = numBins - 1;
    if (idx < 0) idx = 0;
    bins[idx].count += 1;
  }
  return bins.map((b) => ({
    label: `${round(b.min, 3)}–${round(b.max, 3)}`,
    min: round(b.min, 6),
    max: round(b.max, 6),
    count: b.count,
    percentage: round((b.count / values.length) * 100, 1),
  }));
}

function shorten(address) {
  if (!address || address.length <= 13) return address || '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function parseOptionalDate(val, endOfDay = false) {
  if (!val) return null;
  const str = String(val).trim();
  if (!str) return null;
  const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(str)
    ? `${str}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : str;
  const ms = Date.parse(isoCandidate);
  if (Number.isNaN(ms)) {
    throw new AppError(`Invalid date parameter: "${val}". Expected ISO-8601 or YYYY-MM-DD.`, 400);
  }
  return ms;
}

// ---------------------------------------------------------------------------
// Data Retrieval & Deduplication (MongoDB Aggregation + Optional Live Fetch)
// ---------------------------------------------------------------------------

function normalizeTxRecord(raw, walletLower, nativeSymbol, source = 'stored_analyses') {
  const hash = String(raw.transactionHash || raw.hash || '').trim().toLowerCase();
  if (!hash) return null;

  const fromAddress = String(raw.fromAddress || raw.from || '').trim().toLowerCase();
  const toAddress = String(raw.toAddress || raw.to || '').trim().toLowerCase();
  const direction =
    raw.direction === 'incoming' || raw.direction === 'outgoing'
      ? raw.direction
      : toAddress === walletLower && fromAddress !== walletLower
        ? 'incoming'
        : 'outgoing';

  const counterparty = direction === 'incoming' ? fromAddress : toAddress;

  // Asset separation — never mix native currency and ERC-20 tokens
  const assetType = raw.assetType === 'erc20' ? 'erc20' : 'native';
  const tokenAddress = assetType === 'erc20' && raw.tokenAddress
    ? String(raw.tokenAddress).trim().toLowerCase()
    : null;
  const asset =
    assetType === 'erc20'
      ? String(raw.asset || raw.tokenSymbol || 'ERC20').trim().toUpperCase()
      : String(raw.asset || raw.tokenSymbol || nativeSymbol).trim().toUpperCase();

  // Do NOT convert missing/invalid values to 0
  let numericValue = null;
  const candidateVal = assetType === 'erc20' ? raw.tokenValue : raw.value ?? raw.valueEth;
  if (candidateVal !== null && candidateVal !== undefined && candidateVal !== '') {
    const parsed = Number(candidateVal);
    if (Number.isFinite(parsed) && parsed >= 0) {
      numericValue = parsed;
    }
  }

  // Do NOT synthesize missing timestamps
  let timestampMs = null;
  const rawTs = raw.timestampMissing ? null : raw.rawTimestamp !== undefined ? raw.rawTimestamp : raw.timestamp;
  if (rawTs) {
    const d = rawTs instanceof Date ? rawTs.getTime() : Date.parse(String(rawTs));
    if (Number.isFinite(d) && d > 0) {
      timestampMs = d;
    }
  }

  const dedupeKey =
    assetType === 'erc20'
      ? `${hash}:erc20:${tokenAddress || asset}:${raw.logIndex || raw.uniqueId || direction}`
      : `${hash}:native`;

  return {
    id: raw._id ? raw._id.toString() : null,
    dedupeKey,
    transactionHash: hash,
    fromAddress,
    toAddress,
    counterparty: counterparty || null,
    direction,
    status: raw.status === 'failed' ? 'failed' : 'confirmed',
    assetType,
    asset,
    tokenAddress,
    value: numericValue,
    valueMissing: numericValue === null,
    timestampMs,
    timestampIso: timestampMs !== null ? new Date(timestampMs).toISOString() : null,
    timestampMissing: timestampMs === null,
    blockNumber: Number.isFinite(Number(raw.blockNumber)) ? Number(raw.blockNumber) : null,
    flaggedCounterparty: Boolean(raw.flaggedCounterparty),
    counterpartyLabel: raw.counterpartyLabel || null,
    source,
  };
}

/**
 * Retrieves deduplicated historical transactions for a user-owned wallet on a given chain
 * via MongoDB aggregation so duplicate records across multiple analyses are never double-counted.
 */
async function loadWalletTransactions({
  userId,
  walletAddress,
  blockchain,
  refreshFromChain = false,
  includeTokenTransfers = true,
}) {
  const walletLower = walletAddress.toLowerCase();
  const nativeSymbol = CHAIN_SYMBOLS[blockchain] || 'ETH';

  const analyses = await WalletAnalysis.find({
    userId,
    walletAddress: walletLower,
    blockchain,
  })
    .select('_id analysisSource totalTransactions createdAt')
    .sort({ createdAt: -1 })
    .lean();

  const analysisIds = analyses.map((a) => a._id);
  const sourcesUsed = new Set();
  const dedupMap = new Map();
  let rawCount = 0;
  let duplicateRemoved = 0;
  let liveProvider = null;
  let liveStatus = 'not_requested';
  let liveTruncated = false;

  if (analysisIds.length > 0) {
    // Use aggregation pipeline to deduplicate transactions directly inside MongoDB
    const aggRows = await Transaction.aggregate([
      { $match: { analysisId: { $in: analysisIds } } },
      { $sort: { timestamp: -1, _id: -1 } },
      {
        $group: {
          _id: {
            transactionHash: '$transactionHash',
            assetType: '$assetType',
            asset: '$asset',
            fromAddress: '$fromAddress',
            toAddress: '$toAddress',
          },
          doc: { $first: '$$ROOT' },
          occurrenceCount: { $sum: 1 },
        },
      },
      { $sort: { 'doc.timestamp': 1 } },
      { $limit: 10000 },
    ]);

    for (const row of aggRows) {
      rawCount += row.occurrenceCount || 1;
      if ((row.occurrenceCount || 1) > 1) {
        duplicateRemoved += (row.occurrenceCount || 1) - 1;
      }
      const norm = normalizeTxRecord(row.doc, walletLower, nativeSymbol, 'stored_analyses');
      if (!norm) continue;
      if (dedupMap.has(norm.dedupeKey)) {
        duplicateRemoved += 1;
      } else {
        dedupMap.set(norm.dedupeKey, norm);
      }
    }

    if (dedupMap.size > 0) {
      sourcesUsed.add('stored_analyses');
    }
  }

  // Optional live fetch when explicitly requested or when no stored transactions exist
  if (refreshFromChain) {
    try {
      const liveRes = await fetchWalletTransactionsDetailed(walletLower, blockchain, {
        includeTokenTransfers,
      });
      liveProvider = liveRes.provider;
      liveTruncated = Boolean(liveRes.truncated || liveRes.tokenTruncated);
      liveStatus = 'ok';
      sourcesUsed.add('live_blockchain');

      const allLive = [
        ...(Array.isArray(liveRes.transactions) ? liveRes.transactions : []),
        ...(Array.isArray(liveRes.tokenTransfers) ? liveRes.tokenTransfers : []),
      ];
      rawCount += allLive.length;

      for (const tx of allLive) {
        const norm = normalizeTxRecord(tx, walletLower, nativeSymbol, 'live_blockchain');
        if (!norm) continue;
        if (dedupMap.has(norm.dedupeKey)) {
          duplicateRemoved += 1;
        } else {
          dedupMap.set(norm.dedupeKey, norm);
        }
      }
    } catch (err) {
      // Surface rate limits cleanly when caller explicitly asked to refresh with no stored data
      if (dedupMap.size === 0 && (err.statusCode === 429 || err.statusCode === 502)) {
        throw err;
      }
      liveStatus = err.statusCode === 429 ? 'rate_limited' : 'unavailable';
    }
  }

  const transactions = Array.from(dedupMap.values()).sort((a, b) => {
    if (a.timestampMs === null && b.timestampMs === null) return 0;
    if (a.timestampMs === null) return 1;
    if (b.timestampMs === null) return -1;
    return a.timestampMs - b.timestampMs;
  });

  const missingTimestampCount = transactions.filter((t) => t.timestampMissing).length;
  const missingValueCount = transactions.filter((t) => t.valueMissing).length;

  return {
    transactions,
    analysisCount: analyses.length,
    rawCount,
    duplicateRemoved,
    missingTimestampCount,
    missingValueCount,
    nativeSymbol,
    sourceSummary: {
      sources: Array.from(sourcesUsed),
      analysisIds: analyses.map((a) => a._id.toString()).slice(0, 10),
      analysisSources: Array.from(new Set(analyses.map((a) => a.analysisSource))),
      liveProvider,
      liveStatus,
      liveTruncated,
    },
  };
}

// ---------------------------------------------------------------------------
// Asset Grouping Helper
// ---------------------------------------------------------------------------

function summarizeAssets(transactions, nativeSymbol) {
  const map = new Map();
  for (const tx of transactions) {
    const key = tx.asset;
    if (!map.has(key)) {
      map.set(key, {
        asset: key,
        assetType: tx.assetType,
        tokenAddress: tx.tokenAddress,
        txCount: 0,
        validValueCount: 0,
        missingValueCount: 0,
        isNative: tx.assetType === 'native',
      });
    }
    const entry = map.get(key);
    entry.txCount += 1;
    if (tx.valueMissing) entry.missingValueCount += 1;
    else entry.validValueCount += 1;
  }

  const list = Array.from(map.values()).sort((a, b) => {
    if (a.isNative !== b.isNative) return a.isNative ? -1 : 1;
    return b.txCount - a.txCount;
  });

  const primaryAsset = list.find((a) => a.isNative)?.asset || list[0]?.asset || nativeSymbol;
  return { availableAssets: list, primaryAsset };
}

// ---------------------------------------------------------------------------
// Fingerprint Metric Builders
// ---------------------------------------------------------------------------

function computeFrequencyMetrics(transactions, timezone) {
  const timed = transactions
    .filter((t) => t.timestampMs !== null)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  if (timed.length === 0) {
    return {
      available: false,
      txPerDay: null,
      txPerWeek: null,
      txPerMonth: null,
      avgIntervalHours: null,
      medianIntervalHours: null,
      minIntervalHours: null,
      maxIntervalHours: null,
      intervalStdDevHours: null,
      maxDailyFrequency: null,
      activeDays: 0,
      observedSpanDays: null,
      activityConsistencyScore: null,
      consistencyLabel: 'Insufficient Data',
      consistencyFormula: '0.5 * activeDayRatio + 0.5 * (1 / (1 + intervalCV)), scaled to [0, 100]',
      rapidBurstCount: 0,
      dailyTrends: [],
      weeklyTrends: [],
      monthlyTrends: [],
      frequencyDistribution: [],
      highActivityPeriods: [],
      lowActivityPeriods: [],
    };
  }

  const firstMs = timed[0].timestampMs;
  const lastMs = timed[timed.length - 1].timestampMs;
  const rawSpanDays = (lastMs - firstMs) / DAY_MS;
  const observedSpanDays = Math.max(rawSpanDays, 1);

  const dayCounts = new Map();
  const weekCounts = new Map();
  const monthCounts = new Map();

  for (const tx of timed) {
    const parts = getTimePartsInTimezone(tx.timestampMs, timezone);
    dayCounts.set(parts.dateKey, (dayCounts.get(parts.dateKey) || 0) + 1);
    const wkKey = getUtcWeekKey(tx.timestampMs);
    weekCounts.set(wkKey, (weekCounts.get(wkKey) || 0) + 1);
    monthCounts.set(parts.monthKey, (monthCounts.get(parts.monthKey) || 0) + 1);
  }

  const activeDays = dayCounts.size;
  const dailyCountValues = Array.from(dayCounts.values());
  const maxDailyFrequency = Math.max(...dailyCountValues);

  const intervalsHours = [];
  let rapidBurstCount = 0;
  for (let i = 1; i < timed.length; i += 1) {
    const diffMs = Math.max(0, timed[i].timestampMs - timed[i - 1].timestampMs);
    intervalsHours.push(diffMs / HOUR_MS);
    if (diffMs <= RAPID_INTERVAL_MS) rapidBurstCount += 1;
  }

  const avgIntervalHours = round(calcMean(intervalsHours), 4);
  const medianIntervalHours = round(calcMedian(intervalsHours), 4);
  const minIntervalHours = intervalsHours.length > 0 ? round(Math.min(...intervalsHours), 4) : null;
  const maxIntervalHours = intervalsHours.length > 0 ? round(Math.max(...intervalsHours), 4) : null;
  const intervalStdDevHours = round(calcStdDev(intervalsHours), 4);

  let activityConsistencyScore = null;
  let consistencyLabel = 'Insufficient Data';
  if (timed.length >= MIN_TX_FOR_BASIC_STATS && intervalsHours.length >= 2) {
    const spanDaysInt = Math.max(Math.ceil(rawSpanDays), 1);
    const activeDayRatio = Math.min(1, activeDays / spanDaysInt);
    const cv =
      avgIntervalHours && avgIntervalHours > 0 && intervalStdDevHours !== null
        ? intervalStdDevHours / avgIntervalHours
        : 0;
    const regularity = 1 / (1 + cv);
    activityConsistencyScore = Math.round((0.5 * activeDayRatio + 0.5 * regularity) * 100);
    if (activityConsistencyScore >= 75) consistencyLabel = 'High Consistency';
    else if (activityConsistencyScore >= 45) consistencyLabel = 'Moderate Consistency';
    else consistencyLabel = 'Irregular / Bursty';
  }

  const dailyTrends = Array.from(dayCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ period: date, count }));

  const weeklyTrends = Array.from(weekCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, count]) => ({ period: weekStart, count }));

  const monthlyTrends = Array.from(monthCounts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, count]) => ({ period: month, count }));

  const meanDaily = calcMean(dailyCountValues);
  const sdDaily = calcStdDev(dailyCountValues, meanDaily);
  const highActivityPeriods =
    dailyTrends.length >= 3
      ? dailyTrends
          .filter((d) => d.count >= Math.max((meanDaily || 0) + (sdDaily || 0), 2))
          .sort((a, b) => b.count - a.count)
          .slice(0, 6)
      : [];

  const lowActivityPeriods =
    dailyTrends.length >= 4
      ? dailyTrends
          .filter((d) => d.count <= Math.max(Math.floor((meanDaily || 1) * 0.5), 1))
          .sort((a, b) => a.count - b.count)
          .slice(0, 6)
      : [];

  return {
    available: true,
    txPerDay: round(timed.length / observedSpanDays, 4),
    txPerWeek: round((timed.length / observedSpanDays) * 7, 4),
    txPerMonth: round((timed.length / observedSpanDays) * 30, 4),
    avgIntervalHours,
    medianIntervalHours,
    minIntervalHours,
    maxIntervalHours,
    intervalStdDevHours,
    maxDailyFrequency,
    activeDays,
    observedSpanDays: round(rawSpanDays, 2),
    activityConsistencyScore,
    consistencyLabel,
    consistencyFormula: '0.5 * activeDayRatio + 0.5 * (1 / (1 + intervalCV)), scaled to [0, 100]',
    rapidBurstCount,
    dailyTrends: dailyTrends.slice(-90),
    weeklyTrends: weeklyTrends.slice(-52),
    monthlyTrends: monthlyTrends.slice(-24),
    frequencyDistribution: buildHistogram(dailyCountValues, Math.min(6, Math.max(3, maxDailyFrequency))),
    highActivityPeriods,
    lowActivityPeriods,
  };
}

function computeTimingMetrics(transactions, timezone) {
  const timed = transactions.filter((t) => t.timestampMs !== null);
  const hourDistribution = new Array(24).fill(0);
  const weekdayDistribution = new Array(7).fill(0);
  const heatmapMatrix = Array.from({ length: 7 }, () => new Array(24).fill(0));

  if (timed.length === 0) {
    return {
      available: false,
      timezone,
      totalTimedTransactions: 0,
      hourDistribution: hourDistribution.map((count, hour) => ({ hour, label: `${String(hour).padStart(2, '0')}:00`, count, sharePct: null })),
      weekdayDistribution: weekdayDistribution.map((count, day) => ({ day, label: WEEKDAY_NAMES[day], count, sharePct: null })),
      heatmapMatrix,
      mostActiveHours: [],
      mostActiveWeekdays: [],
      leastActiveHours: [],
      leastActiveWeekdays: [],
      hourEntropyNormalized: null,
      weekdayEntropyNormalized: null,
      timingVariabilityLabel: 'Insufficient Data',
    };
  }

  for (const tx of timed) {
    const parts = getTimePartsInTimezone(tx.timestampMs, timezone);
    hourDistribution[parts.hour] += 1;
    weekdayDistribution[parts.weekday] += 1;
    heatmapMatrix[parts.weekday][parts.hour] += 1;
  }

  const total = timed.length;
  const hourEntries = hourDistribution.map((count, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    count,
    sharePct: round((count / total) * 100, 2),
  }));

  const weekdayEntries = weekdayDistribution.map((count, day) => ({
    day,
    label: WEEKDAY_NAMES[day],
    count,
    sharePct: round((count / total) * 100, 2),
  }));

  const mostActiveHours = [...hourEntries]
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const leastActiveHours = [...hourEntries]
    .sort((a, b) => a.count - b.count)
    .slice(0, 3);

  const mostActiveWeekdays = [...weekdayEntries]
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  const leastActiveWeekdays = [...weekdayEntries]
    .sort((a, b) => a.count - b.count)
    .slice(0, 3);

  const hourEntropyNormalized = calcNormalizedEntropy(hourDistribution);
  const weekdayEntropyNormalized = calcNormalizedEntropy(weekdayDistribution);

  let timingVariabilityLabel = 'Insufficient Data';
  if (total >= MIN_TX_FOR_BASIC_STATS && hourEntropyNormalized !== null) {
    if (hourEntropyNormalized >= 0.8) timingVariabilityLabel = 'Broadly Distributed';
    else if (hourEntropyNormalized >= 0.5) timingVariabilityLabel = 'Moderately Concentrated';
    else timingVariabilityLabel = 'Highly Concentrated';
  }

  return {
    available: true,
    timezone,
    totalTimedTransactions: total,
    hourDistribution: hourEntries,
    weekdayDistribution: weekdayEntries,
    heatmapMatrix,
    rawHourCounts: hourDistribution,
    rawWeekdayCounts: weekdayDistribution,
    mostActiveHours,
    mostActiveWeekdays,
    leastActiveHours,
    leastActiveWeekdays,
    hourEntropyNormalized,
    weekdayEntropyNormalized,
    timingVariabilityLabel,
  };
}

function computeSingleAssetSizeStats(txList, asset, timezone) {
  const validTxs = txList.filter((t) => !t.valueMissing);
  const values = validTxs.map((t) => t.value);
  const inValues = validTxs.filter((t) => t.direction === 'incoming').map((t) => t.value);
  const outValues = validTxs.filter((t) => t.direction === 'outgoing').map((t) => t.value);

  const missingValueCount = txList.length - validTxs.length;

  const summarize = (arr) => {
    if (arr.length === 0) {
      return {
        count: 0,
        mean: null,
        median: null,
        min: null,
        max: null,
        stdDev: null,
        q1: null,
        q3: null,
        iqr: null,
        totalVolume: null,
      };
    }
    const m = calcMean(arr);
    const sd = calcStdDev(arr, m);
    const q = calcQuartiles(arr);
    const vol = arr.reduce((a, b) => a + b, 0);
    return {
      count: arr.length,
      mean: round(m, 6),
      median: round(calcMedian(arr), 6),
      min: round(Math.min(...arr), 6),
      max: round(Math.max(...arr), 6),
      stdDev: round(sd, 6),
      q1: q.q1,
      q3: q.q3,
      iqr: q.iqr,
      totalVolume: round(vol, 6),
    };
  };

  // Volume over time strictly for this asset
  const volMap = new Map();
  for (const tx of validTxs) {
    if (tx.timestampMs === null) continue;
    const key = getTimePartsInTimezone(tx.timestampMs, timezone).dateKey;
    if (!volMap.has(key)) {
      volMap.set(key, { period: key, incomingVolume: 0, outgoingVolume: 0, totalVolume: 0, txCount: 0 });
    }
    const entry = volMap.get(key);
    entry.txCount += 1;
    entry.totalVolume += tx.value;
    if (tx.direction === 'incoming') entry.incomingVolume += tx.value;
    else entry.outgoingVolume += tx.value;
  }

  const volumeOverTime = Array.from(volMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-90)
    .map((e) => ({
      period: e.period,
      incomingVolume: round(e.incomingVolume, 6),
      outgoingVolume: round(e.outgoingVolume, 6),
      totalVolume: round(e.totalVolume, 6),
      txCount: e.txCount,
    }));

  const overall = summarize(values);

  return {
    asset,
    available: validTxs.length > 0,
    totalTransactions: txList.length,
    validValueCount: validTxs.length,
    missingValueCount,
    ...overall,
    incoming: summarize(inValues),
    outgoing: summarize(outValues),
    distribution: buildHistogram(values, 8),
    incomingDistribution: buildHistogram(inValues, 6),
    outgoingDistribution: buildHistogram(outValues, 6),
    volumeOverTime,
  };
}

function computeTransactionSizeMetrics(transactions, availableAssets, primaryAsset, timezone) {
  const byAsset = {};
  for (const meta of availableAssets) {
    const assetTxs = transactions.filter((t) => t.asset === meta.asset);
    byAsset[meta.asset] = computeSingleAssetSizeStats(assetTxs, meta.asset, timezone);
  }
  const primaryStats = byAsset[primaryAsset] || computeSingleAssetSizeStats([], primaryAsset, timezone);
  return {
    primaryAsset,
    available: primaryStats.available,
    ...primaryStats,
    byAsset,
  };
}

function computeDirectionalMetrics(transactions, availableAssets, primaryAsset, timezone) {
  const incoming = transactions.filter((t) => t.direction === 'incoming');
  const outgoing = transactions.filter((t) => t.direction === 'outgoing');
  const total = transactions.length;

  const volumeByAsset = {};
  for (const meta of availableAssets) {
    const assetTxs = transactions.filter((t) => t.asset === meta.asset && !t.valueMissing);
    const inVals = assetTxs.filter((t) => t.direction === 'incoming').map((t) => t.value);
    const outVals = assetTxs.filter((t) => t.direction === 'outgoing').map((t) => t.value);
    const inVol = inVals.length > 0 ? round(inVals.reduce((a, b) => a + b, 0), 6) : null;
    const outVol = outVals.length > 0 ? round(outVals.reduce((a, b) => a + b, 0), 6) : null;
    volumeByAsset[meta.asset] = {
      asset: meta.asset,
      assetType: meta.assetType,
      incomingVolume: inVol,
      outgoingVolume: outVol,
      netVolume: inVol !== null && outVol !== null ? round(inVol - outVol, 6) : inVol ?? (outVol !== null ? round(-outVol, 6) : null),
      avgIncomingAmount: inVals.length > 0 ? round(calcMean(inVals), 6) : null,
      avgOutgoingAmount: outVals.length > 0 ? round(calcMean(outVals), 6) : null,
    };
  }

  const timeMap = new Map();
  for (const tx of transactions) {
    if (tx.timestampMs === null) continue;
    const key = getTimePartsInTimezone(tx.timestampMs, timezone).dateKey;
    if (!timeMap.has(key)) {
      timeMap.set(key, { period: key, incomingCount: 0, outgoingCount: 0 });
    }
    const row = timeMap.get(key);
    if (tx.direction === 'incoming') row.incomingCount += 1;
    else row.outgoingCount += 1;
  }

  const directionOverTime = Array.from(timeMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-90)
    .map((r) => {
      const t = r.incomingCount + r.outgoingCount;
      return {
        ...r,
        incomingRatio: t > 0 ? round(r.incomingCount / t, 4) : null,
        outgoingRatio: t > 0 ? round(r.outgoingCount / t, 4) : null,
      };
    });

  const primaryVol = volumeByAsset[primaryAsset] || {
    incomingVolume: null,
    outgoingVolume: null,
    netVolume: null,
    avgIncomingAmount: null,
    avgOutgoingAmount: null,
  };

  return {
    available: total > 0,
    totalTransactions: total,
    incomingCount: incoming.length,
    outgoingCount: outgoing.length,
    incomingRatio: total > 0 ? round(incoming.length / total, 4) : null,
    outgoingRatio: total > 0 ? round(outgoing.length / total, 4) : null,
    incomingOutgoingRatio: outgoing.length > 0 ? round(incoming.length / outgoing.length, 4) : null,
    incomingVolume: primaryVol.incomingVolume,
    outgoingVolume: primaryVol.outgoingVolume,
    netVolume: primaryVol.netVolume,
    avgIncomingAmount: primaryVol.avgIncomingAmount,
    avgOutgoingAmount: primaryVol.avgOutgoingAmount,
    primaryAsset,
    volumeByAsset,
    directionOverTime,
  };
}

function buildCounterpartyRecords(transactions, walletLower) {
  const map = new Map();
  for (const tx of transactions) {
    const cp = tx.counterparty;
    if (!cp || cp === walletLower) continue;

    if (!map.has(cp)) {
      map.set(cp, {
        walletAddress: cp,
        txCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        volumeByAsset: {},
        firstInteractionMs: null,
        lastInteractionMs: null,
        flaggedCounterparty: false,
        label: null,
        txHashes: [],
      });
    }
    const rec = map.get(cp);
    rec.txCount += 1;
    if (tx.direction === 'incoming') rec.incomingCount += 1;
    else rec.outgoingCount += 1;

    if (tx.flaggedCounterparty) rec.flaggedCounterparty = true;
    if (tx.counterpartyLabel && !rec.label) rec.label = tx.counterpartyLabel;

    if (!tx.valueMissing) {
      if (!rec.volumeByAsset[tx.asset]) {
        rec.volumeByAsset[tx.asset] = {
          asset: tx.asset,
          assetType: tx.assetType,
          totalVolume: 0,
          incomingVolume: 0,
          outgoingVolume: 0,
          txCount: 0,
        };
      }
      const vEntry = rec.volumeByAsset[tx.asset];
      vEntry.totalVolume = round(vEntry.totalVolume + tx.value, 6);
      vEntry.txCount += 1;
      if (tx.direction === 'incoming') {
        vEntry.incomingVolume = round(vEntry.incomingVolume + tx.value, 6);
      } else {
        vEntry.outgoingVolume = round(vEntry.outgoingVolume + tx.value, 6);
      }
    }

    if (tx.timestampMs !== null) {
      if (rec.firstInteractionMs === null || tx.timestampMs < rec.firstInteractionMs) {
        rec.firstInteractionMs = tx.timestampMs;
      }
      if (rec.lastInteractionMs === null || tx.timestampMs > rec.lastInteractionMs) {
        rec.lastInteractionMs = tx.timestampMs;
      }
    }

    if (rec.txHashes.length < MAX_STORED_TX_REFS) {
      rec.txHashes.push(tx.transactionHash);
    }
  }

  return Array.from(map.values())
    .map((r) => ({
      walletAddress: r.walletAddress,
      txCount: r.txCount,
      incomingCount: r.incomingCount,
      outgoingCount: r.outgoingCount,
      directionType:
        r.incomingCount > 0 && r.outgoingCount > 0
          ? 'bidirectional'
          : r.incomingCount > 0
            ? 'incoming'
            : 'outgoing',
      isRepeated: r.txCount >= 2,
      volumeByAsset: Object.values(r.volumeByAsset),
      firstInteractionDate: r.firstInteractionMs ? new Date(r.firstInteractionMs).toISOString() : null,
      lastInteractionDate: r.lastInteractionMs ? new Date(r.lastInteractionMs).toISOString() : null,
      flaggedCounterparty: r.flaggedCounterparty,
      label: r.label,
      relatedTxHashes: r.txHashes,
    }))
    .sort((a, b) => b.txCount - a.txCount);
}

function computeInteractionMetrics(transactions, walletLower, primaryAsset) {
  const counterparties = buildCounterpartyRecords(transactions, walletLower);
  const uniqueCounterparties = counterparties.length;
  const incomingCounterparties = counterparties.filter((c) => c.incomingCount > 0).length;
  const outgoingCounterparties = counterparties.filter((c) => c.outgoingCount > 0).length;
  const bidirectionalCounterparties = counterparties.filter((c) => c.directionType === 'bidirectional').length;
  const repeatedRelationshipsCount = counterparties.filter((c) => c.isRepeated).length;

  const distBuckets = [
    { label: '1 tx', count: 0 },
    { label: '2–4 txs', count: 0 },
    { label: '5–9 txs', count: 0 },
    { label: '10+ txs', count: 0 },
  ];
  for (const cp of counterparties) {
    if (cp.txCount === 1) distBuckets[0].count += 1;
    else if (cp.txCount <= 4) distBuckets[1].count += 1;
    else if (cp.txCount <= 9) distBuckets[2].count += 1;
    else distBuckets[3].count += 1;
  }

  // New counterparty rate computed chronologically across the second half vs first half
  const timed = transactions.filter((t) => t.timestampMs !== null && t.counterparty && t.counterparty !== walletLower);
  let newCounterpartyRate = null;
  if (timed.length >= 6) {
    const mid = Math.floor(timed.length / 2);
    const seenEarlier = new Set(timed.slice(0, mid).map((t) => t.counterparty));
    const laterCps = new Set(timed.slice(mid).map((t) => t.counterparty));
    const newlySeen = Array.from(laterCps).filter((c) => !seenEarlier.has(c)).length;
    newCounterpartyRate = laterCps.size > 0 ? round(newlySeen / laterCps.size, 4) : null;
  }

  // Format top counterparties for existing Cytoscape WalletNetworkGraph component
  const topForGraph = counterparties.slice(0, 18);
  const nodes = [
    {
      id: walletLower,
      label: shorten(walletLower),
      role: 'analyzed',
      txCount: transactions.length,
      totalVolumeEth: 0,
    },
    ...topForGraph.map((cp) => {
      const nativeVol = cp.volumeByAsset.find((v) => v.asset === primaryAsset)?.totalVolume || 0;
      return {
        id: cp.walletAddress,
        label: cp.label || shorten(cp.walletAddress),
        role: cp.flaggedCounterparty ? 'flagged' : cp.isRepeated ? 'connected' : 'counterparty',
        txCount: cp.txCount,
        totalVolumeEth: nativeVol,
        riskTag: cp.flaggedCounterparty ? 'Flagged Ref' : undefined,
      };
    }),
  ];

  const edges = topForGraph.map((cp) => {
    const nativeVol = cp.volumeByAsset.find((v) => v.asset === primaryAsset)?.totalVolume || 0;
    const isIncomingPrimary = cp.incomingCount > cp.outgoingCount;
    return {
      id: `${walletLower}-${cp.walletAddress}`,
      source: isIncomingPrimary ? cp.walletAddress : walletLower,
      target: isIncomingPrimary ? walletLower : cp.walletAddress,
      direction: cp.directionType === 'bidirectional' ? 'outgoing' : cp.directionType,
      txCount: cp.txCount,
      totalVolumeEth: nativeVol,
    };
  });

  return {
    available: transactions.length > 0,
    uniqueCounterparties,
    incomingCounterparties,
    outgoingCounterparties,
    bidirectionalCounterparties,
    repeatedRelationshipsCount,
    repeatedRelationshipRate:
      uniqueCounterparties > 0 ? round(repeatedRelationshipsCount / uniqueCounterparties, 4) : null,
    newCounterpartyRate,
    topCounterparties: counterparties.slice(0, 15),
    interactionDistribution: distBuckets,
    networkGraph: { nodes, edges },
  };
}

function buildNormalizedProfile({ frequencyMetrics, timingMetrics, sizeMetrics, directionalMetrics, interactionMetrics }) {
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const dimensions = [
    {
      key: 'activity_intensity',
      label: 'Activity Intensity',
      value:
        frequencyMetrics.txPerDay !== null
          ? clamp((Math.log1p(frequencyMetrics.txPerDay) / Math.log1p(20)) * 100)
          : null,
      formula: 'clamp(ln(1 + txPerDay) / ln(21) * 100)',
    },
    {
      key: 'consistency',
      label: 'Consistency',
      value: frequencyMetrics.activityConsistencyScore,
      formula: frequencyMetrics.consistencyFormula,
    },
    {
      key: 'timing_concentration',
      label: 'Timing Focus',
      value:
        timingMetrics.hourEntropyNormalized !== null
          ? clamp((1 - timingMetrics.hourEntropyNormalized) * 100)
          : null,
      formula: 'clamp((1 - normalizedHourEntropy) * 100)',
    },
    {
      key: 'size_variability',
      label: 'Size Variability',
      value:
        sizeMetrics.mean && sizeMetrics.mean > 0 && sizeMetrics.stdDev !== null
          ? clamp((Math.min(sizeMetrics.stdDev / sizeMetrics.mean, 3) / 3) * 100)
          : null,
      formula: 'clamp(min(stdDev / mean, 3) / 3 * 100)',
    },
    {
      key: 'counterparty_diversity',
      label: 'Counterparty Diversity',
      value:
        directionalMetrics.totalTransactions > 0 && interactionMetrics.uniqueCounterparties > 0
          ? clamp((interactionMetrics.uniqueCounterparties / directionalMetrics.totalTransactions) * 100)
          : null,
      formula: 'clamp((uniqueCounterparties / totalTransactions) * 100)',
    },
    {
      key: 'outgoing_share',
      label: 'Outgoing Share',
      value:
        directionalMetrics.outgoingRatio !== null
          ? clamp(directionalMetrics.outgoingRatio * 100)
          : null,
      formula: 'clamp(outgoingRatio * 100)',
    },
  ];

  return {
    scale: '0-100 (higher means stronger expression of that behavioral dimension, NOT higher risk)',
    dimensions,
  };
}

// ---------------------------------------------------------------------------
// Historical vs Current Comparison & Deviation Detection Engine
// ---------------------------------------------------------------------------

function resolveComparisonWindows({
  transactions,
  period = '30d',
  startDate = null,
  endDate = null,
  baselineStartDate = null,
  baselineEndDate = null,
}) {
  const timed = transactions.filter((t) => t.timestampMs !== null);
  if (timed.length === 0) {
    return {
      status: 'insufficient_data',
      reason: 'No transactions with valid timestamps are available for temporal comparison.',
      baselineTxs: [],
      currentTxs: [],
      meta: { preset: period, baselineStrategy: 'none' },
    };
  }

  const minTxMs = timed[0].timestampMs;
  const maxTxMs = timed[timed.length - 1].timestampMs;
  const explicitCurrStart = parseOptionalDate(startDate, false);
  const explicitCurrEnd = parseOptionalDate(endDate, true);
  const explicitBaseStart = parseOptionalDate(baselineStartDate, false);
  const explicitBaseEnd = parseOptionalDate(baselineEndDate, true);

  if (explicitCurrStart && explicitCurrEnd && explicitCurrStart > explicitCurrEnd) {
    throw new AppError('startDate must be earlier than or equal to endDate.', 400);
  }
  if (explicitBaseStart && explicitBaseEnd && explicitBaseStart > explicitBaseEnd) {
    throw new AppError('baselineStartDate must be earlier than or equal to baselineEndDate.', 400);
  }

  let currEndMs = explicitCurrEnd ?? Math.max(maxTxMs, Date.now());
  let currStartMs;
  if (explicitCurrStart) {
    currStartMs = explicitCurrStart;
  } else if (period === '24h') {
    currStartMs = currEndMs - DAY_MS;
  } else if (period === '7d') {
    currStartMs = currEndMs - 7 * DAY_MS;
  } else if (period === '90d') {
    currStartMs = currEndMs - 90 * DAY_MS;
  } else {
    currStartMs = currEndMs - 30 * DAY_MS;
  }

  // Anchor to latest observed activity when preset window extends past older historical fixtures
  if (!explicitCurrStart && !explicitCurrEnd) {
    const withinNow = timed.filter((t) => t.timestampMs >= currStartMs && t.timestampMs <= currEndMs);
    if (withinNow.length === 0) {
      currEndMs = maxTxMs;
      const span =
        period === '24h' ? DAY_MS : period === '7d' ? 7 * DAY_MS : period === '90d' ? 90 * DAY_MS : 30 * DAY_MS;
      currStartMs = currEndMs - span;
    }
  }

  let currentTxs = timed.filter((t) => t.timestampMs >= currStartMs && t.timestampMs <= currEndMs);
  let baselineTxs;
  let baseStartMs;
  let baseEndMs;
  let baselineStrategy = 'prior_history';

  if (explicitBaseStart || explicitBaseEnd) {
    baseStartMs = explicitBaseStart ?? minTxMs;
    baseEndMs = explicitBaseEnd ?? currStartMs - 1;
    baselineTxs = timed.filter((t) => t.timestampMs >= baseStartMs && t.timestampMs <= baseEndMs);
    baselineStrategy = 'custom_baseline';
  } else {
    baselineTxs = timed.filter((t) => t.timestampMs < currStartMs);
    if (baselineTxs.length < MIN_TX_FOR_BASIC_STATS && timed.length >= 6 && !explicitCurrStart && !explicitCurrEnd) {
      // Fallback: chronological split (earlier 65% baseline vs latest 35% current)
      const splitIdx = Math.max(Math.floor(timed.length * 0.65), MIN_TX_FOR_BASIC_STATS);
      baselineTxs = timed.slice(0, splitIdx);
      currentTxs = timed.slice(splitIdx);
      baseStartMs = baselineTxs[0].timestampMs;
      baseEndMs = baselineTxs[baselineTxs.length - 1].timestampMs;
      currStartMs = currentTxs[0].timestampMs;
      currEndMs = currentTxs[currentTxs.length - 1].timestampMs;
      baselineStrategy = 'chronological_split';
    } else {
      baseStartMs = baselineTxs.length > 0 ? baselineTxs[0].timestampMs : minTxMs;
      baseEndMs = baselineTxs.length > 0 ? baselineTxs[baselineTxs.length - 1].timestampMs : currStartMs - 1;
    }
  }

  return {
    status: baselineTxs.length >= MIN_TX_FOR_BASIC_STATS && currentTxs.length >= 1 ? 'ok' : 'insufficient_data',
    reason:
      baselineTxs.length < MIN_TX_FOR_BASIC_STATS
        ? `Only ${baselineTxs.length} transaction(s) found in the baseline window (minimum ${MIN_TX_FOR_BASIC_STATS} required).`
        : currentTxs.length < 1
          ? 'No transactions found in the selected current comparison period.'
          : null,
    baselineTxs,
    currentTxs,
    meta: {
      preset: period,
      baselineStrategy,
      baselineStartDate: new Date(baseStartMs).toISOString(),
      baselineEndDate: new Date(baseEndMs).toISOString(),
      currentStartDate: new Date(currStartMs).toISOString(),
      currentEndDate: new Date(currEndMs).toISOString(),
      baselineSpanDays: round(Math.max((baseEndMs - baseStartMs) / DAY_MS, 1), 2),
      currentSpanDays: round(Math.max((currEndMs - currStartMs) / DAY_MS, 1), 2),
      baselineTxCount: baselineTxs.length,
      currentTxCount: currentTxs.length,
    },
  };
}

function makeDetectionId(walletLower, category, version, idx) {
  const hash = crypto
    .createHash('sha1')
    .update(`${walletLower}:${category}:v${version}:${idx}:${Date.now()}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `DEV-${hash}`;
}

function computeDeviationScore({
  frequencyShiftPct,
  sizeShiftPct,
  volumeShiftPct,
  timingJsd,
  directionalShiftPts,
  newCounterpartyRate,
  baselineTxCount,
  currentTxCount,
}) {
  if (baselineTxCount < MIN_TX_FOR_FINGERPRINT || currentTxCount < 2) {
    return {
      score: null,
      label: 'Insufficient Data',
      sampleDampingFactor: null,
      formula: DEVIATION_SCORE_FORMULA,
      components: [],
      note: `Requires at least ${MIN_TX_FOR_FINGERPRINT} baseline transactions and 2 current transactions to compute a non-misleading Behavioral Deviation Score.`,
    };
  }

  const components = [];
  const addComp = (key, label, rawScore, weight, detail) => {
    if (rawScore === null || !Number.isFinite(rawScore)) return;
    components.push({
      key,
      label,
      normalizedScore: Math.round(Math.max(0, Math.min(100, rawScore))),
      baseWeight: weight,
      detail,
    });
  };

  if (frequencyShiftPct !== null) {
    // 0% -> 0, 200%+ -> 100
    addComp('frequency', 'Transaction Frequency Shift', Math.min(Math.abs(frequencyShiftPct) / 2, 100), DEVIATION_SCORE_WEIGHTS.frequency, `${frequencyShiftPct > 0 ? '+' : ''}${frequencyShiftPct}% change in tx/day rate`);
  }

  const sizeVolCandidates = [sizeShiftPct, volumeShiftPct].filter((v) => v !== null).map((v) => Math.abs(v));
  if (sizeVolCandidates.length > 0) {
    const combinedPct = Math.max(...sizeVolCandidates);
    addComp('sizeAndVolume', 'Size & Volume Shift', Math.min(combinedPct / 2.5, 100), DEVIATION_SCORE_WEIGHTS.sizeAndVolume, `${round(combinedPct, 1)}% peak shift in mean size/volume rate`);
  }

  if (timingJsd !== null) {
    // JSD in [0, 1]; 0.5+ indicates strong distribution divergence
    addComp('timing', 'Activity Timing Shift (JSD)', Math.min((timingJsd / 0.5) * 100, 100), DEVIATION_SCORE_WEIGHTS.timing, `Hour-of-day Jensen-Shannon divergence: ${timingJsd}`);
  }

  if (directionalShiftPts !== null) {
    // 50 percentage point shift -> 100
    addComp('directional', 'Directional Ratio Shift', Math.min((Math.abs(directionalShiftPts) / 50) * 100, 100), DEVIATION_SCORE_WEIGHTS.directional, `${Math.abs(directionalShiftPts)} percentage-point shift in incoming ratio`);
  }

  if (newCounterpartyRate !== null) {
    addComp('counterparty', 'Counterparty Novelty', Math.min(newCounterpartyRate * 100, 100), DEVIATION_SCORE_WEIGHTS.counterparty, `${Math.round(newCounterpartyRate * 100)}% of current counterparties are new relative to baseline`);
  }

  if (components.length === 0) {
    return {
      score: null,
      label: 'Insufficient Data',
      sampleDampingFactor: null,
      formula: DEVIATION_SCORE_FORMULA,
      components: [],
      note: 'No comparable metrics were available across baseline and current periods.',
    };
  }

  const totalWeight = components.reduce((acc, c) => acc + c.baseWeight, 0);
  const rawWeighted = components.reduce(
    (acc, c) => acc + c.normalizedScore * (c.baseWeight / totalWeight),
    0
  );
  const damping = round(Math.min(1, Math.sqrt(Math.min(baselineTxCount, currentTxCount) / 10)), 3);
  const finalScore = Math.round(Math.max(0, Math.min(100, rawWeighted * damping)));

  let label = 'Low Behavioral Deviation';
  if (finalScore >= 75) label = 'High Behavioral Deviation';
  else if (finalScore >= 50) label = 'Elevated Behavioral Deviation';
  else if (finalScore >= 25) label = 'Moderate Behavioral Deviation';

  return {
    score: finalScore,
    label,
    sampleDampingFactor: damping,
    formula: DEVIATION_SCORE_FORMULA,
    components: components.map((c) => ({
      ...c,
      effectiveWeight: round(c.baseWeight / totalWeight, 3),
    })),
    note: 'Behavioral Deviation Score measures how much current activity differs from this wallet’s own historical baseline. It is completely separate from the Wallet Risk Score and is NOT a probability of fraud.',
  };
}

async function runComparisonAndDetection({
  transactions,
  walletLower,
  blockchain,
  asset,
  period = '30d',
  startDate = null,
  endDate = null,
  baselineStartDate = null,
  baselineEndDate = null,
  timezone = 'UTC',
  fingerprintVersion = 1,
  includeMl = false,
}) {
  const windowRes = resolveComparisonWindows({
    transactions,
    period,
    startDate,
    endDate,
    baselineStartDate,
    baselineEndDate,
  });

  if (windowRes.status === 'insufficient_data') {
    return {
      status: 'insufficient_data',
      reason: windowRes.reason,
      comparisonPeriod: windowRes.meta,
      metricsTable: [],
      timingComparison: null,
      sizeComparison: null,
      deviationScore: computeDeviationScore({
        frequencyShiftPct: null,
        sizeShiftPct: null,
        volumeShiftPct: null,
        timingJsd: null,
        directionalShiftPts: null,
        newCounterpartyRate: null,
        baselineTxCount: windowRes.baselineTxs.length,
        currentTxCount: windowRes.currentTxs.length,
      }),
      deviations: [],
      mlAnomalyResult: { status: 'insufficient_data', anomalies: [] },
    };
  }

  const { baselineTxs, currentTxs, meta } = windowRes;
  const baseAssetTxs = baselineTxs.filter((t) => t.asset === asset);
  const currAssetTxs = currentTxs.filter((t) => t.asset === asset);

  const baseFreq = computeFrequencyMetrics(baselineTxs, timezone);
  const currFreq = computeFrequencyMetrics(currentTxs, timezone);
  const baseTiming = computeTimingMetrics(baselineTxs, timezone);
  const currTiming = computeTimingMetrics(currentTxs, timezone);

  const baseSize = computeSingleAssetSizeStats(baseAssetTxs, asset, timezone);
  const currSize = computeSingleAssetSizeStats(currAssetTxs, asset, timezone);

  const baseDir = computeDirectionalMetrics(
    baselineTxs,
    [{ asset, assetType: baseAssetTxs[0]?.assetType || currAssetTxs[0]?.assetType || 'native' }],
    asset,
    timezone
  );
  const currDir = computeDirectionalMetrics(
    currentTxs,
    [{ asset, assetType: baseAssetTxs[0]?.assetType || currAssetTxs[0]?.assetType || 'native' }],
    asset,
    timezone
  );

  const baseCps = new Set(baselineTxs.map((t) => t.counterparty).filter((c) => c && c !== walletLower));
  const currCps = new Set(currentTxs.map((t) => t.counterparty).filter((c) => c && c !== walletLower));
  const newCounterparties = Array.from(currCps).filter((c) => !baseCps.has(c));
  const newCounterpartyRate = currCps.size > 0 ? round(newCounterparties.length / currCps.size, 4) : null;

  // Normalized daily rates using resolved window spans
  const baseTxPerDay = round(baselineTxs.length / meta.baselineSpanDays, 4);
  const currTxPerDay = round(currentTxs.length / meta.currentSpanDays, 4);
  const freqPct = pctChange(baseTxPerDay, currTxPerDay);

  const baseVolPerDay = baseSize.totalVolume !== null ? round(baseSize.totalVolume / meta.baselineSpanDays, 6) : null;
  const currVolPerDay = currSize.totalVolume !== null ? round(currSize.totalVolume / meta.currentSpanDays, 6) : null;
  const volPct = pctChange(baseVolPerDay, currVolPerDay);

  const sizePct = pctChange(baseSize.mean, currSize.mean);
  const baseValidValues = baseAssetTxs.filter((t) => !t.valueMissing).map((t) => t.value);
  const currValidValues = currAssetTxs.filter((t) => !t.valueMissing).map((t) => t.value);
  const sizeZScore = calcZScore(currSize.mean, baseValidValues);
  const sizePsi = calcPsi(baseValidValues, currValidValues);

  const hourJsd = calcJensenShannonDivergence(baseTiming.rawHourCounts, currTiming.rawHourCounts);
  const weekdayJsd = calcJensenShannonDivergence(baseTiming.rawWeekdayCounts, currTiming.rawWeekdayCounts);

  const dirShiftPts =
    baseDir.incomingRatio !== null && currDir.incomingRatio !== null
      ? round((currDir.incomingRatio - baseDir.incomingRatio) * 100, 2)
      : null;

  const metricsTable = [
    {
      key: 'tx_frequency',
      label: 'Transaction Frequency (tx/day)',
      unit: 'tx/day',
      baselineValue: baseTxPerDay,
      currentValue: currTxPerDay,
      absoluteChange: round(currTxPerDay - baseTxPerDay, 4),
      percentageChange: freqPct,
      trend: getTrendDirection(baseTxPerDay, currTxPerDay),
      baselineTxCount: baselineTxs.length,
      currentTxCount: currentTxs.length,
      statisticalTest: null,
    },
    {
      key: 'avg_tx_size',
      label: `Average Transaction Size (${asset})`,
      unit: asset,
      baselineValue: baseSize.mean,
      currentValue: currSize.mean,
      absoluteChange:
        baseSize.mean !== null && currSize.mean !== null ? round(currSize.mean - baseSize.mean, 6) : null,
      percentageChange: sizePct,
      trend: getTrendDirection(baseSize.mean, currSize.mean),
      baselineTxCount: baseSize.validValueCount,
      currentTxCount: currSize.validValueCount,
      statisticalTest: {
        zScore: sizeZScore,
        psi: sizePsi,
        baselineStdDev: baseSize.stdDev,
        baselineIqr: baseSize.iqr,
      },
    },
    {
      key: 'median_tx_size',
      label: `Median Transaction Size (${asset})`,
      unit: asset,
      baselineValue: baseSize.median,
      currentValue: currSize.median,
      absoluteChange:
        baseSize.median !== null && currSize.median !== null ? round(currSize.median - baseSize.median, 6) : null,
      percentageChange: pctChange(baseSize.median, currSize.median),
      trend: getTrendDirection(baseSize.median, currSize.median),
      baselineTxCount: baseSize.validValueCount,
      currentTxCount: currSize.validValueCount,
      statisticalTest: null,
    },
    {
      key: 'active_hours_jsd',
      label: `Active Hours Pattern (${timezone})`,
      unit: 'JSD (0–1)',
      baselineValue: baseTiming.mostActiveHours.map((h) => h.label).join(', ') || null,
      currentValue: currTiming.mostActiveHours.map((h) => h.label).join(', ') || null,
      absoluteChange: hourJsd,
      percentageChange: null,
      trend: hourJsd === null ? 'unavailable' : hourJsd >= 0.3 ? 'shifted' : 'stable',
      baselineTxCount: baseTiming.totalTimedTransactions,
      currentTxCount: currTiming.totalTimedTransactions,
      statisticalTest: {
        jensenShannonDivergence: hourJsd,
        weekdayJsd,
      },
    },
    {
      key: 'unique_counterparties',
      label: 'Unique Counterparties',
      unit: 'addresses',
      baselineValue: baseCps.size,
      currentValue: currCps.size,
      absoluteChange: currCps.size - baseCps.size,
      percentageChange: pctChange(baseCps.size, currCps.size),
      trend: getTrendDirection(baseCps.size, currCps.size),
      baselineTxCount: baselineTxs.length,
      currentTxCount: currentTxs.length,
      statisticalTest: { newCounterpartiesCount: newCounterparties.length, newCounterpartyRate },
    },
    {
      key: 'incoming_ratio',
      label: 'Incoming Transaction Ratio',
      unit: '%',
      baselineValue: baseDir.incomingRatio !== null ? round(baseDir.incomingRatio * 100, 1) : null,
      currentValue: currDir.incomingRatio !== null ? round(currDir.incomingRatio * 100, 1) : null,
      absoluteChange: dirShiftPts,
      percentageChange: null,
      trend:
        dirShiftPts === null ? 'unavailable' : Math.abs(dirShiftPts) < 5 ? 'stable' : dirShiftPts > 0 ? 'increased' : 'decreased',
      baselineTxCount: baselineTxs.length,
      currentTxCount: currentTxs.length,
      statisticalTest: null,
    },
    {
      key: 'outgoing_ratio',
      label: 'Outgoing Transaction Ratio',
      unit: '%',
      baselineValue: baseDir.outgoingRatio !== null ? round(baseDir.outgoingRatio * 100, 1) : null,
      currentValue: currDir.outgoingRatio !== null ? round(currDir.outgoingRatio * 100, 1) : null,
      absoluteChange: dirShiftPts !== null ? round(-dirShiftPts, 2) : null,
      percentageChange: null,
      trend:
        dirShiftPts === null ? 'unavailable' : Math.abs(dirShiftPts) < 5 ? 'stable' : dirShiftPts < 0 ? 'increased' : 'decreased',
      baselineTxCount: baselineTxs.length,
      currentTxCount: currentTxs.length,
      statisticalTest: null,
    },
    {
      key: 'tx_volume_daily',
      label: `Transaction Volume Rate (${asset}/day)`,
      unit: `${asset}/day`,
      baselineValue: baseVolPerDay,
      currentValue: currVolPerDay,
      absoluteChange:
        baseVolPerDay !== null && currVolPerDay !== null ? round(currVolPerDay - baseVolPerDay, 6) : null,
      percentageChange: volPct,
      trend: getTrendDirection(baseVolPerDay, currVolPerDay),
      baselineTxCount: baseSize.validValueCount,
      currentTxCount: currSize.validValueCount,
      statisticalTest: null,
    },
  ];

  // Detect Behavioral Deviations
  const deviations = [];
  const pushDev = (item) => {
    const supportingTxs = item.supportingTxs || [];
    const supportingIds = supportingTxs
      .map((t) => t.id)
      .filter((id) => id && isValidObjectId(id))
      .slice(0, MAX_STORED_TX_REFS);
    const supportingHashes = Array.from(
      new Set(supportingTxs.map((t) => t.transactionHash).filter(Boolean))
    ).slice(0, MAX_STORED_TX_REFS);

    deviations.push({
      detectionId: makeDetectionId(walletLower, item.category, fingerprintVersion, deviations.length),
      walletAddress: walletLower,
      blockchain,
      fingerprintVersion,
      category: item.category,
      title: item.title,
      asset: item.asset || null,
      historicalValue: item.historicalValue,
      currentValue: item.currentValue,
      deviationValue: item.deviationValue,
      percentageChange: item.percentageChange ?? null,
      methodology: item.methodology,
      ruleReference: item.ruleReference,
      statisticalDetails: item.statisticalDetails || {},
      severity: item.severity,
      explanation: item.explanation,
      comparisonPeriod: {
        preset: meta.preset,
        baselineStartDate: new Date(meta.baselineStartDate),
        baselineEndDate: new Date(meta.baselineEndDate),
        currentStartDate: new Date(meta.currentStartDate),
        currentEndDate: new Date(meta.currentEndDate),
        baselineTxCount: meta.baselineTxCount,
        currentTxCount: meta.currentTxCount,
      },
      supportingTransactionIds: supportingIds,
      supportingTxHashes: supportingHashes,
      detectedAt: new Date(),
    });
  };

  // 1. Frequency Increase / Decrease
  if (baselineTxs.length >= MIN_TX_FOR_BASIC_STATS && currentTxs.length >= 2 && freqPct !== null) {
    if (freqPct >= 75) {
      pushDev({
        category: 'frequency_increase',
        title: 'Increased Transaction Frequency',
        historicalValue: `${baseTxPerDay} tx/day`,
        currentValue: `${currTxPerDay} tx/day`,
        deviationValue: `+${round(currTxPerDay - baseTxPerDay, 4)} tx/day`,
        percentageChange: freqPct,
        methodology: 'rule_based',
        ruleReference: 'Current tx/day rate >= 1.75x historical baseline tx/day rate (n_baseline >= 3, n_current >= 2).',
        severity: freqPct >= 250 ? 'high' : freqPct >= 150 ? 'medium' : 'low',
        explanation: `Observed transaction rate rose from ${baseTxPerDay} tx/day in the baseline period to ${currTxPerDay} tx/day in the current period (+${freqPct}%). Increased frequency is a behavioral observation, not proof of suspicious intent.`,
        supportingTxs: currentTxs.slice(-10),
      });
    } else if (freqPct <= -60 && baselineTxs.length >= 5) {
      pushDev({
        category: 'frequency_decrease',
        title: 'Reduced Transaction Frequency',
        historicalValue: `${baseTxPerDay} tx/day`,
        currentValue: `${currTxPerDay} tx/day`,
        deviationValue: `${round(currTxPerDay - baseTxPerDay, 4)} tx/day`,
        percentageChange: freqPct,
        methodology: 'rule_based',
        ruleReference: 'Current tx/day rate <= 0.40x historical baseline tx/day rate (n_baseline >= 5).',
        severity: 'low',
        explanation: `Observed transaction rate declined from ${baseTxPerDay} tx/day to ${currTxPerDay} tx/day (${freqPct}%) compared with the historical baseline.`,
        supportingTxs: currentTxs.slice(-5),
      });
    }
  }

  // 2. Transaction Size Change (Statistical)
  if (
    baseSize.validValueCount >= MIN_TX_FOR_ZSCORE &&
    currSize.validValueCount >= 2 &&
    ((sizeZScore !== null && Math.abs(sizeZScore) >= 2.0) || (sizePsi !== null && sizePsi >= 0.25))
  ) {
    pushDev({
      category: 'transaction_size_change',
      title: `Transaction Size Distribution Shift (${asset})`,
      asset,
      historicalValue: `mean ${baseSize.mean} ${asset} (median ${baseSize.median})`,
      currentValue: `mean ${currSize.mean} ${asset} (median ${currSize.median})`,
      deviationValue:
        sizeZScore !== null
          ? `z=${sizeZScore}${sizePsi !== null ? `, PSI=${sizePsi}` : ''}`
          : `PSI=${sizePsi}`,
      percentageChange: sizePct,
      methodology: 'statistical',
      ruleReference: '|Z-score| >= 2.0 (n_baseline >= 5) or PSI >= 0.25 (n_baseline >= 10, n_current >= 5) on single-asset distribution.',
      statisticalDetails: { zScore: sizeZScore, psi: sizePsi, baselineStdDev: baseSize.stdDev, baselineIqr: baseSize.iqr },
      severity: (sizeZScore !== null && Math.abs(sizeZScore) >= 3.5) || (sizePsi !== null && sizePsi >= 0.5) ? 'high' : 'medium',
      explanation: `Average ${asset} transaction size shifted from ${baseSize.mean} ${asset} to ${currSize.mean} ${asset} (${sizePct !== null ? `${sizePct > 0 ? '+' : ''}${sizePct}%` : 'n/a'}). Transaction size changes alone do not indicate fraud.`,
      supportingTxs: currAssetTxs.filter((t) => !t.valueMissing).sort((a, b) => b.value - a.value).slice(0, 8),
    });
  }

  // 3. Unusually Large Single Transactions (Rule-based)
  if (baseSize.validValueCount >= 5 && baseSize.median !== null && baseSize.mean !== null) {
    const threshold = Math.max(baseSize.median * 2.5, baseSize.mean * 2.1);
    if (threshold > 0) {
      const largeTxs = currAssetTxs
        .filter((t) => !t.valueMissing && t.value >= threshold)
        .sort((a, b) => b.value - a.value);
      if (largeTxs.length > 0) {
        const largest = largeTxs[0];
        pushDev({
          category: 'large_transaction',
          title: `Unusually Large ${asset} Transaction(s)`,
          asset,
          historicalValue: `median ${baseSize.median} ${asset} (threshold ${round(threshold, 4)})`,
          currentValue: `${largest.value} ${asset} (${largeTxs.length} tx)`,
          deviationValue: `${round(largest.value / Math.max(baseSize.median, 1e-9), 2)}x baseline median`,
          percentageChange: pctChange(baseSize.median, largest.value),
          methodology: 'rule_based',
          ruleReference: 'Single transfer >= max(2.5x baseline median, 2.1x baseline mean) with n_baseline >= 5.',
          severity: largest.value >= threshold * 2 ? 'high' : 'medium',
          explanation: `${largeTxs.length} transaction(s) in the current window exceeded the wallet's baseline size threshold of ${round(threshold, 4)} ${asset}. Largest observed: ${largest.value} ${asset}.`,
          supportingTxs: largeTxs,
        });
      }
    }
  }

  // 4. New Activity During Historically Inactive Hours
  if (baseTiming.totalTimedTransactions >= 10 && currTiming.totalTimedTransactions >= 3) {
    const quietHours = new Set(
      baseTiming.hourDistribution
        .filter((h) => (h.sharePct || 0) < 2)
        .map((h) => h.hour)
    );
    const txsInQuietHours = currentTxs.filter((t) => {
      if (t.timestampMs === null) return false;
      const h = getTimePartsInTimezone(t.timestampMs, timezone).hour;
      return quietHours.has(h);
    });
    const quietShare = txsInQuietHours.length / currTiming.totalTimedTransactions;
    if (quietShare >= 0.45 || (hourJsd !== null && hourJsd >= 0.35)) {
      pushDev({
        category: 'inactive_period_activity',
        title: `Timing Shift to Historically Less-Active Hours (${timezone})`,
        historicalValue: baseTiming.mostActiveHours.map((h) => h.label).join(', '),
        currentValue: currTiming.mostActiveHours.map((h) => h.label).join(', '),
        deviationValue: `${Math.round(quietShare * 100)}% in quiet hours${hourJsd !== null ? `, JSD=${hourJsd}` : ''}`,
        methodology: hourJsd !== null ? 'statistical' : 'rule_based',
        ruleReference: '>= 45% of current transactions in hours representing < 2% of baseline activity, or hour-of-day JSD >= 0.35.',
        statisticalDetails: { hourJsd, weekdayJsd, quietHourShare: round(quietShare, 3) },
        severity: hourJsd !== null && hourJsd >= 0.55 ? 'high' : 'medium',
        explanation: `${txsInQuietHours.length} of ${currTiming.totalTimedTransactions} current transactions (${Math.round(quietShare * 100)}%) occurred during hours that were historically rare (<2% share) in this wallet's baseline (${timezone}). Off-hours activity is not inherently suspicious.`,
        supportingTxs: txsInQuietHours.length > 0 ? txsInQuietHours : currentTxs.slice(-6),
      });
    }
  }

  // 5. Sudden Increase in New Counterparties
  if (currCps.size >= 3 && newCounterparties.length >= 3 && newCounterpartyRate !== null && newCounterpartyRate >= 0.65) {
    const newCpSet = new Set(newCounterparties);
    const supporting = currentTxs.filter((t) => newCpSet.has(t.counterparty));
    pushDev({
      category: 'new_counterparty_spike',
      title: 'Expansion in New Counterparties',
      historicalValue: `${baseCps.size} baseline counterparties`,
      currentValue: `${newCounterparties.length} new of ${currCps.size} active (${Math.round(newCounterpartyRate * 100)}%)`,
      deviationValue: `+${newCounterparties.length} new addresses`,
      percentageChange: round(newCounterpartyRate * 100, 1),
      methodology: 'rule_based',
      ruleReference: 'New counterparty rate >= 65% with >= 3 newly observed addresses in the current period.',
      severity: newCounterparties.length >= 10 || newCounterpartyRate >= 0.85 ? 'high' : 'medium',
      explanation: `${newCounterparties.length} counterparties observed during the current period did not appear in the historical baseline (${Math.round(newCounterpartyRate * 100)}% novelty rate).`,
      supportingTxs: supporting,
    });
  }

  // 6. Incoming / Outgoing Ratio Shift
  if (
    baselineTxs.length >= 5 &&
    currentTxs.length >= 3 &&
    dirShiftPts !== null &&
    Math.abs(dirShiftPts) >= 25
  ) {
    const isMoreIncoming = dirShiftPts > 0;
    pushDev({
      category: 'directional_ratio_shift',
      title: isMoreIncoming ? 'Shift Toward Incoming Transactions' : 'Shift Toward Outgoing Transactions',
      historicalValue: `${round(baseDir.incomingRatio * 100, 1)}% in / ${round(baseDir.outgoingRatio * 100, 1)}% out`,
      currentValue: `${round(currDir.incomingRatio * 100, 1)}% in / ${round(currDir.outgoingRatio * 100, 1)}% out`,
      deviationValue: `${dirShiftPts > 0 ? '+' : ''}${dirShiftPts} pp incoming`,
      percentageChange: null,
      methodology: 'rule_based',
      ruleReference: '|Current incoming % - Baseline incoming %| >= 25 percentage points (n_baseline >= 5, n_current >= 3).',
      severity: Math.abs(dirShiftPts) >= 45 ? 'high' : 'medium',
      explanation: `Incoming transaction share shifted by ${dirShiftPts > 0 ? '+' : ''}${dirShiftPts} percentage points relative to the historical baseline.`,
      supportingTxs: currentTxs.filter((t) => t.direction === (isMoreIncoming ? 'incoming' : 'outgoing')),
    });
  }

  // 7. Unusual Transaction Interval Pattern / Burst
  if (
    baseFreq.medianIntervalHours !== null &&
    currFreq.medianIntervalHours !== null &&
    currentTxs.length >= 3
  ) {
    const burstTxs = [];
    for (let i = 1; i < currentTxs.length; i += 1) {
      if (currentTxs[i].timestampMs - currentTxs[i - 1].timestampMs <= RAPID_INTERVAL_MS) {
        burstTxs.push(currentTxs[i - 1], currentTxs[i]);
      }
    }
    const uniqueBursts = Array.from(new Map(burstTxs.map((t) => [t.dedupeKey, t])).values());
    const intervalRatio =
      baseFreq.medianIntervalHours > 0
        ? currFreq.medianIntervalHours / baseFreq.medianIntervalHours
        : null;
    if (uniqueBursts.length >= 3 || (intervalRatio !== null && (intervalRatio <= 0.35 || intervalRatio >= 3.0))) {
      pushDev({
        category: 'interval_pattern_change',
        title: uniqueBursts.length >= 3 ? 'Short-Interval Transaction Burst' : 'Changed Transaction Interval Cadence',
        historicalValue: `median ${baseFreq.medianIntervalHours}h between txs`,
        currentValue: `median ${currFreq.medianIntervalHours}h between txs`,
        deviationValue:
          uniqueBursts.length >= 3
            ? `${uniqueBursts.length} rapid-burst txs (<=15m)`
            : `${round(intervalRatio, 2)}x baseline median interval`,
        methodology: 'rule_based',
        ruleReference: '>= 3 transactions in <= 15m rapid intervals, or median interval shifted >= 3x / <= 0.35x baseline.',
        severity: uniqueBursts.length >= 6 ? 'high' : 'medium',
        explanation:
          uniqueBursts.length >= 3
            ? `${uniqueBursts.length} transactions occurred within 15-minute intervals during the current period, differing from the baseline median interval of ${baseFreq.medianIntervalHours}h.`
            : `Median time between transactions shifted from ${baseFreq.medianIntervalHours}h to ${currFreq.medianIntervalHours}h.`,
        supportingTxs: uniqueBursts.length > 0 ? uniqueBursts : currentTxs.slice(-6),
      });
    }
  }

  // 8. Sudden Volume Change (Single asset)
  if (
    baseVolPerDay !== null &&
    currVolPerDay !== null &&
    baseSize.validValueCount >= 5 &&
    currSize.validValueCount >= 2 &&
    volPct !== null &&
    (volPct >= 100 || volPct <= -65)
  ) {
    pushDev({
      category: 'volume_change',
      title: volPct >= 0 ? `Elevated ${asset} Volume Rate` : `Reduced ${asset} Volume Rate`,
      asset,
      historicalValue: `${baseVolPerDay} ${asset}/day`,
      currentValue: `${currVolPerDay} ${asset}/day`,
      deviationValue: `${volPct > 0 ? '+' : ''}${round(currVolPerDay - baseVolPerDay, 6)} ${asset}/day`,
      percentageChange: volPct,
      methodology: 'rule_based',
      ruleReference: 'Daily asset volume rate increased >= 100% or decreased >= 65% vs baseline (n_baseline >= 5).',
      severity: volPct >= 300 ? 'high' : volPct >= 150 ? 'medium' : 'low',
      explanation: `Observed ${asset} volume rate changed from ${baseVolPerDay} ${asset}/day to ${currVolPerDay} ${asset}/day (${volPct > 0 ? '+' : ''}${volPct}%).`,
      supportingTxs: currAssetTxs.filter((t) => !t.valueMissing).sort((a, b) => b.value - a.value).slice(0, 8),
    });
  }

  // 9. Returning Previously Inactive Counterparty Spike
  const lastSeenMap = new Map();
  for (const tx of baselineTxs) {
    if (tx.counterparty && tx.counterparty !== walletLower && tx.timestampMs !== null) {
      lastSeenMap.set(tx.counterparty, tx.timestampMs);
    }
  }
  const reactivatedTxs = [];
  const reactivatedSet = new Set();
  for (const tx of currentTxs) {
    const prevSeen = lastSeenMap.get(tx.counterparty);
    if (prevSeen && tx.timestampMs - prevSeen >= 14 * DAY_MS) {
      reactivatedSet.add(tx.counterparty);
      reactivatedTxs.push(tx);
    }
  }
  if (reactivatedSet.size >= 1 && reactivatedTxs.length >= 2) {
    pushDev({
      category: 'interaction_pattern_change',
      title: 'Reactivated Previously Inactive Counterparty',
      historicalValue: 'Inactive >= 14 days before current window',
      currentValue: `${reactivatedTxs.length} tx with ${reactivatedSet.size} returning address(es)`,
      deviationValue: `${reactivatedSet.size} returning counterparty(ies)`,
      methodology: 'rule_based',
      ruleReference: '>= 2 transactions with a counterparty previously inactive for >= 14 days.',
      severity: reactivatedTxs.length >= 5 ? 'medium' : 'low',
      explanation: `Observed ${reactivatedTxs.length} transaction(s) with ${reactivatedSet.size} counterparty address(es) that had not interacted with this wallet for at least 14 days prior.`,
      supportingTxs: reactivatedTxs,
    });
  }

  // 10. Optional ML-Based Anomaly Detection (Python FastAPI IsolationForest)
  let mlAnomalyResult = { status: 'disabled', anomalies: [] };
  if (includeMl) {
    mlAnomalyResult = await detectBehavioralAnomaliesWithMl({
      walletAddress: walletLower,
      blockchain,
      asset,
      baselineTransactions: baseAssetTxs.map((t) => ({
        tx_hash: t.transactionHash,
        timestamp_ms: t.timestampMs,
        value: t.value,
        direction: t.direction,
        counterparty: t.counterparty || '',
      })),
      currentTransactions: currAssetTxs.map((t) => ({
        tx_hash: t.transactionHash,
        timestamp_ms: t.timestampMs,
        value: t.value,
        direction: t.direction,
        counterparty: t.counterparty || '',
      })),
    });

    if (mlAnomalyResult.status === 'evaluated' && Array.isArray(mlAnomalyResult.anomalies) && mlAnomalyResult.anomalies.length > 0) {
      const txByHash = new Map(currentTxs.map((t) => [t.transactionHash, t]));
      const flaggedTxs = mlAnomalyResult.anomalies
        .map((a) => txByHash.get(a.tx_hash))
        .filter(Boolean);
      pushDev({
        category: 'ml_behavioral_outlier',
        title: `ML Behavioral Outliers Detected (${mlAnomalyResult.anomalies.length})`,
        asset,
        historicalValue: `${mlAnomalyResult.baseline_count} baseline ${asset} txs`,
        currentValue: `${mlAnomalyResult.outlier_count} outlier(s) of ${mlAnomalyResult.current_count} current`,
        deviationValue: `outlier rate ${round((mlAnomalyResult.outlier_rate || 0) * 100, 1)}%`,
        methodology: 'ml_based',
        ruleReference: mlAnomalyResult.method || 'Unsupervised IsolationForest fit on wallet baseline.',
        statisticalDetails: {
          meanDecisionScore: mlAnomalyResult.mean_decision_score,
          featuresUsed: mlAnomalyResult.features_used,
          topOutliers: mlAnomalyResult.anomalies.slice(0, 5),
        },
        severity: (mlAnomalyResult.outlier_rate || 0) >= 0.35 ? 'high' : 'medium',
        explanation: mlAnomalyResult.anomalies[0].reason,
        supportingTxs: flaggedTxs,
      });
    }
  }

  const deviationScore = computeDeviationScore({
    frequencyShiftPct: freqPct,
    sizeShiftPct: sizePct,
    volumeShiftPct: volPct,
    timingJsd: hourJsd,
    directionalShiftPts: dirShiftPts,
    newCounterpartyRate,
    baselineTxCount: baselineTxs.length,
    currentTxCount: currentTxs.length,
  });

  return {
    status: 'ok',
    comparisonPeriod: meta,
    metricsTable,
    timingComparison: {
      timezone,
      baselineHours: baseTiming.hourDistribution,
      currentHours: currTiming.hourDistribution,
      baselineWeekdays: baseTiming.weekdayDistribution,
      currentWeekdays: currTiming.weekdayDistribution,
      hourJsd,
      weekdayJsd,
    },
    sizeComparison: {
      asset,
      baseline: baseSize,
      current: currSize,
      zScore: sizeZScore,
      psi: sizePsi,
    },
    directionalComparison: {
      baseline: {
        incomingCount: baseDir.incomingCount,
        outgoingCount: baseDir.outgoingCount,
        incomingRatio: baseDir.incomingRatio,
        outgoingRatio: baseDir.outgoingRatio,
      },
      current: {
        incomingCount: currDir.incomingCount,
        outgoingCount: currDir.outgoingCount,
        incomingRatio: currDir.incomingRatio,
        outgoingRatio: currDir.outgoingRatio,
      },
      shiftPercentagePoints: dirShiftPts,
    },
    counterpartyComparison: {
      baselineUnique: baseCps.size,
      currentUnique: currCps.size,
      newCounterpartiesCount: newCounterparties.length,
      newCounterpartyRate,
      newCounterpartiesSample: newCounterparties.slice(0, 20),
    },
    deviationScore,
    deviations,
    mlAnomalyResult,
  };
}

// ---------------------------------------------------------------------------
// Content Hash for Duplicate Prevention
// ---------------------------------------------------------------------------

function buildContentHash(transactions, options) {
  const sig = transactions
    .map((t) => `${t.dedupeKey}|${t.timestampMs ?? 'NA'}|${t.value ?? 'NA'}|${t.direction}|${t.asset || ''}`)
    .join(';');
  return crypto
    .createHash('sha256')
    .update(
      `${sig}::${options.timezone}::${options.period}::${options.startDate || ''}::${options.endDate || ''}::${options.baselineStartDate || ''}::${options.baselineEndDate || ''}::${options.asset || ''}`
    )
    .digest('hex');
}

function validateAddressAndChain(walletAddress, blockchain) {
  const chain = String(blockchain || 'ethereum').trim().toLowerCase();
  if (!SUPPORTED_CHAINS.includes(chain)) {
    throw new AppError(`Unsupported blockchain network "${chain}". Supported: ${SUPPORTED_CHAINS.join(', ')}`, 400);
  }
  const check = isValidWalletAddress(walletAddress, chain);
  if (!check.valid) {
    throw new AppError(check.error, 400);
  }
  return { walletLower: check.normalized, chain };
}

function evaluateDataCoverage(transactions, loaded) {
  const total = transactions.length;
  const timedCount = total - loaded.missingTimestampCount;
  const validValueCount = total - loaded.missingValueCount;

  const missingMetrics = [];
  const availableMetrics = [];

  if (timedCount > 0) availableMetrics.push('timing', 'frequency');
  else missingMetrics.push('timing', 'frequency');

  if (validValueCount > 0) availableMetrics.push('transactionSize', 'volume');
  else missingMetrics.push('transactionSize', 'volume');

  if (total > 0) availableMetrics.push('direction', 'counterparties');
  else missingMetrics.push('direction', 'counterparties');

  let status = 'insufficient';
  let message = 'No transactions available for this wallet in stored records.';
  if (total >= 25 && loaded.missingTimestampCount === 0 && loaded.missingValueCount === 0 && !loaded.sourceSummary.liveTruncated) {
    status = 'complete';
    message = 'Sufficient historical transaction records available for behavioral fingerprinting.';
  } else if (total >= MIN_TX_FOR_FINGERPRINT) {
    status = 'partial';
    const notes = [];
    if (loaded.missingTimestampCount > 0) notes.push(`${loaded.missingTimestampCount} missing timestamp(s)`);
    if (loaded.missingValueCount > 0) notes.push(`${loaded.missingValueCount} missing value(s)`);
    if (loaded.sourceSummary.liveTruncated) notes.push('provider response limit reached');
    message = notes.length > 0
      ? `Partial historical coverage (${notes.join(', ')}). Results reflect observed records only.`
      : 'Partial historical history observed. Longer windows improve baseline stability.';
  } else if (total > 0) {
    status = 'limited';
    message = `Only ${total} observed transaction(s) available (minimum ${MIN_TX_FOR_FINGERPRINT} recommended for a stable behavioral baseline).`;
  }

  if (loaded.sourceSummary?.liveStatus === 'unavailable' || loaded.sourceSummary?.liveStatus === 'rate_limited') {
    const refreshNote =
      loaded.sourceSummary.liveStatus === 'rate_limited'
        ? 'Live refresh was rate-limited; using stored transaction records.'
        : 'Live blockchain refresh was unavailable; using stored transaction records.';
    message = `${message} ${refreshNote}`.trim();
  }

  return {
    status,
    message,
    totalTransactions: total,
    validTimestampCount: timedCount,
    missingTimestampCount: loaded.missingTimestampCount,
    validValueCount,
    missingValueCount: loaded.missingValueCount,
    duplicateTransactionsRemoved: loaded.duplicateRemoved,
    truncated: Boolean(loaded.sourceSummary.liveTruncated),
    availableMetrics,
    missingMetrics,
  };
}

// ---------------------------------------------------------------------------
// Public Service Functions
// ---------------------------------------------------------------------------

async function generateFingerprint({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  period = '30d',
  startDate = null,
  endDate = null,
  baselineStartDate = null,
  baselineEndDate = null,
  asset = null,
  timezone = 'UTC',
  refreshFromChain = false,
  force = false,
}) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const safeTz = validateTimezone(timezone);

  const loaded = await loadWalletTransactions({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    refreshFromChain,
    includeTokenTransfers: true,
  });

  if (loaded.transactions.length === 0) {
    return {
      status: 'no_data',
      duplicatePrevented: false,
      walletAddress: walletLower,
      blockchain: chain,
      message: 'No transaction history found for this wallet. Analyze the wallet first or enable live blockchain refresh.',
      dataCoverage: evaluateDataCoverage([], loaded),
      fingerprint: null,
      deviations: [],
    };
  }

  const { availableAssets, primaryAsset: defaultAsset } = summarizeAssets(
    loaded.transactions,
    loaded.nativeSymbol
  );
  const selectedAsset =
    asset && availableAssets.some((a) => a.asset === String(asset).trim().toUpperCase())
      ? String(asset).trim().toUpperCase()
      : defaultAsset;

  const contentHash = buildContentHash(loaded.transactions, {
    timezone: safeTz,
    period,
    startDate,
    endDate,
    baselineStartDate,
    baselineEndDate,
    asset: selectedAsset,
  });

  const existingLatest = await WalletBehavioralFingerprint.findOne({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    isLatest: true,
  });

  if (!force && existingLatest && existingLatest.contentHash === contentHash) {
    const existingDevs = await BehavioralDeviation.find({
      userId,
      fingerprintId: existingLatest._id,
    })
      .sort({ detectedAt: -1 })
      .lean();
    return {
      status: existingLatest.totalTransactions < MIN_TX_FOR_FINGERPRINT ? 'insufficient_data' : 'ok',
      duplicatePrevented: true,
      walletAddress: walletLower,
      blockchain: chain,
      message: `Fingerprint v${existingLatest.fingerprintVersion} is already up to date with identical transaction history.`,
      fingerprint: existingLatest.toObject(),
      deviations: existingDevs,
    };
  }

  const timed = loaded.transactions.filter((t) => t.timestampMs !== null);
  const firstObservedTxDate = timed.length > 0 ? new Date(timed[0].timestampMs) : null;
  const latestObservedTxDate = timed.length > 0 ? new Date(timed[timed.length - 1].timestampMs) : null;

  const frequencyMetrics = computeFrequencyMetrics(loaded.transactions, safeTz);
  const timingMetrics = computeTimingMetrics(loaded.transactions, safeTz);
  const transactionSizeMetrics = computeTransactionSizeMetrics(
    loaded.transactions,
    availableAssets,
    selectedAsset,
    safeTz
  );
  const directionalMetrics = computeDirectionalMetrics(
    loaded.transactions,
    availableAssets,
    selectedAsset,
    safeTz
  );
  const interactionMetrics = computeInteractionMetrics(
    loaded.transactions,
    walletLower,
    selectedAsset
  );
  const normalizedProfile = buildNormalizedProfile({
    frequencyMetrics,
    timingMetrics,
    sizeMetrics: transactionSizeMetrics,
    directionalMetrics,
    interactionMetrics,
  });

  const maxVersionDoc = await WalletBehavioralFingerprint.findOne({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
  })
    .sort({ fingerprintVersion: -1 })
    .select('fingerprintVersion')
    .lean();
  const nextVersion = maxVersionDoc ? maxVersionDoc.fingerprintVersion + 1 : 1;

  const comparison = await runComparisonAndDetection({
    transactions: loaded.transactions,
    walletLower,
    blockchain: chain,
    asset: selectedAsset,
    period,
    startDate,
    endDate,
    baselineStartDate,
    baselineEndDate,
    timezone: safeTz,
    fingerprintVersion: nextVersion,
    includeMl: true,
  });

  const dataCoverage = evaluateDataCoverage(loaded.transactions, loaded);
  const deviationStatus =
    comparison.status === 'insufficient_data'
      ? 'insufficient_data'
      : comparison.deviations.length > 0
        ? 'ok'
        : 'no_changes_detected';

  // Mark previous latest versions as historical (never deleted!)
  await WalletBehavioralFingerprint.updateMany(
    { userId, walletAddress: walletLower, blockchain: chain, isLatest: true },
    { $set: { isLatest: false } }
  );

  const fingerprintDoc = await WalletBehavioralFingerprint.create({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    fingerprintVersion: nextVersion,
    isLatest: true,
    contentHash,
    baselineStartDate: comparison.comparisonPeriod?.baselineStartDate
      ? new Date(comparison.comparisonPeriod.baselineStartDate)
      : firstObservedTxDate,
    baselineEndDate: comparison.comparisonPeriod?.baselineEndDate
      ? new Date(comparison.comparisonPeriod.baselineEndDate)
      : latestObservedTxDate,
    firstObservedTxDate,
    latestObservedTxDate,
    totalTransactions: loaded.transactions.length,
    rawTransactionsScanned: loaded.rawCount,
    duplicateTransactionsRemoved: loaded.duplicateRemoved,
    timezone: safeTz,
    primaryAsset: selectedAsset,
    availableAssets,
    frequencyMetrics,
    timingMetrics,
    transactionSizeMetrics,
    directionalMetrics,
    interactionMetrics,
    normalizedProfile,
    deviationScore: comparison.deviationScore,
    deviationSummary: {
      totalDeviations: comparison.deviations.length,
      highOrCritical: comparison.deviations.filter((d) => d.severity === 'high' || d.severity === 'critical').length,
      categories: Array.from(new Set(comparison.deviations.map((d) => d.category))),
      status: deviationStatus,
    },
    comparisonSnapshot: comparison.status === 'ok' ? {
      comparisonPeriod: comparison.comparisonPeriod,
      metricsTable: comparison.metricsTable,
      timingComparison: comparison.timingComparison,
      sizeComparison: comparison.sizeComparison,
      directionalComparison: comparison.directionalComparison,
      counterpartyComparison: comparison.counterpartyComparison,
      mlAnomalyResult: comparison.mlAnomalyResult,
    } : {
      status: 'insufficient_data',
      reason: comparison.reason,
      comparisonPeriod: comparison.comparisonPeriod,
    },
    dataCoverage,
    sourceSummary: loaded.sourceSummary,
    mlAnomalyStatus: comparison.mlAnomalyResult?.status || 'disabled',
    disclaimer: DISCLAIMER,
    generatedAt: new Date(),
    lastComparedAt: new Date(),
  });

  let savedDeviations = [];
  if (comparison.deviations.length > 0) {
    const devPayload = comparison.deviations.map((d) => ({
      ...d,
      userId,
      fingerprintId: fingerprintDoc._id,
    }));
    const inserted = await BehavioralDeviation.insertMany(devPayload);
    savedDeviations = inserted.map((d) => d.toObject());
  }

  return {
    status: loaded.transactions.length < MIN_TX_FOR_FINGERPRINT ? 'insufficient_data' : 'ok',
    duplicatePrevented: false,
    walletAddress: walletLower,
    blockchain: chain,
    message:
      loaded.transactions.length < MIN_TX_FOR_FINGERPRINT
        ? `Generated preliminary fingerprint v${nextVersion} with limited data (${loaded.transactions.length} transactions).`
        : `Generated behavioral fingerprint v${nextVersion} from ${loaded.transactions.length} deduplicated transactions.`,
    fingerprint: fingerprintDoc.toObject(),
    deviations: savedDeviations,
  };
}

function sanitizeFingerprintDoc(doc) {
  if (!doc || typeof doc !== 'object') return null;
  const availableAssets = Array.isArray(doc.availableAssets) ? doc.availableAssets : [];
  const rawSummary = doc.deviationSummary && typeof doc.deviationSummary === 'object' ? doc.deviationSummary : {};
  return {
    ...doc,
    totalTransactions: Number.isFinite(Number(doc.totalTransactions)) ? Number(doc.totalTransactions) : 0,
    rawTransactionsScanned: Number.isFinite(Number(doc.rawTransactionsScanned)) ? Number(doc.rawTransactionsScanned) : 0,
    duplicateTransactionsRemoved: Number.isFinite(Number(doc.duplicateTransactionsRemoved))
      ? Number(doc.duplicateTransactionsRemoved)
      : 0,
    availableAssets,
    deviationSummary: {
      totalDeviations: Number.isFinite(Number(rawSummary.totalDeviations)) ? Number(rawSummary.totalDeviations) : 0,
      highOrCritical: Number.isFinite(Number(rawSummary.highOrCritical)) ? Number(rawSummary.highOrCritical) : 0,
      categories: Array.isArray(rawSummary.categories) ? rawSummary.categories : [],
      status: rawSummary.status || 'no_changes_detected',
    },
    dataCoverage: doc.dataCoverage && typeof doc.dataCoverage === 'object'
      ? {
          ...doc.dataCoverage,
          availableMetrics: Array.isArray(doc.dataCoverage.availableMetrics) ? doc.dataCoverage.availableMetrics : [],
          missingMetrics: Array.isArray(doc.dataCoverage.missingMetrics) ? doc.dataCoverage.missingMetrics : [],
        }
      : {
          status: 'insufficient',
          message: 'Data coverage metadata unavailable.',
          totalTransactions: 0,
          validTimestampCount: 0,
          missingTimestampCount: 0,
          validValueCount: 0,
          missingValueCount: 0,
          duplicateTransactionsRemoved: 0,
          truncated: false,
          availableMetrics: [],
          missingMetrics: [],
        },
  };
}

function sanitizeDeviationDoc(doc) {
  if (!doc || typeof doc !== 'object') return null;
  return {
    ...doc,
    supportingTransactionIds: Array.isArray(doc.supportingTransactionIds) ? doc.supportingTransactionIds : [],
    supportingTxHashes: Array.isArray(doc.supportingTxHashes) ? doc.supportingTxHashes : [],
    statisticalDetails:
      doc.statisticalDetails && typeof doc.statisticalDetails === 'object' ? doc.statisticalDetails : {},
  };
}

function safeTimestampMs(value) {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ms) ? ms : 0;
}

async function getFingerprint({ userId, walletAddress, blockchain = 'ethereum', version = null }) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const query = { userId, walletAddress: walletLower, blockchain: chain };
  if (version !== null && version !== undefined && version !== '') {
    const vNum = Number.parseInt(version, 10);
    if (!Number.isInteger(vNum) || vNum < 1) {
      throw new AppError('version must be a positive integer.', 400);
    }
    query.fingerprintVersion = vNum;
  } else {
    query.isLatest = true;
  }

  const doc = await WalletBehavioralFingerprint.findOne(query)
    .sort({ fingerprintVersion: -1 })
    .lean();

  if (!doc) {
    return {
      found: false,
      walletAddress: walletLower,
      blockchain: chain,
      message: 'No behavioral fingerprint has been generated for this wallet yet.',
      fingerprint: null,
      deviations: [],
    };
  }

  const rawDeviations = await BehavioralDeviation.find({
    userId,
    fingerprintId: doc._id,
  })
    .sort({ detectedAt: -1 })
    .lean();

  const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
  const deviations = (Array.isArray(rawDeviations) ? rawDeviations : [])
    .map(sanitizeDeviationDoc)
    .filter(Boolean)
    .sort((a, b) => {
      const diff = (SEVERITY_RANK[b.severity] ?? -1) - (SEVERITY_RANK[a.severity] ?? -1);
      if (diff !== 0) return diff;
      return safeTimestampMs(b.detectedAt) - safeTimestampMs(a.detectedAt);
    });

  return {
    found: true,
    walletAddress: walletLower,
    blockchain: chain,
    fingerprint: sanitizeFingerprintDoc(doc),
    deviations,
  };
}

async function getFingerprintById({ userId, id }) {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid fingerprint record ID.', 400);
  }
  const doc = await WalletBehavioralFingerprint.findById(id).lean();
  if (!doc) {
    throw new AppError('Behavioral fingerprint record not found.', 404);
  }
  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this behavioral fingerprint.', 403);
  }
  const deviations = await BehavioralDeviation.find({ userId, fingerprintId: doc._id })
    .sort({ detectedAt: -1 })
    .lean();
  return {
    fingerprint: sanitizeFingerprintDoc(doc),
    deviations: (Array.isArray(deviations) ? deviations : []).map(sanitizeDeviationDoc).filter(Boolean),
  };
}

async function compareBehavior({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  period = '30d',
  startDate = null,
  endDate = null,
  baselineStartDate = null,
  baselineEndDate = null,
  asset = null,
  timezone = 'UTC',
}) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const safeTz = validateTimezone(timezone);

  const loaded = await loadWalletTransactions({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    refreshFromChain: false,
  });

  if (loaded.transactions.length === 0) {
    return {
      status: 'insufficient_data',
      reason: 'No transaction history found for this wallet.',
      walletAddress: walletLower,
      blockchain: chain,
      metricsTable: [],
      deviations: [],
      deviationScore: computeDeviationScore({
        frequencyShiftPct: null,
        sizeShiftPct: null,
        volumeShiftPct: null,
        timingJsd: null,
        directionalShiftPts: null,
        newCounterpartyRate: null,
        baselineTxCount: 0,
        currentTxCount: 0,
      }),
    };
  }

  const { availableAssets, primaryAsset: defaultAsset } = summarizeAssets(
    loaded.transactions,
    loaded.nativeSymbol
  );
  const selectedAsset =
    asset && availableAssets.some((a) => a.asset === String(asset).trim().toUpperCase())
      ? String(asset).trim().toUpperCase()
      : defaultAsset;

  const latestFp = await WalletBehavioralFingerprint.findOne({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    isLatest: true,
  });

  const comparison = await runComparisonAndDetection({
    transactions: loaded.transactions,
    walletLower,
    blockchain: chain,
    asset: selectedAsset,
    period,
    startDate,
    endDate,
    baselineStartDate,
    baselineEndDate,
    timezone: safeTz,
    fingerprintVersion: latestFp ? latestFp.fingerprintVersion : 1,
    includeMl: true,
  });

  if (latestFp) {
    latestFp.lastComparedAt = new Date();
    await latestFp.save();
  }

  return {
    walletAddress: walletLower,
    blockchain: chain,
    asset: selectedAsset,
    availableAssets,
    timezone: safeTz,
    fingerprintVersion: latestFp ? latestFp.fingerprintVersion : null,
    dataCoverage: evaluateDataCoverage(loaded.transactions, loaded),
    comparedAt: new Date().toISOString(),
    disclaimer: DISCLAIMER,
    ...comparison,
  };
}

async function getDeviations({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  category = null,
  severity = null,
  methodology = null,
  version = null,
  page = 1,
  limit = 25,
}) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);

  const query = { userId, walletAddress: walletLower, blockchain: chain };
  if (category && category !== 'all') query.category = String(category).trim();
  if (severity && severity !== 'all') query.severity = String(severity).trim().toLowerCase();
  if (methodology && methodology !== 'all') query.methodology = String(methodology).trim().toLowerCase();
  if (version) {
    const vNum = Number.parseInt(version, 10);
    if (Number.isInteger(vNum) && vNum >= 1) query.fingerprintVersion = vNum;
  }

  const [total, items] = await Promise.all([
    BehavioralDeviation.countDocuments(query),
    BehavioralDeviation.find(query)
      .sort({ detectedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    walletAddress: walletLower,
    blockchain: chain,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    items: (Array.isArray(items) ? items : []).map(sanitizeDeviationDoc).filter(Boolean),
  };
}

async function getCounterparties({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  search = '',
  direction = 'all',
  asset = null,
  page = 1,
  limit = 20,
}) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);

  const loaded = await loadWalletTransactions({
    userId,
    walletAddress: walletLower,
    blockchain: chain,
    refreshFromChain: false,
  });

  let filteredTxs = loaded.transactions;
  if (asset && String(asset).trim().toUpperCase() !== 'ALL') {
    const targetAsset = String(asset).trim().toUpperCase();
    filteredTxs = filteredTxs.filter((t) => t.asset === targetAsset);
  }

  let allCps = buildCounterpartyRecords(filteredTxs, walletLower);
  if (direction && direction !== 'all') {
    const d = String(direction).trim().toLowerCase();
    allCps = allCps.filter((cp) => cp.directionType === d || (d === 'incoming' && cp.incomingCount > 0) || (d === 'outgoing' && cp.outgoingCount > 0));
  }
  const q = String(search || '').trim().toLowerCase();
  if (q) {
    allCps = allCps.filter(
      (cp) => cp.walletAddress.includes(q) || (cp.label && cp.label.toLowerCase().includes(q))
    );
  }

  const total = allCps.length;
  const start = (safePage - 1) * safeLimit;
  const items = allCps.slice(start, start + safeLimit);

  return {
    walletAddress: walletLower,
    blockchain: chain,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    items,
    disclaimer:
      'A shared or repeated counterparty is an observed interaction pattern, not proof of common ownership, coordination, or suspicious intent.',
  };
}

async function getFingerprintHistory({ userId, walletAddress, blockchain = 'ethereum', page = 1, limit = 20 }) {
  const { walletLower, chain } = validateAddressAndChain(walletAddress, blockchain);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);

  const query = { userId, walletAddress: walletLower, blockchain: chain };
  const [total, items] = await Promise.all([
    WalletBehavioralFingerprint.countDocuments(query),
    WalletBehavioralFingerprint.find(query)
      .select(
        'fingerprintVersion isLatest baselineStartDate baselineEndDate totalTransactions primaryAsset frequencyMetrics.txPerDay frequencyMetrics.activityConsistencyScore directionalMetrics.incomingRatio interactionMetrics.uniqueCounterparties deviationScore deviationSummary dataCoverage generatedAt lastComparedAt'
      )
      .sort({ fingerprintVersion: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    walletAddress: walletLower,
    blockchain: chain,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    items: Array.isArray(items) ? items.map(sanitizeFingerprintDoc).filter(Boolean) : [],
  };
}

async function listUserFingerprints({ userId, blockchain = null, page = 1, limit = 40 }) {
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 40, 1), 100);
  const query = { userId, isLatest: true };
  if (blockchain !== null && blockchain !== undefined && String(blockchain).trim() !== '') {
    const chain = String(blockchain).trim().toLowerCase();
    if (!SUPPORTED_CHAINS.includes(chain)) {
      throw new AppError(`Unsupported blockchain network "${chain}". Supported: ${SUPPORTED_CHAINS.join(', ')}`, 400);
    }
    query.blockchain = chain;
  }

  const [total, items] = await Promise.all([
    WalletBehavioralFingerprint.countDocuments(query),
    WalletBehavioralFingerprint.find(query)
      .select(
        'walletAddress blockchain fingerprintVersion totalTransactions primaryAsset baselineStartDate baselineEndDate firstObservedTxDate latestObservedTxDate deviationScore deviationSummary dataCoverage generatedAt lastComparedAt'
      )
      .sort({ generatedAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    items: Array.isArray(items) ? items.map(sanitizeFingerprintDoc).filter(Boolean) : [],
  };
}

async function listUserDeviationsSummary({ userId, limit = 25 }) {
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 25, 1), 100);
  const query = { userId };
  const [total, items] = await Promise.all([
    BehavioralDeviation.countDocuments(query),
    BehavioralDeviation.find(query)
      .select(
        'detectionId walletAddress blockchain fingerprintVersion category title severity methodology detectedAt comparisonPeriod supportingTxHashes'
      )
      .sort({ detectedAt: -1 })
      .limit(safeLimit)
      .lean(),
  ]);
  return {
    total,
    items: Array.isArray(items) ? items.map(sanitizeDeviationDoc).filter(Boolean) : [],
  };
}

module.exports = {
  generateFingerprint,
  getFingerprint,
  getFingerprintById,
  compareBehavior,
  getDeviations,
  getCounterparties,
  getFingerprintHistory,
  listUserFingerprints,
  listUserDeviationsSummary,
  // Exported for direct unit testing
  calcJensenShannonDivergence,
  calcPsi,
  calcZScore,
  computeDeviationScore,
  computeFrequencyMetrics,
  computeTimingMetrics,
  computeTransactionSizeMetrics,
  computeDirectionalMetrics,
  computeInteractionMetrics,
};
