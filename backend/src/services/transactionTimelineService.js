const env = require('../config/environment');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isLiveChainSupported,
  isValidWalletAddress,
} = require('../utils/validators');
const {
  fetchWalletTransactionsDetailed,
  fetchTransactionByHash,
} = require('./blockchainService');
const { buildBehavioralTimeline } = require('./behavioralTimelineService');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CACHE_TTL_MS = 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

const CHAIN_META = {
  ethereum: {
    name: 'Ethereum Mainnet',
    symbol: 'ETH',
    explorerBaseUrl: 'https://etherscan.io',
  },
  polygon: {
    name: 'Polygon PoS',
    symbol: 'POL',
    explorerBaseUrl: 'https://polygonscan.com',
  },
  arbitrum: {
    name: 'Arbitrum One',
    symbol: 'ETH',
    explorerBaseUrl: 'https://arbiscan.io',
  },
  bsc: {
    name: 'BNB Smart Chain',
    symbol: 'BNB',
    explorerBaseUrl: 'https://bscscan.com',
  },
};

const SEVERITY_RANK = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const DETECTION_METHODOLOGY = [
  {
    id: 'frequency_shift',
    name: 'Transaction Frequency Shift',
    method: 'rule_based',
    threshold: '>= 50% change vs prior equal period or window halves',
    minimumBaseline: '5 transactions',
    description:
      'Compares transaction count in the active window against the preceding period of equal length (or splits the window into halves when earlier history is absent).',
  },
  {
    id: 'large_transaction',
    name: 'Large Transaction Outlier',
    method: 'rule_based',
    threshold: 'Value >= max(2.5x historical median, 2.1x historical mean) of positive native transfers',
    minimumBaseline: '4 positive native transactions',
    description:
      'Flags individual native transfers whose value substantially exceeds the wallet’s own historical baseline. Not every large transfer is suspicious.',
  },
  {
    id: 'rapid_transfer',
    name: 'Rapid Burst / Short-Interval Cluster',
    method: 'rule_based',
    threshold: '>= 2 consecutive transactions spaced <= 15 minutes apart',
    minimumBaseline: '2 transactions',
    description:
      'Identifies clusters of closely spaced transfers. Clusters combining incoming and outgoing flows are additionally noted as potential pass-through patterns.',
  },
  {
    id: 'volume_spike',
    name: 'Period Volume Spike',
    method: 'rule_based',
    threshold: 'Bucket native volume >= max(2.0x active-bucket median, 1.65x active-bucket mean)',
    minimumBaseline: '3 active time buckets and 4 native transactions',
    description:
      'Highlights hourly, daily, or weekly buckets where aggregated native transfer volume deviates sharply from typical active-period volume.',
  },
  {
    id: 'direction_pattern_shift',
    name: 'Incoming / Outgoing Pattern Shift',
    method: 'rule_based',
    threshold: '>= 40 percentage-point shift in incoming transaction share between earlier and later halves',
    minimumBaseline: '6 transactions with valid timestamps',
    description:
      'Detects abrupt changes from predominantly receiving to predominantly sending (or vice versa) across the observed period.',
  },
  {
    id: 'repeated_counterparty',
    name: 'Repeated Counterparty Interaction',
    method: 'rule_based',
    threshold: '>= 3 transactions with the same counterparty address (or 2 identical-pair transfers within 60 minutes)',
    minimumBaseline: '2 transactions',
    description:
      'Surfaces concentrated repeat interactions with a single counterparty address. Common for exchanges, contracts, or payroll as well as structured transfers.',
  },
  {
    id: 'flagged_counterparty',
    name: 'Flagged Counterparty Reference',
    method: 'persisted_risk_label',
    threshold: 'Transaction matches a persisted counterparty risk label in the user’s wallet analyses',
    minimumBaseline: 'Existing persisted WalletAnalysis record',
    description:
      'Propagates risk labels previously stored by the Wallet Risk Analyzer pipeline. Indicates elevated exposure for review, not confirmed fraud.',
  },
];

const ANOMALY_DISCLAIMER =
  'Unusual activity indicators are rule-based statistical signals derived from observed transaction history. They are risk indicators for investigator review, not proof of fraud or wrongdoing.';

const timelineCache = new Map();

function clearTimelineCache() {
  timelineCache.clear();
}

function getCacheEntry(key) {
  if (env.NODE_ENV === 'test') return null;
  const entry = timelineCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    timelineCache.delete(key);
    return null;
  }
  return entry.data;
}

function setCacheEntry(key, data) {
  if (env.NODE_ENV === 'test') return;
  if (timelineCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = timelineCache.keys().next().value;
    if (oldestKey) timelineCache.delete(oldestKey);
  }
  timelineCache.set(key, { cachedAt: Date.now(), data });
}

function higherSeverity(a, b) {
  if (!a) return b;
  if (!b) return a;
  return (SEVERITY_RANK[b] || 0) > (SEVERITY_RANK[a] || 0) ? b : a;
}

function roundNum(val, decimals = 8) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(decimals));
}

function shortenAddress(address, startChars = 6, endChars = 4) {
  if (!address || typeof address !== 'string') return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

function getExplorerUrl(chain, txHash) {
  const meta = CHAIN_META[chain];
  if (!meta || !meta.explorerBaseUrl || !txHash || !/^0x[a-f0-9]{64}$/i.test(txHash)) {
    return null;
  }
  return `${meta.explorerBaseUrl}/tx/${txHash}`;
}

function startOfUtcHour(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), 0, 0, 0);
}

function startOfUtcDay(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
}

function startOfUtcWeek(ms) {
  const dayStart = startOfUtcDay(ms);
  const dayOfWeek = new Date(dayStart).getUTCDay();
  const offset = (dayOfWeek + 6) % 7;
  return dayStart - offset * DAY_MS;
}

function getBucketStepMs(granularity) {
  if (granularity === 'hourly') return HOUR_MS;
  if (granularity === 'weekly') return 7 * DAY_MS;
  return DAY_MS;
}

function getBucketStartMs(ms, granularity) {
  if (granularity === 'hourly') return startOfUtcHour(ms);
  if (granularity === 'weekly') return startOfUtcWeek(ms);
  return startOfUtcDay(ms);
}

function getBucketKey(bucketStartMs, granularity) {
  const iso = new Date(bucketStartMs).toISOString();
  if (granularity === 'hourly') return iso.slice(0, 13);
  return iso.slice(0, 10);
}

function formatBucketLabel(bucketStartMs, granularity) {
  const d = new Date(bucketStartMs);
  if (granularity === 'hourly') {
    const monthDay = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const hh = String(d.getUTCHours()).padStart(2, '0');
    return `${monthDay} ${hh}:00`;
  }
  if (granularity === 'weekly') {
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return `Wk ${label}`;
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function parseIsoDateParam(raw, paramName, isEndOfDay = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const trimmed = String(raw).trim();
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new AppError(`Invalid ${paramName} format. Expected ISO date or YYYY-MM-DD.`, 400);
  }
  if (isEndOfDay && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return parsed + DAY_MS - 1;
  }
  return parsed;
}

function parseNumericParam(raw, paramName) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(`${paramName} must be a non-negative number.`, 400);
  }
  return num;
}

function normalizeQueryOptions(query = {}, nowMs = Date.now()) {
  const blockchain = String(query.blockchain || query.chain || 'ethereum')
    .trim()
    .toLowerCase();
  if (!SUPPORTED_CHAINS.includes(blockchain)) {
    throw new AppError(
      `Unsupported blockchain network "${blockchain}". Supported: ${SUPPORTED_CHAINS.join(', ')}.`,
      400
    );
  }

  const rangeRaw = String(query.range || 'all').trim().toLowerCase();
  const validRanges = ['all', '24h', '7d', '30d', '90d', 'custom'];
  if (!validRanges.includes(rangeRaw)) {
    throw new AppError(`Invalid range "${rangeRaw}". Supported: ${validRanges.join(', ')}.`, 400);
  }

  let startMs = parseIsoDateParam(query.startDate, 'startDate', false);
  let endMs = parseIsoDateParam(query.endDate, 'endDate', true);

  if (rangeRaw !== 'all' && rangeRaw !== 'custom' && startMs === null && endMs === null) {
    endMs = nowMs;
    if (rangeRaw === '24h') startMs = endMs - 24 * HOUR_MS;
    else if (rangeRaw === '7d') startMs = endMs - 7 * DAY_MS;
    else if (rangeRaw === '30d') startMs = endMs - 30 * DAY_MS;
    else if (rangeRaw === '90d') startMs = endMs - 90 * DAY_MS;
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    throw new AppError('startDate cannot be later than endDate.', 400);
  }

  const minAmount = parseNumericParam(query.minAmount, 'minAmount');
  const maxAmount = parseNumericParam(query.maxAmount, 'maxAmount');
  if (minAmount !== null && maxAmount !== null && minAmount > maxAmount) {
    throw new AppError('minAmount cannot be greater than maxAmount.', 400);
  }

  const direction = String(query.direction || 'all').trim().toLowerCase();
  if (!['all', 'incoming', 'outgoing'].includes(direction)) {
    throw new AppError('direction must be one of: all, incoming, outgoing.', 400);
  }

  const status = String(query.status || 'all').trim().toLowerCase();
  if (!['all', 'confirmed', 'failed', 'unavailable'].includes(status)) {
    throw new AppError('status must be one of: all, confirmed, failed, unavailable.', 400);
  }

  const asset = query.asset ? String(query.asset).trim().toUpperCase() : 'ALL';
  const search = query.search ? String(query.search).trim().toLowerCase() : '';

  const suspiciousRaw = String(query.suspiciousOnly || query.suspicious || '').trim().toLowerCase();
  const suspiciousOnly = suspiciousRaw === 'true' || suspiciousRaw === '1';

  const sortOrder = String(query.sortOrder || 'desc').trim().toLowerCase();
  if (!['asc', 'desc'].includes(sortOrder)) {
    throw new AppError('sortOrder must be either "asc" or "desc".', 400);
  }

  const rawPage =
    query.page === undefined || query.page === '' ? DEFAULT_PAGE : Number.parseInt(query.page, 10);
  const page = Number.isNaN(rawPage) || rawPage < 1 ? -1 : rawPage;
  if (page < 1) {
    throw new AppError('page must be a positive integer.', 400);
  }

  const rawLimit =
    query.limit === undefined || query.limit === ''
      ? DEFAULT_LIMIT
      : Number.parseInt(query.limit, 10);
  if (Number.isNaN(rawLimit) || rawLimit < 1 || rawLimit > MAX_LIMIT) {
    throw new AppError(`limit must be an integer between 1 and ${MAX_LIMIT}.`, 400);
  }

  const refresh = String(query.refresh || '').trim().toLowerCase() === 'true';

  return {
    blockchain,
    range: rangeRaw,
    startMs,
    endMs,
    minAmount,
    maxAmount,
    direction,
    status,
    asset,
    search,
    suspiciousOnly,
    sortOrder,
    page,
    limit: rawLimit,
    refresh,
  };
}

function buildDedupeKey(tx) {
  if (tx.assetType === 'erc20') {
    if (tx.uniqueId) return `erc20:${tx.uniqueId}`;
    return `erc20:${(tx.hash || '').toLowerCase()}:${tx.logIndex ?? ''}:${tx.tokenAddress || ''}:${tx.from || ''}:${tx.to || ''}:${tx.direction}`;
  }
  return `native:${(tx.hash || '').toLowerCase()}`;
}

async function loadPersistedContext(userId, walletLower, blockchain) {
  if (!userId) {
    return {
      analysis: null,
      txByHash: new Map(),
      storedTransactions: [],
    };
  }

  const analysis = await WalletAnalysis.findOne({
    userId,
    walletAddress: walletLower,
    blockchain,
  })
    .sort({ createdAt: -1 })
    .lean();

  const storedTxDocs = await Transaction.find(
    analysis
      ? { analysisId: analysis._id }
      : {
          $or: [{ fromAddress: walletLower }, { toAddress: walletLower }],
        }
  )
    .sort({ timestamp: -1 })
    .limit(500)
    .lean();

  // If no direct analysis for this wallet, restrict orphan tx matches to analyses owned by this user
  let scopedDocs = storedTxDocs;
  if (!analysis && storedTxDocs.length > 0) {
    const analysisIds = [...new Set(storedTxDocs.map((t) => t.analysisId.toString()))];
    const ownedAnalyses = await WalletAnalysis.find({
      _id: { $in: analysisIds },
      userId,
      blockchain,
    })
      .select('_id')
      .lean();
    const ownedSet = new Set(ownedAnalyses.map((a) => a._id.toString()));
    scopedDocs = storedTxDocs.filter((t) => ownedSet.has(t.analysisId.toString()));
  }

  const txByHash = new Map();
  for (const doc of scopedDocs) {
    const hashLower = (doc.transactionHash || '').toLowerCase();
    if (!hashLower) continue;
    txByHash.set(hashLower, {
      analysisId: doc.analysisId.toString(),
      counterpartyLabel: doc.counterpartyLabel || null,
      flaggedCounterparty: Boolean(doc.flaggedCounterparty),
    });
  }

  return {
    analysis,
    txByHash,
    storedTransactions: scopedDocs,
  };
}

function normalizeStoredTxToRaw(doc, walletLower, blockchain) {
  const symbol = CHAIN_META[blockchain]?.symbol || 'ETH';
  const from = (doc.fromAddress || '').toLowerCase();
  const to = (doc.toAddress || '').toLowerCase();
  const direction =
    doc.direction === 'incoming' || doc.direction === 'outgoing'
      ? doc.direction
      : to === walletLower && from !== walletLower
        ? 'incoming'
        : 'outgoing';
  const tsDate = doc.timestamp instanceof Date ? doc.timestamp : new Date(doc.timestamp);
  const validTs = !doc.timestampMissing && !Number.isNaN(tsDate.getTime());
  const assetType = doc.assetType === 'erc20' ? 'erc20' : 'native';
  const tokenSymbol = (doc.asset || (assetType === 'erc20' ? 'ERC20' : symbol)).toUpperCase();
  const parsedVal = Number(doc.value);
  const hasValidVal = doc.value !== null && doc.value !== undefined && doc.value !== '' && Number.isFinite(parsedVal);

  return {
    hash: (doc.transactionHash || '').toLowerCase(),
    timestamp: validTs ? tsDate.toISOString() : null,
    rawTimestamp: validTs ? tsDate.toISOString() : null,
    timestampMissing: !validTs,
    from,
    to,
    valueEth: assetType === 'native' ? (hasValidVal ? parsedVal : null) : null,
    tokenValue: assetType === 'erc20' ? (hasValidVal ? parsedVal : null) : null,
    tokenSymbol,
    asset: tokenSymbol,
    direction,
    blockNumber: Number(doc.blockNumber) > 0 ? Number(doc.blockNumber) : null,
    status: doc.status === 'failed' ? 'failed' : doc.status === 'confirmed' ? 'confirmed' : 'unavailable',
    assetType,
    counterpartyLabel: doc.counterpartyLabel || null,
    flaggedCounterparty: Boolean(doc.flaggedCounterparty),
    analysisId: doc.analysisId ? doc.analysisId.toString() : null,
    isContractInteraction: false,
    isContractDeployment: false,
  };
}

function normalizeTimelineTransaction(raw, walletLower, blockchain, txMetaMap, analysisId) {
  const nativeSymbol = CHAIN_META[blockchain]?.symbol || 'ETH';
  const hash = (raw.hash || raw.transactionHash || '').toLowerCase();
  if (!hash) return null;

  const from = (raw.from || raw.fromAddress || '').toLowerCase();
  const to = (raw.to || raw.toAddress || '').toLowerCase();
  const direction =
    raw.direction === 'incoming' || raw.direction === 'outgoing'
      ? raw.direction
      : to === walletLower && from !== walletLower
        ? 'incoming'
        : 'outgoing';

  const isErc20 = raw.assetType === 'erc20';
  const assetSymbol = String(raw.tokenSymbol || (isErc20 ? 'ERC20' : nativeSymbol)).trim().toUpperCase();
  const amount = isErc20
    ? roundNum(raw.tokenValue ?? raw.value ?? 0, 8)
    : roundNum(raw.valueEth ?? raw.value ?? 0, 8);

  const rawTs = raw.rawTimestamp || (raw.timestampMissing ? null : raw.timestamp);
  const parsedMs = rawTs ? Date.parse(rawTs) : NaN;
  const hasValidTimestamp = !raw.timestampMissing && !Number.isNaN(parsedMs);
  const timestamp = hasValidTimestamp ? new Date(parsedMs).toISOString() : null;

  const blockNum = Number(raw.blockNumber);
  const blockNumber = Number.isFinite(blockNum) && blockNum > 0 ? Math.floor(blockNum) : null;

  const persisted = txMetaMap.get(hash) || null;
  const flaggedCounterparty = Boolean(raw.flaggedCounterparty || persisted?.flaggedCounterparty);
  const counterpartyLabel = raw.counterpartyLabel || persisted?.counterpartyLabel || null;
  const linkedAnalysisId = raw.analysisId || persisted?.analysisId || analysisId || null;

  const normalizedStatus =
    raw.status === 'failed'
      ? 'failed'
      : raw.status === 'confirmed'
        ? 'confirmed'
        : 'unavailable';

  return {
    id: buildDedupeKey({
      assetType: isErc20 ? 'erc20' : 'native',
      uniqueId: raw.uniqueId,
      hash,
      logIndex: raw.logIndex,
      tokenAddress: raw.tokenAddress,
      from,
      to,
      direction,
    }),
    transactionHash: hash,
    fromAddress: from || null,
    toAddress: to || null,
    counterpartyAddress: direction === 'incoming' ? from || null : to || null,
    direction,
    amount,
    assetSymbol,
    assetType: isErc20 ? 'erc20' : 'native',
    tokenName: raw.tokenName || null,
    tokenAddress: raw.tokenAddress || null,
    timestamp,
    timestampMs: hasValidTimestamp ? parsedMs : null,
    timestampMissing: !hasValidTimestamp,
    blockNumber,
    status: normalizedStatus,
    isContractInteraction: Boolean(raw.isContractInteraction),
    isContractDeployment: Boolean(raw.isContractDeployment),
    counterpartyLabel,
    flaggedCounterparty,
    analysisId: linkedAnalysisId,
    explorerUrl: getExplorerUrl(blockchain, hash),
    anomalyIds: [],
    riskIndicators: flaggedCounterparty
      ? [
          {
            type: 'flagged_counterparty',
            label: counterpartyLabel ? `Flagged: ${counterpartyLabel}` : 'Flagged Counterparty',
            severity: 'critical',
            method: 'persisted_risk_label',
          },
        ]
      : [],
  };
}

function deduplicateAndSort(transactions) {
  const map = new Map();
  for (const tx of transactions) {
    if (!tx || !tx.id) continue;
    if (!map.has(tx.id)) {
      map.set(tx.id, tx);
    } else {
      const existing = map.get(tx.id);
      if (!existing.flaggedCounterparty && tx.flaggedCounterparty) {
        existing.flaggedCounterparty = true;
        existing.counterpartyLabel = existing.counterpartyLabel || tx.counterpartyLabel;
        existing.riskIndicators = tx.riskIndicators;
      }
      if (!existing.analysisId && tx.analysisId) {
        existing.analysisId = tx.analysisId;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const tA = a.timestampMs ?? 0;
    const tB = b.timestampMs ?? 0;
    if (tA !== tB) return tA - tB;
    return (a.blockNumber ?? 0) - (b.blockNumber ?? 0);
  });
}

async function fetchOrFallbackTransactions({ walletLower, blockchain, userId, refresh }) {
  const persisted = await loadPersistedContext(userId, walletLower, blockchain);
  const analysisId = persisted.analysis ? persisted.analysis._id.toString() : null;
  const cacheKey = `${walletLower}:${blockchain}`;

  let rawTransactions = [];
  let source = 'live';
  let provider = null;
  let nativeTruncated = false;
  let tokenStatus = 'unavailable';
  let tokenTruncated = false;
  let partialData = false;
  const warnings = [];

  const cached = !refresh ? getCacheEntry(cacheKey) : null;

  if (cached) {
    rawTransactions = cached.rawTransactions;
    provider = cached.provider;
    nativeTruncated = cached.nativeTruncated;
    tokenStatus = cached.tokenStatus;
    tokenTruncated = cached.tokenTruncated;
    source = 'live';
    if (cached.warnings.length > 0) {
      partialData = true;
      warnings.push(...cached.warnings);
    }
  } else if (isLiveChainSupported(blockchain)) {
    try {
      const live = await fetchWalletTransactionsDetailed(walletLower, blockchain, {
        includeTokenTransfers: true,
      });
      provider = live.provider;
      nativeTruncated = Boolean(live.truncated);
      tokenStatus = live.tokenStatus || 'unavailable';
      tokenTruncated = Boolean(live.tokenTruncated);

      const nativeList = Array.isArray(live.transactions) ? live.transactions : [];
      const tokenList = Array.isArray(live.tokenTransfers) ? live.tokenTransfers : [];
      rawTransactions = [...nativeList, ...tokenList];

      const liveWarnings = [];
      if (nativeTruncated) {
        liveWarnings.push(
          `Native transaction history capped at ${nativeList.length} most recent transfers by provider limit.`
        );
      }
      if (tokenStatus === 'rate_limited') {
        liveWarnings.push(
          'ERC-20 token transfer lookup was rate-limited by the provider. Showing native transfers only.'
        );
      } else if (tokenStatus === 'unavailable') {
        liveWarnings.push(
          'ERC-20 token transfer metadata is currently unavailable from the provider.'
        );
      } else if (tokenTruncated) {
        liveWarnings.push(
          `ERC-20 token transfers capped at ${tokenList.length} recent records by provider limit.`
        );
      }

      setCacheEntry(cacheKey, {
        rawTransactions,
        provider,
        nativeTruncated,
        tokenStatus,
        tokenTruncated,
        warnings: liveWarnings,
      });

      if (liveWarnings.length > 0) {
        partialData = true;
        warnings.push(...liveWarnings);
      }
    } catch (liveErr) {
      // Fall back to user's persisted analysis records if available
      if (persisted.storedTransactions.length > 0) {
        source = 'stored_analysis';
        provider = 'mongodb_persisted';
        partialData = true;
        rawTransactions = persisted.storedTransactions.map((doc) =>
          normalizeStoredTxToRaw(doc, walletLower, blockchain)
        );
        warnings.push(
          `Live blockchain provider unavailable (${liveErr.message}). Showing ${rawTransactions.length} previously stored transaction(s) from your saved analysis.`
        );
      } else {
        throw liveErr;
      }
    }
  } else if (persisted.storedTransactions.length > 0) {
    source = 'stored_analysis';
    provider = 'mongodb_persisted';
    partialData = true;
    rawTransactions = persisted.storedTransactions.map((doc) =>
      normalizeStoredTxToRaw(doc, walletLower, blockchain)
    );
    warnings.push(
      `Live indexing is not yet connected for ${CHAIN_META[blockchain]?.name || blockchain}. Showing ${rawTransactions.length} previously stored transaction(s).`
    );
  } else {
    throw new AppError(
      `Live transaction timeline indexing is currently supported for Ethereum Mainnet only; no stored transactions were found for "${blockchain}".`,
      400
    );
  }

  const normalized = rawTransactions
    .map((tx) =>
      normalizeTimelineTransaction(tx, walletLower, blockchain, persisted.txByHash, analysisId)
    )
    .filter(Boolean);

  const allTransactions = deduplicateAndSort(normalized);
  const missingTimestampCount = allTransactions.filter((t) => t.timestampMissing).length;
  if (missingTimestampCount > 0) {
    partialData = true;
    warnings.push(
      `${missingTimestampCount} transaction(s) are missing a valid block timestamp and are excluded from time-bucketed charts.`
    );
  }

  const mlContext = persisted.analysis
    ? {
        available: true,
        analysisId: persisted.analysis._id.toString(),
        riskScore: persisted.analysis.riskScore,
        riskLevel: persisted.analysis.riskLevel,
        riskCategory: persisted.analysis.riskCategory,
        mlStatus: persisted.analysis.mlStatus,
        modelVersion: persisted.analysis.modelVersion,
        confidence: persisted.analysis.confidence ?? null,
        analyzedAt: persisted.analysis.createdAt
          ? new Date(persisted.analysis.createdAt).toISOString()
          : null,
        suspiciousIndicatorsCount: Array.isArray(persisted.analysis.suspiciousIndicators)
          ? persisted.analysis.suspiciousIndicators.length
          : 0,
      }
    : {
        available: false,
        analysisId: null,
        riskScore: null,
        riskLevel: null,
        riskCategory: null,
        mlStatus: 'not_analyzed',
        modelVersion: null,
        confidence: null,
        analyzedAt: null,
        suspiciousIndicatorsCount: 0,
      };

  return {
    allTransactions,
    mlContext,
    dataCoverage: {
      source,
      provider,
      partialData,
      nativeTruncated,
      tokenStatus,
      tokenTruncated,
      missingTimestampCount,
      totalRetrieved: allTransactions.length,
      warnings,
    },
  };
}

function resolveGranularity(rangePreset, startMs, endMs) {
  if (rangePreset === '24h') return 'hourly';
  if (rangePreset === '7d' || rangePreset === '30d') return 'daily';
  if (rangePreset === '90d') return 'weekly';
  const spanMs = startMs !== null && endMs !== null ? Math.max(0, endMs - startMs) : 0;
  if (spanMs > 0 && spanMs <= 2 * DAY_MS) return 'hourly';
  if (spanMs > 0 && spanMs <= 45 * DAY_MS) return 'daily';
  return 'weekly';
}

function detectUnusualPeriods({ allTransactions, windowTransactions, blockchain, startMs, endMs, range }) {
  const nativeSymbol = CHAIN_META[blockchain]?.symbol || 'ETH';
  const nativeAll = allTransactions.filter((tx) => tx.assetType === 'native' && !tx.timestampMissing);
  const nativeWindow = windowTransactions.filter(
    (tx) => tx.assetType === 'native' && !tx.timestampMissing
  );

  const validAll = allTransactions.filter((tx) => !tx.timestampMissing);
  const validWindow = windowTransactions.filter((tx) => !tx.timestampMissing);

  const effectiveStartMs =
    startMs !== null
      ? startMs
      : validWindow.length > 0
        ? validWindow[0].timestampMs
        : validAll.length > 0
          ? validAll[0].timestampMs
          : Date.now() - 30 * DAY_MS;
  const effectiveEndMs =
    endMs !== null
      ? endMs
      : validWindow.length > 0
        ? validWindow[validWindow.length - 1].timestampMs
        : validAll.length > 0
          ? validAll[validAll.length - 1].timestampMs
          : Date.now();

  const granularity = resolveGranularity(range, effectiveStartMs, effectiveEndMs);
  const anomalies = [];
  const suspiciousTxHashes = new Set();

  // 1. Reuse existing behavioralTimelineService for native ETH rule-based anomaly detection
  if (nativeAll.length > 0) {
    const adapterTxs = nativeAll.map((tx) => ({
      transactionHash: tx.transactionHash,
      timestamp: tx.timestamp,
      fromAddress: tx.fromAddress || '',
      toAddress: tx.toAddress || '',
      value: tx.amount,
      direction: tx.direction,
      blockNumber: tx.blockNumber || 0,
      status: tx.status === 'failed' ? 'failed' : 'confirmed',
      counterpartyLabel: tx.counterpartyLabel || undefined,
      flaggedCounterparty: tx.flaggedCounterparty,
    }));

    const startIso = new Date(effectiveStartMs).toISOString().slice(0, 10);
    const endIso = new Date(effectiveEndMs).toISOString().slice(0, 10);

    const behavioralResult = buildBehavioralTimeline({
      transactions: adapterTxs,
      chain: blockchain,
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
      volume_spike: 'volume_spike',
      frequency_shift: 'frequency_shift',
    };

    for (const evt of behavioralResult.events || []) {
      const relatedHashes = Array.from(
        new Set(
          (evt.relatedTransactions || []).map((t) => (t.hash || '').toLowerCase()).filter(Boolean)
        )
      );
      relatedHashes.forEach((h) => suspiciousTxHashes.add(h));

      const mappedCategory = categoryMap[evt.type] || evt.type;
      const isFlagged = mappedCategory === 'flagged_counterparty';

      anomalies.push({
        id: evt.id,
        category: mappedCategory,
        categoryLabel: evt.typeLabel,
        detectionMethod: isFlagged ? 'persisted_risk_label' : 'rule_based',
        classification: evt.classification,
        severity: evt.severity,
        title: evt.title,
        detectedAt: evt.timestamp,
        periodLabel: evt.bucketLabel,
        bucketKey: evt.bucketKey,
        reason: evt.reason,
        comparisonBaseline: evt.comparisonMetric || null,
        metrics: {
          amountNative: evt.amountEth,
          unit: nativeSymbol,
          relatedTxCount: evt.relatedTxCount,
          intervalMinutes: evt.intervalMinutes ?? null,
        },
        relatedTxHashes: relatedHashes,
        relatedTxCount: evt.relatedTxCount,
        disclaimer: ANOMALY_DISCLAIMER,
      });
    }
  }

  // 2. Check sudden changes in incoming/outgoing direction pattern (>= 40pp shift, min 6 txs)
  if (validWindow.length >= 6) {
    const midIdx = Math.floor(validWindow.length / 2);
    const firstHalf = validWindow.slice(0, midIdx);
    const secondHalf = validWindow.slice(midIdx);

    const firstInPct = Math.round(
      (firstHalf.filter((t) => t.direction === 'incoming').length / firstHalf.length) * 100
    );
    const secondInPct = Math.round(
      (secondHalf.filter((t) => t.direction === 'incoming').length / secondHalf.length) * 100
    );
    const shiftPp = secondInPct - firstInPct;

    if (Math.abs(shiftPp) >= 40) {
      const pivotTx = secondHalf[0];
      const bStart = getBucketStartMs(pivotTx.timestampMs, granularity);
      const relatedHashes = Array.from(
        new Set(secondHalf.slice(0, 6).map((t) => t.transactionHash))
      );
      relatedHashes.forEach((h) => suspiciousTxHashes.add(h));

      anomalies.push({
        id: `evt-dirshift-${bStart}`,
        category: 'direction_pattern_shift',
        categoryLabel: 'Direction Pattern Shift',
        detectionMethod: 'rule_based',
        classification: 'anomaly',
        severity: Math.abs(shiftPp) >= 60 ? 'high' : 'medium',
        title: `Sharp shift toward ${shiftPp > 0 ? 'incoming' : 'outgoing'} transfers (${Math.abs(shiftPp)} pp change)`,
        detectedAt: pivotTx.timestamp,
        periodLabel: formatBucketLabel(bStart, granularity),
        bucketKey: getBucketKey(bStart, granularity),
        reason: `Incoming share moved from ${firstInPct}% in the earlier half (${firstHalf.length} txs) to ${secondInPct}% in the later half (${secondHalf.length} txs). Sudden flow reversals may indicate treasury rotation, distribution, or consolidation.`,
        comparisonBaseline: `${firstInPct}% → ${secondInPct}% incoming share`,
        metrics: {
          earlierHalfCount: firstHalf.length,
          earlierIncomingPct: firstInPct,
          laterHalfCount: secondHalf.length,
          laterIncomingPct: secondInPct,
          shiftPercentagePoints: shiftPp,
        },
        relatedTxHashes: relatedHashes,
        relatedTxCount: secondHalf.length,
        disclaimer: ANOMALY_DISCLAIMER,
      });
    }
  }

  // 3. Repeated interactions with the same counterparty (>= 3 txs in window)
  const cpMap = new Map();
  for (const tx of windowTransactions) {
    if (!tx.counterpartyAddress) continue;
    const entry = cpMap.get(tx.counterpartyAddress) || {
      address: tx.counterpartyAddress,
      txs: [],
      inCount: 0,
      outCount: 0,
      nativeVol: 0,
    };
    entry.txs.push(tx);
    if (tx.direction === 'incoming') entry.inCount += 1;
    else entry.outCount += 1;
    if (tx.assetType === 'native') entry.nativeVol += tx.amount;
    cpMap.set(tx.counterpartyAddress, entry);
  }

  const repeatedCps = Array.from(cpMap.values())
    .filter((entry) => entry.txs.length >= 3)
    .sort((a, b) => b.txs.length - a.txs.length)
    .slice(0, 5);

  for (const cp of repeatedCps) {
    const timed = cp.txs.filter((t) => !t.timestampMissing).sort((a, b) => b.timestampMs - a.timestampMs);
    const latest = timed[0] || cp.txs[0];
    const bStart = latest.timestampMs ? getBucketStartMs(latest.timestampMs, granularity) : null;
    const relatedHashes = Array.from(new Set(cp.txs.slice(0, 8).map((t) => t.transactionHash)));
    relatedHashes.forEach((h) => suspiciousTxHashes.add(h));

    const hasFlagged = cp.txs.some((t) => t.flaggedCounterparty);
    anomalies.push({
      id: `evt-cp-${cp.address.slice(0, 12)}`,
      category: 'repeated_counterparty',
      categoryLabel: 'Repeated Counterparty',
      detectionMethod: hasFlagged ? 'persisted_risk_label' : 'rule_based',
      classification: hasFlagged ? 'suspicious' : 'anomaly',
      severity: hasFlagged ? 'critical' : cp.txs.length >= 6 ? 'high' : 'medium',
      title: `${cp.txs.length} repeated interactions with ${shortenAddress(cp.address)}`,
      detectedAt: latest.timestamp,
      periodLabel: bStart !== null ? formatBucketLabel(bStart, granularity) : 'Date unavailable',
      bucketKey: bStart !== null ? getBucketKey(bStart, granularity) : null,
      reason: `Observed ${cp.txs.length} transactions (${cp.inCount} incoming, ${cp.outCount} outgoing) with ${cp.address}. Repeated interactions can reflect normal exchange/contract usage or structured transfer behavior.`,
      comparisonBaseline: `${cp.txs.length} txs (threshold >= 3)`,
      metrics: {
        counterpartyAddress: cp.address,
        txCount: cp.txs.length,
        incomingCount: cp.inCount,
        outgoingCount: cp.outCount,
        nativeVolume: roundNum(cp.nativeVol, 6),
        unit: nativeSymbol,
      },
      relatedTxHashes: relatedHashes,
      relatedTxCount: cp.txs.length,
      disclaimer: ANOMALY_DISCLAIMER,
    });
  }

  // Sort anomalies newest-first by detectedAt
  anomalies.sort((a, b) => {
    const tA = a.detectedAt ? Date.parse(a.detectedAt) : 0;
    const tB = b.detectedAt ? Date.parse(b.detectedAt) : 0;
    return tB - tA;
  });

  // Attach anomaly references to matching transactions
  const txToAnomalies = new Map();
  for (const anom of anomalies) {
    for (const hash of anom.relatedTxHashes) {
      const list = txToAnomalies.get(hash) || [];
      list.push(anom);
      txToAnomalies.set(hash, list);
    }
  }

  return {
    granularity,
    effectiveStartMs,
    effectiveEndMs,
    anomalies,
    suspiciousTxHashes,
    txToAnomalies,
    nativeWindowCount: nativeWindow.length,
  };
}

function buildChartBuckets(transactions, anomalies, granularity) {
  const bucketMap = new Map();
  const stepMs = getBucketStepMs(granularity);

  const ensureBucket = (bucketStartMs) => {
    const key = getBucketKey(bucketStartMs, granularity);
    if (bucketMap.has(key)) return bucketMap.get(key);
    const entry = {
      bucketKey: key,
      label: formatBucketLabel(bucketStartMs, granularity),
      startIso: new Date(bucketStartMs).toISOString(),
      endIso: new Date(bucketStartMs + stepMs - 1).toISOString(),
      txCount: 0,
      incomingCount: 0,
      outgoingCount: 0,
      nativeVolume: 0,
      nativeIncomingVolume: 0,
      nativeOutgoingVolume: 0,
      tokenTxCount: 0,
      hasAnomaly: false,
      anomalyCount: 0,
      maxSeverity: null,
      anomalyCategories: [],
    };
    bucketMap.set(key, entry);
    return entry;
  };

  for (const tx of transactions) {
    if (tx.timestampMissing || tx.timestampMs === null) continue;
    const bStart = getBucketStartMs(tx.timestampMs, granularity);
    const bucket = ensureBucket(bStart);
    bucket.txCount += 1;
    if (tx.direction === 'incoming') {
      bucket.incomingCount += 1;
    } else {
      bucket.outgoingCount += 1;
    }

    if (tx.assetType === 'native') {
      bucket.nativeVolume = roundNum(bucket.nativeVolume + tx.amount, 8);
      if (tx.direction === 'incoming') {
        bucket.nativeIncomingVolume = roundNum(bucket.nativeIncomingVolume + tx.amount, 8);
      } else {
        bucket.nativeOutgoingVolume = roundNum(bucket.nativeOutgoingVolume + tx.amount, 8);
      }
    } else {
      bucket.tokenTxCount += 1;
    }
  }

  for (const anom of anomalies) {
    if (!anom.bucketKey) continue;
    const bucket = bucketMap.get(anom.bucketKey);
    if (!bucket) continue;
    bucket.hasAnomaly = true;
    bucket.anomalyCount += 1;
    bucket.maxSeverity = higherSeverity(bucket.maxSeverity, anom.severity);
    if (!bucket.anomalyCategories.includes(anom.categoryLabel)) {
      bucket.anomalyCategories.push(anom.categoryLabel);
    }
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.startIso.localeCompare(b.startIso));
}

function computeSummary(transactions, blockchain, totalAvailableTransactions) {
  const nativeSymbol = CHAIN_META[blockchain]?.symbol || 'ETH';
  let incomingCount = 0;
  let outgoingCount = 0;
  let nativeTxCount = 0;
  let nativeIncomingVolume = 0;
  let nativeOutgoingVolume = 0;
  let confirmedCount = 0;
  let failedCount = 0;
  let unavailableStatusCount = 0;
  let firstMs = null;
  let lastMs = null;
  const tokenMap = new Map();

  for (const tx of transactions) {
    if (tx.direction === 'incoming') incomingCount += 1;
    else outgoingCount += 1;

    if (tx.status === 'confirmed') confirmedCount += 1;
    else if (tx.status === 'failed') failedCount += 1;
    else unavailableStatusCount += 1;

    if (!tx.timestampMissing && tx.timestampMs !== null) {
      if (firstMs === null || tx.timestampMs < firstMs) firstMs = tx.timestampMs;
      if (lastMs === null || tx.timestampMs > lastMs) lastMs = tx.timestampMs;
    }

    if (tx.assetType === 'native') {
      nativeTxCount += 1;
      if (tx.direction === 'incoming') nativeIncomingVolume += tx.amount;
      else nativeOutgoingVolume += tx.amount;
    } else {
      const key = `${tx.assetSymbol}:${tx.tokenAddress || ''}`;
      const existing = tokenMap.get(key) || {
        symbol: tx.assetSymbol,
        tokenAddress: tx.tokenAddress || null,
        txCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        incomingVolume: 0,
        outgoingVolume: 0,
      };
      existing.txCount += 1;
      if (tx.direction === 'incoming') {
        existing.incomingCount += 1;
        existing.incomingVolume += tx.amount;
      } else {
        existing.outgoingCount += 1;
        existing.outgoingVolume += tx.amount;
      }
      tokenMap.set(key, existing);
    }
  }

  const nativeTotalVolume = nativeIncomingVolume + nativeOutgoingVolume;
  const tokenVolumes = Array.from(tokenMap.values())
    .map((t) => ({
      symbol: t.symbol,
      tokenAddress: t.tokenAddress,
      txCount: t.txCount,
      incomingCount: t.incomingCount,
      outgoingCount: t.outgoingCount,
      incomingVolume: roundNum(t.incomingVolume, 6),
      outgoingVolume: roundNum(t.outgoingVolume, 6),
      totalVolume: roundNum(t.incomingVolume + t.outgoingVolume, 6),
      averageValue:
        t.txCount > 0 ? roundNum((t.incomingVolume + t.outgoingVolume) / t.txCount, 6) : null,
    }))
    .sort((a, b) => b.txCount - a.txCount);

  return {
    totalTransactions: transactions.length,
    totalAvailableTransactions,
    incomingCount,
    outgoingCount,
    nativeSymbol,
    nativeTxCount,
    nativeIncomingVolume: nativeTxCount > 0 ? roundNum(nativeIncomingVolume, 6) : null,
    nativeOutgoingVolume: nativeTxCount > 0 ? roundNum(nativeOutgoingVolume, 6) : null,
    nativeTotalVolume: nativeTxCount > 0 ? roundNum(nativeTotalVolume, 6) : null,
    nativeAverageValue:
      nativeTxCount > 0 ? roundNum(nativeTotalVolume / nativeTxCount, 6) : null,
    tokenVolumes,
    firstTransactionDate: firstMs !== null ? new Date(firstMs).toISOString() : null,
    lastTransactionDate: lastMs !== null ? new Date(lastMs).toISOString() : null,
    statusBreakdown: {
      confirmed: confirmedCount,
      failed: failedCount,
      unavailable: unavailableStatusCount,
    },
  };
}

function extractAvailableAssets(transactions) {
  const counts = new Map();
  for (const tx of transactions) {
    const existing = counts.get(tx.assetSymbol) || {
      symbol: tx.assetSymbol,
      assetType: tx.assetType,
      count: 0,
    };
    existing.count += 1;
    counts.set(tx.assetSymbol, existing);
  }
  return Array.from(counts.values()).sort((a, b) => {
    if (a.assetType !== b.assetType) return a.assetType === 'native' ? -1 : 1;
    return b.count - a.count;
  });
}

function applyAttributeFilters(transactions, opts, suspiciousTxHashes) {
  return transactions.filter((tx) => {
    if (opts.direction !== 'all' && tx.direction !== opts.direction) return false;
    if (opts.status !== 'all' && tx.status !== opts.status) return false;
    if (opts.asset && opts.asset !== 'ALL' && tx.assetSymbol !== opts.asset) return false;
    if (opts.minAmount !== null && tx.amount < opts.minAmount) return false;
    if (opts.maxAmount !== null && tx.amount > opts.maxAmount) return false;
    if (opts.suspiciousOnly) {
      const flagged = tx.flaggedCounterparty || suspiciousTxHashes.has(tx.transactionHash);
      if (!flagged) return false;
    }
    if (opts.search) {
      const q = opts.search;
      const matches =
        tx.transactionHash.includes(q) ||
        (tx.fromAddress && tx.fromAddress.includes(q)) ||
        (tx.toAddress && tx.toAddress.includes(q)) ||
        (tx.assetSymbol && tx.assetSymbol.toLowerCase().includes(q)) ||
        (tx.counterpartyLabel && tx.counterpartyLabel.toLowerCase().includes(q));
      if (!matches) return false;
    }
    return true;
  });
}

function annotateTransactionsWithAnomalies(transactions, txToAnomalies) {
  return transactions.map((tx) => {
    const related = txToAnomalies.get(tx.transactionHash) || [];
    if (related.length === 0) return tx;

    const existingTypes = new Set(tx.riskIndicators.map((r) => r.type));
    const mergedIndicators = [...tx.riskIndicators];
    const anomalyIds = [];

    for (const anom of related) {
      anomalyIds.push(anom.id);
      if (!existingTypes.has(anom.category)) {
        existingTypes.add(anom.category);
        mergedIndicators.push({
          type: anom.category,
          label: anom.categoryLabel,
          severity: anom.severity,
          method: anom.detectionMethod,
        });
      }
    }

    return {
      ...tx,
      anomalyIds,
      riskIndicators: mergedIndicators,
    };
  });
}

async function getTransactionTimelineData({ walletAddress, query = {}, userId = null }) {
  const opts = normalizeQueryOptions(query);
  const walletCheck = isValidWalletAddress(walletAddress, opts.blockchain);
  if (!walletCheck.valid) {
    throw new AppError(walletCheck.error, 400);
  }
  const walletLower = walletCheck.normalized;

  const { allTransactions, mlContext, dataCoverage } = await fetchOrFallbackTransactions({
    walletLower,
    blockchain: opts.blockchain,
    userId,
    refresh: opts.refresh,
  });

  const availableAssets = extractAvailableAssets(allTransactions);

  // Filter by date window first so anomaly detection evaluates the selected timeframe against full baseline
  const dateFiltered = allTransactions.filter((tx) => {
    if (opts.startMs === null && opts.endMs === null) return true;
    if (tx.timestampMissing || tx.timestampMs === null) return false;
    if (opts.startMs !== null && tx.timestampMs < opts.startMs) return false;
    if (opts.endMs !== null && tx.timestampMs > opts.endMs) return false;
    return true;
  });

  const {
    granularity,
    anomalies: windowAnomalies,
    suspiciousTxHashes,
    txToAnomalies,
  } = detectUnusualPeriods({
    allTransactions,
    windowTransactions: dateFiltered,
    blockchain: opts.blockchain,
    startMs: opts.startMs,
    endMs: opts.endMs,
    range: opts.range,
  });

  const annotatedDateTxs = annotateTransactionsWithAnomalies(dateFiltered, txToAnomalies);
  const filteredTransactions = applyAttributeFilters(annotatedDateTxs, opts, suspiciousTxHashes);

  const filteredHashSet = new Set(filteredTransactions.map((t) => t.transactionHash));
  const filteredAnomalies = windowAnomalies.filter((anom) =>
    anom.relatedTxHashes.some((h) => filteredHashSet.has(h))
  );

  // Sort chronologically (asc) or reverse-chronologically (desc)
  const sortedFiltered = [...filteredTransactions].sort((a, b) => {
    const tA = a.timestampMs ?? (opts.sortOrder === 'desc' ? -1 : Number.MAX_SAFE_INTEGER);
    const tB = b.timestampMs ?? (opts.sortOrder === 'desc' ? -1 : Number.MAX_SAFE_INTEGER);
    if (tA !== tB) return opts.sortOrder === 'asc' ? tA - tB : tB - tA;
    const bA = a.blockNumber ?? 0;
    const bB = b.blockNumber ?? 0;
    return opts.sortOrder === 'asc' ? bA - bB : bB - bA;
  });

  const totalMatching = sortedFiltered.length;
  const totalPages = Math.max(1, Math.ceil(totalMatching / opts.limit));
  const startIdx = (opts.page - 1) * opts.limit;
  const paginatedTransactions = sortedFiltered.slice(startIdx, startIdx + opts.limit);

  const summary = computeSummary(sortedFiltered, opts.blockchain, allTransactions.length);
  const chartBuckets = buildChartBuckets(sortedFiltered, filteredAnomalies, granularity);

  return {
    success: true,
    walletAddress: walletLower,
    blockchain: opts.blockchain,
    networkName: CHAIN_META[opts.blockchain]?.name || opts.blockchain,
    nativeSymbol: CHAIN_META[opts.blockchain]?.symbol || 'ETH',
    explorerBaseUrl: CHAIN_META[opts.blockchain]?.explorerBaseUrl || null,
    filtersApplied: {
      range: opts.range,
      startDate: opts.startMs !== null ? new Date(opts.startMs).toISOString() : null,
      endDate: opts.endMs !== null ? new Date(opts.endMs).toISOString() : null,
      minAmount: opts.minAmount,
      maxAmount: opts.maxAmount,
      direction: opts.direction,
      status: opts.status,
      asset: opts.asset,
      search: opts.search || null,
      suspiciousOnly: opts.suspiciousOnly,
      sortOrder: opts.sortOrder,
    },
    pagination: {
      page: opts.page,
      limit: opts.limit,
      total: totalMatching,
      totalPages,
      hasNextPage: opts.page < totalPages,
      hasPrevPage: opts.page > 1,
    },
    summary,
    availableAssets,
    granularity,
    chartBuckets,
    anomalies: filteredAnomalies,
    anomalyCount: filteredAnomalies.length,
    detectionMethodology: DETECTION_METHODOLOGY,
    anomalyDisclaimer: ANOMALY_DISCLAIMER,
    mlContext,
    dataCoverage,
    transactions: paginatedTransactions,
  };
}

async function getTransactionTimelineAnomalies({ walletAddress, query = {}, userId = null }) {
  const opts = normalizeQueryOptions({ ...query, limit: MAX_LIMIT, page: 1 });
  const walletCheck = isValidWalletAddress(walletAddress, opts.blockchain);
  if (!walletCheck.valid) {
    throw new AppError(walletCheck.error, 400);
  }
  const walletLower = walletCheck.normalized;

  const { allTransactions, mlContext, dataCoverage } = await fetchOrFallbackTransactions({
    walletLower,
    blockchain: opts.blockchain,
    userId,
    refresh: opts.refresh,
  });

  const dateFiltered = allTransactions.filter((tx) => {
    if (opts.startMs === null && opts.endMs === null) return true;
    if (tx.timestampMissing || tx.timestampMs === null) return false;
    if (opts.startMs !== null && tx.timestampMs < opts.startMs) return false;
    if (opts.endMs !== null && tx.timestampMs > opts.endMs) return false;
    return true;
  });

  const { granularity, anomalies, suspiciousTxHashes } = detectUnusualPeriods({
    allTransactions,
    windowTransactions: dateFiltered,
    blockchain: opts.blockchain,
    startMs: opts.startMs,
    endMs: opts.endMs,
    range: opts.range,
  });

  return {
    success: true,
    walletAddress: walletLower,
    blockchain: opts.blockchain,
    granularity,
    totalTransactionsAnalyzed: dateFiltered.length,
    anomalyCount: anomalies.length,
    suspiciousTransactionCount: suspiciousTxHashes.size,
    anomalies,
    detectionMethodology: DETECTION_METHODOLOGY,
    disclaimer: ANOMALY_DISCLAIMER,
    mlContext,
    dataCoverage,
  };
}

async function getTransactionDetailsForWallet({ walletAddress, txHash, blockchain = 'ethereum' }) {
  const chain = String(blockchain || 'ethereum').trim().toLowerCase();
  const walletCheck = isValidWalletAddress(walletAddress, chain);
  if (!walletCheck.valid) {
    throw new AppError(walletCheck.error, 400);
  }

  const normalizedHash = typeof txHash === 'string' ? txHash.trim().toLowerCase() : '';
  if (!/^0x[a-f0-9]{64}$/.test(normalizedHash)) {
    throw new AppError(
      'Invalid transaction hash format. Expected "0x" followed by 64 hexadecimal characters.',
      400
    );
  }

  const detail = await fetchTransactionByHash(normalizedHash, chain);
  return {
    success: true,
    walletAddress: walletCheck.normalized,
    blockchain: chain,
    txHash: normalizedHash,
    explorerUrl: getExplorerUrl(chain, normalizedHash),
    ...detail,
  };
}

module.exports = {
  getTransactionTimelineData,
  getTransactionTimelineAnomalies,
  getTransactionDetailsForWallet,
  clearTimelineCache,
  DETECTION_METHODOLOGY,
};
