const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const env = require('../config/environment');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const XAIExplanation = require('../models/XAIExplanation');
const InvestigationCase = require('../models/InvestigationCase');
const Report = require('../models/Report');
const { AppError } = require('../middleware/errorMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');
const { sanitizeText } = require('../utils/investigationValidation');
const { buildBehavioralTimeline } = require('./behavioralTimelineService');
const {
  buildUserGraphIndex,
  detectGraphClusters,
  normalizeRiskCategory,
} = require('./networkVisualizationService');
const {
  ensureReportCenterDir,
  computeFileSha256,
  assertPathInsideStorage,
} = require('./reportPdfService');
const { registerFromExistingFile } = require('./evidenceIntegrityService');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const MAX_AGG_TX_SCAN = 10000;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

const CHAIN_META = {
  ethereum: { name: 'Ethereum Mainnet', symbol: 'ETH', explorerBaseUrl: 'https://etherscan.io' },
  polygon: { name: 'Polygon PoS', symbol: 'POL', explorerBaseUrl: 'https://polygonscan.com' },
  arbitrum: { name: 'Arbitrum One', symbol: 'ETH', explorerBaseUrl: 'https://arbiscan.io' },
  bsc: { name: 'BNB Smart Chain', symbol: 'BNB', explorerBaseUrl: 'https://bscscan.com' },
};

const INTENSITY_WEIGHTS = Object.freeze({
  riskScore: 0.35,
  anomalyCount: 0.25,
  txFrequency: 0.25,
  volumeBaseline: 0.15,
});

const BASELINE_RULES = Object.freeze({
  minActiveBuckets: 3,
  minPositiveTransfers: 4,
  volumeSpikeMultiplierMedian: 2.0,
  volumeSpikeMultiplierMean: 1.65,
  largeTxMultiplierMedian: 2.5,
  largeTxMultiplierMean: 2.1,
  directionShiftPercentagePoints: 40,
  directionShiftMinTxs: 6,
  rapidTransferWindowMinutes: 15,
  repeatedCounterpartyMinTxs: 3,
});

const SEVERITY_RANK = Object.freeze({
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
});

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ANOMALY_CATEGORIES = Object.freeze([
  {
    id: 'frequency_shift',
    label: 'Transaction Frequency Increase',
    detectionMethod: 'rule_based',
    description: 'Period transaction count exceeds baseline by >= 50% (minimum 5 baseline transactions).',
  },
  {
    id: 'large_transaction',
    label: 'Unusually Large Transaction',
    detectionMethod: 'rule_based',
    description: 'Single transfer >= max(2.5× median, 2.1× mean) of positive native transfers.',
  },
  {
    id: 'rapid_transfer',
    label: 'Rapid Repeated Transfers',
    detectionMethod: 'rule_based',
    description: '2 or more consecutive transfers spaced <= 15 minutes apart.',
  },
  {
    id: 'incoming_volume_spike',
    label: 'Sudden Incoming Volume Increase',
    detectionMethod: 'rule_based',
    description: 'Bucket incoming volume >= max(2.0× median, 1.65× mean) of active incoming buckets.',
  },
  {
    id: 'outgoing_volume_spike',
    label: 'Sudden Outgoing Volume Increase',
    detectionMethod: 'rule_based',
    description: 'Bucket outgoing volume >= max(2.0× median, 1.65× mean) of active outgoing buckets.',
  },
  {
    id: 'repeated_counterparty',
    label: 'Repeated Counterparty Interactions',
    detectionMethod: 'rule_based',
    description: '3 or more transactions with the same counterparty address within the observation window.',
  },
  {
    id: 'direction_pattern_shift',
    label: 'Incoming / Outgoing Pattern Shift',
    detectionMethod: 'rule_based',
    description: '>= 40 percentage-point shift in incoming transaction share between earlier and later halves.',
  },
  {
    id: 'flagged_counterparty',
    label: 'Flagged Counterparty Reference',
    detectionMethod: 'persisted_risk_label',
    description: 'Transaction interacts with an address marked as flagged in persisted wallet analyses.',
  },
  {
    id: 'ml_risk_indicator',
    label: 'ML-Identified Risk Indicator',
    detectionMethod: 'ml_based',
    description: 'Risk indicator produced by a trained ML model (excludes rule-based fallback analyses).',
  },
]);

const METHODOLOGY_DOC = Object.freeze({
  indexName: 'Visualization Intensity Index',
  scale: '0–100 (descriptive visualization index, NOT a probability of fraud)',
  weights: INTENSITY_WEIGHTS,
  formula:
    'Weighted average over available normalized components (0–100): avgRiskScore (0.35), normalizedAnomalyCount (0.25), normalizedTxFrequency (0.25), volumeBaselineRatioScore (0.15). Missing components are excluded and remaining weights are re-normalized so missing data is never treated as zero.',
  normalization: {
    txFrequency: 'min(100, (bucketTxCount / maxBucketTxCount) * 100)',
    riskScore: 'avgRiskScore (only across analyses with numeric riskScore in [0, 100])',
    anomalyCount: 'min(100, (bucketAnomalyCount / max(1, maxBucketAnomalyCount)) * 100)',
    volumeBaseline: 'min(100, max(0, ((volumeRatio - 1) / 3) * 100)) when historical baseline is available',
  },
  missingDataPolicy:
    'Wallets and time periods without risk assessments report avgRiskScore = null and are rendered distinctly from zero risk.',
  assetSeparationPolicy:
    'Volumes are aggregated separately per asset/token symbol (e.g., ETH, POL, BNB). Incompatible denominations are never summed together.',
  duplicatePreventionPolicy:
    'Global counts, time buckets, volume totals, and cluster metrics deduplicate transactions by (blockchain, transactionHash) so shared transfers appearing across multiple analyzed wallets are counted only once.',
  baselineRules: BASELINE_RULES,
  disclaimer:
    'Heatmap intensity, activity patterns, and graph clusters reflect deterministic aggregations and statistical indicators over stored blockchain records. They are investigative prioritization aids — not proof of fraud, common ownership, or wrongdoing. Time-of-day alone does not imply suspiciousness.',
});

const heatmapCache = new Map();

function clearRiskHeatmapCache() {
  heatmapCache.clear();
}

function getCache(key) {
  if (env.NODE_ENV === 'test') return null;
  const entry = heatmapCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    heatmapCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCache(key, data) {
  if (env.NODE_ENV === 'test') return;
  if (heatmapCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = heatmapCache.keys().next().value;
    if (oldest) heatmapCache.delete(oldest);
  }
  heatmapCache.set(key, { cachedAt: Date.now(), data });
}

function roundNum(val, decimals = 6) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(decimals));
}

function median(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function mean(values) {
  if (!values || values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function shortenAddress(address = '', start = 6, end = 4) {
  if (!address || typeof address !== 'string') return '';
  if (address.length <= start + end + 3) return address;
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

function higherSeverity(a, b) {
  if (!a) return b || null;
  if (!b) return a || null;
  return (SEVERITY_RANK[b] || 0) > (SEVERITY_RANK[a] || 0) ? b : a;
}

function getExplorerUrl(chain, txHash) {
  const meta = CHAIN_META[chain];
  if (!meta || !txHash || !/^0x[a-f0-9]{64}$/i.test(txHash)) return null;
  return `${meta.explorerBaseUrl}/tx/${txHash}`;
}

function getNativeSymbol(chain) {
  return CHAIN_META[String(chain || 'ethereum').toLowerCase()]?.symbol || 'ETH';
}

function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function formatDateInTz(date, timeZone = 'UTC') {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(d);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const hourRaw = Number.parseInt(map.hour, 10);
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const dayKey = `${map.year}-${map.month}-${map.day}`;
  const weekdayIdx = DAY_NAMES.indexOf(map.weekday);
  return {
    dayKey,
    year: Number.parseInt(map.year, 10),
    month: Number.parseInt(map.month, 10),
    day: Number.parseInt(map.day, 10),
    hour,
    weekday: weekdayIdx >= 0 ? weekdayIdx : d.getUTCDay(),
    weekdayLabel: DAY_NAMES[weekdayIdx >= 0 ? weekdayIdx : d.getUTCDay()],
  };
}

function getPeriodKey(date, interval = 'day', timeZone = 'UTC') {
  const info = formatDateInTz(date, timeZone);
  if (interval === 'hour') {
    return `${info.dayKey}T${String(info.hour).padStart(2, '0')}`;
  }
  if (interval === 'month') {
    return `${info.year}-${String(info.month).padStart(2, '0')}`;
  }
  if (interval === 'week') {
    // ISO week start (Monday) based on the timezone-local calendar date
    const localMid = Date.UTC(info.year, info.month - 1, info.day);
    const dow = new Date(localMid).getUTCDay();
    const diffToMon = (dow + 6) % 7;
    const monday = new Date(localMid - diffToMon * DAY_MS);
    return monday.toISOString().slice(0, 10);
  }
  return info.dayKey;
}

function formatPeriodLabel(periodKey, interval = 'day') {
  if (!periodKey) return 'Unknown';
  if (interval === 'hour') {
    const [datePart, hourPart] = periodKey.split('T');
    return `${datePart} ${hourPart || '00'}:00`;
  }
  if (interval === 'month') {
    const [y, m] = periodKey.split('-').map(Number);
    if (!y || !m) return periodKey;
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (interval === 'week') {
    return `Wk ${periodKey}`;
  }
  const d = new Date(`${periodKey}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return periodKey;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function getIntensityLevel(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return 'unavailable';
  }
  if (score >= 75) return 'high';
  if (score >= 50) return 'elevated';
  if (score >= 25) return 'moderate';
  return 'low';
}

function getIntensityLabel(level) {
  switch (level) {
    case 'high':
      return 'High Activity Intensity';
    case 'elevated':
      return 'Elevated Risk Indicators';
    case 'moderate':
      return 'Moderate Intensity';
    case 'low':
      return 'Low Intensity';
    default:
      return 'Unavailable / No Data';
  }
}

/**
 * Compute transparent composite Visualization Intensity Index (0–100).
 * Missing components (e.g. null riskScore or null volumeRatio) are excluded and
 * weights are re-normalized across available components.
 */
function computeIntensityIndex({
  txCount = 0,
  maxTxCount = 1,
  avgRiskScore = null,
  anomalyCount = 0,
  maxAnomalyCount = 0,
  volumeRatio = null,
}) {
  if (txCount <= 0 && anomalyCount <= 0) {
    return { index: 0, level: 'low', label: 'No Activity', components: {}, usedWeights: {} };
  }

  let weightedSum = 0;
  let activeWeight = 0;
  const components = {};
  const usedWeights = {};

  // Frequency component
  const freqScore = maxTxCount > 0 ? Math.min(100, (txCount / maxTxCount) * 100) : 0;
  weightedSum += freqScore * INTENSITY_WEIGHTS.txFrequency;
  activeWeight += INTENSITY_WEIGHTS.txFrequency;
  components.txFrequency = roundNum(freqScore, 1);
  usedWeights.txFrequency = INTENSITY_WEIGHTS.txFrequency;

  // Risk score component (ONLY when actual numeric risk score exists)
  if (typeof avgRiskScore === 'number' && Number.isFinite(avgRiskScore)) {
    const rScore = Math.max(0, Math.min(100, avgRiskScore));
    weightedSum += rScore * INTENSITY_WEIGHTS.riskScore;
    activeWeight += INTENSITY_WEIGHTS.riskScore;
    components.riskScore = roundNum(rScore, 1);
    usedWeights.riskScore = INTENSITY_WEIGHTS.riskScore;
  } else {
    components.riskScore = null;
  }

  // Anomaly count component (only when anomaly detection has events)
  if (maxAnomalyCount > 0 || anomalyCount > 0) {
    const denom = Math.max(1, maxAnomalyCount);
    const aScore = Math.min(100, (anomalyCount / denom) * 100);
    weightedSum += aScore * INTENSITY_WEIGHTS.anomalyCount;
    activeWeight += INTENSITY_WEIGHTS.anomalyCount;
    components.anomalyCount = roundNum(aScore, 1);
    usedWeights.anomalyCount = INTENSITY_WEIGHTS.anomalyCount;
  } else {
    components.anomalyCount = 0;
    weightedSum += 0 * INTENSITY_WEIGHTS.anomalyCount;
    activeWeight += INTENSITY_WEIGHTS.anomalyCount;
    usedWeights.anomalyCount = INTENSITY_WEIGHTS.anomalyCount;
  }

  // Volume baseline ratio component (only when baseline exists)
  if (typeof volumeRatio === 'number' && Number.isFinite(volumeRatio)) {
    const vScore = Math.min(100, Math.max(0, ((volumeRatio - 1) / 3) * 100));
    weightedSum += vScore * INTENSITY_WEIGHTS.volumeBaseline;
    activeWeight += INTENSITY_WEIGHTS.volumeBaseline;
    components.volumeBaseline = roundNum(vScore, 1);
    usedWeights.volumeBaseline = INTENSITY_WEIGHTS.volumeBaseline;
  } else {
    components.volumeBaseline = null;
  }

  const index = activeWeight > 0 ? roundNum(weightedSum / activeWeight, 1) : 0;
  const level = getIntensityLevel(index);
  return {
    index,
    level,
    label: getIntensityLabel(level),
    components,
    usedWeights,
  };
}

function parseDateInput(raw, name, isEnd = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const trimmed = String(raw).trim();
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    throw new AppError(`Invalid ${name} format. Expected ISO-8601 date or YYYY-MM-DD.`, 400);
  }
  if (isEnd && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(ms + DAY_MS - 1);
  }
  return new Date(ms);
}

function parseAndValidateFilters(query = {}) {
  const blockchainRaw = query.blockchain || query.chain || 'all';
  const blockchain = String(blockchainRaw).trim().toLowerCase();
  if (blockchain !== 'all' && !SUPPORTED_CHAINS.includes(blockchain)) {
    throw new AppError(
      `Unsupported blockchain "${blockchainRaw}". Supported: all, ${SUPPORTED_CHAINS.join(', ')}.`,
      400
    );
  }

  const rangeRaw = String(query.datePreset || query.range || 'all').trim().toLowerCase();
  const validRanges = ['all', '24h', '7d', '30d', '90d', 'custom'];
  const datePreset = validRanges.includes(rangeRaw) ? rangeRaw : 'all';

  let startDate = parseDateInput(query.startDate, 'startDate', false);
  let endDate = parseDateInput(query.endDate, 'endDate', true);

  if (datePreset !== 'all' && datePreset !== 'custom' && !startDate && !endDate) {
    const now = new Date();
    endDate = now;
    if (datePreset === '24h') startDate = new Date(now.getTime() - DAY_MS);
    else if (datePreset === '7d') startDate = new Date(now.getTime() - 7 * DAY_MS);
    else if (datePreset === '30d') startDate = new Date(now.getTime() - 30 * DAY_MS);
    else if (datePreset === '90d') startDate = new Date(now.getTime() - 90 * DAY_MS);
  }

  if (startDate && endDate && startDate.getTime() > endDate.getTime()) {
    throw new AppError('startDate cannot be after endDate.', 400);
  }

  const directionRaw = String(query.direction || 'all').trim().toLowerCase();
  if (!['all', 'incoming', 'outgoing'].includes(directionRaw)) {
    throw new AppError('direction must be one of: all, incoming, outgoing.', 400);
  }

  const riskCategoryRaw = String(query.riskCategory || 'all').trim();
  const validRiskCats = ['all', 'low', 'medium', 'high', 'critical', 'unavailable', 'unknown'];
  if (!validRiskCats.includes(riskCategoryRaw.toLowerCase())) {
    throw new AppError(
      'riskCategory must be one of: all, Low, Medium, High, Critical, Unavailable.',
      400
    );
  }
  const riskCategory =
    riskCategoryRaw.toLowerCase() === 'all'
      ? 'all'
      : riskCategoryRaw.toLowerCase() === 'unknown' || riskCategoryRaw.toLowerCase() === 'unavailable'
        ? 'Unavailable'
        : riskCategoryRaw.charAt(0).toUpperCase() + riskCategoryRaw.slice(1).toLowerCase();

  const intervalRaw = String(query.interval || 'day').trim().toLowerCase();
  if (!['hour', 'day', 'week', 'month'].includes(intervalRaw)) {
    throw new AppError('interval must be one of: hour, day, week, month.', 400);
  }

  const assetRaw = String(query.asset || 'ALL').trim().toUpperCase();
  const asset = assetRaw || 'ALL';

  let minAmount = null;
  if (query.minAmount !== undefined && query.minAmount !== null && String(query.minAmount).trim() !== '') {
    minAmount = Number(query.minAmount);
    if (!Number.isFinite(minAmount) || minAmount < 0) {
      throw new AppError('minAmount must be a non-negative number.', 400);
    }
  }

  let maxAmount = null;
  if (query.maxAmount !== undefined && query.maxAmount !== null && String(query.maxAmount).trim() !== '') {
    maxAmount = Number(query.maxAmount);
    if (!Number.isFinite(maxAmount) || maxAmount < 0) {
      throw new AppError('maxAmount must be a non-negative number.', 400);
    }
  }

  if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) {
    throw new AppError('minAmount cannot be greater than maxAmount.', 400);
  }

  const walletAddress = String(query.walletAddress || '').trim().toLowerCase();
  const walletsParam = String(query.wallets || '')
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  const walletFilterList = Array.from(
    new Set([...(walletAddress ? [walletAddress] : []), ...walletsParam])
  );

  const clusterId = String(query.clusterId || '').trim();
  const clusterIds = Array.from(
    new Set(
      String(query.clusterIds || '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
    )
  );

  const activityType = String(query.activityType || 'all').trim().toLowerCase();
  const unusualOnly =
    query.unusualOnly === true ||
    String(query.unusualOnly || '').toLowerCase() === 'true' ||
    activityType === 'unusual';

  const timezoneRaw = String(query.timezone || 'UTC').trim();
  const timezone = isValidTimezone(timezoneRaw) ? timezoneRaw : 'UTC';
  if (query.timezone && !isValidTimezone(timezoneRaw)) {
    throw new AppError(`Invalid timezone "${timezoneRaw}". Use a valid IANA timezone (e.g. UTC, Asia/Kolkata).`, 400);
  }

  const metricRaw = String(query.metric || 'avgRiskScore').trim();
  const validMetrics = ['avgRiskScore', 'maxRiskScore', 'highRiskCount', 'anomalyCount', 'txCount'];
  const metric = validMetrics.includes(metricRaw) ? metricRaw : 'avgRiskScore';

  const sortByRaw = String(query.sortBy || 'riskScore').trim();
  const validSort = ['riskScore', 'activity', 'anomalies', 'recent'];
  const sortBy = validSort.includes(sortByRaw) ? sortByRaw : 'riskScore';

  const sortOrder = String(query.sortOrder || 'desc').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
  const search = String(query.search || '').trim().toLowerCase();

  const page = Math.max(DEFAULT_PAGE, Number.parseInt(query.page, 10) || DEFAULT_PAGE);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(query.limit, 10) || DEFAULT_LIMIT));

  return {
    blockchain,
    datePreset,
    startDate,
    endDate,
    direction: directionRaw,
    riskCategory,
    interval: intervalRaw,
    asset,
    minAmount,
    maxAmount,
    walletAddress,
    walletFilterList,
    clusterId,
    clusterIds,
    activityType,
    unusualOnly,
    timezone,
    metric,
    sortBy,
    sortOrder,
    search,
    page,
    limit,
  };
}

function buildCacheKey(scope, userId, filters, extra = {}) {
  return JSON.stringify({
    scope,
    userId: userId.toString(),
    blockchain: filters.blockchain,
    startDate: filters.startDate ? filters.startDate.toISOString() : null,
    endDate: filters.endDate ? filters.endDate.toISOString() : null,
    direction: filters.direction,
    riskCategory: filters.riskCategory,
    interval: filters.interval,
    asset: filters.asset,
    minAmount: filters.minAmount,
    maxAmount: filters.maxAmount,
    wallets: filters.walletFilterList,
    clusterId: filters.clusterId,
    clusterIds: filters.clusterIds,
    activityType: filters.activityType,
    unusualOnly: filters.unusualOnly,
    timezone: filters.timezone,
    metric: filters.metric,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
    search: filters.search,
    page: filters.page,
    limit: filters.limit,
    ...extra,
  });
}

function walletMatchesRiskFilter(riskCategory, riskFilter) {
  if (!riskFilter || riskFilter === 'all') return true;
  if (riskFilter === 'Unavailable') return !riskCategory || riskCategory === 'Unknown' || riskCategory === 'Unavailable';
  return normalizeRiskCategory(riskCategory) === riskFilter;
}

/**
 * Load scoped WalletAnalysis docs and deduplicated Transaction records using MongoDB aggregation.
 * Also enriches cluster/ML context from existing modules without duplicating analysis engines.
 */
async function loadHeatmapDataset(userId, filters) {
  const analysisMatch = { userId };
  if (filters.blockchain !== 'all') {
    analysisMatch.blockchain = filters.blockchain;
  }

  // Fetch all user analyses (capped reasonably) so we can track risk scores, indicators, and analysisIds
  const allAnalyses = await WalletAnalysis.find(analysisMatch)
    .sort({ createdAt: -1 })
    .limit(500)
    .select(
      'walletAddress blockchain riskScore riskLevel riskCategory confidence analysisSource totalTransactions incomingTransactions outgoingTransactions incomingValue outgoingValue suspiciousIndicators modelVersion mlStatus createdAt'
    )
    .lean();

  // Group analyses by walletAddress + blockchain (keeping latest assessment for wallet metadata)
  const analysisById = new Map();
  const latestAnalysisByWallet = new Map();
  const allBlockchainsSet = new Set();

  for (const a of allAnalyses) {
    const addr = String(a.walletAddress || '').toLowerCase();
    const chain = String(a.blockchain || 'ethereum').toLowerCase();
    allBlockchainsSet.add(chain);
    analysisById.set(a._id.toString(), a);
    const wKey = `${chain}__${addr}`;
    if (!latestAnalysisByWallet.has(wKey)) {
      latestAnalysisByWallet.set(wKey, a);
    }
  }

  // Determine analyses matching wallet/search/riskCategory filters
  const walletFilterSet = new Set(filters.walletFilterList);
  const matchingAnalyses = allAnalyses.filter((a) => {
    const addr = String(a.walletAddress || '').toLowerCase();
    if (walletFilterSet.size > 0 && !walletFilterSet.has(addr)) return false;
    if (filters.search && !addr.includes(filters.search)) return false;
    if (!walletMatchesRiskFilter(a.riskCategory, filters.riskCategory)) return false;
    return true;
  });

  const targetAnalysisIds = allAnalyses.map((a) => a._id);
  const matchedAnalysisIds = new Set(matchingAnalyses.map((a) => a._id.toString()));

  // Build Transaction aggregation pipeline for server-side filtering & deduplication
  const txRecords = [];
  const availableAssetsSet = new Set();
  let rawTxCount = 0;
  let duplicateTxCount = 0;
  let truncated = false;

  if (targetAnalysisIds.length > 0) {
    const txMatch = { analysisId: { $in: targetAnalysisIds } };
    if (filters.startDate || filters.endDate) {
      txMatch.timestamp = {};
      if (filters.startDate) txMatch.timestamp.$gte = filters.startDate;
      if (filters.endDate) txMatch.timestamp.$lte = filters.endDate;
    }
    if (filters.direction !== 'all') {
      txMatch.direction = filters.direction;
    }
    if (filters.minAmount !== null || filters.maxAmount !== null) {
      txMatch.value = {};
      if (filters.minAmount !== null) txMatch.value.$gte = filters.minAmount;
      if (filters.maxAmount !== null) txMatch.value.$lte = filters.maxAmount;
    }

    const rawAgg = await Transaction.aggregate([
      { $match: txMatch },
      { $sort: { timestamp: -1 } },
      { $limit: MAX_AGG_TX_SCAN + 1 },
      {
        $project: {
          analysisId: 1,
          transactionHash: 1,
          fromAddress: 1,
          toAddress: 1,
          value: 1,
          timestamp: 1,
          blockNumber: 1,
          direction: 1,
          status: 1,
          counterpartyLabel: 1,
          flaggedCounterparty: 1,
        },
      },
    ]);

    if (rawAgg.length > MAX_AGG_TX_SCAN) {
      truncated = true;
      rawAgg.length = MAX_AGG_TX_SCAN;
    }

    rawTxCount = rawAgg.length;

    // Deduplicate across analyses by (blockchain, transactionHash) while retaining per-wallet links
    const dedupMap = new Map();
    for (const tx of rawAgg) {
      const parent = analysisById.get(tx.analysisId.toString());
      if (!parent) continue;
      const chain = String(parent.blockchain || 'ethereum').toLowerCase();
      const assetSymbol = getNativeSymbol(chain);
      availableAssetsSet.add(assetSymbol);

      if (filters.asset !== 'ALL' && assetSymbol !== filters.asset) {
        continue;
      }

      const parentAddr = String(parent.walletAddress || '').toLowerCase();
      const fromAddr = String(tx.fromAddress || '').toLowerCase();
      const toAddr = String(tx.toAddress || '').toLowerCase();

      // Wallet filter: match if either the parent analyzed wallet or from/to matches
      if (walletFilterSet.size > 0) {
        const hit =
          walletFilterSet.has(parentAddr) ||
          walletFilterSet.has(fromAddr) ||
          walletFilterSet.has(toAddr);
        if (!hit) continue;
      }

      if (filters.search) {
        const hashLower = String(tx.transactionHash || '').toLowerCase();
        if (
          !parentAddr.includes(filters.search) &&
          !fromAddr.includes(filters.search) &&
          !toAddr.includes(filters.search) &&
          !hashLower.includes(filters.search)
        ) {
          continue;
        }
      }

      // Risk category filter when scoped to analyzed wallets
      if (filters.riskCategory !== 'all' && !matchedAnalysisIds.has(tx.analysisId.toString())) {
        continue;
      }

      const hashLower = String(tx.transactionHash || '').toLowerCase();
      const dedupeKey = `${chain}__${hashLower}`;
      const existing = dedupMap.get(dedupeKey);

      if (existing) {
        duplicateTxCount += 1;
        if (!existing.relatedWallets.includes(parentAddr)) {
          existing.relatedWallets.push(parentAddr);
        }
        if (!existing.analysisIds.includes(tx.analysisId.toString())) {
          existing.analysisIds.push(tx.analysisId.toString());
        }
        if (tx.flaggedCounterparty) existing.flaggedCounterparty = true;
        if (
          typeof parent.riskScore === 'number' &&
          (existing.walletRiskScore === null || parent.riskScore > existing.walletRiskScore)
        ) {
          existing.walletRiskScore = parent.riskScore;
          existing.walletRiskCategory = parent.riskCategory;
        }
        existing.walletViews.push({
          walletAddress: parentAddr,
          direction: tx.direction,
          analysisId: tx.analysisId.toString(),
          riskScore: typeof parent.riskScore === 'number' ? parent.riskScore : null,
          riskCategory: parent.riskCategory || 'Unavailable',
        });
      } else {
        const entry = {
          id: tx._id.toString(),
          transactionHash: hashLower,
          blockchain: chain,
          assetSymbol,
          assetType: 'native',
          fromAddress: fromAddr,
          toAddress: toAddr,
          value: Number(tx.value || 0),
          timestamp: tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp),
          timestampIso: (tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp)).toISOString(),
          blockNumber: tx.blockNumber || 0,
          direction: tx.direction,
          status: tx.status || 'confirmed',
          counterpartyLabel: tx.counterpartyLabel || null,
          flaggedCounterparty: Boolean(tx.flaggedCounterparty),
          primaryWallet: parentAddr,
          primaryAnalysisId: tx.analysisId.toString(),
          walletRiskScore: typeof parent.riskScore === 'number' ? parent.riskScore : null,
          walletRiskCategory: parent.riskCategory || 'Unavailable',
          relatedWallets: [parentAddr],
          analysisIds: [tx.analysisId.toString()],
          explorerUrl: getExplorerUrl(chain, hashLower),
          walletViews: [
            {
              walletAddress: parentAddr,
              direction: tx.direction,
              analysisId: tx.analysisId.toString(),
              riskScore: typeof parent.riskScore === 'number' ? parent.riskScore : null,
              riskCategory: parent.riskCategory || 'Unavailable',
            },
          ],
        };
        dedupMap.set(dedupeKey, entry);
      }
    }

    for (const item of dedupMap.values()) {
      txRecords.push(item);
    }
    txRecords.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  // Also gather available chains/assets across user's stored WalletRelationshipAnalysis records
  const relMatch = { userId };
  if (filters.blockchain !== 'all') relMatch.blockchain = filters.blockchain;
  const relDocsCount = await WalletRelationshipAnalysis.countDocuments(relMatch);

  // Extract token assets observed in relationship edges (without mixing them into native volumes)
  if (relDocsCount > 0) {
    const relAssets = await WalletRelationshipAnalysis.find(relMatch)
      .sort({ generatedAt: -1 })
      .limit(20)
      .select('blockchain relationshipEdges.assetSymbol relationshipEdges.assetVolumes')
      .lean();
    for (const rd of relAssets) {
      availableAssetsSet.add(getNativeSymbol(rd.blockchain));
      for (const edge of rd.relationshipEdges || []) {
        if (edge?.assetSymbol) availableAssetsSet.add(String(edge.assetSymbol).toUpperCase());
        if (edge?.assetVolumes && typeof edge.assetVolumes === 'object') {
          for (const sym of Object.keys(edge.assetVolumes)) {
            if (sym) availableAssetsSet.add(String(sym).toUpperCase());
          }
        }
      }
    }
  }

  const xaiDocs = await XAIExplanation.find({
    userId,
    ...(filters.blockchain !== 'all' ? { blockchain: filters.blockchain } : {}),
  })
    .sort({ generatedAt: -1 })
    .limit(200)
    .select(
      'walletAnalysisId walletAddress blockchain riskScore riskCategory modelName modelVersion mlModelAvailable isRuleBasedFallback topRiskFactors explanationMethod analysisTimestamp generatedAt'
    )
    .lean();

  // Discover real clusters using existing networkVisualizationService
  const clusterChains =
    filters.blockchain === 'all'
      ? Array.from(allBlockchainsSet.size > 0 ? allBlockchainsSet : new Set(['ethereum']))
      : [filters.blockchain];

  const clustersById = new Map();
  const walletToClusterIds = new Map();
  const allClusters = [];

  for (const chain of clusterChains) {
    const graphIndex = await buildUserGraphIndex(userId, chain);
    const nodes = Array.from(graphIndex.nodeMap.values()).map((n) => ({
      ...n,
      dataSources: Array.from(n.dataSources || []),
    }));
    const edges = Array.from(graphIndex.edgeMap.values()).map((e) => ({
      ...e,
      sources: Array.from(e.sources || []),
    }));
    if (nodes.length < 2 || edges.length === 0) continue;

    const result = detectGraphClusters(nodes, edges, 'label-propagation');
    for (const c of result.clusters || []) {
      const scopedId = clusterChains.length > 1 ? `${chain}:${c.id}` : c.id;
      const enriched = {
        ...c,
        id: scopedId,
        rawClusterId: c.id,
        blockchain: chain,
        nodeIds: c.nodeIds || [],
        sharedCounterpartyCount: (c.nodeIds || []).filter((nid) =>
          graphIndex.sharedCounterpartySet.has(nid)
        ).length,
        _graphIndex: graphIndex,
      };
      allClusters.push(enriched);
      clustersById.set(scopedId, enriched);
      clustersById.set(c.id, enriched);
      for (const nid of enriched.nodeIds) {
        const list = walletToClusterIds.get(nid) || [];
        if (!list.includes(scopedId)) list.push(scopedId);
        walletToClusterIds.set(nid, list);
      }
    }
  }

  // Optional cluster filter applied to transactions
  let filteredTxRecords = txRecords;
  if (filters.clusterId || filters.clusterIds.length > 0) {
    const targetClusterIds = new Set([
      ...(filters.clusterId ? [filters.clusterId] : []),
      ...filters.clusterIds,
    ]);
    const memberSet = new Set();
    for (const cid of targetClusterIds) {
      const c = clustersById.get(cid);
      if (c) {
        for (const nid of c.nodeIds) memberSet.add(nid.toLowerCase());
      }
    }
    filteredTxRecords = txRecords.filter(
      (tx) =>
        memberSet.has(tx.fromAddress) ||
        memberSet.has(tx.toAddress) ||
        tx.relatedWallets.some((w) => memberSet.has(w))
    );
  }

  const allBlockchains = Array.from(allBlockchainsSet).sort();
  if (allBlockchains.length === 0) {
    allBlockchains.push('ethereum');
  }

  return {
    allAnalyses,
    matchingAnalyses,
    analysisById,
    latestAnalysisByWallet,
    txRecords: filteredTxRecords,
    allDedupTxRecords: txRecords,
    rawTxCount,
    duplicateTxCount,
    truncated,
    availableAssets: Array.from(availableAssetsSet).sort(),
    availableBlockchains: allBlockchains,
    xaiDocs,
    clusters: allClusters,
    clustersById,
    walletToClusterIds,
    relDocsCount,
  };
}

/**
 * Derive real anomaly events across the dataset by reusing buildBehavioralTimeline,
 * persisted WalletAnalysis suspicious indicators, direction shifts, volume baseline spikes,
 * and genuine ML-based XAI explanations.
 */
function buildAnomalyEvents(dataset, filters) {
  const events = [];
  const txToAnomalies = new Map();
  const seenEventKeys = new Set();

  const pushEvent = (evt) => {
    const key = `${evt.category}__${evt.periodKey || 'na'}__${evt.walletAddress || 'all'}__${evt.title}`;
    if (seenEventKeys.has(key)) return;
    seenEventKeys.add(key);
    events.push(evt);
    for (const h of evt.txHashes || []) {
      const lower = String(h).toLowerCase();
      if (!lower) continue;
      const list = txToAnomalies.get(lower) || [];
      list.push({
        id: evt.id,
        category: evt.category,
        categoryLabel: evt.categoryLabel,
        severity: evt.severity,
        detectionMethod: evt.detectionMethod,
        title: evt.title,
      });
      txToAnomalies.set(lower, list);
    }
  };

  // Group transactions by (blockchain, primaryWallet) for behavioral baseline detection
  const txsByWallet = new Map();
  for (const tx of dataset.txRecords) {
    if (tx.status === 'failed') continue;
    for (const view of tx.walletViews) {
      const wKey = `${tx.blockchain}__${view.walletAddress}`;
      const list = txsByWallet.get(wKey) || [];
      list.push({
        transactionHash: tx.transactionHash,
        timestamp: tx.timestampIso,
        timestampMs: tx.timestamp.getTime(),
        fromAddress: tx.fromAddress,
        toAddress: tx.toAddress,
        value: tx.value,
        direction: view.direction,
        blockNumber: tx.blockNumber,
        status: tx.status,
        counterpartyLabel: tx.counterpartyLabel || undefined,
        flaggedCounterparty: tx.flaggedCounterparty,
        assetSymbol: tx.assetSymbol,
        blockchain: tx.blockchain,
      });
      txsByWallet.set(wKey, list);
    }
  }

  // 1. Reuse existing buildBehavioralTimeline per analyzed wallet
  for (const [wKey, walletTxs] of txsByWallet.entries()) {
    const [chain, walletAddress] = wKey.split('__');
    if (walletTxs.length < 2) continue;

    // Deduplicate per wallet by txHash
    const uniqMap = new Map();
    for (const t of walletTxs) {
      if (!uniqMap.has(t.transactionHash)) uniqMap.set(t.transactionHash, t);
    }
    const dedupWalletTxs = Array.from(uniqMap.values()).sort((a, b) => a.timestampMs - b.timestampMs);

    try {
      const startIso = new Date(dedupWalletTxs[0].timestampMs).toISOString().slice(0, 10);
      const endIso = new Date(dedupWalletTxs[dedupWalletTxs.length - 1].timestampMs)
        .toISOString()
        .slice(0, 10);

      const behavioral = buildBehavioralTimeline({
        transactions: dedupWalletTxs,
        chain,
        range: 'custom',
        startDate: startIso,
        endDate: endIso,
        txFilter: 'all',
      });

      const categoryMap = {
        activity_pattern_change: 'flagged_counterparty',
        large_transaction: 'large_transaction',
        rapid_transfer: 'rapid_transfer',
        repeated_interval: 'repeated_counterparty',
        volume_spike: 'outgoing_volume_spike',
        frequency_shift: 'frequency_shift',
      };

      for (const be of behavioral.events || []) {
        const mappedCat = categoryMap[be.type] || null;
        if (!mappedCat) continue;
        const tsDate = be.timestamp ? new Date(be.timestamp) : new Date(dedupWalletTxs[0].timestampMs);
        const periodKey = getPeriodKey(tsDate, filters.interval, filters.timezone);
        const txHashes = Array.from(
          new Set((be.relatedTransactions || []).map((rt) => String(rt.hash || '').toLowerCase()).filter(Boolean))
        );

        const isFlagged = mappedCat === 'flagged_counterparty';
        pushEvent({
          id: `bh-${walletAddress.slice(2, 8)}-${be.id}`,
          category: mappedCat,
          categoryLabel:
            ANOMALY_CATEGORIES.find((c) => c.id === mappedCat)?.label || be.typeLabel || mappedCat,
          detectionMethod: isFlagged ? 'persisted_risk_label' : 'rule_based',
          severity: be.severity || 'medium',
          title: be.title || be.typeLabel,
          description: be.reason || '',
          timestamp: tsDate.toISOString(),
          periodKey,
          periodLabel: formatPeriodLabel(periodKey, filters.interval),
          blockchain: chain,
          walletAddress,
          txHashes,
          affectedTxCount: txHashes.length || be.relatedTxCount || 0,
          comparisonBaseline: be.comparisonMetric || null,
          evidenceReference: `WalletAnalysis:${dataset.latestAnalysisByWallet.get(wKey)?._id?.toString() || 'tx-history'}`,
        });
      }
    } catch {
      // Skip if behavioral timeline fails on sparse edge-case data
    }

    // 2. Sudden incoming & outgoing volume spikes relative to wallet's own bucket baseline
    for (const dir of ['incoming', 'outgoing']) {
      const dirTxs = dedupWalletTxs.filter((t) => t.direction === dir && t.value > 0);
      if (dirTxs.length < BASELINE_RULES.minPositiveTransfers) continue;

      const bucketSums = new Map();
      const bucketHashes = new Map();
      for (const t of dirTxs) {
        const pk = getPeriodKey(new Date(t.timestampMs), filters.interval, filters.timezone);
        bucketSums.set(pk, (bucketSums.get(pk) || 0) + t.value);
        const hList = bucketHashes.get(pk) || [];
        hList.push(t.transactionHash);
        bucketHashes.set(pk, hList);
      }

      const activeVals = Array.from(bucketSums.values());
      if (activeVals.length < BASELINE_RULES.minActiveBuckets) continue;
      const med = median(activeVals);
      const avg = mean(activeVals);
      const threshold = Math.max(
        med * BASELINE_RULES.volumeSpikeMultiplierMedian,
        avg * BASELINE_RULES.volumeSpikeMultiplierMean
      );
      if (threshold <= 0) continue;

      const catId = dir === 'incoming' ? 'incoming_volume_spike' : 'outgoing_volume_spike';
      for (const [pk, totalVol] of bucketSums.entries()) {
        if (totalVol >= threshold) {
          const ratio = med > 0 ? roundNum(totalVol / med, 2) : null;
          const hashes = bucketHashes.get(pk) || [];
          const assetSym = getNativeSymbol(chain);
          pushEvent({
            id: `volspike-${dir}-${walletAddress.slice(2, 8)}-${pk}`,
            category: catId,
            categoryLabel:
              dir === 'incoming'
                ? 'Sudden Incoming Volume Increase'
                : 'Sudden Outgoing Volume Increase',
            detectionMethod: 'rule_based',
            severity: ratio !== null && ratio >= 4 ? 'high' : 'medium',
            title: `${dir === 'incoming' ? 'Incoming' : 'Outgoing'} ${assetSym} volume ${ratio ? `${ratio}×` : 'above'} baseline`,
            description: `Observed ${roundNum(totalVol, 4)} ${assetSym} vs median ${roundNum(med, 4)} ${assetSym} / mean ${roundNum(avg, 4)} ${assetSym} across ${activeVals.length} active periods.`,
            timestamp: `${pk.slice(0, 10)}T00:00:00.000Z`,
            periodKey: pk,
            periodLabel: formatPeriodLabel(pk, filters.interval),
            blockchain: chain,
            walletAddress,
            txHashes: hashes.slice(0, 20),
            affectedTxCount: hashes.length,
            comparisonBaseline: `Threshold ${roundNum(threshold, 4)} ${assetSym}`,
            evidenceReference: `Rule:volume_spike_${dir} (${hashes.length} tx)`,
          });
        }
      }
    }

    // 3. Incoming / Outgoing pattern shift (>= 40 pp)
    if (dedupWalletTxs.length >= BASELINE_RULES.directionShiftMinTxs) {
      const mid = Math.floor(dedupWalletTxs.length / 2);
      const firstHalf = dedupWalletTxs.slice(0, mid);
      const secondHalf = dedupWalletTxs.slice(mid);
      const firstInPct = Math.round(
        (firstHalf.filter((t) => t.direction === 'incoming').length / firstHalf.length) * 100
      );
      const secondInPct = Math.round(
        (secondHalf.filter((t) => t.direction === 'incoming').length / secondHalf.length) * 100
      );
      const shiftPp = secondInPct - firstInPct;
      if (Math.abs(shiftPp) >= BASELINE_RULES.directionShiftPercentagePoints) {
        const pivot = secondHalf[0];
        const pk = getPeriodKey(new Date(pivot.timestampMs), filters.interval, filters.timezone);
        pushEvent({
          id: `dirshift-${walletAddress.slice(2, 8)}-${pk}`,
          category: 'direction_pattern_shift',
          categoryLabel: 'Incoming / Outgoing Pattern Shift',
          detectionMethod: 'rule_based',
          severity: Math.abs(shiftPp) >= 60 ? 'high' : 'medium',
          title: `Incoming share shifted ${firstInPct}% → ${secondInPct}%`,
          description: `Flow direction shifted by ${shiftPp > 0 ? '+' : ''}${shiftPp} percentage points between earlier (${firstHalf.length} txs) and later (${secondHalf.length} txs) halves.`,
          timestamp: pivot.timestamp,
          periodKey: pk,
          periodLabel: formatPeriodLabel(pk, filters.interval),
          blockchain: chain,
          walletAddress,
          txHashes: secondHalf.slice(0, 10).map((t) => t.transactionHash),
          affectedTxCount: secondHalf.length,
          comparisonBaseline: `${firstInPct}% → ${secondInPct}% incoming`,
          evidenceReference: `Rule:direction_pattern_shift`,
        });
      }
    }

    // 4. Repeated counterparty interactions (>= 3 txs)
    const cpMap = new Map();
    for (const t of dedupWalletTxs) {
      const cp = t.direction === 'incoming' ? t.fromAddress : t.toAddress;
      if (!cp) continue;
      const list = cpMap.get(cp) || [];
      list.push(t);
      cpMap.set(cp, list);
    }
    for (const [cpAddr, cpTxs] of cpMap.entries()) {
      if (cpTxs.length < BASELINE_RULES.repeatedCounterpartyMinTxs) continue;
      const latest = cpTxs[cpTxs.length - 1];
      const pk = getPeriodKey(new Date(latest.timestampMs), filters.interval, filters.timezone);
      const hasFlagged = cpTxs.some((t) => t.flaggedCounterparty);
      pushEvent({
        id: `repcp-${walletAddress.slice(2, 8)}-${cpAddr.slice(2, 8)}-${pk}`,
        category: 'repeated_counterparty',
        categoryLabel: 'Repeated Counterparty Interactions',
        detectionMethod: hasFlagged ? 'persisted_risk_label' : 'rule_based',
        severity: hasFlagged ? 'critical' : cpTxs.length >= 6 ? 'high' : 'medium',
        title: `${cpTxs.length} interactions with ${shortenAddress(cpAddr)}`,
        description: `Repeated counterparty interactions observed (threshold >= ${BASELINE_RULES.repeatedCounterpartyMinTxs} transactions).`,
        timestamp: latest.timestamp,
        periodKey: pk,
        periodLabel: formatPeriodLabel(pk, filters.interval),
        blockchain: chain,
        walletAddress,
        txHashes: cpTxs.slice(0, 15).map((t) => t.transactionHash),
        affectedTxCount: cpTxs.length,
        comparisonBaseline: `${cpTxs.length} txs (threshold >= 3)`,
        evidenceReference: `Counterparty:${cpAddr}`,
      });
    }
  }

  // 5. Genuine flagged counterparty transactions not already captured
  for (const tx of dataset.txRecords) {
    if (!tx.flaggedCounterparty) continue;
    const pk = getPeriodKey(tx.timestamp, filters.interval, filters.timezone);
    pushEvent({
      id: `flagged-${tx.transactionHash.slice(0, 12)}`,
      category: 'flagged_counterparty',
      categoryLabel: 'Flagged Counterparty Reference',
      detectionMethod: 'persisted_risk_label',
      severity: 'high',
      title: `Flagged counterparty interaction (${shortenAddress(tx.toAddress)})`,
      description: tx.counterpartyLabel
        ? `Counterparty labeled: ${tx.counterpartyLabel}.`
        : 'Transaction matches a persisted flagged counterparty record.',
      timestamp: tx.timestampIso,
      periodKey: pk,
      periodLabel: formatPeriodLabel(pk, filters.interval),
      blockchain: tx.blockchain,
      walletAddress: tx.primaryWallet,
      txHashes: [tx.transactionHash],
      affectedTxCount: 1,
      comparisonBaseline: 'Persisted flagged counterparty label',
      evidenceReference: `Transaction:${tx.transactionHash}`,
    });
  }

  // 6. Genuine ML-based risk indicators from XAIExplanation (NEVER rule-based fallback!)
  for (const xai of dataset.xaiDocs || []) {
    if (!xai.mlModelAvailable || xai.isRuleBasedFallback) continue;
    const addr = String(xai.walletAddress || '').toLowerCase();
    if (filters.walletFilterList.length > 0 && !filters.walletFilterList.includes(addr)) continue;
    const ts = xai.analysisTimestamp || xai.generatedAt;
    if (!ts) continue;
    const tsDate = new Date(ts);
    if (filters.startDate && tsDate < filters.startDate) continue;
    if (filters.endDate && tsDate > filters.endDate) continue;
    const pk = getPeriodKey(tsDate, filters.interval, filters.timezone);
    const topFactors = (xai.topRiskFactors || []).slice(0, 3).map((f) => f.featureLabel || f.feature || 'feature');

    pushEvent({
      id: `ml-xai-${xai._id.toString()}`,
      category: 'ml_risk_indicator',
      categoryLabel: 'ML-Identified Risk Indicator',
      detectionMethod: 'ml_based',
      severity:
        xai.riskScore >= 80 ? 'critical' : xai.riskScore >= 60 ? 'high' : xai.riskScore >= 30 ? 'medium' : 'low',
      title: `ML model assessment: ${xai.riskScore}/100 (${xai.modelName || xai.modelVersion})`,
      description:
        topFactors.length > 0
          ? `Top model risk contributors: ${topFactors.join(', ')}.`
          : 'Produced by trained ML model pipeline.',
      timestamp: tsDate.toISOString(),
      periodKey: pk,
      periodLabel: formatPeriodLabel(pk, filters.interval),
      blockchain: xai.blockchain,
      walletAddress: addr,
      txHashes: [],
      affectedTxCount: 0,
      comparisonBaseline: `Model ${xai.modelVersion} (${xai.explanationMethod})`,
      evidenceReference: `XAIExplanation:${xai._id.toString()}`,
    });
  }

  // Filter by activityType if a specific anomaly category is requested
  const filteredEvents =
    filters.activityType &&
    filters.activityType !== 'all' &&
    filters.activityType !== 'unusual'
      ? events.filter((e) => e.category === filters.activityType)
      : events;

  filteredEvents.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  return {
    events: filteredEvents,
    allEvents: events,
    txToAnomalies,
  };
}

/**
 * 1. GET /api/risk-heatmap/overview
 */
async function getOverview(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('overview', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  // Distinct wallets matching filters (latest risk score per wallet)
  const scopedWallets = new Map();
  for (const a of dataset.matchingAnalyses) {
    const key = `${a.blockchain}__${String(a.walletAddress).toLowerCase()}`;
    if (!scopedWallets.has(key)) scopedWallets.set(key, a);
  }

  let highRiskWallets = 0;
  let criticalRiskWallets = 0;
  let highestObservedRiskScore = null;
  let scoredWalletsCount = 0;
  let mlModelAssessments = 0;

  for (const a of scopedWallets.values()) {
    if (typeof a.riskScore === 'number' && Number.isFinite(a.riskScore)) {
      scoredWalletsCount += 1;
      if (highestObservedRiskScore === null || a.riskScore > highestObservedRiskScore) {
        highestObservedRiskScore = roundNum(a.riskScore, 1);
      }
    }
    const cat = normalizeRiskCategory(a.riskCategory, a.riskScore);
    if (cat === 'High') highRiskWallets += 1;
    if (cat === 'Critical') {
      highRiskWallets += 1;
      criticalRiskWallets += 1;
    }
    if (a.mlStatus === 'trained_model') mlModelAssessments += 1;
  }

  // Distinct date coverage
  const timestamps = dataset.txRecords.map((t) => t.timestamp.getTime());
  const earliestTx = timestamps.length > 0 ? new Date(Math.min(...timestamps)).toISOString() : null;
  const latestTx = timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : null;

  // Asset volume totals kept strictly separated
  const volumeByAsset = {};
  for (const tx of dataset.txRecords) {
    if (tx.status === 'failed') continue;
    const sym = tx.assetSymbol;
    if (!volumeByAsset[sym]) volumeByAsset[sym] = { incoming: 0, outgoing: 0, total: 0, txCount: 0 };
    volumeByAsset[sym].total = roundNum(volumeByAsset[sym].total + tx.value, 6);
    if (tx.direction === 'incoming') {
      volumeByAsset[sym].incoming = roundNum(volumeByAsset[sym].incoming + tx.value, 6);
    } else {
      volumeByAsset[sym].outgoing = roundNum(volumeByAsset[sym].outgoing + tx.value, 6);
    }
    volumeByAsset[sym].txCount += 1;
  }

  const response = {
    success: true,
    stats: {
      totalWalletsAnalyzed: scopedWallets.size,
      totalTransactionsAnalyzed: dataset.txRecords.length,
      highRiskWallets,
      criticalRiskWallets,
      unusualActivityEvents: anomalyData.allEvents.length,
      activeRelationshipClusters: dataset.clusters.length,
      highestObservedRiskScore,
      scoredWalletsCount,
      unscoredWalletsCount: Math.max(0, scopedWallets.size - scoredWalletsCount),
      mlModelAssessments,
    },
    volumeByAsset,
    availableBlockchains: dataset.availableBlockchains,
    availableAssets: dataset.availableAssets,
    clustersSummary: dataset.clusters.map((c) => ({
      id: c.id,
      label: c.label,
      blockchain: c.blockchain,
      walletCount: c.nodeIds.length,
    })),
    walletsSummary: Array.from(scopedWallets.values()).map((a) => ({
      walletAddress: a.walletAddress,
      blockchain: a.blockchain,
      riskScore: typeof a.riskScore === 'number' ? a.riskScore : null,
      riskCategory: normalizeRiskCategory(a.riskCategory, a.riskScore),
    })),
    appliedFilters: serializeFilters(filters),
    dataCoverage: {
      hasData: scopedWallets.size > 0 || dataset.txRecords.length > 0 || dataset.clusters.length > 0,
      hasTransactions: dataset.txRecords.length > 0,
      rawTransactionRecordsScanned: dataset.rawTxCount,
      duplicateTransactionsRemoved: dataset.duplicateTxCount,
      truncated: dataset.truncated,
      earliestTransactionAt: earliestTx,
      latestTransactionAt: latestTx,
      timezone: filters.timezone,
      relationshipAnalysesCount: dataset.relDocsCount,
      warnings: buildCoverageWarnings(dataset, filters),
    },
    methodology: METHODOLOGY_DOC,
  };

  setCache(cacheKey, response);
  return response;
}

function buildCoverageWarnings(dataset, filters) {
  const warnings = [];
  if (dataset.truncated) {
    warnings.push(
      `Aggregation capped at ${MAX_AGG_TX_SCAN.toLocaleString()} most recent matching transaction records for performance. Narrow the date range for exhaustive coverage.`
    );
  }
  if (dataset.duplicateTxCount > 0) {
    warnings.push(
      `${dataset.duplicateTxCount} duplicate cross-analysis transaction record(s) were deduplicated so transactions shared across multiple analyzed wallets are counted only once.`
    );
  }
  if (dataset.matchingAnalyses.some((a) => a.mlStatus !== 'trained_model')) {
    warnings.push(
      'Some wallet assessments use the rule-based behavioral baseline (trained ML model unavailable). ML-based vs rule-based findings are tagged separately.'
    );
  }
  if (filters.timezone !== 'UTC') {
    warnings.push(`Timestamps are bucketed using timezone "${filters.timezone}". Block timestamps on-chain are natively UTC.`);
  }
  return warnings;
}

function serializeFilters(filters) {
  return {
    blockchain: filters.blockchain,
    datePreset: filters.datePreset,
    startDate: filters.startDate ? filters.startDate.toISOString() : null,
    endDate: filters.endDate ? filters.endDate.toISOString() : null,
    direction: filters.direction,
    riskCategory: filters.riskCategory,
    interval: filters.interval,
    asset: filters.asset,
    minAmount: filters.minAmount,
    maxAmount: filters.maxAmount,
    walletAddress: filters.walletAddress || null,
    wallets: filters.walletFilterList,
    clusterId: filters.clusterId || null,
    clusterIds: filters.clusterIds,
    activityType: filters.activityType,
    unusualOnly: filters.unusualOnly,
    timezone: filters.timezone,
    metric: filters.metric,
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
    search: filters.search || '',
  };
}

/**
 * 2. GET /api/risk-heatmap/time
 */
async function getTimeHeatmap(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('time', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  // Map anomaly counts per periodKey
  const anomalyCountByPeriod = new Map();
  const anomalySeverityByPeriod = new Map();
  const anomalyHashesByPeriod = new Map();
  for (const evt of anomalyData.events) {
    if (!evt.periodKey) continue;
    anomalyCountByPeriod.set(evt.periodKey, (anomalyCountByPeriod.get(evt.periodKey) || 0) + 1);
    anomalySeverityByPeriod.set(
      evt.periodKey,
      higherSeverity(anomalySeverityByPeriod.get(evt.periodKey), evt.severity)
    );
    const hSet = anomalyHashesByPeriod.get(evt.periodKey) || new Set();
    for (const h of evt.txHashes || []) hSet.add(h.toLowerCase());
    anomalyHashesByPeriod.set(evt.periodKey, hSet);
  }

  // Group transactions into period buckets AND 7x24 hour-of-day x day-of-week grid
  const periodMap = new Map();
  const hourDayMap = new Map(); // `${weekday}__${hour}`

  const ensurePeriod = (pk) => {
    if (!periodMap.has(pk)) {
      periodMap.set(pk, {
        periodKey: pk,
        label: formatPeriodLabel(pk, filters.interval),
        txCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        volumeByAsset: {},
        riskScores: [],
        wallets: new Set(),
        anomalyCount: anomalyCountByPeriod.get(pk) || 0,
        maxAnomalySeverity: anomalySeverityByPeriod.get(pk) || null,
        failedCount: 0,
      });
    }
    return periodMap.get(pk);
  };

  for (const tx of dataset.txRecords) {
    if (filters.unusualOnly) {
      const hasAnom = anomalyData.txToAnomalies.has(tx.transactionHash) || tx.flaggedCounterparty;
      if (!hasAnom) continue;
    }

    const pk = getPeriodKey(tx.timestamp, filters.interval, filters.timezone);
    const pBucket = ensurePeriod(pk);
    pBucket.txCount += 1;
    if (tx.direction === 'incoming') pBucket.incomingCount += 1;
    else pBucket.outgoingCount += 1;
    if (tx.status === 'failed') pBucket.failedCount += 1;
    else {
      pBucket.volumeByAsset[tx.assetSymbol] = roundNum(
        (pBucket.volumeByAsset[tx.assetSymbol] || 0) + tx.value,
        6
      );
    }
    if (typeof tx.walletRiskScore === 'number') pBucket.riskScores.push(tx.walletRiskScore);
    for (const w of tx.relatedWallets) pBucket.wallets.add(w);

    // Hour-of-day × Day-of-week matrix
    const tzInfo = formatDateInTz(tx.timestamp, filters.timezone);
    const hdKey = `${tzInfo.weekday}__${tzInfo.hour}`;
    if (!hourDayMap.has(hdKey)) {
      hourDayMap.set(hdKey, {
        weekday: tzInfo.weekday,
        weekdayLabel: tzInfo.weekdayLabel,
        hour: tzInfo.hour,
        txCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        volumeByAsset: {},
        riskScores: [],
        anomalyCount: 0,
        wallets: new Set(),
      });
    }
    const hd = hourDayMap.get(hdKey);
    hd.txCount += 1;
    if (tx.direction === 'incoming') hd.incomingCount += 1;
    else hd.outgoingCount += 1;
    if (tx.status !== 'failed') {
      hd.volumeByAsset[tx.assetSymbol] = roundNum((hd.volumeByAsset[tx.assetSymbol] || 0) + tx.value, 6);
    }
    if (typeof tx.walletRiskScore === 'number') hd.riskScores.push(tx.walletRiskScore);
    if (anomalyData.txToAnomalies.has(tx.transactionHash) || tx.flaggedCounterparty) {
      hd.anomalyCount += 1;
    }
    for (const w of tx.relatedWallets) hd.wallets.add(w);
  }

  // Ensure anomaly-only periods still appear if not unusualOnly-excluded
  for (const [pk, count] of anomalyCountByPeriod.entries()) {
    if (!periodMap.has(pk) && count > 0 && dataset.txRecords.length > 0) {
      // Only include if within date filter
      ensurePeriod(pk);
    }
  }

  const periodEntries = Array.from(periodMap.values()).sort((a, b) =>
    a.periodKey.localeCompare(b.periodKey)
  );
  const maxTxCount = Math.max(1, ...periodEntries.map((p) => p.txCount));
  const maxAnomalyCount = Math.max(0, ...periodEntries.map((p) => p.anomalyCount));

  // Compute baseline median volume per primary asset for ratio component
  const primaryAsset =
    filters.asset !== 'ALL'
      ? filters.asset
      : dataset.availableAssets[0] || getNativeSymbol(filters.blockchain);
  const primaryAssetVolumes = periodEntries
    .map((p) => p.volumeByAsset[primaryAsset] || 0)
    .filter((v) => v > 0);
  const hasVolumeBaseline =
    primaryAssetVolumes.length >= BASELINE_RULES.minActiveBuckets;
  const medianAssetVol = hasVolumeBaseline ? median(primaryAssetVolumes) : 0;

  const periods = periodEntries.map((p) => {
    const avgRiskScore = p.riskScores.length > 0 ? roundNum(mean(p.riskScores), 1) : null;
    const maxRiskScore = p.riskScores.length > 0 ? roundNum(Math.max(...p.riskScores), 1) : null;
    const volForBaseline = p.volumeByAsset[primaryAsset] || 0;
    const volumeRatio =
      hasVolumeBaseline && medianAssetVol > 0 && volForBaseline > 0
        ? roundNum(volForBaseline / medianAssetVol, 2)
        : null;

    const intensity = computeIntensityIndex({
      txCount: p.txCount,
      maxTxCount,
      avgRiskScore,
      anomalyCount: p.anomalyCount,
      maxAnomalyCount,
      volumeRatio,
    });

    return {
      periodKey: p.periodKey,
      label: p.label,
      interval: filters.interval,
      txCount: p.txCount,
      incomingCount: p.incomingCount,
      outgoingCount: p.outgoingCount,
      failedCount: p.failedCount,
      volumeByAsset: p.volumeByAsset,
      avgRiskScore,
      maxRiskScore,
      uniqueWalletCount: p.wallets.size,
      anomalyCount: p.anomalyCount,
      maxAnomalySeverity: p.maxAnomalySeverity,
      volumeRatio,
      intensityIndex: intensity.index,
      intensityLevel: intensity.level,
      intensityLabel: intensity.label,
      intensityComponents: intensity.components,
      hasData: p.txCount > 0 || p.anomalyCount > 0,
      dataCoverage: {
        scoredTxRatio: p.txCount > 0 ? roundNum(p.riskScores.length / p.txCount, 2) : null,
        riskScoreAvailable: avgRiskScore !== null,
      },
    };
  });

  // Full 7x24 Hour-of-Day x Day-of-Week matrix
  const hdMaxTx = Math.max(1, ...Array.from(hourDayMap.values()).map((h) => h.txCount));
  const hdMaxAnom = Math.max(0, ...Array.from(hourDayMap.values()).map((h) => h.anomalyCount));
  const hourDayMatrix = [];
  for (let w = 0; w < 7; w += 1) {
    for (let h = 0; h < 24; h += 1) {
      const existing = hourDayMap.get(`${w}__${h}`);
      if (!existing) {
        hourDayMatrix.push({
          weekday: w,
          weekdayLabel: DAY_NAMES[w],
          hour: h,
          hourLabel: `${String(h).padStart(2, '0')}:00`,
          txCount: 0,
          incomingCount: 0,
          outgoingCount: 0,
          volumeByAsset: {},
          avgRiskScore: null,
          maxRiskScore: null,
          uniqueWalletCount: 0,
          anomalyCount: 0,
          intensityIndex: 0,
          intensityLevel: 'low',
          hasData: false,
        });
      } else {
        const avgRisk = existing.riskScores.length > 0 ? roundNum(mean(existing.riskScores), 1) : null;
        const maxRisk = existing.riskScores.length > 0 ? roundNum(Math.max(...existing.riskScores), 1) : null;
        const intensity = computeIntensityIndex({
          txCount: existing.txCount,
          maxTxCount: hdMaxTx,
          avgRiskScore: avgRisk,
          anomalyCount: existing.anomalyCount,
          maxAnomalyCount: hdMaxAnom,
        });
        hourDayMatrix.push({
          weekday: w,
          weekdayLabel: existing.weekdayLabel,
          hour: h,
          hourLabel: `${String(h).padStart(2, '0')}:00`,
          txCount: existing.txCount,
          incomingCount: existing.incomingCount,
          outgoingCount: existing.outgoingCount,
          volumeByAsset: existing.volumeByAsset,
          avgRiskScore: avgRisk,
          maxRiskScore: maxRisk,
          uniqueWalletCount: existing.wallets.size,
          anomalyCount: existing.anomalyCount,
          intensityIndex: intensity.index,
          intensityLevel: intensity.level,
          hasData: true,
        });
      }
    }
  }

  const response = {
    success: true,
    interval: filters.interval,
    timezone: filters.timezone,
    periods,
    hourDayMatrix,
    primaryAssetForBaseline: primaryAsset,
    availableAssets: dataset.availableAssets,
    appliedFilters: serializeFilters(filters),
    methodologyNote:
      'Time-of-day distribution reflects descriptive activity cadence only. Suspiciousness is never inferred from the hour or day of week alone.',
    dataCoverage: {
      hasData: periods.length > 0,
      totalPeriods: periods.length,
      totalTransactions: periods.reduce((s, p) => s + p.txCount, 0),
      duplicateTransactionsRemoved: dataset.duplicateTxCount,
      warnings: buildCoverageWarnings(dataset, filters),
    },
    methodology: METHODOLOGY_DOC,
  };

  setCache(cacheKey, response);
  return response;
}

/**
 * 3. GET /api/risk-heatmap/volume
 * Keeps every asset/token strictly separated. Never combines ETH, POL, BNB, or ERC-20 units.
 */
async function getVolumeHeatmap(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('volume', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);

  // Aggregate strictly per (asset, periodKey)
  const assetBuckets = new Map(); // asset -> Map<periodKey, stats>
  const allPeriodKeys = new Set();

  for (const tx of dataset.txRecords) {
    if (tx.status === 'failed') continue;
    const sym = tx.assetSymbol;
    const pk = getPeriodKey(tx.timestamp, filters.interval, filters.timezone);
    allPeriodKeys.add(pk);

    if (!assetBuckets.has(sym)) assetBuckets.set(sym, new Map());
    const pMap = assetBuckets.get(sym);
    if (!pMap.has(pk)) {
      pMap.set(pk, {
        periodKey: pk,
        label: formatPeriodLabel(pk, filters.interval),
        incomingVolume: 0,
        outgoingVolume: 0,
        totalVolume: 0,
        incomingCount: 0,
        outgoingCount: 0,
        txCount: 0,
        maxTxValue: 0,
        values: [],
      });
    }
    const b = pMap.get(pk);
    b.txCount += 1;
    b.totalVolume = roundNum(b.totalVolume + tx.value, 6);
    if (tx.direction === 'incoming') {
      b.incomingCount += 1;
      b.incomingVolume = roundNum(b.incomingVolume + tx.value, 6);
    } else {
      b.outgoingCount += 1;
      b.outgoingVolume = roundNum(b.outgoingVolume + tx.value, 6);
    }
    if (tx.value > b.maxTxValue) b.maxTxValue = roundNum(tx.value, 6);
    if (tx.value > 0) b.values.push(tx.value);
  }

  const sortedPeriods = Array.from(allPeriodKeys).sort();
  const assets = [];

  for (const [assetSymbol, pMap] of assetBuckets.entries()) {
    const bucketVals = Array.from(pMap.values()).map((b) => b.totalVolume).filter((v) => v > 0);
    const allPositiveTxVals = Array.from(pMap.values()).flatMap((b) => b.values);

    const hasBaseline =
      bucketVals.length >= BASELINE_RULES.minActiveBuckets &&
      allPositiveTxVals.length >= BASELINE_RULES.minPositiveTransfers;

    const bucketMedian = hasBaseline ? roundNum(median(bucketVals), 6) : null;
    const bucketMean = hasBaseline ? roundNum(mean(bucketVals), 6) : null;
    const spikeThreshold = hasBaseline
      ? roundNum(
          Math.max(
            bucketMedian * BASELINE_RULES.volumeSpikeMultiplierMedian,
            bucketMean * BASELINE_RULES.volumeSpikeMultiplierMean
          ),
          6
        )
      : null;

    const txMedian = allPositiveTxVals.length >= BASELINE_RULES.minPositiveTransfers ? median(allPositiveTxVals) : null;
    const txMean = allPositiveTxVals.length >= BASELINE_RULES.minPositiveTransfers ? mean(allPositiveTxVals) : null;
    const largeTxThreshold =
      txMedian !== null && txMean !== null
        ? roundNum(
            Math.max(
              txMedian * BASELINE_RULES.largeTxMultiplierMedian,
              txMean * BASELINE_RULES.largeTxMultiplierMean
            ),
            6
          )
        : null;

    const maxPeriodVolume = Math.max(0.000001, ...Array.from(pMap.values()).map((b) => b.totalVolume));

    let prevVol = null;
    let spikeCount = 0;
    let largeTxPeriodCount = 0;

    const periods = sortedPeriods.map((pk) => {
      const b = pMap.get(pk);
      if (!b) {
        prevVol = 0;
        return {
          periodKey: pk,
          label: formatPeriodLabel(pk, filters.interval),
          incomingVolume: 0,
          outgoingVolume: 0,
          totalVolume: 0,
          incomingCount: 0,
          outgoingCount: 0,
          txCount: 0,
          maxTxValue: 0,
          volumeChangePct: null,
          baselineRatio: null,
          isVolumeSpike: false,
          hasLargeTransaction: false,
          intensityScore: 0,
          intensityLevel: 'low',
          hasData: false,
        };
      }

      const changePct =
        prevVol !== null && prevVol > 0 ? roundNum(((b.totalVolume - prevVol) / prevVol) * 100, 1) : null;
      const baselineRatio =
        hasBaseline && bucketMedian > 0 ? roundNum(b.totalVolume / bucketMedian, 2) : null;
      const isVolumeSpike = Boolean(spikeThreshold !== null && b.totalVolume >= spikeThreshold);
      const hasLargeTransaction = Boolean(
        largeTxThreshold !== null && b.maxTxValue >= largeTxThreshold
      );
      if (isVolumeSpike) spikeCount += 1;
      if (hasLargeTransaction) largeTxPeriodCount += 1;

      const intensityScore = roundNum(Math.min(100, (b.totalVolume / maxPeriodVolume) * 100), 1);
      prevVol = b.totalVolume;

      return {
        periodKey: pk,
        label: b.label,
        incomingVolume: b.incomingVolume,
        outgoingVolume: b.outgoingVolume,
        totalVolume: b.totalVolume,
        incomingCount: b.incomingCount,
        outgoingCount: b.outgoingCount,
        txCount: b.txCount,
        maxTxValue: b.maxTxValue,
        volumeChangePct: changePct,
        baselineRatio,
        isVolumeSpike,
        hasLargeTransaction,
        intensityScore,
        intensityLevel: getIntensityLevel(intensityScore),
        hasData: true,
      };
    });

    assets.push({
      assetSymbol,
      totalIncomingVolume: roundNum(periods.reduce((s, p) => s + p.incomingVolume, 0), 6),
      totalOutgoingVolume: roundNum(periods.reduce((s, p) => s + p.outgoingVolume, 0), 6),
      totalVolume: roundNum(periods.reduce((s, p) => s + p.totalVolume, 0), 6),
      totalTxCount: periods.reduce((s, p) => s + p.txCount, 0),
      baseline: {
        available: hasBaseline,
        activeBucketCount: bucketVals.length,
        positiveTxCount: allPositiveTxVals.length,
        bucketMedian,
        bucketMean,
        spikeThreshold,
        largeTxThreshold,
        rule: `Spike flagged when bucket volume >= max(${BASELINE_RULES.volumeSpikeMultiplierMedian}× median, ${BASELINE_RULES.volumeSpikeMultiplierMean}× mean) with >= ${BASELINE_RULES.minActiveBuckets} active buckets and >= ${BASELINE_RULES.minPositiveTransfers} positive transfers.`,
      },
      spikeCount,
      largeTxPeriodCount,
      periods,
    });
  }

  assets.sort((a, b) => b.totalTxCount - a.totalTxCount);

  const response = {
    success: true,
    interval: filters.interval,
    timezone: filters.timezone,
    assets,
    availableAssets: dataset.availableAssets,
    appliedFilters: serializeFilters(filters),
    assetSeparationNote:
      'Volumes are strictly separated by native asset/token symbol. Different assets (e.g., ETH, POL, BNB, ERC-20 tokens) are never added together.',
    dataCoverage: {
      hasData: assets.length > 0,
      assetCount: assets.length,
      periodCount: sortedPeriods.length,
      warnings: buildCoverageWarnings(dataset, filters),
    },
    methodology: METHODOLOGY_DOC,
  };

  setCache(cacheKey, response);
  return response;
}

/**
 * 4. GET /api/risk-heatmap/wallets
 * Individual wallet rows × time period columns. Never shares risk scores between cluster peers.
 */
async function getWalletHeatmap(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('wallets', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  // Build period axis across transactions + analyses
  const periodKeySet = new Set();
  const walletMap = new Map();

  // Seed rows strictly from matching WalletAnalysis records (each wallet owns only its own scores)
  for (const a of dataset.matchingAnalyses) {
    const addr = String(a.walletAddress || '').toLowerCase();
    const chain = String(a.blockchain || 'ethereum').toLowerCase();
    const wKey = `${chain}__${addr}`;
    if (!walletMap.has(wKey)) {
      walletMap.set(wKey, {
        walletAddress: addr,
        shortAddress: shortenAddress(addr),
        blockchain: chain,
        latestRiskScore: typeof a.riskScore === 'number' ? roundNum(a.riskScore, 1) : null,
        riskCategory: normalizeRiskCategory(a.riskCategory, a.riskScore),
        mlStatus: a.mlStatus || 'disabled',
        latestAnalysisId: a._id.toString(),
        lastAnalyzedAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
        totalTxCount: 0,
        totalAnomalyCount: 0,
        highRiskAssessmentCount: 0,
        cellsMap: new Map(),
      });
    }
    const row = walletMap.get(wKey);
    const aDate = a.createdAt ? new Date(a.createdAt) : null;
    if (aDate) {
      if (
        (!filters.startDate || aDate >= filters.startDate) &&
        (!filters.endDate || aDate <= filters.endDate)
      ) {
        const pk = getPeriodKey(aDate, filters.interval, filters.timezone);
        periodKeySet.add(pk);
        if (!row.cellsMap.has(pk)) {
          row.cellsMap.set(pk, {
            riskScores: [],
            highRiskCount: 0,
            anomalyCount: 0,
            txCount: 0,
            analysisIds: [],
          });
        }
        const cell = row.cellsMap.get(pk);
        if (typeof a.riskScore === 'number') {
          cell.riskScores.push(a.riskScore);
          const cat = normalizeRiskCategory(a.riskCategory, a.riskScore);
          if (cat === 'High' || cat === 'Critical') {
            cell.highRiskCount += 1;
            row.highRiskAssessmentCount += 1;
          }
        }
        cell.analysisIds.push(a._id.toString());
      }
    }
  }

  // Attach wallet-specific transactions (from each wallet's own perspective)
  for (const tx of dataset.txRecords) {
    const pk = getPeriodKey(tx.timestamp, filters.interval, filters.timezone);
    periodKeySet.add(pk);

    for (const view of tx.walletViews) {
      const wKey = `${tx.blockchain}__${view.walletAddress}`;
      const row = walletMap.get(wKey);
      if (!row) continue;

      row.totalTxCount += 1;
      if (!row.cellsMap.has(pk)) {
        row.cellsMap.set(pk, {
          riskScores: [],
          highRiskCount: 0,
          anomalyCount: 0,
          txCount: 0,
          analysisIds: [],
        });
      }
      const cell = row.cellsMap.get(pk);
      cell.txCount += 1;
      if (typeof view.riskScore === 'number' && cell.riskScores.length === 0) {
        cell.riskScores.push(view.riskScore);
      }
      if (view.analysisId && !cell.analysisIds.includes(view.analysisId)) {
        cell.analysisIds.push(view.analysisId);
      }
    }
  }

  // Attach anomalies strictly to their own walletAddress + periodKey
  for (const evt of anomalyData.events) {
    if (!evt.walletAddress || !evt.periodKey) continue;
    const wKey = `${evt.blockchain}__${evt.walletAddress.toLowerCase()}`;
    const row = walletMap.get(wKey);
    if (!row) continue;
    periodKeySet.add(evt.periodKey);
    row.totalAnomalyCount += 1;
    if (!row.cellsMap.has(evt.periodKey)) {
      row.cellsMap.set(evt.periodKey, {
        riskScores: [],
        highRiskCount: 0,
        anomalyCount: 0,
        txCount: 0,
        analysisIds: [],
      });
    }
    row.cellsMap.get(evt.periodKey).anomalyCount += 1;
  }

  const periodKeys = Array.from(periodKeySet).sort();
  const periods = periodKeys.map((pk) => ({
    periodKey: pk,
    label: formatPeriodLabel(pk, filters.interval),
  }));

  // Build rows array
  let rows = Array.from(walletMap.values()).map((row) => {
    const cells = periodKeys.map((pk) => {
      const c = row.cellsMap.get(pk);
      if (!c) {
        return {
          periodKey: pk,
          avgRiskScore: null,
          maxRiskScore: null,
          highRiskCount: 0,
          anomalyCount: 0,
          txCount: 0,
          value: null,
          hasData: false,
          analysisIds: [],
          intensityLevel: 'unavailable',
        };
      }
      const avgRisk = c.riskScores.length > 0 ? roundNum(mean(c.riskScores), 1) : null;
      const maxRisk = c.riskScores.length > 0 ? roundNum(Math.max(...c.riskScores), 1) : null;
      let metricVal = null;
      if (filters.metric === 'avgRiskScore') metricVal = avgRisk;
      else if (filters.metric === 'maxRiskScore') metricVal = maxRisk;
      else if (filters.metric === 'highRiskCount') metricVal = c.highRiskCount;
      else if (filters.metric === 'anomalyCount') metricVal = c.anomalyCount;
      else if (filters.metric === 'txCount') metricVal = c.txCount;

      let intensityLevel = 'unavailable';
      if (metricVal !== null) {
        if (filters.metric === 'avgRiskScore' || filters.metric === 'maxRiskScore') {
          intensityLevel =
            metricVal >= 80 ? 'high' : metricVal >= 60 ? 'elevated' : metricVal >= 30 ? 'moderate' : 'low';
        } else if (metricVal === 0) {
          intensityLevel = 'low';
        } else if (metricVal >= 5) {
          intensityLevel = 'high';
        } else if (metricVal >= 3) {
          intensityLevel = 'elevated';
        } else {
          intensityLevel = 'moderate';
        }
      }

      return {
        periodKey: pk,
        avgRiskScore: avgRisk,
        maxRiskScore: maxRisk,
        highRiskCount: c.highRiskCount,
        anomalyCount: c.anomalyCount,
        txCount: c.txCount,
        value: metricVal,
        hasData: c.txCount > 0 || c.riskScores.length > 0 || c.anomalyCount > 0,
        analysisIds: c.analysisIds,
        intensityLevel,
      };
    });

    return {
      walletAddress: row.walletAddress,
      shortAddress: row.shortAddress,
      blockchain: row.blockchain,
      latestRiskScore: row.latestRiskScore,
      riskCategory: row.riskCategory,
      mlStatus: row.mlStatus,
      latestAnalysisId: row.latestAnalysisId,
      lastAnalyzedAt: row.lastAnalyzedAt,
      totalTxCount: row.totalTxCount,
      totalAnomalyCount: row.totalAnomalyCount,
      highRiskAssessmentCount: row.highRiskAssessmentCount,
      clusterIds: dataset.walletToClusterIds.get(row.walletAddress) || [],
      cells,
    };
  });

  // Sort rows
  const dir = filters.sortOrder === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    if (filters.sortBy === 'activity') return (a.totalTxCount - b.totalTxCount) * dir;
    if (filters.sortBy === 'anomalies') return (a.totalAnomalyCount - b.totalAnomalyCount) * dir;
    if (filters.sortBy === 'recent') {
      const tA = a.lastAnalyzedAt ? Date.parse(a.lastAnalyzedAt) : 0;
      const tB = b.lastAnalyzedAt ? Date.parse(b.lastAnalyzedAt) : 0;
      return (tA - tB) * dir;
    }
    const rA = a.latestRiskScore === null ? -1 : a.latestRiskScore;
    const rB = b.latestRiskScore === null ? -1 : b.latestRiskScore;
    return (rA - rB) * dir;
  });

  const totalWallets = rows.length;
  const startIdx = (filters.page - 1) * filters.limit;
  const pagedRows = rows.slice(startIdx, startIdx + filters.limit);

  const response = {
    success: true,
    metric: filters.metric,
    interval: filters.interval,
    timezone: filters.timezone,
    periods,
    wallets: pagedRows,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total: totalWallets,
      totalPages: Math.ceil(totalWallets / filters.limit) || 1,
    },
    appliedFilters: serializeFilters(filters),
    missingDataNote:
      'Cells displaying "N/A" (hatched neutral style) indicate no saved assessment or activity in that period — distinct from a zero risk score (0). Each wallet shows only its own risk assessments; scores are never inherited from cluster peers.',
    dataCoverage: {
      hasData: totalWallets > 0,
      totalWallets,
      totalPeriods: periods.length,
      warnings: buildCoverageWarnings(dataset, filters),
    },
  };

  setCache(cacheKey, response);
  return response;
}

/**
 * 5. GET /api/risk-heatmap/clusters
 * Reuses existing networkVisualizationService clusters with zero double-counting of transactions.
 */
async function getClusterHeatmap(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('clusters', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  // Filter clusters if user selected specific cluster IDs
  const targetClusterIds = new Set([
    ...(filters.clusterId ? [filters.clusterId] : []),
    ...filters.clusterIds,
  ]);
  const selectedClusters =
    targetClusterIds.size > 0
      ? dataset.clusters.filter(
          (c) => targetClusterIds.has(c.id) || targetClusterIds.has(c.rawClusterId)
        )
      : dataset.clusters;

  const clusterRows = [];
  const periodKeysAll = new Set();

  for (const c of selectedClusters) {
    const memberSet = new Set(c.nodeIds.map((id) => id.toLowerCase()));
    const graphIndex = c._graphIndex;

    // Member wallets strictly retaining their own individual risk scores
    const memberWallets = [];
    const scoredRiskValues = [];
    const riskDistribution = { Low: 0, Medium: 0, High: 0, Critical: 0, Unknown: 0 };

    for (const addr of memberSet) {
      const node = graphIndex?.nodeMap.get(addr);
      const analysis = dataset.latestAnalysisByWallet.get(`${c.blockchain}__${addr}`);
      const riskScore =
        typeof analysis?.riskScore === 'number'
          ? roundNum(analysis.riskScore, 1)
          : typeof node?.riskScore === 'number'
            ? roundNum(node.riskScore, 1)
            : null;
      const riskCategory = normalizeRiskCategory(
        analysis?.riskCategory || node?.riskCategory,
        riskScore
      );
      riskDistribution[riskCategory] = (riskDistribution[riskCategory] || 0) + 1;
      if (riskScore !== null) scoredRiskValues.push(riskScore);

      memberWallets.push({
        address: addr,
        shortAddress: shortenAddress(addr),
        blockchain: c.blockchain,
        riskScore,
        riskCategory,
        hasOwnAssessment: riskScore !== null,
        latestAnalysisId: analysis?._id?.toString() || node?.latestAnalysisId || null,
        isSharedCounterparty: Boolean(graphIndex?.sharedCounterpartySet.has(addr)),
      });
    }

    // Deduplicate transactions involving ANY cluster member using dataset.txRecords (already unique by blockchain+hash)
    const clusterTxs = dataset.allDedupTxRecords.filter(
      (tx) =>
        tx.blockchain === c.blockchain &&
        (memberSet.has(tx.fromAddress) || memberSet.has(tx.toAddress))
    );

    const volumeByAsset = {};
    const activityMap = new Map();
    for (const tx of clusterTxs) {
      if (tx.status !== 'failed') {
        volumeByAsset[tx.assetSymbol] = roundNum(
          (volumeByAsset[tx.assetSymbol] || 0) + tx.value,
          6
        );
      }
      const pk = getPeriodKey(tx.timestamp, filters.interval, filters.timezone);
      periodKeysAll.add(pk);
      activityMap.set(pk, (activityMap.get(pk) || 0) + 1);
    }

    // Also include relationship edge count & density
    let internalEdgesCount = 0;
    if (graphIndex?.edgeMap) {
      const seenUndir = new Set();
      for (const e of graphIndex.edgeMap.values()) {
        if (memberSet.has(e.source) && memberSet.has(e.target)) {
          internalEdgesCount += 1;
          const pair = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`;
          seenUndir.add(pair);
        }
      }
      // Fallback: if cluster had no dedup tx records, collect asset volumes from graph edges without double counting
      if (Object.keys(volumeByAsset).length === 0) {
        for (const e of graphIndex.edgeMap.values()) {
          if (memberSet.has(e.source) && memberSet.has(e.target)) {
            for (const [sym, val] of Object.entries(e.volumeByAsset || {})) {
              volumeByAsset[sym] = roundNum((volumeByAsset[sym] || 0) + Number(val || 0), 6);
            }
          }
        }
      }
    }

    const clusterAnomalies = anomalyData.allEvents.filter(
      (evt) =>
        evt.blockchain === c.blockchain &&
        evt.walletAddress &&
        memberSet.has(evt.walletAddress.toLowerCase())
    );

    const avgRiskScore = scoredRiskValues.length > 0 ? roundNum(mean(scoredRiskValues), 1) : null;
    const maxRiskScore = scoredRiskValues.length > 0 ? roundNum(Math.max(...scoredRiskValues), 1) : null;

    const activityByPeriod = Array.from(activityMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([periodKey, txCount]) => ({
        periodKey,
        label: formatPeriodLabel(periodKey, filters.interval),
        txCount,
      }));

    // Documented cluster intensity score computed strictly over observed metrics
    clusterRows.push({
      clusterId: c.id,
      rawClusterId: c.rawClusterId,
      label: c.label,
      blockchain: c.blockchain,
      walletCount: memberSet.size,
      relationshipCount: internalEdgesCount,
      density: c.density ?? 0,
      uniqueTransactionCount: clusterTxs.length,
      volumeByAsset,
      avgRiskScore,
      maxRiskScore,
      scoredWalletCount: scoredRiskValues.length,
      unscoredWalletCount: memberSet.size - scoredRiskValues.length,
      riskDistribution,
      sharedCounterpartyCount: c.sharedCounterpartyCount || 0,
      observedAnomalyCount: clusterAnomalies.length,
      activityByPeriod,
      reasons: c.reasons || [],
      rootWalletForGraph: memberWallets[0]?.address || null,
      memberWallets: memberWallets.sort((a, b) => (b.riskScore ?? -1) - (a.riskScore ?? -1)),
    });
  }

  // Compute normalized cluster intensity index
  const maxClusterTx = Math.max(1, ...clusterRows.map((c) => c.uniqueTransactionCount));
  const maxClusterAnom = Math.max(0, ...clusterRows.map((c) => c.observedAnomalyCount));
  for (const cr of clusterRows) {
    const intensity = computeIntensityIndex({
      txCount: cr.uniqueTransactionCount,
      maxTxCount: maxClusterTx,
      avgRiskScore: cr.avgRiskScore,
      anomalyCount: cr.observedAnomalyCount,
      maxAnomalyCount: maxClusterAnom,
    });
    cr.clusterIntensityIndex = intensity.index;
    cr.intensityLevel = intensity.level;
    cr.intensityLabel = intensity.label;
    cr.intensityComponents = intensity.components;
  }

  clusterRows.sort((a, b) => b.clusterIntensityIndex - a.clusterIntensityIndex);

  const response = {
    success: true,
    clusters: clusterRows,
    availableClusters: dataset.clusters.map((c) => ({
      clusterId: c.id,
      label: c.label,
      blockchain: c.blockchain,
      walletCount: c.nodeIds.length,
    })),
    periods: Array.from(periodKeysAll)
      .sort()
      .map((pk) => ({ periodKey: pk, label: formatPeriodLabel(pk, filters.interval) })),
    calculationNote:
      'Cluster avgRiskScore averages ONLY wallets inside the cluster that have their own stored risk assessment (unscored wallets are excluded, never imputed). uniqueTransactionCount deduplicates transactions by (blockchain, transactionHash) so internal cluster transfers are counted once.',
    disclaimer:
      'A cluster is a structural graph grouping derived from label-propagation community detection — NOT proof of a fraud ring. Shared counterparties do not prove common ownership or coordination.',
    appliedFilters: serializeFilters(filters),
    dataCoverage: {
      hasData: clusterRows.length > 0,
      totalClusters: clusterRows.length,
      warnings: buildCoverageWarnings(dataset, filters),
    },
    methodology: METHODOLOGY_DOC,
  };

  setCache(cacheKey, response);
  return response;
}

/**
 * 6. GET /api/risk-heatmap/anomalies
 * Category × time period matrix clearly separating ML-based, rule-based, persisted labels, and descriptive stats.
 */
async function getAnomalyHeatmap(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const cacheKey = buildCacheKey('anomalies', userId, filters);
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  // Build ordered period columns from events and transactions
  const periodSet = new Set();
  for (const evt of anomalyData.events) {
    if (evt.periodKey) periodSet.add(evt.periodKey);
  }
  if (periodSet.size === 0) {
    for (const tx of dataset.txRecords) {
      periodSet.add(getPeriodKey(tx.timestamp, filters.interval, filters.timezone));
    }
  }
  const periodKeys = Array.from(periodSet).sort();
  const periods = periodKeys.map((pk) => ({
    periodKey: pk,
    label: formatPeriodLabel(pk, filters.interval),
  }));

  const hasMlModels = dataset.xaiDocs.some((x) => x.mlModelAvailable && !x.isRuleBasedFallback);

  const categories = ANOMALY_CATEGORIES.map((catDef) => {
    const catEvents = anomalyData.events.filter((e) => e.category === catDef.id);
    const cellMap = new Map();
    for (const evt of catEvents) {
      const pk = evt.periodKey || periodKeys[periodKeys.length - 1] || 'unknown';
      if (!cellMap.has(pk)) {
        cellMap.set(pk, {
          periodKey: pk,
          eventCount: 0,
          txHashes: new Set(),
          wallets: new Set(),
          maxSeverity: null,
          evidenceReferences: [],
          events: [],
        });
      }
      const c = cellMap.get(pk);
      c.eventCount += 1;
      for (const h of evt.txHashes || []) c.txHashes.add(h);
      if (evt.walletAddress) c.wallets.add(evt.walletAddress);
      c.maxSeverity = higherSeverity(c.maxSeverity, evt.severity);
      if (evt.evidenceReference && !c.evidenceReferences.includes(evt.evidenceReference)) {
        c.evidenceReferences.push(evt.evidenceReference);
      }
      if (c.events.length < 10) {
        c.events.push({
          id: evt.id,
          title: evt.title,
          severity: evt.severity,
          walletAddress: evt.walletAddress,
          comparisonBaseline: evt.comparisonBaseline,
          detectionMethod: evt.detectionMethod,
        });
      }
    }

    const cells = periodKeys.map((pk) => {
      const c = cellMap.get(pk);
      if (!c) {
        return {
          periodKey: pk,
          eventCount: 0,
          affectedTxCount: 0,
          affectedWalletCount: 0,
          maxSeverity: null,
          intensityLevel: 'low',
          evidenceReferences: [],
          events: [],
          hasData: false,
        };
      }
      const level =
        c.maxSeverity === 'critical'
          ? 'high'
          : c.maxSeverity === 'high'
            ? 'elevated'
            : c.maxSeverity === 'medium'
              ? 'moderate'
              : 'low';
      return {
        periodKey: pk,
        eventCount: c.eventCount,
        affectedTxCount: c.txHashes.size,
        affectedWalletCount: c.wallets.size,
        maxSeverity: c.maxSeverity,
        intensityLevel: level,
        evidenceReferences: c.evidenceReferences.slice(0, 10),
        events: c.events,
        hasData: true,
      };
    });

    return {
      id: catDef.id,
      label: catDef.label,
      detectionMethod: catDef.detectionMethod,
      description: catDef.description,
      supported: catDef.id === 'ml_risk_indicator' ? hasMlModels : true,
      unsupportedReason:
        catDef.id === 'ml_risk_indicator' && !hasMlModels
          ? 'No trained ML model XAI explanations found for this workspace yet. Rule-based baseline indicators remain available separately.'
          : null,
      totalEvents: catEvents.length,
      affectedWalletCount: new Set(catEvents.map((e) => e.walletAddress).filter(Boolean)).size,
      maxSeverity: catEvents.reduce((acc, e) => higherSeverity(acc, e.severity), null),
      cells,
    };
  });

  // Summary counts by detection method
  const byMethod = {
    ml_based: anomalyData.events.filter((e) => e.detectionMethod === 'ml_based').length,
    rule_based: anomalyData.events.filter((e) => e.detectionMethod === 'rule_based').length,
    persisted_risk_label: anomalyData.events.filter((e) => e.detectionMethod === 'persisted_risk_label').length,
    descriptive_stat: 0,
  };

  const response = {
    success: true,
    interval: filters.interval,
    timezone: filters.timezone,
    periods,
    categories,
    summaryByMethod: byMethod,
    totalEvents: anomalyData.events.length,
    appliedFilters: serializeFilters(filters),
    methodologyNote:
      'Detection methods are explicitly separated: ML-Based (trained model outputs only), Rule-Based (deterministic statistical thresholds), and Persisted Risk Labels (saved counterparty or analysis flags). Categories without supporting backend events report 0 rather than fabricated findings.',
    dataCoverage: {
      hasData: anomalyData.events.length > 0,
      hasMlModelOutputs: hasMlModels,
      totalPeriods: periods.length,
      warnings: buildCoverageWarnings(dataset, filters),
    },
  };

  setCache(cacheKey, response);
  return response;
}

/**
 * 7. GET /api/risk-heatmap/cell-details
 * Paginated drill-down returning traceable underlying transactions and cross-module navigation metadata.
 */
async function getCellDetails(userId, query = {}) {
  const filters = parseAndValidateFilters(query);
  const dimension = String(query.dimension || 'time').trim().toLowerCase();
  const periodKey = String(query.periodKey || '').trim();
  const weekdayParam = query.weekday !== undefined ? Number.parseInt(query.weekday, 10) : null;
  const hourParam = query.hour !== undefined ? Number.parseInt(query.hour, 10) : null;
  const assetCell = String(query.cellAsset || '').trim().toUpperCase();
  const walletCell = String(query.cellWallet || '').trim().toLowerCase();
  const clusterCell = String(query.cellClusterId || '').trim();
  const categoryCell = String(query.category || '').trim().toLowerCase();

  const dataset = await loadHeatmapDataset(userId, filters);
  const anomalyData = buildAnomalyEvents(dataset, filters);

  let records = dataset.allDedupTxRecords;

  // Apply dimension-specific cell filters
  if (dimension === 'hour_day' && weekdayParam !== null && hourParam !== null) {
    records = records.filter((tx) => {
      const info = formatDateInTz(tx.timestamp, filters.timezone);
      return info.weekday === weekdayParam && info.hour === hourParam;
    });
  } else if (periodKey) {
    records = records.filter(
      (tx) => getPeriodKey(tx.timestamp, filters.interval, filters.timezone) === periodKey
    );
  }

  if (dimension === 'volume' && assetCell && assetCell !== 'ALL') {
    records = records.filter((tx) => tx.assetSymbol === assetCell && tx.status !== 'failed');
  }

  if (walletCell) {
    records = records.filter(
      (tx) =>
        tx.fromAddress === walletCell ||
        tx.toAddress === walletCell ||
        tx.relatedWallets.includes(walletCell)
    );
  }

  if (clusterCell) {
    const cluster = dataset.clustersById.get(clusterCell);
    if (cluster) {
      const mSet = new Set(cluster.nodeIds.map((id) => id.toLowerCase()));
      records = records.filter(
        (tx) => mSet.has(tx.fromAddress) || mSet.has(tx.toAddress)
      );
    } else {
      records = [];
    }
  }

  let matchedAnomalies = anomalyData.allEvents;
  if (periodKey) {
    matchedAnomalies = matchedAnomalies.filter((e) => e.periodKey === periodKey);
  }
  if (walletCell) {
    matchedAnomalies = matchedAnomalies.filter(
      (e) => e.walletAddress && e.walletAddress.toLowerCase() === walletCell
    );
  }
  if (clusterCell) {
    const cluster = dataset.clustersById.get(clusterCell);
    if (cluster) {
      const mSet = new Set(cluster.nodeIds.map((id) => id.toLowerCase()));
      matchedAnomalies = matchedAnomalies.filter(
        (e) => e.walletAddress && mSet.has(e.walletAddress.toLowerCase())
      );
    }
  }
  if (categoryCell && categoryCell !== 'all') {
    matchedAnomalies = matchedAnomalies.filter((e) => e.category === categoryCell);
    const catHashes = new Set();
    for (const evt of matchedAnomalies) {
      for (const h of evt.txHashes || []) catHashes.add(h.toLowerCase());
    }
    if (catHashes.size > 0) {
      records = records.filter((tx) => catHashes.has(tx.transactionHash));
    } else if (categoryCell === 'flagged_counterparty') {
      records = records.filter((tx) => tx.flaggedCounterparty);
    } else if (categoryCell === 'ml_risk_indicator') {
      records = [];
    }
  }

  if (filters.unusualOnly) {
    records = records.filter(
      (tx) => anomalyData.txToAnomalies.has(tx.transactionHash) || tx.flaggedCounterparty
    );
  }

  const total = records.length;
  const startIdx = (filters.page - 1) * filters.limit;
  const pagedTxs = records.slice(startIdx, startIdx + filters.limit);

  // Lookup linked investigation cases for wallets on the current page
  const pageWallets = Array.from(
    new Set(pagedTxs.flatMap((t) => [t.fromAddress, t.toAddress, t.primaryWallet]).filter(Boolean))
  );
  const linkedCasesByWallet = new Map();
  if (pageWallets.length > 0) {
    const cases = await InvestigationCase.find({
      userId,
      isDeleted: { $ne: true },
      'wallets.walletAddress': { $in: pageWallets },
    })
      .select('caseId title status wallets.walletAddress')
      .limit(50)
      .lean();
    for (const c of cases) {
      for (const w of c.wallets || []) {
        const addr = String(w.walletAddress || '').toLowerCase();
        const list = linkedCasesByWallet.get(addr) || [];
        list.push({ caseId: c.caseId, title: c.title, status: c.status });
        linkedCasesByWallet.set(addr, list);
      }
    }
  }

  const transactions = pagedTxs.map((tx) => {
    const clusterRefs = Array.from(
      new Set([
        ...(dataset.walletToClusterIds.get(tx.fromAddress) || []),
        ...(dataset.walletToClusterIds.get(tx.toAddress) || []),
      ])
    );
    const walletRiskAnalysis = dataset.latestAnalysisByWallet.get(
      `${tx.blockchain}__${tx.primaryWallet}`
    );
    const linkedCases =
      linkedCasesByWallet.get(tx.primaryWallet) ||
      linkedCasesByWallet.get(tx.fromAddress) ||
      linkedCasesByWallet.get(tx.toAddress) ||
      [];

    return {
      transactionHash: tx.transactionHash,
      blockchain: tx.blockchain,
      fromAddress: tx.fromAddress,
      toAddress: tx.toAddress,
      value: tx.value,
      assetSymbol: tx.assetSymbol,
      direction: tx.direction,
      timestamp: tx.timestampIso,
      blockNumber: tx.blockNumber,
      status: tx.status,
      counterpartyLabel: tx.counterpartyLabel,
      flaggedCounterparty: tx.flaggedCounterparty,
      primaryWallet: tx.primaryWallet,
      relatedWallets: tx.relatedWallets,
      analysisId: walletRiskAnalysis?._id?.toString() || tx.primaryAnalysisId,
      walletRiskScore:
        typeof walletRiskAnalysis?.riskScore === 'number' ? walletRiskAnalysis.riskScore : tx.walletRiskScore,
      walletRiskCategory: walletRiskAnalysis?.riskCategory
        ? normalizeRiskCategory(walletRiskAnalysis.riskCategory, walletRiskAnalysis.riskScore)
        : normalizeRiskCategory(tx.walletRiskCategory, tx.walletRiskScore),
      anomalies: anomalyData.txToAnomalies.get(tx.transactionHash) || [],
      clusterIds: clusterRefs,
      linkedCases: linkedCases.slice(0, 5),
      explorerUrl: tx.explorerUrl,
      links: {
        walletProfile: `/intelligence-profile?address=${encodeURIComponent(tx.primaryWallet)}&chain=${tx.blockchain}`,
        transactionTimeline: `/transaction-timeline/${encodeURIComponent(tx.primaryWallet)}?chain=${tx.blockchain}`,
        analysisResult: `/results/${encodeURIComponent(walletRiskAnalysis?._id?.toString() || tx.primaryAnalysisId)}`,
        relationshipDetection: `/suspicious-wallets?address=${encodeURIComponent(tx.primaryWallet)}&chain=${tx.blockchain}`,
        networkVisualization: `/network-visualization/${encodeURIComponent(tx.primaryWallet)}?chain=${tx.blockchain}`,
        fundFlow: `/fund-flow?source=${encodeURIComponent(tx.primaryWallet)}&chain=${tx.blockchain}`,
        investigations: `/investigations`,
      },
    };
  });

  // Compute cell volume summary strictly separated by asset
  const cellVolumeByAsset = {};
  for (const tx of records) {
    if (tx.status === 'failed') continue;
    cellVolumeByAsset[tx.assetSymbol] = roundNum(
      (cellVolumeByAsset[tx.assetSymbol] || 0) + tx.value,
      6
    );
  }

  return {
    success: true,
    cell: {
      dimension,
      periodKey: periodKey || null,
      periodLabel: periodKey ? formatPeriodLabel(periodKey, filters.interval) : null,
      weekday: weekdayParam,
      weekdayLabel: weekdayParam !== null && DAY_NAMES[weekdayParam] ? DAY_NAMES[weekdayParam] : null,
      hour: hourParam,
      hourLabel: hourParam !== null ? `${String(hourParam).padStart(2, '0')}:00` : null,
      asset: assetCell || null,
      walletAddress: walletCell || null,
      clusterId: clusterCell || null,
      category: categoryCell || null,
      timezone: filters.timezone,
    },
    summary: {
      totalTransactions: total,
      incomingCount: records.filter((t) => t.direction === 'incoming').length,
      outgoingCount: records.filter((t) => t.direction === 'outgoing').length,
      uniqueWallets: new Set(records.flatMap((t) => t.relatedWallets)).size,
      volumeByAsset: cellVolumeByAsset,
      anomalyCount: matchedAnomalies.length,
    },
    transactions,
    anomalies: matchedAnomalies.slice(0, 30),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit) || 1,
    },
  };
}

/**
 * Neutralize CSV formula injection characters.
 */
function csvCell(val) {
  if (val === null || val === undefined) return '';
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(values) {
  return values.map(csvCell).join(',');
}

/**
 * 8. GET /api/risk-heatmap/export/csv
 */
async function exportCsv(userId, query = {}) {
  const section = String(query.section || 'summary').trim().toLowerCase();
  const lines = [];
  const generatedAt = new Date().toISOString();
  const filters = parseAndValidateFilters(query);

  lines.push(toCsvRow(['Wallet Risk Analyzer — Risk Heatmap Export']));
  lines.push(toCsvRow(['Section', section, 'Generated At (UTC)', generatedAt]));
  lines.push(
    toCsvRow([
      'Blockchain',
      filters.blockchain,
      'Date Range',
      `${filters.startDate?.toISOString() || 'All'} to ${filters.endDate?.toISOString() || 'All'}`,
      'Interval',
      filters.interval,
      'Timezone',
      filters.timezone,
    ])
  );
  lines.push(toCsvRow(['Disclaimer', METHODOLOGY_DOC.disclaimer]));
  lines.push('');

  if (section === 'time' || section === 'summary') {
    const data = await getTimeHeatmap(userId, query);
    lines.push(toCsvRow(['--- TIME-BASED RISK HEATMAP ---']));
    lines.push(
      toCsvRow([
        'Period Key',
        'Label',
        'Tx Count',
        'Incoming',
        'Outgoing',
        'Volume By Asset',
        'Avg Risk Score',
        'Max Risk Score',
        'Anomaly Count',
        'Visualization Intensity Index (0-100)',
        'Intensity Label',
      ])
    );
    for (const p of data.periods) {
      lines.push(
        toCsvRow([
          p.periodKey,
          p.label,
          p.txCount,
          p.incomingCount,
          p.outgoingCount,
          JSON.stringify(p.volumeByAsset),
          p.avgRiskScore === null ? 'Unavailable' : p.avgRiskScore,
          p.maxRiskScore === null ? 'Unavailable' : p.maxRiskScore,
          p.anomalyCount,
          p.intensityIndex,
          p.intensityLabel,
        ])
      );
    }
    lines.push('');
  }

  if (section === 'volume' || section === 'summary') {
    const data = await getVolumeHeatmap(userId, query);
    lines.push(toCsvRow(['--- TRANSACTION VOLUME HEATMAP (SEPARATED BY ASSET) ---']));
    lines.push(
      toCsvRow([
        'Asset',
        'Period',
        'Incoming Volume',
        'Outgoing Volume',
        'Total Volume',
        'Tx Count',
        'Change %',
        'Baseline Ratio',
        'Volume Spike',
        'Large Tx Flag',
      ])
    );
    for (const a of data.assets) {
      for (const p of a.periods) {
        if (!p.hasData) continue;
        lines.push(
          toCsvRow([
            a.assetSymbol,
            p.periodKey,
            p.incomingVolume,
            p.outgoingVolume,
            p.totalVolume,
            p.txCount,
            p.volumeChangePct ?? 'N/A',
            p.baselineRatio ?? 'N/A',
            p.isVolumeSpike ? 'Yes' : 'No',
            p.hasLargeTransaction ? 'Yes' : 'No',
          ])
        );
      }
    }
    lines.push('');
  }

  if (section === 'wallets' || section === 'summary') {
    const data = await getWalletHeatmap(userId, { ...query, limit: 100 });
    lines.push(toCsvRow(['--- WALLET RISK HEATMAP ---']));
    lines.push(
      toCsvRow([
        'Wallet Address',
        'Blockchain',
        'Latest Risk Score',
        'Risk Category',
        'ML Status',
        'Total Txs',
        'Total Anomalies',
        'High-Risk Assessments',
        'Clusters',
      ])
    );
    for (const w of data.wallets) {
      lines.push(
        toCsvRow([
          w.walletAddress,
          w.blockchain,
          w.latestRiskScore === null ? 'Unavailable' : w.latestRiskScore,
          w.riskCategory,
          w.mlStatus,
          w.totalTxCount,
          w.totalAnomalyCount,
          w.highRiskAssessmentCount,
          w.clusterIds.join('; '),
        ])
      );
    }
    lines.push('');
  }

  if (section === 'clusters' || section === 'summary') {
    const data = await getClusterHeatmap(userId, query);
    lines.push(toCsvRow(['--- RELATIONSHIP CLUSTER HEATMAP ---']));
    lines.push(
      toCsvRow([
        'Cluster ID',
        'Label',
        'Blockchain',
        'Wallet Count',
        'Relationships',
        'Density',
        'Unique Txs',
        'Volume By Asset',
        'Avg Risk Score (Scored Wallets Only)',
        'Scored Wallets',
        'Shared Counterparties',
        'Anomaly Count',
        'Cluster Intensity Index',
      ])
    );
    for (const c of data.clusters) {
      lines.push(
        toCsvRow([
          c.clusterId,
          c.label,
          c.blockchain,
          c.walletCount,
          c.relationshipCount,
          c.density,
          c.uniqueTransactionCount,
          JSON.stringify(c.volumeByAsset),
          c.avgRiskScore === null ? 'Unavailable' : c.avgRiskScore,
          c.scoredWalletCount,
          c.sharedCounterpartyCount,
          c.observedAnomalyCount,
          c.clusterIntensityIndex,
        ])
      );
    }
    lines.push('');
  }

  if (section === 'anomalies' || section === 'summary') {
    const data = await getAnomalyHeatmap(userId, query);
    lines.push(toCsvRow(['--- SUSPICIOUS ACTIVITY INTENSITY ---']));
    lines.push(
      toCsvRow([
        'Category',
        'Detection Method',
        'Supported',
        'Total Events',
        'Affected Wallets',
        'Max Severity',
      ])
    );
    for (const cat of data.categories) {
      lines.push(
        toCsvRow([
          cat.label,
          cat.detectionMethod,
          cat.supported ? 'Yes' : 'No',
          cat.totalEvents,
          cat.affectedWalletCount,
          cat.maxSeverity || 'None',
        ])
      );
    }
  }

  const safeSection = section.replace(/[^a-z0-9_-]/g, '');
  const fileName = `risk-heatmap-${safeSection || 'summary'}-${new Date().toISOString().slice(0, 10)}.csv`;
  return {
    fileName,
    csv: lines.join('\n'),
  };
}

function pdfText(val, fallback = 'Unavailable') {
  if (val === null || val === undefined || val === '') return fallback;
  return String(val)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F]/g, ' ');
}

/**
 * 9. POST /api/risk-heatmap/export/pdf
 * Generates a Report Center PDF matching Wallet Risk Analyzer yellow/amber branding,
 * computes SHA-256, persists Report metadata, and optionally registers in Evidence Integrity Verification.
 */
async function exportPdf({ user, query = {}, section = 'summary', registerIntegrity = true, caseId = null }) {
  const filters = parseAndValidateFilters(query);
  const safeSection = ['summary', 'time', 'volume', 'wallets', 'clusters', 'anomalies'].includes(
    String(section || '').toLowerCase()
  )
    ? String(section).toLowerCase()
    : 'summary';

  const [overview, timeData, volumeData, walletData, clusterData, anomalyData] = await Promise.all([
    getOverview(user._id, query),
    safeSection === 'time' || safeSection === 'summary' ? getTimeHeatmap(user._id, query) : null,
    safeSection === 'volume' || safeSection === 'summary' ? getVolumeHeatmap(user._id, query) : null,
    safeSection === 'wallets' || safeSection === 'summary'
      ? getWalletHeatmap(user._id, { ...query, limit: 30 })
      : null,
    safeSection === 'clusters' || safeSection === 'summary'
      ? getClusterHeatmap(user._id, query)
      : null,
    safeSection === 'anomalies' || safeSection === 'summary'
      ? getAnomalyHeatmap(user._id, query)
      : null,
  ]);

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  const reportId = `RPT-HM-${datePart}-${rand}-V1`;
  const dir = ensureReportCenterDir();
  const fileName = `${reportId}.pdf`;
  const finalPath = assertPathInsideStorage(path.join(dir, fileName));
  const tempPath = `${finalPath}.tmp`;
  const generatedAt = new Date();

  const reportDoc = await Report.create({
    userId: user._id,
    reportId,
    reportName: `Risk Heatmap Intelligence Report (${safeSection})`,
    reportTitle: `Risk Heatmap Intelligence Report — ${safeSection.toUpperCase()}`,
    reportType: 'risk_heatmap',
    fileFormat: 'pdf',
    status: 'generating',
    version: 1,
    sourceId: `heatmap-${safeSection}-${datePart}`,
    sourceType: 'RiskHeatmap',
    caseId: caseId ? String(caseId).trim().toUpperCase() : null,
    blockchain: filters.blockchain === 'all' ? null : filters.blockchain,
    selectedSections: [safeSection],
    dateRange: {
      startDate: filters.startDate ? filters.startDate.toISOString() : null,
      endDate: filters.endDate ? filters.endDate.toISOString() : null,
    },
    generatedAt,
    generatedBy: user._id,
    generatedByName: user.fullName || user.email || 'Investigator',
  });

  try {
    await new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 44,
        bufferPages: true,
        info: {
          Title: `Risk Heatmap Intelligence Report (${reportId})`,
          Author: 'Wallet Risk Analyzer',
        },
      });
      const stream = fs.createWriteStream(tempPath);
      stream.on('finish', resolve);
      stream.on('error', reject);
      doc.on('error', reject);
      doc.pipe(stream);

      const contentW = 595.28 - 88;
      const checkPage = (needed = 80) => {
        if (doc.y + needed > 775) doc.addPage();
      };

      // Top yellow/amber banner
      doc.rect(0, 0, 595.28, 78).fill('#FFFBEB');
      doc.rect(0, 76, 595.28, 3).fill('#F59E0B');
      doc
        .font('Helvetica-Bold')
        .fontSize(18)
        .fillColor('#0F172A')
        .text('Wallet Risk Analyzer — Risk Heatmap Report', 44, 22);
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#B45309')
        .text('Visualize Risk. Discover Patterns. Investigate Faster.', 44, 46);
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#334155')
        .text(`Report ID: ${reportId}`, 380, 26, { width: 171, align: 'right' });
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#64748B')
        .text(`Generated: ${generatedAt.toISOString()}`, 360, 42, { width: 191, align: 'right' });

      doc.y = 96;

      // Applied Filters Box
      const filterBoxY = doc.y;
      doc
        .roundedRect(44, filterBoxY, contentW, 56, 6)
        .fillAndStroke('#F8FAFC', '#CBD5E1');
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0F172A')
        .text('APPLIED FILTERS & SCOPE', 54, filterBoxY + 8, { width: contentW - 20 });
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#334155')
        .text(
          pdfText(
            `Section: ${safeSection.toUpperCase()}  |  Blockchain: ${filters.blockchain}  |  Interval: ${filters.interval}  |  Timezone: ${filters.timezone}`
          ),
          54,
          filterBoxY + 24,
          { width: contentW - 20 }
        )
        .text(
          pdfText(
            `Date Range: ${filters.startDate ? filters.startDate.toISOString().slice(0, 10) : 'All'} to ${filters.endDate ? filters.endDate.toISOString().slice(0, 10) : 'All'}  |  Direction: ${filters.direction}  |  Asset: ${filters.asset}  |  Risk Filter: ${filters.riskCategory}`
          ),
          54,
          filterBoxY + 37,
          { width: contentW - 20 }
        );
      doc.y = filterBoxY + 70;

      // Legend & Scale
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('Intensity Legend (Not Proof of Fraud)');
      doc.moveDown(0.3);
      const legendItems = [
        { label: 'Low Intensity (0-24)', color: '#16A34A' },
        { label: 'Moderate (25-49)', color: '#EAB308' },
        { label: 'Elevated Risk Indicators (50-74)', color: '#EA580C' },
        { label: 'High Activity Intensity (75-100)', color: '#DC2626' },
        { label: 'Unavailable / No Data', color: '#94A3B8' },
      ];
      let lx = 44;
      const ly = doc.y;
      for (const item of legendItems) {
        doc.rect(lx, ly + 2, 10, 10).fill(item.color);
        doc.font('Helvetica').fontSize(7.5).fillColor('#334155').text(item.label, lx + 14, ly + 3, {
          width: 88,
          lineBreak: false,
        });
        lx += 102;
      }
      doc.y = ly + 24;

      // KPI Summary
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Overview Statistics');
      doc.moveDown(0.3);
      const kpis = [
        ['Total Wallets Analyzed', overview.stats.totalWalletsAnalyzed],
        ['Total Transactions (Deduped)', overview.stats.totalTransactionsAnalyzed],
        ['High/Critical-Risk Wallets', overview.stats.highRiskWallets],
        ['Unusual Activity Events', overview.stats.unusualActivityEvents],
        ['Active Relationship Clusters', overview.stats.activeRelationshipClusters],
        [
          'Highest Observed Risk Score',
          overview.stats.highestObservedRiskScore === null
            ? 'Unavailable'
            : `${overview.stats.highestObservedRiskScore}/100`,
        ],
      ];
      for (const [label, val] of kpis) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#475569')
          .text(`${label}: `, 48, doc.y, { continued: true })
          .font('Helvetica')
          .fillColor('#0F172A')
          .text(String(val));
      }
      doc.moveDown(0.8);

      // Methodology
      checkPage(90);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Aggregation Methodology');
      doc.moveDown(0.2);
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#334155')
        .text(pdfText(METHODOLOGY_DOC.formula), { width: contentW })
        .moveDown(0.2)
        .text(pdfText(METHODOLOGY_DOC.assetSeparationPolicy), { width: contentW })
        .moveDown(0.2)
        .text(pdfText(METHODOLOGY_DOC.duplicatePreventionPolicy), { width: contentW });
      doc.moveDown(0.8);

      // Section tables
      if (timeData && timeData.periods.length > 0) {
        checkPage(120);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Time-Based Risk Heatmap');
        doc.moveDown(0.3);
        for (const p of timeData.periods.slice(0, 24)) {
          checkPage(20);
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#334155')
            .text(
              pdfText(
                `${p.label}  |  Txs: ${p.txCount} (In: ${p.incomingCount}, Out: ${p.outgoingCount})  |  Avg Risk: ${p.avgRiskScore ?? 'N/A'}  |  Anomalies: ${p.anomalyCount}  |  Index: ${p.intensityIndex} (${p.intensityLabel})`
              ),
              48,
              doc.y,
              { width: contentW - 4 }
            );
        }
        doc.moveDown(0.6);
      }

      if (volumeData && volumeData.assets.length > 0) {
        checkPage(120);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Transaction Volume Summary (Separated by Asset)');
        doc.moveDown(0.3);
        for (const a of volumeData.assets) {
          checkPage(35);
          doc
            .font('Helvetica-Bold')
            .fontSize(8.5)
            .fillColor('#0F172A')
            .text(`${a.assetSymbol}: Total ${a.totalVolume} (In ${a.totalIncomingVolume} / Out ${a.totalOutgoingVolume}) | Txs: ${a.totalTxCount} | Spikes: ${a.spikeCount}`);
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#64748B')
            .text(pdfText(a.baseline.rule), { width: contentW });
        }
        doc.moveDown(0.6);
      }

      if (walletData && walletData.wallets.length > 0) {
        checkPage(120);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Wallet Risk Heatmap Summary');
        doc.moveDown(0.3);
        for (const w of walletData.wallets.slice(0, 25)) {
          checkPage(20);
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#334155')
            .text(
              pdfText(
                `${w.walletAddress} [${w.blockchain}]  |  Risk: ${w.latestRiskScore ?? 'Unavailable'} (${w.riskCategory})  |  Txs: ${w.totalTxCount}  |  Anomalies: ${w.totalAnomalyCount}`
              ),
              48,
              doc.y,
              { width: contentW - 4 }
            );
        }
        doc.moveDown(0.6);
      }

      if (clusterData && clusterData.clusters.length > 0) {
        checkPage(120);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Relationship Cluster Heatmap Summary');
        doc.moveDown(0.3);
        for (const c of clusterData.clusters.slice(0, 15)) {
          checkPage(25);
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#334155')
            .text(
              pdfText(
                `${c.clusterId} (${c.label})  |  Wallets: ${c.walletCount}  |  Edges: ${c.relationshipCount}  |  Density: ${c.density}  |  Unique Txs: ${c.uniqueTransactionCount}  |  Avg Risk: ${c.avgRiskScore ?? 'N/A'}  |  Anomalies: ${c.observedAnomalyCount}`
              ),
              48,
              doc.y,
              { width: contentW - 4 }
            );
        }
        doc.moveDown(0.6);
      }

      if (anomalyData && anomalyData.categories.length > 0) {
        checkPage(120);
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A').text('Suspicious Activity Intensity Breakdown');
        doc.moveDown(0.3);
        for (const cat of anomalyData.categories) {
          checkPage(20);
          doc
            .font('Helvetica')
            .fontSize(7.5)
            .fillColor('#334155')
            .text(
              pdfText(
                `${cat.label} [${cat.detectionMethod}]  |  Events: ${cat.totalEvents}  |  Wallets: ${cat.affectedWalletCount}  |  Max Severity: ${cat.maxSeverity || 'None'}`
              ),
              48,
              doc.y,
              { width: contentW - 4 }
            );
        }
        doc.moveDown(0.6);
      }

      // Data Coverage & Limitations
      checkPage(90);
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F172A').text('Data Coverage Limitations & Disclaimer');
      doc.moveDown(0.2);
      const warns = overview.dataCoverage.warnings || [];
      if (warns.length === 0) {
        doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text('No truncation or coverage warnings reported for the selected filters.');
      } else {
        for (const w of warns) {
          doc.font('Helvetica').fontSize(7.5).fillColor('#475569').text(`• ${pdfText(w)}`, { width: contentW });
        }
      }
      doc.moveDown(0.4);
      doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#B45309').text(pdfText(METHODOLOGY_DOC.disclaimer), {
        width: contentW,
      });

      // Footers
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        doc
          .moveTo(44, 798)
          .lineTo(595.28 - 44, 798)
          .strokeColor('#E2E8F0')
          .lineWidth(0.5)
          .stroke();
        doc
          .font('Helvetica')
          .fontSize(7)
          .fillColor('#64748B')
          .text(`Wallet Risk Analyzer  •  ${reportId}  •  ${generatedAt.toISOString()}`, 44, 804, {
            width: contentW - 70,
            lineBreak: false,
          });
        doc
          .font('Helvetica-Bold')
          .fontSize(7)
          .fillColor('#0F172A')
          .text(`Page ${i - range.start + 1} of ${range.count}`, 595.28 - 114, 804, {
            width: 70,
            align: 'right',
            lineBreak: false,
          });
      }

      doc.end();
    });

    fs.renameSync(tempPath, finalPath);
    const stats = fs.statSync(finalPath);
    const sha256Hash = await computeFileSha256(finalPath);

    let evidenceRecord = null;
    if (registerIntegrity) {
      evidenceRecord = await registerFromExistingFile({
        user,
        filePath: finalPath,
        fileName,
        title: `Risk Heatmap Report (${safeSection.toUpperCase()}) — ${reportId}`,
        description: `Automated Risk Heatmap PDF export covering ${safeSection} across blockchain=${filters.blockchain}, interval=${filters.interval}, timezone=${filters.timezone}.`,
        category: 'Investigation Report',
        caseId: caseId || null,
        reportId,
        reportObjectId: reportDoc._id,
        reportVersion: 1,
        source: 'report_center',
      });
    }

    reportDoc.status = 'completed';
    reportDoc.fileName = fileName;
    reportDoc.filePath = finalPath;
    reportDoc.fileSizeBytes = stats.size;
    reportDoc.sha256Hash = sha256Hash;
    reportDoc.hashAlgorithm = 'SHA-256';
    reportDoc.evidenceId = evidenceRecord ? evidenceRecord.evidenceId : null;
    reportDoc.metadataSnapshot = {
      section: safeSection,
      appliedFilters: serializeFilters(filters),
      overviewStats: overview.stats,
    };
    await reportDoc.save();

    return {
      report: reportDoc.toClientJSON(),
      evidenceId: evidenceRecord ? evidenceRecord.evidenceId : null,
      sha256Hash,
      fileName,
      filePath: finalPath,
      fileSizeBytes: stats.size,
    };
  } catch (err) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
    reportDoc.status = 'failed';
    reportDoc.errorMessage = sanitizeText(err.message || 'Failed to render Risk Heatmap PDF.', 500);
    await reportDoc.save().catch(() => {});
    throw err;
  }
}

module.exports = {
  getOverview,
  getTimeHeatmap,
  getVolumeHeatmap,
  getWalletHeatmap,
  getClusterHeatmap,
  getAnomalyHeatmap,
  getCellDetails,
  exportCsv,
  exportPdf,
  clearRiskHeatmapCache,
  parseAndValidateFilters,
  computeIntensityIndex,
  METHODOLOGY_DOC,
  ANOMALY_CATEGORIES,
};
