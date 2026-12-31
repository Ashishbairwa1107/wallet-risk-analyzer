const FundFlowTrace = require('../models/FundFlowTrace');
const InvestigationCase = require('../models/InvestigationCase');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isLiveChainSupported,
  isValidWalletAddress,
  isValidObjectId,
} = require('../utils/validators');
const {
  CHAIN_SYMBOLS,
  shortenAddress,
  roundAmount,
  parseDateBounds,
  normalizeAndDeduplicateTransactions,
  filterTransactions,
  collectMultiHopBlockchainData,
  lookupExistingRiskAssessments,
} = require('./fundFlowService');
const { attachFundFlowToCase } = require('./investigationService');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const DEFAULT_MAX_HOPS = 3;
const MAX_ALLOWED_HOPS = 5;
const DEFAULT_MAX_PATHS = 40;
const MAX_ALLOWED_PATHS = 100;
const MAX_GRAPH_NODES = 120;
const MAX_GRAPH_EDGES = 300;
const MAX_PER_NODE_BRANCHING = 16;
const MAX_EXPANSIONS = 25000;
const DEFAULT_TIMEOUT_MS = 15000;

const EXPLORER_BASE = {
  ethereum: 'https://etherscan.io',
  polygon: 'https://polygonscan.com',
  arbitrum: 'https://arbiscan.io',
  bsc: 'https://bscscan.com',
};

const DATE_PRESETS = ['all', '24h', '7d', '30d', 'custom'];

const CONNECTIVITY_DISCLAIMER =
  'A connected transaction path demonstrates observed transaction relationships within retrieved records. It does NOT prove that the exact same funds moved through every wallet or establish common ownership, coordination, or malicious intent.';

const TIMESTAMP_DISCLAIMER =
  'Timestamps reflect recorded blockchain block times in UTC. Chronological order does NOT establish causality or prove that funds received in an earlier transaction were forwarded in a later one.';

const SHARED_INTERMEDIARY_DISCLAIMER =
  'Shared intermediary status is strictly a graph relationship observation across discovered paths. High-volume exchanges, bridges, routers, and public contracts frequently appear across unrelated paths and do not prove coordinated activity or common ownership.';

const RISK_CONTEXT_DISCLAIMER =
  'Wallet risk scores and categories come from existing individual Wallet Analysis records owned by the investigator. They are never averaged into a path risk score, and a high-risk wallet on a path does not classify the entire path as fraudulent.';

function getExplorerTxUrl(blockchain, txHash) {
  const base = EXPLORER_BASE[String(blockchain || 'ethereum').toLowerCase()];
  if (!base || typeof txHash !== 'string') return null;
  const trimmed = txHash.trim().toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(trimmed)) return null;
  return `${base}/tx/${trimmed}`;
}

function getExplorerAddressUrl(blockchain, address) {
  const base = EXPLORER_BASE[String(blockchain || 'ethereum').toLowerCase()];
  if (!base || typeof address !== 'string') return null;
  const trimmed = address.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(trimmed)) return null;
  return `${base}/address/${trimmed}`;
}

function formatDurationHuman(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds) || seconds < 0) {
    return null;
  }
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

function resolveDateRangeFromPreset(filters = {}, nowMs = Date.now()) {
  const rawPreset = String(filters.timeRangePreset || 'custom').trim().toLowerCase();
  const timeRangePreset = DATE_PRESETS.includes(rawPreset) ? rawPreset : 'custom';

  let startDate = filters.startDate ?? null;
  let endDate = filters.endDate ?? null;

  if (timeRangePreset === '24h') {
    startDate = new Date(nowMs - DAY_MS).toISOString();
    endDate = new Date(nowMs).toISOString();
  } else if (timeRangePreset === '7d') {
    startDate = new Date(nowMs - 7 * DAY_MS).toISOString();
    endDate = new Date(nowMs).toISOString();
  } else if (timeRangePreset === '30d') {
    startDate = new Date(nowMs - 30 * DAY_MS).toISOString();
    endDate = new Date(nowMs).toISOString();
  } else if (timeRangePreset === 'all') {
    startDate = null;
    endDate = null;
  }

  return {
    timeRangePreset,
    ...parseDateBounds(startDate, endDate),
  };
}

/**
 * Validate and normalize multi-hop investigation search request parameters.
 */
function validateInvestigationParams(params = {}) {
  const blockchain = String(params.network || params.blockchain || params.chain || 'ethereum')
    .trim()
    .toLowerCase();

  if (!SUPPORTED_CHAINS.includes(blockchain)) {
    throw new AppError(
      `Unsupported blockchain network "${blockchain}". Supported networks: ${SUPPORTED_CHAINS.join(', ')}.`,
      400
    );
  }

  const srcCheck = isValidWalletAddress(params.sourceWallet || '', blockchain);
  if (!srcCheck.valid) {
    throw new AppError(`Source wallet error: ${srcCheck.error}`, 400);
  }

  const dstCheck = isValidWalletAddress(params.destinationWallet || '', blockchain);
  if (!dstCheck.valid) {
    throw new AppError(`Destination wallet error: ${dstCheck.error}`, 400);
  }

  if (srcCheck.normalized === dstCheck.normalized) {
    throw new AppError(
      'Source and destination wallet addresses must be different for multi-hop investigation.',
      400
    );
  }

  if (!params.skipLiveChainCheck && !isLiveChainSupported(blockchain)) {
    throw new AppError(
      `Live multi-hop investigation is currently supported for Ethereum Mainnet only; "${blockchain}" does not have an active blockchain provider configured.`,
      400
    );
  }

  const rawMaxHops =
    params.maxHops === undefined || params.maxHops === null || params.maxHops === ''
      ? DEFAULT_MAX_HOPS
      : Number(params.maxHops);

  if (!Number.isInteger(rawMaxHops) || rawMaxHops < 1 || rawMaxHops > MAX_ALLOWED_HOPS) {
    throw new AppError(`maxHops must be an integer between 1 and ${MAX_ALLOWED_HOPS}.`, 400);
  }

  const filters = params.filters && typeof params.filters === 'object' ? params.filters : {};
  const rawMinValue =
    filters.minimumValue !== undefined
      ? filters.minimumValue
      : params.minimumValue !== undefined
        ? params.minimumValue
        : 0;
  const minimumValue =
    rawMinValue === null || rawMinValue === '' ? 0 : Number(rawMinValue);

  if (Number.isNaN(minimumValue) || minimumValue < 0) {
    throw new AppError('minimumValue must be a non-negative number.', 400);
  }

  const rawMaxPaths =
    params.maxPaths === undefined || params.maxPaths === null || params.maxPaths === ''
      ? DEFAULT_MAX_PATHS
      : Number(params.maxPaths);
  const maxPaths = Number.isInteger(rawMaxPaths)
    ? Math.min(Math.max(rawMaxPaths, 1), MAX_ALLOWED_PATHS)
    : DEFAULT_MAX_PATHS;

  const dateRange = resolveDateRangeFromPreset({
    timeRangePreset: filters.timeRangePreset ?? params.timeRangePreset,
    startDate: filters.startDate ?? params.startDate,
    endDate: filters.endDate ?? params.endDate,
  });

  const chronologicalOnly = Boolean(filters.chronologicalOnly ?? params.chronologicalOnly);
  const includeFailedTransactions = Boolean(
    filters.includeFailedTransactions ?? params.includeFailedTransactions
  );

  return {
    sourceWallet: srcCheck.normalized,
    destinationWallet: dstCheck.normalized,
    blockchain,
    nativeSymbol: CHAIN_SYMBOLS[blockchain] || 'ETH',
    maxHops: rawMaxHops,
    maxPaths,
    minimumValue,
    chronologicalOnly,
    includeFailedTransactions,
    timeRangePreset: dateRange.timeRangePreset,
    startMs: dateRange.startMs,
    endMs: dateRange.endMs,
    normalizedStart: dateRange.normalizedStart,
    normalizedEnd: dateRange.normalizedEnd,
    traceDirection: 'both',
  };
}

/**
 * Summarize asset volumes keeping every token denomination strictly separate.
 */
function summarizeAmountsByAsset(transactions) {
  const byAsset = new Map();
  for (const tx of transactions) {
    const key = `${tx.assetType}:${tx.assetSymbol}:${tx.tokenAddress || ''}`;
    const existing = byAsset.get(key) || {
      assetSymbol: tx.assetSymbol,
      assetType: tx.assetType,
      tokenAddress: tx.tokenAddress || null,
      totalRecordedAmount: 0,
      txCount: 0,
      minAmount: tx.amount,
      maxAmount: tx.amount,
      missingAmountCount: 0,
    };
    if (tx.amount === null || tx.amount === undefined || Number.isNaN(Number(tx.amount))) {
      existing.missingAmountCount += 1;
    } else {
      existing.totalRecordedAmount = roundAmount(existing.totalRecordedAmount + tx.amount, 8);
      existing.minAmount = Math.min(existing.minAmount, tx.amount);
      existing.maxAmount = Math.max(existing.maxAmount, tx.amount);
    }
    existing.txCount += 1;
    byAsset.set(key, existing);
  }
  return Array.from(byAsset.values());
}

/**
 * Build a directed wallet-pair adjacency graph that preserves ALL underlying transaction records per edge.
 */
function buildDirectedPairGraph(transactions) {
  const pairEdgeMap = new Map();
  const outAdj = new Map();
  const inAdj = new Map();

  for (const tx of transactions) {
    if (!tx.from || !tx.to || tx.from === tx.to) continue;
    const pairKey = `${tx.from}->${tx.to}`;
    if (!pairEdgeMap.has(pairKey)) {
      const edgeObj = {
        pairKey,
        from: tx.from,
        to: tx.to,
        transactions: [],
      };
      pairEdgeMap.set(pairKey, edgeObj);

      if (!outAdj.has(tx.from)) outAdj.set(tx.from, []);
      outAdj.get(tx.from).push(edgeObj);

      if (!inAdj.has(tx.to)) inAdj.set(tx.to, []);
      inAdj.get(tx.to).push(edgeObj);
    }
    pairEdgeMap.get(pairKey).transactions.push(tx);
  }

  // Sort transactions inside each wallet-pair edge chronologically (UTC ascending; null last)
  for (const edge of pairEdgeMap.values()) {
    edge.transactions.sort((a, b) => {
      if (a.timestampMs === null && b.timestampMs === null) return 0;
      if (a.timestampMs === null) return 1;
      if (b.timestampMs === null) return -1;
      return a.timestampMs - b.timestampMs;
    });
  }

  // Sort outgoing neighbor lists deterministically (by tx count desc, then earliest timestamp)
  for (const list of outAdj.values()) {
    list.sort((a, b) => {
      if (b.transactions.length !== a.transactions.length) {
        return b.transactions.length - a.transactions.length;
      }
      return a.to.localeCompare(b.to);
    });
  }

  return { pairEdgeMap, outAdj, inAdj };
}

/**
 * Build stable evidence references for all transactions involved in discovered paths & graph edges.
 */
function createEvidenceRegistry(blockchain, providerName) {
  const byTxKey = new Map();
  const list = [];

  const register = (tx) => {
    const key = tx.id || `${tx.hash}:${tx.from}:${tx.to}:${tx.assetSymbol}:${tx.logIndex || ''}`;
    if (byTxKey.has(key)) return byTxKey.get(key);

    const evidenceId = `EV-TX-${String(list.length + 1).padStart(3, '0')}`;
    const hasHash = typeof tx.hash === 'string' && /^0x[a-f0-9]{64}$/i.test(tx.hash);
    const evidenceIncomplete =
      !hasHash || tx.timestampMissing || tx.timestamp === null || !tx.blockNumber;

    const record = {
      evidenceId,
      txKey: key,
      txHash: tx.hash || null,
      blockchain,
      from: tx.from,
      to: tx.to,
      amount: tx.amount === undefined ? null : tx.amount,
      assetSymbol: tx.assetSymbol || CHAIN_SYMBOLS[blockchain] || 'ETH',
      assetType: tx.assetType || 'native',
      tokenAddress: tx.tokenAddress || null,
      blockNumber: tx.blockNumber > 0 ? tx.blockNumber : null,
      timestamp: tx.timestamp || null,
      timestampUtc: tx.timestamp ? `${tx.timestamp.replace('T', ' ').slice(0, 19)} UTC` : null,
      timestampMissing: Boolean(tx.timestampMissing || !tx.timestamp),
      status: tx.status || 'confirmed',
      sourceProvider: providerName || 'unknown',
      sourceRecordId: tx.id || tx.hash || evidenceId,
      explorerUrl: hasHash ? getExplorerTxUrl(blockchain, tx.hash) : null,
      evidenceComplete: !evidenceIncomplete,
      missingFields: [
        ...(!hasHash ? ['valid_tx_hash'] : []),
        ...(tx.timestampMissing || !tx.timestamp ? ['timestamp'] : []),
        ...(!tx.blockNumber ? ['block_number'] : []),
      ],
    };

    byTxKey.set(key, record);
    list.push(record);
    return record;
  };

  return {
    register,
    getAll: () => list,
    size: () => list.length,
  };
}

/**
 * Evaluate a discovered wallet-sequence path's chronological alignment and per-hop gaps.
 */
function analyzePathChronology(hops) {
  const validEdgeRanges = hops.map((hop) => {
    const timed = hop.transactions.filter((t) => t.timestamp !== null);
    if (timed.length === 0) return null;
    const msList = timed.map((t) => Date.parse(t.timestamp)).sort((a, b) => a - b);
    return { earliestMs: msList[0], latestMs: msList[msList.length - 1] };
  });

  const allTimestamps = [];
  for (const hop of hops) {
    for (const tx of hop.transactions) {
      if (tx.timestamp) allTimestamps.push(Date.parse(tx.timestamp));
    }
  }
  allTimestamps.sort((a, b) => a - b);

  // Pick a representative chronological witness sequence if one exists (greedy earliest valid)
  let isChronologicallyOrdered = true;
  let lastWitnessMs = null;
  const witnessPerHop = [];
  const interHopGaps = [];

  for (let i = 0; i < hops.length; i += 1) {
    const timed = hops[i].transactions
      .filter((t) => t.timestamp !== null)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    if (timed.length === 0) {
      isChronologicallyOrdered = false;
      witnessPerHop.push(null);
      if (i > 0) {
        interHopGaps.push({
          fromHop: i,
          toHop: i + 1,
          gapSeconds: null,
          gapFormatted: null,
          status: 'missing_timestamp',
        });
      }
      continue;
    }

    const candidate =
      lastWitnessMs === null
        ? timed[0]
        : timed.find((t) => Date.parse(t.timestamp) >= lastWitnessMs);

    if (!candidate) {
      isChronologicallyOrdered = false;
      const fallback = timed[0];
      witnessPerHop.push(fallback);
      const fallbackMs = Date.parse(fallback.timestamp);
      if (i > 0 && lastWitnessMs !== null) {
        const diffSec = Math.round((fallbackMs - lastWitnessMs) / 1000);
        interHopGaps.push({
          fromHop: i,
          toHop: i + 1,
          gapSeconds: diffSec,
          gapFormatted: diffSec < 0 ? `-${formatDurationHuman(Math.abs(diffSec))}` : formatDurationHuman(diffSec),
          status: 'non_chronological',
        });
      }
      lastWitnessMs = fallbackMs;
    } else {
      const candMs = Date.parse(candidate.timestamp);
      if (i > 0 && lastWitnessMs !== null) {
        const diffSec = Math.round((candMs - lastWitnessMs) / 1000);
        interHopGaps.push({
          fromHop: i,
          toHop: i + 1,
          gapSeconds: diffSec,
          gapFormatted: formatDurationHuman(diffSec),
          status: 'ordered',
        });
      }
      witnessPerHop.push(candidate);
      lastWitnessMs = candMs;
    }
  }

  const firstMs = allTimestamps.length > 0 ? allTimestamps[0] : null;
  const lastMs = allTimestamps.length > 0 ? allTimestamps[allTimestamps.length - 1] : null;
  const totalDurationSeconds =
    firstMs !== null && lastMs !== null && lastMs >= firstMs
      ? Math.round((lastMs - firstMs) / 1000)
      : null;

  // Determine witness duration if ordered
  let orderedDurationSeconds = null;
  if (
    isChronologicallyOrdered &&
    witnessPerHop.length > 0 &&
    witnessPerHop[0]?.timestamp &&
    witnessPerHop[witnessPerHop.length - 1]?.timestamp
  ) {
    const startMs = Date.parse(witnessPerHop[0].timestamp);
    const endMs = Date.parse(witnessPerHop[witnessPerHop.length - 1].timestamp);
    if (endMs >= startMs) {
      orderedDurationSeconds = Math.round((endMs - startMs) / 1000);
    }
  }

  const hasIncompleteTimestamps = validEdgeRanges.some((r) => r === null);

  return {
    isChronologicallyOrdered,
    hasIncompleteTimestamps,
    firstTransactionTimestamp: firstMs !== null ? new Date(firstMs).toISOString() : null,
    lastTransactionTimestamp: lastMs !== null ? new Date(lastMs).toISOString() : null,
    totalDurationSeconds,
    totalDurationFormatted: formatDurationHuman(totalDurationSeconds),
    orderedDurationSeconds,
    orderedDurationFormatted: formatDurationHuman(orderedDurationSeconds),
    interHopGaps,
    witnessEvidenceIds: witnessPerHop.map((w) => w?.evidenceId || null),
    timezone: 'UTC',
  };
}

/**
 * Core graph-based bounded path discovery engine (BFS shortest-distance pruning + DFS simple paths).
 * Guarantees:
 * - No cycles (simple paths only: each wallet appears at most once per path)
 * - No duplicate paths (deduplicated by wallet sequence)
 * - Preserves all underlying transaction references per wallet-pair edge
 * - Enforces maxHops, maxPaths, maxExpansions, branching limit, and execution timeout
 */
function discoverMultiHopPaths({
  transactions,
  sourceWallet,
  destinationWallet,
  blockchain = 'ethereum',
  providerName = 'unknown',
  maxHops = DEFAULT_MAX_HOPS,
  maxPaths = DEFAULT_MAX_PATHS,
  chronologicalOnly = false,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  riskAssessmentsByWallet = {},
  dataPartial = false,
}) {
  const startTimeMs = Date.now();
  const src = sourceWallet.toLowerCase();
  const dst = destinationWallet.toLowerCase();

  const { pairEdgeMap, outAdj, inAdj } = buildDirectedPairGraph(transactions);

  // Reverse BFS from destination to compute exact minimum remaining hops to dst.
  // This prunes dead-end branches dramatically on large graphs without missing any valid shortest/bounded paths.
  const reverseDist = new Map([[dst, 0]]);
  const revQueue = [dst];
  let rqIdx = 0;
  while (rqIdx < revQueue.length) {
    const curr = revQueue[rqIdx++];
    const d = reverseDist.get(curr);
    if (d >= maxHops) continue;
    for (const edge of inAdj.get(curr) || []) {
      const prev = edge.from;
      if (!reverseDist.has(prev)) {
        reverseDist.set(prev, d + 1);
        revQueue.push(prev);
      }
    }
  }

  let expansions = 0;
  let timedOut = false;
  let branchingTruncated = false;
  let pathLimitReached = false;
  let expansionLimitReached = false;
  let cyclesAvoided = 0;
  let duplicatePathsSkipped = 0;

  const discoveredWalletSequences = [];
  const seenSequenceKeys = new Set();

  // If destination is unreachable within maxHops, return empty cleanly
  if (reverseDist.has(src)) {
    // Use BFS-ordered queue of simple paths so shortest paths are discovered first!
    const queue = [[src]];
    let qIdx = 0;

    while (qIdx < queue.length) {
      if (Date.now() - startTimeMs > timeoutMs) {
        timedOut = true;
        break;
      }
      if (expansions >= MAX_EXPANSIONS) {
        expansionLimitReached = true;
        break;
      }
      if (discoveredWalletSequences.length >= maxPaths * 2) {
        pathLimitReached = true;
        break;
      }

      const currentPath = queue[qIdx++];
      expansions += 1;

      const currentNode = currentPath[currentPath.length - 1];
      const currentHops = currentPath.length - 1;

      if (currentHops >= maxHops) continue;

      const rawNeighbors = outAdj.get(currentNode) || [];
      // Filter neighbors that can still reach destination within remaining hop budget
      const remainingHops = maxHops - currentHops - 1;
      const viableNeighbors = rawNeighbors.filter((edge) => {
        const distToDst = reverseDist.get(edge.to);
        return distToDst !== undefined && distToDst <= remainingHops;
      });

      if (viableNeighbors.length > MAX_PER_NODE_BRANCHING) {
        branchingTruncated = true;
      }
      const neighbors = viableNeighbors.slice(0, MAX_PER_NODE_BRANCHING);

      for (const edge of neighbors) {
        const nextNode = edge.to;

        // Cycle prevention: skip any wallet already in the current path
        if (currentPath.includes(nextNode)) {
          cyclesAvoided += 1;
          continue;
        }

        const nextPath = [...currentPath, nextNode];
        if (nextNode === dst) {
          const seqKey = nextPath.join('>');
          if (seenSequenceKeys.has(seqKey)) {
            duplicatePathsSkipped += 1;
            continue;
          }
          seenSequenceKeys.add(seqKey);
          discoveredWalletSequences.push(nextPath);
          if (discoveredWalletSequences.length >= maxPaths * 2) {
            pathLimitReached = true;
            break;
          }
        } else if (nextPath.length - 1 < maxHops) {
          queue.push(nextPath);
        }
      }
    }
  }

  // Build evidence registry & full path records
  const evidenceRegistry = createEvidenceRegistry(blockchain, providerName);
  const builtPaths = [];

  for (const wallets of discoveredWalletSequences) {
    const hops = [];
    const allPathTxs = [];
    let incompleteEvidence = Boolean(dataPartial);

    for (let i = 0; i < wallets.length - 1; i += 1) {
      const from = wallets[i];
      const to = wallets[i + 1];
      const pairEdge = pairEdgeMap.get(`${from}->${to}`);
      const edgeTxs = pairEdge ? pairEdge.transactions : [];

      const registeredRefs = edgeTxs.map((tx) => {
        const ref = evidenceRegistry.register(tx);
        if (!ref.evidenceComplete) incompleteEvidence = true;
        allPathTxs.push(ref);
        return ref;
      });

      hops.push({
        hopNumber: i + 1,
        from,
        to,
        shortFrom: shortenAddress(from),
        shortTo: shortenAddress(to),
        txCount: registeredRefs.length,
        evidenceIds: registeredRefs.map((r) => r.evidenceId),
        amountsByAsset: summarizeAmountsByAsset(registeredRefs),
        earliestTimestamp:
          registeredRefs.map((r) => r.timestamp).filter(Boolean).sort()[0] || null,
        latestTimestamp:
          registeredRefs.map((r) => r.timestamp).filter(Boolean).sort().slice(-1)[0] || null,
        transactions: registeredRefs.map((r) => ({
          evidenceId: r.evidenceId,
          txHash: r.txHash,
          from: r.from,
          to: r.to,
          amount: r.amount,
          assetSymbol: r.assetSymbol,
          assetType: r.assetType,
          tokenAddress: r.tokenAddress,
          blockNumber: r.blockNumber,
          timestamp: r.timestamp,
          timestampUtc: r.timestampUtc,
          status: r.status,
          sourceProvider: r.sourceProvider,
          sourceRecordId: r.sourceRecordId,
          explorerUrl: r.explorerUrl,
          evidenceComplete: r.evidenceComplete,
        })),
      });
    }

    const chronology = analyzePathChronology(hops);
    if (chronologicalOnly && !chronology.isChronologicallyOrdered) {
      continue;
    }

    const intermediateWallets = wallets.slice(1, -1);
    const walletRiskEntries = wallets.map((addr) => {
      const assessment = riskAssessmentsByWallet[addr] || null;
      return {
        address: addr,
        shortAddress: shortenAddress(addr),
        role: addr === src ? 'source' : addr === dst ? 'destination' : 'intermediary',
        riskScore: assessment ? assessment.riskScore : null,
        riskCategory: assessment ? assessment.riskCategory : 'Unknown',
        analyzedAt: assessment ? assessment.analyzedAt : null,
        analysisId: assessment ? assessment.analysisId : null,
      };
    });

    const riskCounts = { Critical: 0, High: 0, Medium: 0, Low: 0, Unknown: 0 };
    for (const entry of walletRiskEntries) {
      const cat = entry.riskCategory;
      if (riskCounts[cat] !== undefined) riskCounts[cat] += 1;
      else riskCounts.Unknown += 1;
    }

    builtPaths.push({
      pathId: '', // assigned after sorting & trimming
      sourceAddress: src,
      destinationAddress: dst,
      wallets,
      intermediateWallets,
      hopCount: hops.length,
      totalHops: hops.length,
      intermediateWalletCount: intermediateWallets.length,
      uniqueWalletCount: new Set(wallets).size,
      transactionCount: allPathTxs.length,
      totalTransactions: allPathTxs.length,
      evidenceIds: Array.from(new Set(allPathTxs.map((r) => r.evidenceId))),
      amountsByAsset: summarizeAmountsByAsset(allPathTxs),
      firstTransactionTimestamp: chronology.firstTransactionTimestamp,
      lastTransactionTimestamp: chronology.lastTransactionTimestamp,
      chronology,
      isChronologicallyOrdered: chronology.isChronologicallyOrdered,
      evidenceComplete: !incompleteEvidence,
      dataCoverageStatus: incompleteEvidence ? 'incomplete' : 'complete',
      riskOverview: {
        wallets: walletRiskEntries,
        categoryDistribution: riskCounts,
        disclaimer: RISK_CONTEXT_DISCLAIMER,
      },
      sharedIntermediaryAddresses: [], // populated after shared detection
      hops,
      disclaimer: CONNECTIVITY_DISCLAIMER,
    });
  }

  // Sort deterministically: shortest hop count first, then chronologically ordered first, then highest supporting tx count
  builtPaths.sort((a, b) => {
    if (a.hopCount !== b.hopCount) return a.hopCount - b.hopCount;
    if (a.isChronologicallyOrdered !== b.isChronologicallyOrdered) {
      return a.isChronologicallyOrdered ? -1 : 1;
    }
    if (b.transactionCount !== a.transactionCount) return b.transactionCount - a.transactionCount;
    return a.wallets.join('>').localeCompare(b.wallets.join('>'));
  });

  const finalPaths = builtPaths.slice(0, maxPaths).map((p, idx) => ({
    ...p,
    pathId: `PATH-${String(idx + 1).padStart(3, '0')}`,
  }));

  if (builtPaths.length > maxPaths) {
    pathLimitReached = true;
  }

  // Detect shared intermediaries across finalPaths
  const sharedIntermediaries = detectSharedIntermediaries(finalPaths, {
    sourceWallet: src,
    destinationWallet: dst,
    riskAssessmentsByWallet,
    blockchain,
  });

  const sharedSet = new Set(sharedIntermediaries.map((s) => s.address));
  for (const p of finalPaths) {
    p.sharedIntermediaryAddresses = p.intermediateWallets.filter((addr) => sharedSet.has(addr));
    p.sharedIntermediaryCount = p.sharedIntermediaryAddresses.length;
  }

  // Build Cytoscape-ready network nodes & aggregated wallet-pair edges preserving all tx evidence
  const { nodes, edges, edgesTruncated, nodesTruncated } = buildMultiHopGraph({
    sourceWallet: src,
    destinationWallet: dst,
    paths: finalPaths,
    sharedSet,
    riskAssessmentsByWallet,
    blockchain,
  });

  const evidenceReferences = evidenceRegistry.getAll();
  const investigationSummary = generateInvestigationSummary({
    sourceWallet: src,
    destinationWallet: dst,
    maxHops,
    paths: finalPaths,
    sharedIntermediaries,
    nodes,
    evidenceReferences,
    riskAssessmentsByWallet,
  });

  const performanceWarnings = [];
  if (maxHops >= 4) {
    performanceWarnings.push(
      `Search depth of ${maxHops} hops can expand exponentially on high-degree wallets. Results are bounded to ${maxPaths} paths, ${MAX_PER_NODE_BRANCHING} branches per wallet, and ${timeoutMs / 1000}s traversal time.`
    );
  }
  if (timedOut) {
    performanceWarnings.push(
      `Traversal reached the ${timeoutMs / 1000}s safety timeout before exhausting all candidate paths.`
    );
  }
  if (expansionLimitReached) {
    performanceWarnings.push(
      `Traversal reached the ${MAX_EXPANSIONS.toLocaleString()} expansion safeguard limit.`
    );
  }
  if (branchingTruncated) {
    performanceWarnings.push(
      `One or more high-degree wallets exceeded the ${MAX_PER_NODE_BRANCHING}-neighbor branching cap.`
    );
  }
  if (pathLimitReached) {
    performanceWarnings.push(
      `Path output was capped at ${maxPaths} paths to preserve browser responsiveness.`
    );
  }
  if (nodesTruncated || edgesTruncated) {
    performanceWarnings.push(
      `Graph rendering was capped at ${MAX_GRAPH_NODES} nodes / ${MAX_GRAPH_EDGES} edges.`
    );
  }

  return {
    paths: finalPaths,
    sharedIntermediaries,
    nodes,
    edges,
    evidenceReferences,
    investigationSummary,
    performanceWarnings,
    graphMetrics: {
      traversalAlgorithm: 'Reverse-BFS Distance Pruning + Bounded Simple-Path BFS',
      elapsedMs: Date.now() - startTimeMs,
      expansions,
      cyclesAvoided,
      duplicatePathsSkipped,
      timedOut,
      branchingTruncated,
      pathLimitReached,
      expansionLimitReached,
      nodesTruncated,
      edgesTruncated,
      totalCandidatePairs: pairEdgeMap.size,
      totalPathsBeforeCap: builtPaths.length,
    },
  };
}

/**
 * Identify intermediary wallets appearing across 2 or more discovered paths.
 */
function detectSharedIntermediaries(
  paths,
  { sourceWallet, destinationWallet, riskAssessmentsByWallet = {}, blockchain = 'ethereum' }
) {
  const src = sourceWallet.toLowerCase();
  const dst = destinationWallet.toLowerCase();
  const stats = new Map();

  for (const path of paths) {
    const uniqueIntermediaries = new Set(path.intermediateWallets || []);
    for (const addr of uniqueIntermediaries) {
      if (addr === src || addr === dst) continue;
      if (!stats.has(addr)) {
        stats.set(addr, {
          address: addr,
          shortAddress: shortenAddress(addr),
          pathIds: new Set(),
          incomingTxKeys: new Set(),
          outgoingTxKeys: new Set(),
          incomingCounterparties: new Set(),
          outgoingCounterparties: new Set(),
          supportingEvidenceIds: new Set(),
        });
      }
      const entry = stats.get(addr);
      entry.pathIds.add(path.pathId);

      for (const hop of path.hops || []) {
        if (hop.to === addr) {
          entry.incomingCounterparties.add(hop.from);
          for (const tx of hop.transactions || []) {
            entry.incomingTxKeys.add(tx.txHash || tx.evidenceId);
            entry.supportingEvidenceIds.add(tx.evidenceId);
          }
        }
        if (hop.from === addr) {
          entry.outgoingCounterparties.add(hop.to);
          for (const tx of hop.transactions || []) {
            entry.outgoingTxKeys.add(tx.txHash || tx.evidenceId);
            entry.supportingEvidenceIds.add(tx.evidenceId);
          }
        }
      }
    }
  }

  return Array.from(stats.values())
    .filter((entry) => entry.pathIds.size >= 2)
    .map((entry) => {
      const assessment = riskAssessmentsByWallet[entry.address] || null;
      const connectedTxKeys = new Set([...entry.incomingTxKeys, ...entry.outgoingTxKeys]);
      return {
        address: entry.address,
        shortAddress: entry.shortAddress,
        pathCount: entry.pathIds.size,
        pathIds: Array.from(entry.pathIds),
        transactionCount: connectedTxKeys.size,
        incomingCount: entry.incomingTxKeys.size,
        outgoingCount: entry.outgoingTxKeys.size,
        incomingCounterparties: Array.from(entry.incomingCounterparties),
        outgoingCounterparties: Array.from(entry.outgoingCounterparties),
        supportingEvidenceIds: Array.from(entry.supportingEvidenceIds),
        riskCategory: assessment ? assessment.riskCategory : 'Unknown',
        riskScore: assessment ? assessment.riskScore : null,
        riskAssessment: assessment,
        explorerUrl: getExplorerAddressUrl(blockchain, entry.address),
        disclaimer: SHARED_INTERMEDIARY_DISCLAIMER,
      };
    })
    .sort((a, b) => b.pathCount - a.pathCount || b.transactionCount - a.transactionCount);
}

/**
 * Build Cytoscape-ready network nodes & aggregated wallet-pair edges preserving all tx evidence.
 */
function buildMultiHopGraph({
  sourceWallet,
  destinationWallet,
  paths,
  sharedSet,
  riskAssessmentsByWallet = {},
  blockchain = 'ethereum',
}) {
  const nodeMap = new Map();
  const edgeMap = new Map();

  const ensureNode = (addr) => {
    if (!nodeMap.has(addr)) {
      const role =
        addr === sourceWallet
          ? 'source'
          : addr === destinationWallet
            ? 'destination'
            : sharedSet.has(addr)
              ? 'shared_intermediary'
              : 'intermediary';
      const assessment = riskAssessmentsByWallet[addr] || null;
      nodeMap.set(addr, {
        id: addr,
        address: addr,
        shortAddress: shortenAddress(addr),
        role,
        isSharedIntermediary: sharedSet.has(addr),
        hopDistance: addr === sourceWallet ? 0 : null,
        pathIds: new Set(),
        incomingTxKeys: new Set(),
        outgoingTxKeys: new Set(),
        incomingVolumeByAsset: [],
        outgoingVolumeByAsset: [],
        incomingTxs: [],
        outgoingTxs: [],
        riskAssessment: assessment,
        riskCategory: assessment ? assessment.riskCategory : 'Unknown',
        explorerUrl: getExplorerAddressUrl(blockchain, addr),
      });
    }
    return nodeMap.get(addr);
  };

  // Always include source & destination nodes so the graph renders even on 0-path investigations
  ensureNode(sourceWallet);
  ensureNode(destinationWallet);

  for (const path of paths) {
    for (let i = 0; i < path.wallets.length; i += 1) {
      const addr = path.wallets[i];
      const node = ensureNode(addr);
      node.pathIds.add(path.pathId);
      if (node.hopDistance === null || i < node.hopDistance) {
        node.hopDistance = i;
      }
    }

    for (const hop of path.hops) {
      const edgeKey = `${hop.from}->${hop.to}`;
      if (!edgeMap.has(edgeKey)) {
        edgeMap.set(edgeKey, {
          id: edgeKey,
          source: hop.from,
          target: hop.to,
          txMap: new Map(),
          pathIds: new Set(),
          minHopNumber: hop.hopNumber,
          isSharedEdge: false,
        });
      }
      const edge = edgeMap.get(edgeKey);
      edge.pathIds.add(path.pathId);
      if (hop.hopNumber < edge.minHopNumber) {
        edge.minHopNumber = hop.hopNumber;
      }

      const fromNode = ensureNode(hop.from);
      const toNode = ensureNode(hop.to);

      for (const tx of hop.transactions) {
        const txKey = tx.evidenceId || tx.txHash;
        if (!edge.txMap.has(txKey)) {
          edge.txMap.set(txKey, tx);
        }
        if (!fromNode.outgoingTxKeys.has(txKey)) {
          fromNode.outgoingTxKeys.add(txKey);
          fromNode.outgoingTxs.push(tx);
        }
        if (!toNode.incomingTxKeys.has(txKey)) {
          toNode.incomingTxKeys.add(txKey);
          toNode.incomingTxs.push(tx);
        }
      }
    }
  }

  const allNodes = Array.from(nodeMap.values()).map((n) => ({
    id: n.id,
    address: n.address,
    shortAddress: n.shortAddress,
    role: n.role,
    isSharedIntermediary: n.isSharedIntermediary,
    hopDistance: n.hopDistance,
    pathCount: n.pathIds.size,
    relatedPathIds: Array.from(n.pathIds),
    incomingCount: n.incomingTxKeys.size,
    outgoingCount: n.outgoingTxKeys.size,
    incomingVolumeByAsset: summarizeAmountsByAsset(n.incomingTxs),
    outgoingVolumeByAsset: summarizeAmountsByAsset(n.outgoingTxs),
    riskCategory: n.riskCategory,
    riskAssessment: n.riskAssessment,
    explorerUrl: n.explorerUrl,
  }));

  const allEdges = Array.from(edgeMap.values()).map((e) => {
    const txs = Array.from(e.txMap.values()).sort((a, b) => {
      if (!a.timestamp && !b.timestamp) return 0;
      if (!a.timestamp) return 1;
      if (!b.timestamp) return -1;
      return Date.parse(a.timestamp) - Date.parse(b.timestamp);
    });
    const timestamps = txs.map((t) => t.timestamp).filter(Boolean).sort();
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      txCount: txs.length,
      evidenceIds: txs.map((t) => t.evidenceId),
      pathIds: Array.from(e.pathIds),
      isSharedEdge: e.pathIds.size >= 2,
      minHopNumber: e.minHopNumber,
      amountsByAsset: summarizeAmountsByAsset(txs),
      firstTimestamp: timestamps[0] || null,
      lastTimestamp: timestamps[timestamps.length - 1] || null,
      // Keep primary txHash for backward compatibility with FundFlowTrace reportDataService
      txHash: txs[0]?.txHash || null,
      amount: txs[0]?.amount ?? 0,
      assetSymbol: txs[0]?.assetSymbol || CHAIN_SYMBOLS[blockchain] || 'ETH',
      assetType: txs[0]?.assetType || 'native',
      timestamp: txs[0]?.timestamp || null,
      blockNumber: txs[0]?.blockNumber || null,
      status: txs[0]?.status || 'confirmed',
      transactions: txs,
    };
  });

  const nodesTruncated = allNodes.length > MAX_GRAPH_NODES;
  const edgesTruncated = allEdges.length > MAX_GRAPH_EDGES;

  const keptNodes = allNodes.slice(0, MAX_GRAPH_NODES);
  const keptNodeIds = new Set(keptNodes.map((n) => n.id));
  const keptEdges = allEdges
    .filter((e) => keptNodeIds.has(e.source) && keptNodeIds.has(e.target))
    .slice(0, MAX_GRAPH_EDGES);

  return {
    nodes: keptNodes,
    edges: keptEdges,
    nodesTruncated,
    edgesTruncated,
  };
}

/**
 * Generate an objective, strictly data-driven investigation summary.
 */
function generateInvestigationSummary({
  sourceWallet,
  destinationWallet,
  maxHops,
  paths,
  sharedIntermediaries,
  nodes,
  evidenceReferences,
  riskAssessmentsByWallet = {},
}) {
  const hopDistribution = {};
  for (let h = 1; h <= maxHops; h += 1) {
    hopDistribution[h] = 0;
  }

  let shortestHopCount = null;
  let longestHopCount = null;
  let chronologicalPathCount = 0;

  const intermediarySet = new Set();
  const uniqueWalletSet = new Set([sourceWallet, destinationWallet]);

  for (const p of paths) {
    hopDistribution[p.hopCount] = (hopDistribution[p.hopCount] || 0) + 1;
    if (shortestHopCount === null || p.hopCount < shortestHopCount) shortestHopCount = p.hopCount;
    if (longestHopCount === null || p.hopCount > longestHopCount) longestHopCount = p.hopCount;
    if (p.isChronologicallyOrdered) chronologicalPathCount += 1;
    for (const w of p.wallets) uniqueWalletSet.add(w);
    for (const mid of p.intermediateWallets) intermediarySet.add(mid);
  }

  const riskDistribution = { Critical: 0, High: 0, Medium: 0, Low: 0, Unknown: 0 };
  for (const w of uniqueWalletSet) {
    const assessment = riskAssessmentsByWallet[w];
    const cat = assessment?.riskCategory || 'Unknown';
    if (riskDistribution[cat] !== undefined) riskDistribution[cat] += 1;
    else riskDistribution.Unknown += 1;
  }

  let narrative;
  if (paths.length === 0) {
    narrative = `No transaction path was found between ${shortenAddress(sourceWallet)} and ${shortenAddress(destinationWallet)} within the selected hop depth (${maxHops} hop${maxHops > 1 ? 's' : ''}) and available transaction data.`;
  } else {
    const pathWord = paths.length === 1 ? 'path was' : 'distinct paths were';
    const sharedSentence =
      sharedIntermediaries.length === 0
        ? 'No intermediary wallet appeared in multiple paths.'
        : sharedIntermediaries.length === 1
          ? 'One intermediary wallet appears in multiple paths.'
          : `${sharedIntermediaries.length} intermediary wallets appear in multiple paths.`;
    narrative = `${paths.length} ${pathWord} discovered between the selected source and destination wallets within ${maxHops} hop${maxHops > 1 ? 's' : ''} (shortest: ${shortestHopCount} hop${shortestHopCount > 1 ? 's' : ''}, longest: ${longestHopCount} hop${longestHopCount > 1 ? 's' : ''}). ${sharedSentence} ${evidenceReferences.length} unique transaction evidence reference${evidenceReferences.length === 1 ? '' : 's'} support these observations.`;
  }

  return {
    totalPathsDiscovered: paths.length,
    chronologicalPathCount,
    shortestHopCount,
    longestHopCount,
    totalUniqueWallets: paths.length > 0 ? uniqueWalletSet.size : nodes.length,
    totalIntermediaryWallets: intermediarySet.size,
    sharedIntermediaryCount: sharedIntermediaries.length,
    totalSupportingTransactions: evidenceReferences.length,
    searchDepth: maxHops,
    hopDistribution,
    riskDistribution,
    narrative,
    limitations: [
      CONNECTIVITY_DISCLAIMER,
      TIMESTAMP_DISCLAIMER,
      SHARED_INTERMEDIARY_DISCLAIMER,
      RISK_CONTEXT_DISCLAIMER,
    ],
  };
}

/**
 * Compare 2 or more discovered paths side by side without mixing token units or fabricating scores.
 */
function compareSelectedPaths(paths, selectedPathIds) {
  if (!Array.isArray(selectedPathIds) || selectedPathIds.length < 2) {
    throw new AppError('Select at least two paths to compare.', 400);
  }

  const normalizedIds = Array.from(
    new Set(selectedPathIds.map((id) => String(id).trim()).filter(Boolean))
  );
  if (normalizedIds.length < 2) {
    throw new AppError('Select at least two distinct paths to compare.', 400);
  }

  const found = [];
  const missing = [];
  for (const id of normalizedIds) {
    const match = paths.find((p) => p.pathId.toLowerCase() === id.toLowerCase());
    if (match) found.push(match);
    else missing.push(id);
  }

  if (missing.length > 0) {
    throw new AppError(`Path(s) not found in investigation: ${missing.join(', ')}`, 404);
  }

  // Shared intermediaries present across ALL selected paths
  const intermediaryCounts = new Map();
  for (const p of found) {
    for (const addr of new Set(p.intermediateWallets || [])) {
      intermediaryCounts.set(addr, (intermediaryCounts.get(addr) || 0) + 1);
    }
  }

  const sharedAcrossAll = Array.from(intermediaryCounts.entries())
    .filter(([, count]) => count === found.length)
    .map(([address]) => address);

  const sharedAcrossAnyMultiple = Array.from(intermediaryCounts.entries())
    .filter(([, count]) => count >= 2)
    .map(([address, pathCount]) => ({ address, shortAddress: shortenAddress(address), pathCount }))
    .sort((a, b) => b.pathCount - a.pathCount);

  // Build pairwise wallet overlap matrix
  const pairwiseOverlap = [];
  for (let i = 0; i < found.length; i += 1) {
    for (let j = i + 1; j < found.length; j += 1) {
      const setA = new Set(found[i].intermediateWallets || []);
      const shared = (found[j].intermediateWallets || []).filter((addr) => setA.has(addr));
      pairwiseOverlap.push({
        pathA: found[i].pathId,
        pathB: found[j].pathId,
        sharedIntermediateWallets: Array.from(new Set(shared)),
        sharedCount: new Set(shared).size,
      });
    }
  }

  // Collect all unique asset denominations across compared paths
  const allAssetKeys = new Set();
  for (const p of found) {
    for (const entry of p.amountsByAsset || []) {
      allAssetKeys.add(`${entry.assetType}:${entry.assetSymbol}`);
    }
  }

  const comparedPaths = found.map((p) => {
    const sharedWithOthers = (p.intermediateWallets || []).filter(
      (addr) => (intermediaryCounts.get(addr) || 0) >= 2
    );
    return {
      pathId: p.pathId,
      hopCount: p.hopCount,
      pathLength: p.wallets.length,
      intermediateWalletCount: p.intermediateWalletCount,
      uniqueWalletCount: p.uniqueWalletCount,
      transactionReferenceCount: p.transactionCount,
      firstTransactionTimestamp: p.firstTransactionTimestamp,
      lastTransactionTimestamp: p.lastTransactionTimestamp,
      totalDurationSeconds: p.chronology?.totalDurationSeconds ?? null,
      totalDurationFormatted: p.chronology?.totalDurationFormatted ?? null,
      isChronologicallyOrdered: p.isChronologicallyOrdered,
      interHopGaps: p.chronology?.interHopGaps || [],
      sharedWalletCount: new Set(sharedWithOthers).size,
      sharedWallets: Array.from(new Set(sharedWithOthers)),
      amountsByAsset: p.amountsByAsset || [],
      evidenceComplete: p.evidenceComplete,
      riskCategoryDistribution: p.riskOverview?.categoryDistribution || {
        Critical: 0,
        High: 0,
        Medium: 0,
        Low: 0,
        Unknown: 0,
      },
      walletRiskIndicators: (p.riskOverview?.wallets || []).filter(
        (w) => w.role === 'intermediary' || w.riskCategory !== 'Unknown'
      ),
      wallets: p.wallets,
    };
  });

  return {
    comparedCount: comparedPaths.length,
    pathIds: comparedPaths.map((p) => p.pathId),
    assetDenominations: Array.from(allAssetKeys).map((k) => {
      const [assetType, assetSymbol] = k.split(':');
      return { assetType, assetSymbol };
    }),
    sharedAcrossAllIntermediaries: sharedAcrossAll,
    sharedAcrossMultiplePaths: sharedAcrossAnyMultiple,
    pairwiseOverlap,
    paths: comparedPaths,
    methodologyNote:
      'Values are computed directly from underlying transaction references. Different token denominations are kept separate and never summed. Wallet risk indicators reflect individual stored assessments and are never averaged.',
  };
}

/**
 * Format a saved FundFlowTrace document (mode: 'multi_hop_investigation') into API response shape.
 */
function formatInvestigationDocument(doc) {
  return {
    success: true,
    investigationId: doc._id.toString(),
    traceId: doc._id.toString(),
    mode: doc.mode || 'multi_hop_investigation',
    title: doc.title || null,
    notes: doc.notes || '',
    saved: Boolean(doc.saved),
    status: doc.status || 'completed',
    sourceWallet: doc.sourceWallet,
    destinationWallet: doc.destinationWallet,
    blockchain: doc.blockchain,
    nativeSymbol: CHAIN_SYMBOLS[doc.blockchain] || 'ETH',
    filters: doc.filters || {},
    summary: doc.investigationSummary || {},
    paths: doc.paths || [],
    sharedIntermediaries: doc.sharedIntermediaries || [],
    nodes: doc.nodes || [],
    edges: doc.edges || [],
    evidenceReferences: doc.evidenceReferences || [],
    dataCoverage: doc.dataCoverage || {},
    graphMetrics: doc.graphMetrics || {},
    linkedCaseIds: doc.linkedCaseIds || [],
    performanceWarnings: doc.graphMetrics?.performanceWarnings || [],
    generatedAt: doc.generatedAt ? new Date(doc.generatedAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    limitations: [
      CONNECTIVITY_DISCLAIMER,
      TIMESTAMP_DISCLAIMER,
      SHARED_INTERMEDIARY_DISCLAIMER,
      RISK_CONTEXT_DISCLAIMER,
    ],
  };
}

/**
 * Execute an end-to-end live multi-hop transaction investigation and persist it under FundFlowTrace.
 */
async function runAndPersistMultiHopInvestigation(params, userId) {
  if (!userId) {
    throw new AppError('Authentication is required to run a multi-hop investigation.', 401);
  }

  const config = validateInvestigationParams(params);
  const providerMeta = await collectMultiHopBlockchainData(config);

  const allNormalized = normalizeAndDeduplicateTransactions(
    providerMeta.rawBatches,
    config.nativeSymbol
  );

  const {
    filtered: filteredTxs,
    excludedByDateCount,
    excludedByMinValueCount,
    excludedMissingTimestampOnDateFilter,
  } = filterTransactions(allNormalized.transactions, config);

  const usableTxs = config.includeFailedTransactions
    ? filteredTxs
    : filteredTxs.filter((tx) => tx.status === 'confirmed');

  // Gather addresses for existing Wallet Intelligence / Risk Assessment lookup
  const addressSet = new Set([config.sourceWallet, config.destinationWallet]);
  for (const tx of usableTxs) {
    if (tx.from) addressSet.add(tx.from);
    if (tx.to) addressSet.add(tx.to);
  }

  const riskAssessmentsByWallet = await lookupExistingRiskAssessments(
    Array.from(addressSet),
    config.blockchain,
    userId
  );

  const reasons = [];
  if (providerMeta.anyTruncated) {
    reasons.push('Native transaction history hit the per-wallet retrieval cap for one or more wallets.');
  }
  if (providerMeta.anyTokenTruncated) {
    reasons.push('ERC-20 token transfer history was truncated at the provider cap.');
  }
  if (providerMeta.tokenStatusSummary && providerMeta.tokenStatusSummary !== 'ok') {
    reasons.push(`Token transfer retrieval status: ${providerMeta.tokenStatusSummary}.`);
  }
  if (providerMeta.frontierSkippedCount > 0) {
    reasons.push(
      `${providerMeta.frontierSkippedCount} lower-priority intermediate wallet(s) were not expanded due to API rate-limit and hop-budget safeguards.`
    );
  }
  if (providerMeta.failedFetches.length > 0) {
    reasons.push(
      `${providerMeta.failedFetches.length} wallet query(ies) failed or hit provider rate limits.`
    );
  }
  if (allNormalized.missingTimestampCount > 0) {
    reasons.push(
      `${allNormalized.missingTimestampCount} retrieved transaction(s) lacked valid UTC timestamps.`
    );
  }

  const partialHistory = Boolean(
    providerMeta.anyTruncated ||
      providerMeta.anyTokenTruncated ||
      providerMeta.frontierSkippedCount > 0 ||
      providerMeta.failedFetches.length > 0 ||
      (providerMeta.tokenStatusSummary && providerMeta.tokenStatusSummary !== 'ok')
  );

  const discovery = discoverMultiHopPaths({
    transactions: usableTxs,
    sourceWallet: config.sourceWallet,
    destinationWallet: config.destinationWallet,
    blockchain: config.blockchain,
    providerName: providerMeta.providerName,
    maxHops: config.maxHops,
    maxPaths: config.maxPaths,
    chronologicalOnly: config.chronologicalOnly,
    riskAssessmentsByWallet,
    dataPartial: partialHistory,
  });

  if (discovery.graphMetrics.edgesTruncated || discovery.graphMetrics.nodesTruncated) {
    reasons.push(
      `Network graph display was capped at ${MAX_GRAPH_NODES} nodes and ${MAX_GRAPH_EDGES} edges.`
    );
  }

  const status = discovery.graphMetrics.timedOut
    ? 'timed_out'
    : usableTxs.length === 0
      ? 'insufficient_data'
      : 'completed';

  const dataCoverage = {
    provider: providerMeta.providerName,
    partialHistory,
    reasons,
    walletsQueriedCount: providerMeta.queriedWallets.length,
    queriedWallets: providerMeta.queriedWallets,
    failedWalletFetches: providerMeta.failedFetches,
    frontierWalletsSkipped: providerMeta.frontierSkippedCount,
    totalRetrievedUniqueTransactions: allNormalized.transactions.length,
    duplicatesSkipped: allNormalized.duplicatesSkipped,
    filteredTransactionsCount: filteredTxs.length,
    usableTransactionsCount: usableTxs.length,
    confirmedTransactionsCount: filteredTxs.filter((t) => t.status === 'confirmed').length,
    failedTransactionsCount: allNormalized.failedTransactionsCount,
    missingTimestampCount: allNormalized.missingTimestampCount,
    excludedByDateCount,
    excludedByMinValueCount,
    excludedMissingTimestampOnDateFilter,
    tokenStatus: providerMeta.tokenStatusSummary,
    hasIncompleteEvidence: discovery.evidenceReferences.some((e) => !e.evidenceComplete),
  };

  // Build backward-compatible incoming/outgoing summaries & timeline for Report Center reuse
  const timeline = discovery.evidenceReferences
    .slice()
    .sort((a, b) => {
      if (!a.timestamp && !b.timestamp) return 0;
      if (!a.timestamp) return 1;
      if (!b.timestamp) return -1;
      return Date.parse(a.timestamp) - Date.parse(b.timestamp);
    })
    .slice(0, 300)
    .map((ev) => ({
      id: ev.evidenceId,
      timestamp: ev.timestamp,
      from: ev.from,
      to: ev.to,
      amount: ev.amount,
      assetSymbol: ev.assetSymbol,
      assetType: ev.assetType,
      txHash: ev.txHash,
      blockNumber: ev.blockNumber,
      status: ev.status,
      direction:
        ev.from === config.sourceWallet
          ? 'outgoing'
          : ev.to === config.sourceWallet
            ? 'incoming'
            : 'intermediate',
    }));

  const graphMetrics = {
    ...discovery.graphMetrics,
    performanceWarnings: discovery.performanceWarnings,
  };

  const doc = await FundFlowTrace.create({
    userId,
    mode: 'multi_hop_investigation',
    title: params.title ? String(params.title).trim().slice(0, 180) : null,
    notes: params.notes ? String(params.notes).trim().slice(0, 4000) : '',
    saved: false,
    status,
    sourceWallet: config.sourceWallet,
    destinationWallet: config.destinationWallet,
    blockchain: config.blockchain,
    filters: {
      maxHops: config.maxHops,
      startDate: config.normalizedStart,
      endDate: config.normalizedEnd,
      minimumValue: config.minimumValue,
      traceDirection: 'both',
      timeRangePreset: config.timeRangePreset,
      chronologicalOnly: config.chronologicalOnly,
    },
    nodes: discovery.nodes,
    edges: discovery.edges,
    paths: discovery.paths,
    sharedIntermediaries: discovery.sharedIntermediaries,
    evidenceReferences: discovery.evidenceReferences,
    investigationSummary: discovery.investigationSummary,
    graphMetrics,
    timeline,
    incomingSummary: {
      totalTransactions: discovery.evidenceReferences.filter(
        (e) => e.to === config.sourceWallet
      ).length,
    },
    outgoingSummary: {
      totalTransactions: discovery.evidenceReferences.filter(
        (e) => e.from === config.sourceWallet
      ).length,
    },
    unusualMovements: {
      findings: discovery.sharedIntermediaries.map((s, idx) => ({
        id: `shared-${idx + 1}`,
        patternType: 'shared_intermediary',
        patternName: 'Shared Intermediary Wallet',
        severity: s.riskCategory === 'Critical' || s.riskCategory === 'High' ? 'High' : 'Low',
        relevantWallets: [s.address],
        relatedTxHashes: s.supportingEvidenceIds,
        explanation: `${s.shortAddress} appears across ${s.pathCount} discovered path(s). ${SHARED_INTERMEDIARY_DISCLAIMER}`,
      })),
      insufficientDataNotices: dataCoverage.reasons,
    },
    dataCoverage,
    generatedAt: new Date(),
  });

  return formatInvestigationDocument(doc);
}

/**
 * Retrieve a single owned multi-hop investigation document.
 */
async function findOwnedInvestigation(id, userId) {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid investigation ID format.', 400);
  }
  const doc = await FundFlowTrace.findById(id);
  if (!doc) {
    throw new AppError('Multi-hop investigation not found.', 404);
  }
  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this investigation.', 403);
  }
  if (doc.mode && doc.mode !== 'multi_hop_investigation') {
    throw new AppError('Referenced record is not a multi-hop investigation.', 404);
  }
  return doc;
}

/**
 * Link a saved multi-hop investigation to an existing Investigation Case using FundFlowTrace ref.
 */
async function linkInvestigationToCase({ investigationId, caseId, notes = '', user }) {
  const doc = await findOwnedInvestigation(investigationId, user._id);
  const caseDoc = await InvestigationCase.findOne({
    $or: [{ caseId: String(caseId).trim().toUpperCase() }, ...(isValidObjectId(caseId) ? [{ _id: caseId }] : [])],
    isDeleted: { $ne: true },
  });
  if (!caseDoc) {
    throw new AppError('Investigation case not found.', 404);
  }
  if (caseDoc.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to modify this investigation case.', 403);
  }

  const alreadyLinked = (caseDoc.fundFlowReferences || []).some(
    (ref) => ref.traceId.toString() === doc._id.toString()
  );

  if (!alreadyLinked && typeof attachFundFlowToCase === 'function') {
    await attachFundFlowToCase(caseDoc.caseId, user, {
      traceId: doc._id.toString(),
      notes:
        notes ||
        `Linked multi-hop investigation (${doc.paths?.length || 0} path(s), ${doc.sharedIntermediaries?.length || 0} shared intermediary wallet(s)).`,
    });
  } else if (!alreadyLinked) {
    caseDoc.fundFlowReferences.push({
      traceId: doc._id,
      notes:
        notes ||
        `Linked multi-hop investigation (${doc.paths?.length || 0} path(s)).`,
      addedBy: user._id,
      addedAt: new Date(),
    });
    await caseDoc.save();
  }

  if (!Array.isArray(doc.linkedCaseIds)) doc.linkedCaseIds = [];
  if (!doc.linkedCaseIds.includes(caseDoc.caseId)) {
    doc.linkedCaseIds.push(caseDoc.caseId);
    await doc.save();
  }

  return {
    investigationId: doc._id.toString(),
    caseId: caseDoc.caseId,
    caseTitle: caseDoc.title,
    alreadyLinked,
  };
}

/**
 * Expand a single wallet's direct connections using the existing blockchainService provider.
 */
async function expandWalletConnections({ address, blockchain = 'ethereum' }) {
  const check = isValidWalletAddress(address || '', blockchain);
  if (!check.valid) {
    throw new AppError(check.error, 400);
  }
  if (!isLiveChainSupported(blockchain)) {
    throw new AppError(
      `Live wallet expansion is currently supported for Ethereum Mainnet only.`,
      400
    );
  }

  const detail = await fetchWalletTransactionsDetailed(check.normalized, blockchain, {
    includeTokenTransfers: true,
  });
  const nativeSymbol = CHAIN_SYMBOLS[blockchain] || 'ETH';
  const normalized = normalizeAndDeduplicateTransactions([detail], nativeSymbol);
  const confirmed = normalized.transactions.filter((t) => t.status === 'confirmed').slice(0, 40);
  const registry = createEvidenceRegistry(blockchain, detail.provider || 'unknown');
  const pairMap = new Map();

  for (const tx of confirmed) {
    if (!tx.from || !tx.to || tx.from === tx.to) continue;
    const key = `${tx.from}->${tx.to}`;
    if (!pairMap.has(key)) {
      pairMap.set(key, {
        id: key,
        source: tx.from,
        target: tx.to,
        transactions: [],
      });
    }
    pairMap.get(key).transactions.push(registry.register(tx));
  }

  const neighborAddresses = new Set();
  const edges = Array.from(pairMap.values()).map((e) => {
    neighborAddresses.add(e.source);
    neighborAddresses.add(e.target);
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      txCount: e.transactions.length,
      evidenceIds: e.transactions.map((t) => t.evidenceId),
      amountsByAsset: summarizeAmountsByAsset(e.transactions),
      transactions: e.transactions,
      pathIds: [],
      isSharedEdge: false,
      minHopNumber: 1,
    };
  });

  neighborAddresses.delete(check.normalized);
  const nodes = Array.from(neighborAddresses).slice(0, 20).map((addr) => ({
    id: addr,
    address: addr,
    shortAddress: shortenAddress(addr),
    role: 'intermediary',
    isSharedIntermediary: false,
    hopDistance: null,
    pathCount: 0,
    relatedPathIds: [],
    incomingCount: edges.filter((e) => e.target === addr).reduce((s, e) => s + e.txCount, 0),
    outgoingCount: edges.filter((e) => e.source === addr).reduce((s, e) => s + e.txCount, 0),
    incomingVolumeByAsset: [],
    outgoingVolumeByAsset: [],
    riskCategory: 'Unknown',
    riskAssessment: null,
    explorerUrl: getExplorerAddressUrl(blockchain, addr),
  }));

  return {
    expandedAddress: check.normalized,
    nodes,
    edges: edges.filter(
      (e) =>
        (e.source === check.normalized && nodes.some((n) => n.id === e.target)) ||
        (e.target === check.normalized && nodes.some((n) => n.id === e.source))
    ),
    truncated: Boolean(detail.truncated || normalized.transactions.length > 40),
  };
}

module.exports = {
  DEFAULT_MAX_HOPS,
  MAX_ALLOWED_HOPS,
  DEFAULT_MAX_PATHS,
  MAX_ALLOWED_PATHS,
  CONNECTIVITY_DISCLAIMER,
  TIMESTAMP_DISCLAIMER,
  SHARED_INTERMEDIARY_DISCLAIMER,
  RISK_CONTEXT_DISCLAIMER,
  validateInvestigationParams,
  summarizeAmountsByAsset,
  buildDirectedPairGraph,
  analyzePathChronology,
  discoverMultiHopPaths,
  detectSharedIntermediaries,
  buildMultiHopGraph,
  generateInvestigationSummary,
  compareSelectedPaths,
  formatInvestigationDocument,
  runAndPersistMultiHopInvestigation,
  findOwnedInvestigation,
  linkInvestigationToCase,
  expandWalletConnections,
};
