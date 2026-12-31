const crypto = require('crypto');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const WalletAnalysis = require('../models/WalletAnalysis');
const ContractAnalysis = require('../models/ContractAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');
const { normalizeAndDeduplicateTransactions } = require('./fundFlowService');
const { notifyRelationshipAlerts } = require('./notificationService');
const {
  validateRelationshipAnalyzeInput,
  resolveThresholds,
} = require('../utils/walletRelationshipValidation');

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const MAX_FRONTIER_PER_HOP = 6;
const MAX_WALLETS_QUERIED = 18;
const MAX_GRAPH_NODES = 120;
const MAX_GRAPH_EDGES = 300;
const MAX_SHARED_COUNTERPARTIES = 100;
const MAX_REPEATED_RELATIONSHIPS = 100;
const MAX_DETECTED_PATTERNS = 60;
const MAX_TX_RETRIES = 2;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const INVESTIGATION_DISCLAIMER =
  'Relationship indicators and detected interaction patterns reflect deterministic graph and statistical observations over retrieved public transactions. Shared counterparties, repeated interactions, or sequential paths do not prove common ownership, coordination, or illicit intent.';

const inFlightAnalyses = new Map();

function shortenAddress(address = '', startChars = 6, endChars = 4) {
  if (!address) return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

function roundAmount(value, decimals = 8) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 0;
  return Number(Number(value).toFixed(decimals));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableProviderError(err) {
  if (!err) return false;
  if (err.statusCode === 429 || err.statusCode === 502 || err.statusCode === 503) {
    return true;
  }
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('rate limit') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

async function fetchWalletWithRetry(address, blockchain, stats) {
  let lastError;
  for (let attempt = 0; attempt <= MAX_TX_RETRIES; attempt += 1) {
    try {
      return await fetchWalletTransactionsDetailed(address, blockchain, {
        includeTokenTransfers: true,
      });
    } catch (err) {
      lastError = err;
      if (err.statusCode === 429) {
        stats.rateLimited = true;
      }
      if (attempt < MAX_TX_RETRIES && isRetryableProviderError(err)) {
        stats.retriesPerformed += 1;
        // Brief deterministic backoff during rate-limit/transient failures (skipped in tests if mocked to throw immediately? keep tiny in test)
        const delayMs = process.env.NODE_ENV === 'test' ? 5 : 250 * (attempt + 1);
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Collect transactions up to `depth` hops from rootWalletAddress without fetching any wallet twice.
 */
async function collectRelationshipNetworkData({ rootWalletAddress, blockchain, depth, nativeSymbol }) {
  const fetchedByWallet = new Map();
  const failedFetches = [];
  const rawBatches = [];
  const stats = {
    providerName: 'unknown',
    anyTruncated: false,
    anyTokenTruncated: false,
    tokenStatusSummary: 'ok',
    frontierSkippedCount: 0,
    rateLimited: false,
    retriesPerformed: 0,
  };

  const fetchOne = async (walletAddr, isRoot = false) => {
    const normalized = walletAddr.toLowerCase();
    if (fetchedByWallet.has(normalized)) {
      return fetchedByWallet.get(normalized);
    }

    try {
      const detail = await fetchWalletWithRetry(normalized, blockchain, stats);
      stats.providerName = detail.provider || stats.providerName;
      if (detail.truncated) stats.anyTruncated = true;
      if (detail.tokenTruncated) stats.anyTokenTruncated = true;
      if (detail.tokenStatus && detail.tokenStatus !== 'ok' && stats.tokenStatusSummary === 'ok') {
        stats.tokenStatusSummary = detail.tokenStatus;
      }
      const record = { address: normalized, detail };
      fetchedByWallet.set(normalized, record);
      rawBatches.push(detail);
      return record;
    } catch (err) {
      if (isRoot) {
        throw err;
      }
      failedFetches.push({
        address: normalized,
        reason: err.message || 'Provider error during relationship expansion',
      });
      return null;
    }
  };

  // Depth 0: Always fetch root wallet
  await fetchOne(rootWalletAddress, true);

  // For depth >= 2, expand top 1-hop neighbors (and up to depth - 1 frontier levels)
  // so 2-hop / 3-hop connections and shared counterparties among neighbors are observed.
  let currentFrontier = new Set([rootWalletAddress]);
  for (let hop = 1; hop < depth; hop += 1) {
    if (fetchedByWallet.size >= MAX_WALLETS_QUERIED) {
      break;
    }

    const { transactions: normSoFar } = normalizeAndDeduplicateTransactions(rawBatches, nativeSymbol);
    const candidateStats = new Map();

    for (const tx of normSoFar) {
      if (tx.status !== 'confirmed') continue;
      if (tx.from === ZERO_ADDRESS || tx.to === ZERO_ADDRESS || tx.from === tx.to) continue;

      let neighbor = null;
      if (currentFrontier.has(tx.from) && !fetchedByWallet.has(tx.to)) {
        neighbor = tx.to;
      } else if (currentFrontier.has(tx.to) && !fetchedByWallet.has(tx.from)) {
        neighbor = tx.from;
      }

      if (!neighbor) continue;

      const entry = candidateStats.get(neighbor) || {
        address: neighbor,
        txCount: 0,
        score: 0,
      };
      entry.txCount += 1;
      entry.score += 1 + (tx.assetType === 'native' ? Math.min(tx.amount, 50) * 0.5 : 0.25);
      candidateStats.set(neighbor, entry);
    }

    const sortedCandidates = Array.from(candidateStats.values()).sort(
      (a, b) => b.txCount - a.txCount || b.score - a.score
    );
    const remainingBudget = Math.max(0, MAX_WALLETS_QUERIED - fetchedByWallet.size);
    const toQuery = sortedCandidates.slice(0, Math.min(MAX_FRONTIER_PER_HOP, remainingBudget));

    if (sortedCandidates.length > toQuery.length) {
      stats.frontierSkippedCount += sortedCandidates.length - toQuery.length;
    }

    if (toQuery.length === 0) break;

    const nextFrontier = new Set();
    for (const candidate of toQuery) {
      const res = await fetchOne(candidate.address, false);
      if (res) {
        nextFrontier.add(candidate.address);
      }
    }
    currentFrontier = nextFrontier;
  }

  return {
    providerName: stats.providerName,
    rawBatches,
    queriedWallets: Array.from(fetchedByWallet.keys()),
    failedFetches,
    anyTruncated: stats.anyTruncated,
    anyTokenTruncated: stats.anyTokenTruncated,
    tokenStatusSummary: stats.tokenStatusSummary,
    frontierSkippedCount: stats.frontierSkippedCount,
    rateLimited: stats.rateLimited,
    retriesPerformed: stats.retriesPerformed,
  };
}

function aggregateVolumeByAsset(txList) {
  const map = new Map();
  for (const tx of txList) {
    const key = `${tx.assetType}:${tx.assetSymbol}:${tx.tokenAddress || ''}`;
    const current = map.get(key) || {
      symbol: tx.assetSymbol,
      assetType: tx.assetType,
      tokenAddress: tx.tokenAddress || null,
      totalVolume: 0,
      txCount: 0,
    };
    current.totalVolume = roundAmount(current.totalVolume + (Number(tx.amount) || 0), 8);
    current.txCount += 1;
    map.set(key, current);
  }
  return Array.from(map.values()).sort((a, b) => b.txCount - a.txCount || b.totalVolume - a.totalVolume);
}

/**
 * Compute BFS hop distances from rootWalletAddress over confirmed non-zero, non-self transactions.
 * Only retain nodes and edges within `depth` hops.
 */
function buildDepthLimitedNetwork(transactions, rootWalletAddress, depth) {
  const validTxs = transactions.filter(
    (tx) =>
      tx.from &&
      tx.to &&
      tx.from !== ZERO_ADDRESS &&
      tx.to !== ZERO_ADDRESS &&
      tx.from !== tx.to
  );
  const confirmedTxs = validTxs.filter((tx) => tx.status === 'confirmed');
  const failedTxs = validTxs.filter((tx) => tx.status === 'failed');

  const undirectedAdj = new Map();
  const addAdj = (u, v) => {
    if (!undirectedAdj.has(u)) undirectedAdj.set(u, new Set());
    undirectedAdj.get(u).add(v);
  };
  for (const tx of confirmedTxs) {
    addAdj(tx.from, tx.to);
    addAdj(tx.to, tx.from);
  }

  const hopDistances = new Map([[rootWalletAddress, 0]]);
  const queue = [rootWalletAddress];
  while (queue.length > 0) {
    const curr = queue.shift();
    const d = hopDistances.get(curr);
    if (d >= depth) continue;
    for (const next of undirectedAdj.get(curr) || []) {
      if (!hopDistances.has(next)) {
        hopDistances.set(next, d + 1);
        queue.push(next);
      }
    }
  }

  // Keep confirmed transactions where both endpoints lie within `depth`
  // (and at least one endpoint is strictly < depth, or both are at <= depth when connected by fetched wallets).
  const reachableConfirmed = confirmedTxs.filter((tx) => {
    const dFrom = hopDistances.get(tx.from);
    const dTo = hopDistances.get(tx.to);
    return dFrom !== undefined && dTo !== undefined && dFrom <= depth && dTo <= depth;
  });

  const reachableFailed = failedTxs.filter((tx) => {
    const dFrom = hopDistances.get(tx.from);
    const dTo = hopDistances.get(tx.to);
    return dFrom !== undefined && dTo !== undefined && dFrom <= depth && dTo <= depth;
  });

  // Prioritize nodes if very large graph: sort by hopDistance asc, then degree desc
  const degreeCounts = new Map();
  for (const tx of reachableConfirmed) {
    degreeCounts.set(tx.from, (degreeCounts.get(tx.from) || 0) + 1);
    degreeCounts.set(tx.to, (degreeCounts.get(tx.to) || 0) + 1);
  }

  const allNodeAddrs = Array.from(hopDistances.keys()).sort((a, b) => {
    if (a === rootWalletAddress) return -1;
    if (b === rootWalletAddress) return 1;
    const dA = hopDistances.get(a) ?? 99;
    const dB = hopDistances.get(b) ?? 99;
    if (dA !== dB) return dA - dB;
    return (degreeCounts.get(b) || 0) - (degreeCounts.get(a) || 0);
  });

  const nodesTruncated = allNodeAddrs.length > MAX_GRAPH_NODES;
  const keptNodeSet = new Set(allNodeAddrs.slice(0, MAX_GRAPH_NODES));

  const scopedConfirmed = reachableConfirmed.filter(
    (tx) => keptNodeSet.has(tx.from) && keptNodeSet.has(tx.to)
  );
  const scopedFailed = reachableFailed.filter(
    (tx) => keptNodeSet.has(tx.from) && keptNodeSet.has(tx.to)
  );

  return {
    hopDistances,
    keptNodeAddresses: Array.from(keptNodeSet),
    nodesTruncated,
    totalDiscoveredNodes: allNodeAddrs.length,
    scopedConfirmed,
    scopedFailed,
  };
}

/**
 * Aggregate directed wallet-pair edges while tracking failed counts, contract interaction hints, and timestamps.
 */
function buildRelationshipEdges({
  scopedConfirmed,
  scopedFailed,
  rootWalletAddress,
  hopDistances,
}) {
  const directedMap = new Map();

  for (const tx of scopedConfirmed) {
    const key = `${tx.from}->${tx.to}`;
    if (!directedMap.has(key)) {
      directedMap.set(key, {
        id: key,
        source: tx.from,
        target: tx.to,
        confirmedTxs: [],
        failedTxCount: 0,
        contractInteractionCount: 0,
      });
    }
    const bucket = directedMap.get(key);
    bucket.confirmedTxs.push(tx);
    if (tx.isContractInteraction) {
      bucket.contractInteractionCount += 1;
    }
  }

  for (const tx of scopedFailed) {
    const key = `${tx.from}->${tx.to}`;
    if (directedMap.has(key)) {
      directedMap.get(key).failedTxCount += 1;
    }
  }

  const allDirectedKeys = new Set(directedMap.keys());
  const edgeRecords = [];

  for (const bucket of directedMap.values()) {
    const hasReverse = allDirectedKeys.has(`${bucket.target}->${bucket.source}`);
    const validTs = bucket.confirmedTxs
      .filter((t) => !t.timestampMissing && t.timestampMs !== null)
      .sort((a, b) => a.timestampMs - b.timestampMs);

    const direction =
      bucket.source === rootWalletAddress
        ? 'outgoing'
        : bucket.target === rootWalletAddress
          ? 'incoming'
          : 'between_connected';

    const hopDistance = Math.max(
      hopDistances.get(bucket.source) ?? 1,
      hopDistances.get(bucket.target) ?? 1
    );

    const sortedRecent = [...bucket.confirmedTxs].sort(
      (a, b) => (b.timestampMs || 0) - (a.timestampMs || 0)
    );

    edgeRecords.push({
      id: bucket.id,
      source: bucket.source,
      target: bucket.target,
      txCount: bucket.confirmedTxs.length,
      failedTxCount: bucket.failedTxCount,
      direction,
      isReciprocal: hasReverse,
      hopDistance,
      volumeByAsset: aggregateVolumeByAsset(bucket.confirmedTxs),
      firstInteractionAt: validTs[0]?.timestamp || null,
      lastInteractionAt: validTs[validTs.length - 1]?.timestamp || null,
      contractInteractionCount: bucket.contractInteractionCount,
      sampleTxHashes: sortedRecent.slice(0, 10).map((t) => t.hash),
      txTimestamps: validTs.slice(0, 50).map((t) => t.timestamp),
    });
  }

  edgeRecords.sort((a, b) => b.txCount - a.txCount || a.hopDistance - b.hopDistance);
  const edgesTruncated = edgeRecords.length > MAX_GRAPH_EDGES;

  return {
    edges: edgeRecords.slice(0, MAX_GRAPH_EDGES),
    edgesTruncated,
    totalEdgeCount: edgeRecords.length,
  };
}

/**
 * Identify shared third-party counterparties:
 * If Wallet A interacts with Wallet C and Wallet B interacts with Wallet C (A != B != C),
 * identify C as a shared counterparty between A and B.
 */
function detectSharedCounterparties({
  scopedConfirmed,
  rootWalletAddress,
  riskAssessmentsByWallet,
}) {
  // Map counterparty C -> Map<wallet W, { outgoingToC: tx[], incomingFromC: tx[] }>
  const counterpartyAdj = new Map();

  const ensureEntry = (cp, wallet) => {
    if (!counterpartyAdj.has(cp)) counterpartyAdj.set(cp, new Map());
    const walletMap = counterpartyAdj.get(cp);
    if (!walletMap.has(wallet)) {
      walletMap.set(wallet, { outgoingToC: [], incomingFromC: [] });
    }
    return walletMap.get(wallet);
  };

  for (const tx of scopedConfirmed) {
    // tx.from -> tx.to:
    // From perspective of `tx.from`, `tx.to` is a counterparty (outgoing from `tx.from` to `tx.to`).
    ensureEntry(tx.to, tx.from).outgoingToC.push(tx);
    // From perspective of `tx.to`, `tx.from` is a counterparty (incoming from `tx.from` to `tx.to`).
    ensureEntry(tx.from, tx.to).incomingFromC.push(tx);
  }

  const sharedTriplets = [];
  const sharedCounterpartyAddressSet = new Set();
  const sharedCountByWallet = new Map();

  for (const [counterparty, walletMap] of counterpartyAdj.entries()) {
    const interactingWallets = Array.from(walletMap.keys()).filter(
      (w) => w !== counterparty
    );
    if (interactingWallets.length < 2) continue;

    // Sort wallets so rootWalletAddress appears first when present, then by interaction count desc
    interactingWallets.sort((a, b) => {
      if (a === rootWalletAddress) return -1;
      if (b === rootWalletAddress) return 1;
      const aTotal =
        walletMap.get(a).outgoingToC.length + walletMap.get(a).incomingFromC.length;
      const bTotal =
        walletMap.get(b).outgoingToC.length + walletMap.get(b).incomingFromC.length;
      return bTotal - aTotal;
    });

    // Cap per-hub pairing to avoid O(N^2) explosion on ultra-high-degree hubs while capturing top active pairs
    const cappedWallets = interactingWallets.slice(0, 14);
    let addedForCounterparty = false;

    for (let i = 0; i < cappedWallets.length; i += 1) {
      for (let j = i + 1; j < cappedWallets.length; j += 1) {
        const walletA = cappedWallets[i];
        const walletB = cappedWallets[j];
        const statsA = walletMap.get(walletA);
        const statsB = walletMap.get(walletB);

        const allTxs = [
          ...statsA.outgoingToC,
          ...statsA.incomingFromC,
          ...statsB.outgoingToC,
          ...statsB.incomingFromC,
        ];
        const aTotal = statsA.outgoingToC.length + statsA.incomingFromC.length;
        const bTotal = statsB.outgoingToC.length + statsB.incomingFromC.length;
        const incomingInteractions = statsA.outgoingToC.length + statsB.outgoingToC.length; // incoming to C
        const outgoingInteractions = statsA.incomingFromC.length + statsB.incomingFromC.length; // outgoing from C

        let direction = 'Mixed / Bidirectional';
        if (incomingInteractions > 0 && outgoingInteractions === 0) {
          direction = 'Both Outgoing to Counterparty';
        } else if (outgoingInteractions > 0 && incomingInteractions === 0) {
          direction = 'Both Incoming from Counterparty';
        }

        const validTs = allTxs
          .filter((t) => !t.timestampMissing && t.timestampMs !== null)
          .sort((a, b) => a.timestampMs - b.timestampMs);

        const cpRisk = riskAssessmentsByWallet[counterparty] || null;
        const aRisk = riskAssessmentsByWallet[walletA] || null;
        const bRisk = riskAssessmentsByWallet[walletB] || null;

        sharedTriplets.push({
          id: `${walletA}:${walletB}:${counterparty}`,
          walletA,
          walletB,
          sharedCounterparty: counterparty,
          interactionCount: aTotal + bTotal,
          walletAInteractions: {
            total: aTotal,
            outgoingToCounterparty: statsA.outgoingToC.length,
            incomingFromCounterparty: statsA.incomingFromC.length,
            volumeByAsset: aggregateVolumeByAsset([
              ...statsA.outgoingToC,
              ...statsA.incomingFromC,
            ]),
          },
          walletBInteractions: {
            total: bTotal,
            outgoingToCounterparty: statsB.outgoingToC.length,
            incomingFromCounterparty: statsB.incomingFromC.length,
            volumeByAsset: aggregateVolumeByAsset([
              ...statsB.outgoingToC,
              ...statsB.incomingFromC,
            ]),
          },
          incomingInteractions,
          outgoingInteractions,
          direction,
          firstInteractionAt: validTs[0]?.timestamp || null,
          lastInteractionAt: validTs[validTs.length - 1]?.timestamp || null,
          volumeByAsset: aggregateVolumeByAsset(allTxs),
          existingRiskCategory: cpRisk?.riskCategory || 'Not Analyzed',
          existingRiskScore: cpRisk?.riskScore ?? null,
          existingAnalysisId: cpRisk?.analysisId || null,
          walletARiskCategory: aRisk?.riskCategory || 'Not Analyzed',
          walletBRiskCategory: bRisk?.riskCategory || 'Not Analyzed',
          txHashes: Array.from(new Set(allTxs.map((t) => t.hash))).slice(0, 10),
        });

        addedForCounterparty = true;
        sharedCountByWallet.set(walletA, (sharedCountByWallet.get(walletA) || 0) + 1);
        sharedCountByWallet.set(walletB, (sharedCountByWallet.get(walletB) || 0) + 1);
      }
    }

    if (addedForCounterparty) {
      sharedCounterpartyAddressSet.add(counterparty);
    }
  }

  sharedTriplets.sort((a, b) => {
    const aRoot = a.walletA === rootWalletAddress || a.walletB === rootWalletAddress ? 1 : 0;
    const bRoot = b.walletA === rootWalletAddress || b.walletB === rootWalletAddress ? 1 : 0;
    if (aRoot !== bRoot) return bRoot - aRoot;
    return b.interactionCount - a.interactionCount;
  });

  return {
    sharedCounterparties: sharedTriplets.slice(0, MAX_SHARED_COUNTERPARTIES),
    totalSharedPairs: sharedTriplets.length,
    sharedCounterpartyAddresses: Array.from(sharedCounterpartyAddressSet),
    sharedCountByWallet,
  };
}

/**
 * Analyze repeated and reciprocal wallet-pair interactions using transparent, configurable thresholds.
 */
function detectRepeatedRelationships({ scopedConfirmed, scopedFailed, thresholds }) {
  const pairMap = new Map();

  for (const tx of scopedConfirmed) {
    const [walletA, walletB] = tx.from < tx.to ? [tx.from, tx.to] : [tx.to, tx.from];
    const pairKey = `${walletA}<->${walletB}`;
    if (!pairMap.has(pairKey)) {
      pairMap.set(pairKey, {
        pairKey,
        walletA,
        walletB,
        aToBTxs: [],
        bToATxs: [],
        allTxs: [],
        failedCount: 0,
      });
    }
    const bucket = pairMap.get(pairKey);
    bucket.allTxs.push(tx);
    if (tx.from === walletA) bucket.aToBTxs.push(tx);
    else bucket.bToATxs.push(tx);
  }

  for (const tx of scopedFailed) {
    const [walletA, walletB] = tx.from < tx.to ? [tx.from, tx.to] : [tx.to, tx.from];
    const pairKey = `${walletA}<->${walletB}`;
    if (pairMap.has(pairKey)) {
      pairMap.get(pairKey).failedCount += 1;
    }
  }

  const results = [];
  const shortWindowSec = thresholds.shortIntervalMinutes * 60;

  for (const bucket of pairMap.values()) {
    const totalCount = bucket.allTxs.length;
    const aToBCount = bucket.aToBTxs.length;
    const bToACount = bucket.bToATxs.length;
    const isReciprocal =
      aToBCount >= thresholds.minReciprocalCount &&
      bToACount >= thresholds.minReciprocalCount;
    const reciprocalCount = isReciprocal ? Math.min(aToBCount, bToACount) : 0;

    const validTsTxs = bucket.allTxs
      .filter((t) => !t.timestampMissing && t.timestampMs !== null)
      .sort((a, b) => a.timestampMs - b.timestampMs);

    let averageIntervalSeconds = null;
    let minIntervalSeconds = null;
    let maxIntervalSeconds = null;
    let shortPeriodBurstCount = 0;
    let frequencyPerDay = null;
    let frequencySpikeRatio = null;

    if (validTsTxs.length >= 2) {
      const intervals = [];
      for (let i = 1; i < validTsTxs.length; i += 1) {
        const diffSec = Math.max(
          0,
          Math.round((validTsTxs[i].timestampMs - validTsTxs[i - 1].timestampMs) / 1000)
        );
        intervals.push(diffSec);
        if (diffSec <= shortWindowSec) {
          shortPeriodBurstCount += 1;
        }
      }
      const sumIntervals = intervals.reduce((acc, v) => acc + v, 0);
      averageIntervalSeconds = Math.round(sumIntervals / intervals.length);
      minIntervalSeconds = Math.min(...intervals);
      maxIntervalSeconds = Math.max(...intervals);

      const spanMs =
        validTsTxs[validTsTxs.length - 1].timestampMs - validTsTxs[0].timestampMs;
      const spanDays = Math.max(spanMs / DAY_MS, 1 / 24);
      frequencyPerDay = roundAmount(validTsTxs.length / spanDays, 2);

      const dailyBuckets = new Map();
      for (const tx of validTsTxs) {
        const day = new Date(tx.timestampMs).toISOString().slice(0, 10);
        dailyBuckets.set(day, (dailyBuckets.get(day) || 0) + 1);
      }
      if (dailyBuckets.size >= 3) {
        const counts = Array.from(dailyBuckets.values());
        const peakDay = Math.max(...counts);
        const avgDaily = validTsTxs.length / dailyBuckets.size;
        if (avgDaily > 0) {
          frequencySpikeRatio = roundAmount(peakDay / avgDaily, 2);
        }
      }
    }

    const smallValueRepeatedCount = bucket.allTxs.filter((tx) => {
      if (tx.amount <= 0) return false;
      if (tx.assetType === 'native') {
        return tx.amount <= thresholds.smallValueEthThreshold;
      }
      return tx.amount <= thresholds.smallValueTokenThreshold;
    }).length;

    const indicatorFlags = [];
    if (
      totalCount >= thresholds.repeatedMinCount &&
      (shortPeriodBurstCount >= 2 || (frequencyPerDay !== null && frequencyPerDay >= 5))
    ) {
      indicatorFlags.push('High-Frequency Interactions');
    }
    if (smallValueRepeatedCount >= thresholds.repeatedMinCount) {
      indicatorFlags.push('Repeated Small-Value Transfers');
    }
    if (isReciprocal && totalCount >= 2) {
      indicatorFlags.push('Reciprocal Transaction Pattern');
    }
    if (
      frequencySpikeRatio !== null &&
      frequencySpikeRatio >= thresholds.highFrequencyDailyMultiplier &&
      totalCount >= 4
    ) {
      indicatorFlags.push('Sudden Frequency Increase');
    }
    if (shortPeriodBurstCount >= 2) {
      indicatorFlags.push('Short-Period Repeated Burst');
    }

    const qualifies =
      totalCount >= thresholds.repeatedMinCount ||
      isReciprocal ||
      indicatorFlags.length > 0;

    if (!qualifies) continue;

    const evidenceParts = [
      `${totalCount} confirmed interaction(s) (${aToBCount} A→B, ${bToACount} B→A)`,
    ];
    if (averageIntervalSeconds !== null) {
      evidenceParts.push(`avg interval ${averageIntervalSeconds}s`);
    }
    if (shortPeriodBurstCount > 0) {
      evidenceParts.push(
        `${shortPeriodBurstCount} consecutive transfer(s) within ${thresholds.shortIntervalMinutes} min`
      );
    }
    if (smallValueRepeatedCount >= thresholds.repeatedMinCount) {
      evidenceParts.push(`${smallValueRepeatedCount} small-value transfer(s)`);
    }

    results.push({
      pairKey: bucket.pairKey,
      walletA: bucket.walletA,
      walletB: bucket.walletB,
      transactionCount: totalCount,
      failedCount: bucket.failedCount,
      aToBCount,
      bToACount,
      isReciprocal,
      reciprocalCount,
      frequencyPerDay,
      averageIntervalSeconds,
      minIntervalSeconds,
      maxIntervalSeconds,
      frequencySpikeRatio,
      shortPeriodBurstCount,
      smallValueRepeatedCount,
      volumeByAsset: aggregateVolumeByAsset(bucket.allTxs),
      indicatorFlags,
      firstInteractionAt: validTsTxs[0]?.timestamp || null,
      lastInteractionAt: validTsTxs[validTsTxs.length - 1]?.timestamp || null,
      evidenceSummary:
        indicatorFlags.length > 0
          ? `${evidenceParts.join('; ')}. Potential behavioral indicator only.`
          : `${evidenceParts.join('; ')}. Normal repeated transfer volume without additional anomaly triggers.`,
      sampleTxHashes: [...bucket.allTxs]
        .sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0))
        .slice(0, 8)
        .map((t) => t.hash),
    });
  }

  results.sort(
    (a, b) =>
      b.indicatorFlags.length - a.indicatorFlags.length ||
      b.transactionCount - a.transactionCount
  );

  return results.slice(0, MAX_REPEATED_RELATIONSHIPS);
}

/**
 * Detect common interaction patterns across the wallet network using deterministic rules.
 */
function detectCommonInteractionPatterns({
  scopedConfirmed,
  sharedCounterparties,
  repeatedRelationships,
  contractAddressSet,
  riskAssessmentsByWallet,
  thresholds,
}) {
  const patterns = [];
  const seenKeys = new Set();
  const missingTsTotal = scopedConfirmed.filter((t) => t.timestampMissing).length;

  const pushPattern = (key, pattern) => {
    if (seenKeys.has(key) || patterns.length >= MAX_DETECTED_PATTERNS) return;
    seenKeys.add(key);
    patterns.push({
      patternId: `pat-${patterns.length + 1}`,
      ...pattern,
      disclaimer:
        'Pattern detected deterministically from retrieved on-chain transactions. This is an investigative indicator, not proof of wrongdoing or common ownership.',
    });
  };

  // 1. Multiple wallets interacting with the same counterparty
  const byCounterparty = new Map();
  for (const sc of sharedCounterparties) {
    if (!byCounterparty.has(sc.sharedCounterparty)) {
      byCounterparty.set(sc.sharedCounterparty, []);
    }
    byCounterparty.get(sc.sharedCounterparty).push(sc);
  }

  for (const [cp, list] of byCounterparty.entries()) {
    const involved = new Set([cp]);
    const txHashes = new Set();
    const tsList = [];
    let totalInteractions = 0;

    for (const item of list) {
      involved.add(item.walletA);
      involved.add(item.walletB);
      totalInteractions += item.interactionCount;
      for (const h of item.txHashes || []) txHashes.add(h);
      if (item.firstInteractionAt) tsList.push(item.firstInteractionAt);
      if (item.lastInteractionAt) tsList.push(item.lastInteractionAt);
    }

    const cpRisk = riskAssessmentsByWallet[cp];
    const hasHighRisk = cpRisk && (cpRisk.riskCategory === 'High' || cpRisk.riskCategory === 'Critical');
    if (involved.size - 1 >= 2) {
      tsList.sort((a, b) => Date.parse(a) - Date.parse(b));
      pushPattern(`shared-cp:${cp}`, {
        patternType: 'shared_counterparty_cluster',
        patternName: 'Multiple Wallets Interacting With Same Counterparty',
        severity: hasHighRisk || involved.size - 1 >= 4 ? 'High' : 'Medium',
        involvedWallets: Array.from(involved).slice(0, 12),
        relatedTxHashes: Array.from(txHashes).slice(0, 10),
        detectionReason: `${involved.size - 1} connected wallets interacted with shared counterparty ${shortenAddress(cp)}${hasHighRisk ? ` (previously assessed as ${cpRisk.riskCategory} Risk)` : ''}.`,
        supportingMetrics: {
          sharedCounterparty: cp,
          distinctConnectedWallets: involved.size - 1,
          observedPairCount: list.length,
          combinedPairInteractions: totalInteractions,
          counterpartyExistingRisk: cpRisk?.riskCategory || 'Not Analyzed',
        },
        firstObservedAt: tsList[0] || null,
        lastObservedAt: tsList[tsList.length - 1] || null,
        evidenceCoverage: {
          confirmedTxCount: totalInteractions,
          timestampedTxCount: tsList.length,
          missingTimestampCount: missingTsTotal,
          coverageNote: 'Derived from confirmed transfers within the queried hop depth.',
        },
      });
    }
  }

  // 2. Repeated wallet-to-wallet transfers (with supporting threshold or indicators)
  for (const rel of repeatedRelationships) {
    if (rel.transactionCount < thresholds.repeatedMinCount) continue;
    pushPattern(`repeated:${rel.pairKey}`, {
      patternType: 'repeated_wallet_pair_transfers',
      patternName: 'Repeated Wallet-to-Wallet Transfers',
      severity: rel.indicatorFlags.length >= 2 || rel.transactionCount >= thresholds.repeatedMinCount * 2 ? 'High' : 'Medium',
      involvedWallets: [rel.walletA, rel.walletB],
      relatedTxHashes: rel.sampleTxHashes.slice(0, 8),
      detectionReason: `Observed ${rel.transactionCount} confirmed transfers between ${shortenAddress(rel.walletA)} and ${shortenAddress(rel.walletB)} (threshold: >= ${thresholds.repeatedMinCount}).${rel.indicatorFlags.length > 0 ? ` Indicators: ${rel.indicatorFlags.join(', ')}.` : ''}`,
      supportingMetrics: {
        transactionCount: rel.transactionCount,
        aToBCount: rel.aToBCount,
        bToACount: rel.bToACount,
        averageIntervalSeconds: rel.averageIntervalSeconds,
        shortPeriodBurstCount: rel.shortPeriodBurstCount,
        thresholdMinCount: thresholds.repeatedMinCount,
      },
      firstObservedAt: rel.firstInteractionAt,
      lastObservedAt: rel.lastInteractionAt,
      evidenceCoverage: {
        confirmedTxCount: rel.transactionCount,
        timestampedTxCount: rel.averageIntervalSeconds !== null ? rel.transactionCount : 0,
        missingTimestampCount: missingTsTotal,
        coverageNote: rel.indicatorFlags.length > 0 ? 'Threshold and behavioral checks met.' : 'Count threshold met without secondary burst anomalies.',
      },
    });
  }

  // 3. Reciprocal transaction relationships
  for (const rel of repeatedRelationships) {
    if (!rel.isReciprocal) continue;
    pushPattern(`reciprocal:${rel.pairKey}`, {
      patternType: 'reciprocal_wallet_interaction',
      patternName: 'Reciprocal Transaction Relationship',
      severity: rel.reciprocalCount >= 3 || rel.shortPeriodBurstCount >= 2 ? 'High' : 'Low',
      involvedWallets: [rel.walletA, rel.walletB],
      relatedTxHashes: rel.sampleTxHashes.slice(0, 8),
      detectionReason: `Bidirectional transfers observed between ${shortenAddress(rel.walletA)} and ${shortenAddress(rel.walletB)} (${rel.aToBCount} outgoing, ${rel.bToACount} returning).`,
      supportingMetrics: {
        aToBCount: rel.aToBCount,
        bToACount: rel.bToACount,
        reciprocalPairs: rel.reciprocalCount,
        averageIntervalSeconds: rel.averageIntervalSeconds,
      },
      firstObservedAt: rel.firstInteractionAt,
      lastObservedAt: rel.lastInteractionAt,
      evidenceCoverage: {
        confirmedTxCount: rel.transactionCount,
        timestampedTxCount: rel.averageIntervalSeconds !== null ? rel.transactionCount : 0,
        missingTimestampCount: missingTsTotal,
        coverageNote: 'Confirmed bidirectional transfers observed.',
      },
    });
  }

  // 4. Multiple wallets interacting with a common smart contract
  const contractInteractors = new Map();
  for (const tx of scopedConfirmed) {
    const targetIsContract =
      tx.isContractInteraction ||
      tx.isContractDeployment ||
      contractAddressSet.has(tx.to) ||
      (tx.tokenAddress && tx.to === tx.tokenAddress);

    if (targetIsContract && tx.to && tx.to !== ZERO_ADDRESS) {
      if (!contractInteractors.has(tx.to)) {
        contractInteractors.set(tx.to, { callers: new Set(), txs: [] });
      }
      const entry = contractInteractors.get(tx.to);
      if (tx.from !== tx.to) {
        entry.callers.add(tx.from);
        entry.txs.push(tx);
      }
    }
    if (tx.tokenAddress && contractAddressSet.has(tx.tokenAddress)) {
      if (!contractInteractors.has(tx.tokenAddress)) {
        contractInteractors.set(tx.tokenAddress, { callers: new Set(), txs: [] });
      }
      const entry = contractInteractors.get(tx.tokenAddress);
      entry.callers.add(tx.from);
      entry.callers.add(tx.to);
      entry.txs.push(tx);
    }
  }

  for (const [contractAddr, data] of contractInteractors.entries()) {
    if (data.callers.size < 2) continue;
    const validTs = data.txs
      .filter((t) => !t.timestampMissing && t.timestampMs !== null)
      .sort((a, b) => a.timestampMs - b.timestampMs);
    const contractRisk = riskAssessmentsByWallet[contractAddr];
    pushPattern(`contract:${contractAddr}`, {
      patternType: 'common_smart_contract_interaction',
      patternName: 'Multiple Wallets Interacting With Common Smart Contract',
      severity:
        contractRisk && (contractRisk.riskCategory === 'High' || contractRisk.riskCategory === 'Critical')
          ? 'High'
          : 'Medium',
      involvedWallets: [contractAddr, ...Array.from(data.callers).slice(0, 10)],
      relatedTxHashes: Array.from(new Set(data.txs.map((t) => t.hash))).slice(0, 10),
      detectionReason: `${data.callers.size} distinct wallets interacted with smart contract ${shortenAddress(contractAddr)} across ${data.txs.length} confirmed transaction(s).`,
      supportingMetrics: {
        contractAddress: contractAddr,
        distinctCallerCount: data.callers.size,
        interactionCount: data.txs.length,
      },
      firstObservedAt: validTs[0]?.timestamp || null,
      lastObservedAt: validTs[validTs.length - 1]?.timestamp || null,
      evidenceCoverage: {
        confirmedTxCount: data.txs.length,
        timestampedTxCount: validTs.length,
        missingTimestampCount: data.txs.length - validTs.length,
        coverageNote: 'Contract identified via calldata, token contract address, or existing contract analysis.',
      },
    });
  }

  // 5. Sequential transaction paths (A -> B -> C in chronological order within sequentialWindowMinutes)
  const seqWindowMs = thresholds.sequentialWindowMinutes * MINUTE_MS;
  const outByWallet = new Map();
  for (const tx of scopedConfirmed) {
    if (tx.timestampMissing || tx.timestampMs === null) continue;
    if (!outByWallet.has(tx.from)) outByWallet.set(tx.from, []);
    outByWallet.get(tx.from).push(tx);
  }
  for (const list of outByWallet.values()) {
    list.sort((a, b) => a.timestampMs - b.timestampMs);
  }

  for (const tx1 of scopedConfirmed) {
    if (tx1.timestampMissing || tx1.timestampMs === null) continue;
    const nextList = outByWallet.get(tx1.to) || [];
    const tx2 = nextList.find(
      (cand) =>
        cand.to !== tx1.from &&
        cand.hash !== tx1.hash &&
        cand.timestampMs >= tx1.timestampMs &&
        cand.timestampMs - tx1.timestampMs <= seqWindowMs
    );
    if (tx2) {
      const spanMinutes = Math.max(
        1,
        Math.round((tx2.timestampMs - tx1.timestampMs) / MINUTE_MS)
      );
      pushPattern(`seq:${tx1.from}>${tx1.to}>${tx2.to}`, {
        patternType: 'sequential_transaction_path',
        patternName: 'Sequential Multi-Wallet Transaction Path',
        severity: spanMinutes <= 15 ? 'High' : 'Medium',
        involvedWallets: [tx1.from, tx1.to, tx2.to],
        relatedTxHashes: [tx1.hash, tx2.hash],
        detectionReason: `Chronological 2-hop sequence ${shortenAddress(tx1.from)} → ${shortenAddress(tx1.to)} → ${shortenAddress(tx2.to)} occurred within ${spanMinutes} minute(s).`,
        supportingMetrics: {
          hopCount: 2,
          elapsedMinutes: spanMinutes,
          windowThresholdMinutes: thresholds.sequentialWindowMinutes,
          firstAmount: `${tx1.amount} ${tx1.assetSymbol}`,
          secondAmount: `${tx2.amount} ${tx2.assetSymbol}`,
        },
        firstObservedAt: tx1.timestamp,
        lastObservedAt: tx2.timestamp,
        evidenceCoverage: {
          confirmedTxCount: 2,
          timestampedTxCount: 2,
          missingTimestampCount: 0,
          coverageNote: 'Chronological sequence only; does not prove identical funds were forwarded.',
        },
      });
    }
  }

  // 6. Unusually concentrated transaction relationships (>= concentrationThresholdRatio to single counterparty, min 5 txs)
  const walletCounterpartyCounts = new Map();
  for (const tx of scopedConfirmed) {
    const addCount = (w, cp, t) => {
      if (!walletCounterpartyCounts.has(w)) {
        walletCounterpartyCounts.set(w, { total: 0, byCp: new Map(), txs: [] });
      }
      const entry = walletCounterpartyCounts.get(w);
      entry.total += 1;
      entry.txs.push(t);
      if (!entry.byCp.has(cp)) entry.byCp.set(cp, []);
      entry.byCp.get(cp).push(t);
    };
    addCount(tx.from, tx.to, tx);
    addCount(tx.to, tx.from, tx);
  }

  for (const [wallet, info] of walletCounterpartyCounts.entries()) {
    if (info.total < 5 || info.byCp.size < 2) continue;
    let topCp = null;
    let topTxs = [];
    for (const [cp, list] of info.byCp.entries()) {
      if (list.length > topTxs.length) {
        topCp = cp;
        topTxs = list;
      }
    }
    const ratio = topTxs.length / info.total;
    if (topCp && ratio >= thresholds.concentrationThresholdRatio) {
      const validTs = topTxs
        .filter((t) => !t.timestampMissing && t.timestampMs !== null)
        .sort((a, b) => a.timestampMs - b.timestampMs);
      pushPattern(`conc:${wallet}:${topCp}`, {
        patternType: 'concentrated_relationship',
        patternName: 'Unusually Concentrated Transaction Relationship',
        severity: ratio >= 0.8 ? 'High' : 'Medium',
        involvedWallets: [wallet, topCp],
        relatedTxHashes: topTxs.slice(0, 8).map((t) => t.hash),
        detectionReason: `${Math.round(ratio * 100)}% (${topTxs.length} of ${info.total}) of ${shortenAddress(wallet)}'s observed interactions were concentrated with ${shortenAddress(topCp)}.`,
        supportingMetrics: {
          concentrationRatio: roundAmount(ratio, 3),
          concentratedTxCount: topTxs.length,
          totalObservedTxCount: info.total,
          distinctCounterparties: info.byCp.size,
          thresholdRatio: thresholds.concentrationThresholdRatio,
        },
        firstObservedAt: validTs[0]?.timestamp || null,
        lastObservedAt: validTs[validTs.length - 1]?.timestamp || null,
        evidenceCoverage: {
          confirmedTxCount: info.total,
          timestampedTxCount: validTs.length,
          missingTimestampCount: topTxs.length - validTs.length,
          coverageNote: 'Evaluated over retrieved confirmed transactions.',
        },
      });
    }
  }

  // 7. Sudden changes in network interaction activity (daily surge across >= 3 active days)
  const timestampedNetworkTxs = scopedConfirmed.filter(
    (tx) => !tx.timestampMissing && tx.timestampMs !== null
  );
  const dailyBuckets = new Map();
  for (const tx of timestampedNetworkTxs) {
    const dayKey = new Date(tx.timestampMs).toISOString().slice(0, 10);
    if (!dailyBuckets.has(dayKey)) dailyBuckets.set(dayKey, []);
    dailyBuckets.get(dayKey).push(tx);
  }

  if (timestampedNetworkTxs.length >= 8 && dailyBuckets.size >= 3) {
    let peakDay = null;
    let peakList = [];
    for (const [day, list] of dailyBuckets.entries()) {
      if (list.length > peakList.length) {
        peakDay = day;
        peakList = list;
      }
    }
    const avgDaily = timestampedNetworkTxs.length / dailyBuckets.size;
    if (
      peakList.length >= 6 &&
      avgDaily > 0 &&
      peakList.length >= avgDaily * thresholds.highFrequencyDailyMultiplier
    ) {
      const surgeRatio = roundAmount(peakList.length / avgDaily, 2);
      const involved = Array.from(
        new Set(peakList.flatMap((t) => [t.from, t.to]))
      ).slice(0, 10);
      pushPattern(`surge:${peakDay}`, {
        patternType: 'network_activity_surge',
        patternName: 'Sudden Change in Network Interaction Activity',
        severity: surgeRatio >= thresholds.highFrequencyDailyMultiplier * 2 ? 'High' : 'Medium',
        involvedWallets: involved,
        relatedTxHashes: peakList.slice(0, 8).map((t) => t.hash),
        detectionReason: `Network activity peaked at ${peakList.length} confirmed transactions on ${peakDay}, which is ${surgeRatio}x the observed daily active average (${roundAmount(avgDaily, 1)} tx/day).`,
        supportingMetrics: {
          peakDay,
          peakDayTransactions: peakList.length,
          averageDailyTransactions: roundAmount(avgDaily, 2),
          surgeMultiplier: surgeRatio,
          activeDaysObserved: dailyBuckets.size,
          thresholdMultiplier: thresholds.highFrequencyDailyMultiplier,
        },
        firstObservedAt: peakList[0]?.timestamp || null,
        lastObservedAt: peakList[peakList.length - 1]?.timestamp || null,
        evidenceCoverage: {
          confirmedTxCount: timestampedNetworkTxs.length,
          timestampedTxCount: timestampedNetworkTxs.length,
          missingTimestampCount: missingTsTotal,
          coverageNote: `Evaluated across ${dailyBuckets.size} active day(s).`,
        },
      });
    }
  }

  return patterns;
}

/**
 * Pure deterministic builder for wallet relationship analysis.
 * Unit-testable without database or HTTP mocks.
 */
function buildWalletRelationshipResult({
  config,
  providerMeta,
  allNormalized,
  riskAssessmentsByWallet = {},
  contractAnalysesByAddress = {},
}) {
  const { rootWalletAddress, blockchain, depth, thresholds } = config;
  const nativeSymbol = CHAIN_SYMBOLS[blockchain] || 'ETH';

  const subgraph = buildDepthLimitedNetwork(
    allNormalized.transactions,
    rootWalletAddress,
    depth
  );

  const { edges, edgesTruncated, totalEdgeCount } = buildRelationshipEdges({
    scopedConfirmed: subgraph.scopedConfirmed,
    scopedFailed: subgraph.scopedFailed,
    rootWalletAddress,
    hopDistances: subgraph.hopDistances,
  });

  // Identify smart contracts from contract analyses + on-chain metadata
  const contractAddressSet = new Set(Object.keys(contractAnalysesByAddress));
  for (const tx of subgraph.scopedConfirmed) {
    if ((tx.isContractInteraction || tx.isContractDeployment) && tx.to && tx.to !== ZERO_ADDRESS) {
      contractAddressSet.add(tx.to);
    }
    if (tx.tokenAddress) {
      contractAddressSet.add(tx.tokenAddress);
    }
  }

  const sharedResult = detectSharedCounterparties({
    scopedConfirmed: subgraph.scopedConfirmed,
    rootWalletAddress,
    riskAssessmentsByWallet,
  });

  const repeatedRelationships = detectRepeatedRelationships({
    scopedConfirmed: subgraph.scopedConfirmed,
    scopedFailed: subgraph.scopedFailed,
    thresholds,
  });

  const detectedPatterns = detectCommonInteractionPatterns({
    scopedConfirmed: subgraph.scopedConfirmed,
    sharedCounterparties: sharedResult.sharedCounterparties,
    repeatedRelationships,
    contractAddressSet,
    riskAssessmentsByWallet,
    thresholds,
  });

  // Per-wallet stats for connectedWallets nodes & riskIndicators table
  const walletStats = new Map();
  for (const addr of subgraph.keptNodeAddresses) {
    walletStats.set(addr, {
      incomingTxs: [],
      outgoingTxs: [],
      connectedSet: new Set(),
      timestamps: [],
    });
  }

  for (const tx of subgraph.scopedConfirmed) {
    const fromStat = walletStats.get(tx.from);
    const toStat = walletStats.get(tx.to);
    if (fromStat) {
      fromStat.outgoingTxs.push(tx);
      fromStat.connectedSet.add(tx.to);
      if (!tx.timestampMissing && tx.timestamp) fromStat.timestamps.push(tx.timestamp);
    }
    if (toStat) {
      toStat.incomingTxs.push(tx);
      toStat.connectedSet.add(tx.from);
      if (!tx.timestampMissing && tx.timestamp) toStat.timestamps.push(tx.timestamp);
    }
  }

  // Collect relationship indicator labels per wallet
  const walletIndicatorsMap = new Map();
  const addWalletIndicator = (addr, label) => {
    if (!walletIndicatorsMap.has(addr)) walletIndicatorsMap.set(addr, new Set());
    walletIndicatorsMap.get(addr).add(label);
  };

  for (const pat of detectedPatterns) {
    for (const w of pat.involvedWallets) {
      addWalletIndicator(w, pat.patternName);
    }
  }
  for (const rel of repeatedRelationships) {
    for (const flag of rel.indicatorFlags) {
      addWalletIndicator(rel.walletA, flag);
      addWalletIndicator(rel.walletB, flag);
    }
  }

  const connectedWallets = [];
  const riskIndicators = [];

  for (const addr of subgraph.keptNodeAddresses) {
    const stat = walletStats.get(addr);
    const hopDistance = subgraph.hopDistances.get(addr) ?? null;
    const role = addr === rootWalletAddress ? 'root' : hopDistance === 1 ? 'direct' : 'multi_hop';
    const existing = riskAssessmentsByWallet[addr] || null;
    const contractInfo = contractAnalysesByAddress[addr] || null;
    const isContract = contractAddressSet.has(addr);
    const incomingCount = stat.incomingTxs.length;
    const outgoingCount = stat.outgoingTxs.length;
    const totalTransactions = incomingCount + outgoingCount;
    const connectedWalletCount = stat.connectedSet.size;
    const sharedCounterpartyCount = sharedResult.sharedCountByWallet.get(addr) || 0;
    const relationshipIndicators = Array.from(walletIndicatorsMap.get(addr) || []);
    const sortedTs = [...stat.timestamps].sort((a, b) => Date.parse(a) - Date.parse(b));

    const existingRiskCategory = existing ? existing.riskCategory : 'Not Analyzed';
    const existingRiskScore = existing ? existing.riskScore : null;
    const analysisStatus = existing ? 'Analyzed' : 'Not Analyzed';

    connectedWallets.push({
      id: addr,
      address: addr,
      shortAddress: shortenAddress(addr),
      role,
      hopDistance,
      totalTransactions,
      incomingTransactions: incomingCount,
      outgoingTransactions: outgoingCount,
      connectedWalletCount,
      sharedCounterpartyCount,
      incomingVolumeByAsset: aggregateVolumeByAsset(stat.incomingTxs),
      outgoingVolumeByAsset: aggregateVolumeByAsset(stat.outgoingTxs),
      existingRiskScore,
      existingRiskCategory,
      analysisStatus,
      existingAnalysisId: existing?.analysisId || null,
      lastAnalyzedAt: existing?.analyzedAt || null,
      isContract,
      existingContractAnalysisId: contractInfo?.contractAnalysisId || null,
      contractRiskCategory: contractInfo?.riskCategory || null,
      relationshipIndicators,
      firstObservedAt: sortedTs[0] || null,
      lastObservedAt: sortedTs[sortedTs.length - 1] || null,
    });

    riskIndicators.push({
      walletAddress: addr,
      shortAddress: shortenAddress(addr),
      role,
      hopDistance,
      existingRiskScore,
      existingRiskCategory,
      analysisStatus,
      existingAnalysisId: existing?.analysisId || null,
      totalTransactions,
      incomingTransactions: incomingCount,
      outgoingTransactions: outgoingCount,
      connectedWalletCount,
      sharedCounterpartyCount,
      relationshipIndicators,
      isContract,
      existingContractAnalysisId: contractInfo?.contractAnalysisId || null,
      lastAnalyzedAt: existing?.analyzedAt || null,
    });
  }

  const highRiskConnectedWallets = riskIndicators.filter(
    (r) =>
      r.walletAddress !== rootWalletAddress &&
      (r.existingRiskCategory === 'High' || r.existingRiskCategory === 'Critical')
  );
  const analyzedCount = riskIndicators.filter((r) => r.analysisStatus === 'Analyzed').length;

  const overviewMetrics = {
    totalWalletsAnalyzed: analyzedCount,
    connectedWallets: Math.max(0, connectedWallets.length - 1),
    totalNodesInGraph: connectedWallets.length,
    sharedCounterparties: sharedResult.sharedCounterpartyAddresses.length,
    sharedCounterpartyPairs: sharedResult.totalSharedPairs,
    repeatedRelationships: repeatedRelationships.length,
    highRiskConnectedWallets: highRiskConnectedWallets.length,
    detectedRelationshipPatterns: detectedPatterns.length,
  };

  // Evidence-based investigation summary (strictly factual, no LLM claims)
  const evidenceStatements = [];
  const insufficientDataNotices = [];

  if (subgraph.scopedConfirmed.length === 0) {
    insufficientDataNotices.push(
      `Insufficient Data: No confirmed transactions were retrieved for ${shortenAddress(rootWalletAddress)} within the provider retrieval window.`
    );
  }
  if (depth === 1 && sharedResult.sharedCounterparties.length === 0) {
    insufficientDataNotices.push(
      'Depth 1 inspects direct counterparties of the root wallet only. Increase depth to 2 or 3 hops to detect shared counterparties between connected wallets.'
    );
  }
  if (allNormalized.missingTimestampCount > 0) {
    insufficientDataNotices.push(
      `${allNormalized.missingTimestampCount} transaction(s) lacked valid timestamps and were excluded from interval, burst, and sequential timing metrics.`
    );
  }

  if (sharedResult.sharedCounterparties.length > 0) {
    const topShared = sharedResult.sharedCounterparties[0];
    const cpRiskNote =
      topShared.existingRiskCategory !== 'Not Analyzed'
        ? ` Counterparty ${shortenAddress(topShared.sharedCounterparty)} has an existing ${topShared.existingRiskCategory} Risk assessment.`
        : ' Counterparty has not been individually analyzed yet.';
    evidenceStatements.push({
      statement: `${shortenAddress(topShared.walletA)} and ${shortenAddress(topShared.walletB)} interacted with shared counterparty ${shortenAddress(topShared.sharedCounterparty)} across ${topShared.interactionCount} confirmed transaction(s).${cpRiskNote} Shared counterparties do not imply common ownership.`,
      category: 'shared_counterparty',
      involvedWallets: [topShared.walletA, topShared.walletB, topShared.sharedCounterparty],
      supportingMetrics: {
        interactionCount: topShared.interactionCount,
        sharedCounterpartyCount: overviewMetrics.sharedCounterparties,
        direction: topShared.direction,
      },
      evidenceRefs: topShared.txHashes.slice(0, 5),
    });
  }

  if (repeatedRelationships.length > 0) {
    const topRepeated = repeatedRelationships[0];
    evidenceStatements.push({
      statement: `${shortenAddress(topRepeated.walletA)} and ${shortenAddress(topRepeated.walletB)} recorded ${topRepeated.transactionCount} confirmed interaction(s)${topRepeated.isReciprocal ? ' including reciprocal transfers' : ''}${topRepeated.indicatorFlags.length > 0 ? ` (${topRepeated.indicatorFlags.join(', ')})` : ''}.`,
      category: 'repeated_relationship',
      involvedWallets: [topRepeated.walletA, topRepeated.walletB],
      supportingMetrics: {
        transactionCount: topRepeated.transactionCount,
        isReciprocal: topRepeated.isReciprocal,
        averageIntervalSeconds: topRepeated.averageIntervalSeconds,
      },
      evidenceRefs: topRepeated.sampleTxHashes.slice(0, 5),
    });
  }

  if (highRiskConnectedWallets.length > 0) {
    const sampleHigh = highRiskConnectedWallets[0];
    evidenceStatements.push({
      statement: `${highRiskConnectedWallets.length} connected wallet(s) hold an existing High or Critical risk assessment in your analysis records (e.g., ${shortenAddress(sampleHigh.walletAddress)}: ${sampleHigh.existingRiskCategory} Risk, score ${sampleHigh.existingRiskScore}/100).`,
      category: 'connected_wallet_risk',
      involvedWallets: highRiskConnectedWallets.slice(0, 6).map((w) => w.walletAddress),
      supportingMetrics: {
        highRiskConnectedWallets: highRiskConnectedWallets.length,
        analyzedWalletsCount: analyzedCount,
      },
      evidenceRefs: highRiskConnectedWallets
        .slice(0, 5)
        .map((w) => w.existingAnalysisId)
        .filter(Boolean),
    });
  }

  if (detectedPatterns.length > 0) {
    const topPat = detectedPatterns[0];
    evidenceStatements.push({
      statement: `${detectedPatterns.length} interaction pattern(s) were detected across the network, led by "${topPat.patternName}" (${topPat.severity} indicator severity).`,
      category: 'interaction_pattern',
      involvedWallets: topPat.involvedWallets.slice(0, 6),
      supportingMetrics: topPat.supportingMetrics,
      evidenceRefs: topPat.relatedTxHashes.slice(0, 5),
    });
  }

  let narrativeSummary;
  if (subgraph.scopedConfirmed.length === 0) {
    narrativeSummary = `Insufficient Data: No confirmed on-chain transactions were retrieved for ${shortenAddress(rootWalletAddress)} on ${blockchain} within the queried provider limits.`;
  } else {
    const parts = [
      `Analyzed ${overviewMetrics.connectedWallets} connected wallet(s) within ${depth} hop(s) of ${shortenAddress(rootWalletAddress)} across ${subgraph.scopedConfirmed.length} confirmed transaction(s).`,
    ];
    if (overviewMetrics.sharedCounterparties > 0) {
      parts.push(
        `Identified ${overviewMetrics.sharedCounterparties} shared third-party counterparty address(es) across ${overviewMetrics.sharedCounterpartyPairs} wallet pair(s).`
      );
    }
    if (overviewMetrics.repeatedRelationships > 0) {
      parts.push(
        `Observed ${overviewMetrics.repeatedRelationships} repeated or reciprocal wallet-pair relationship(s).`
      );
    }
    if (overviewMetrics.highRiskConnectedWallets > 0) {
      parts.push(
        `${overviewMetrics.highRiskConnectedWallets} connected wallet(s) have existing High or Critical risk assessments in your saved analyses.`
      );
    }
    if (overviewMetrics.detectedRelationshipPatterns > 0) {
      parts.push(
        `Detected ${overviewMetrics.detectedRelationshipPatterns} deterministic interaction pattern(s) warranting further review.`
      );
    } else {
      parts.push('No multi-wallet behavioral threshold triggers were exceeded in the retrieved sample.');
    }
    narrativeSummary = parts.join(' ');
  }

  const reasons = [];
  if (providerMeta.anyTruncated) {
    reasons.push('Native transaction history reached the per-wallet retrieval cap for one or more wallets.');
  }
  if (providerMeta.anyTokenTruncated) {
    reasons.push('ERC-20 token transfer history reached the provider retrieval cap.');
  }
  if (providerMeta.tokenStatusSummary && providerMeta.tokenStatusSummary !== 'ok') {
    reasons.push(`ERC-20 token transfer status: ${providerMeta.tokenStatusSummary}.`);
  }
  if (providerMeta.frontierSkippedCount > 0) {
    reasons.push(
      `${providerMeta.frontierSkippedCount} lower-degree neighbor wallet(s) were skipped due to hop-expansion safeguards (max ${MAX_WALLETS_QUERIED} queried wallets).`
    );
  }
  if (providerMeta.failedFetches.length > 0) {
    reasons.push(
      `${providerMeta.failedFetches.length} neighbor wallet query(ies) failed or hit provider rate limits.`
    );
  }
  if (subgraph.nodesTruncated) {
    reasons.push(
      `Graph node count was capped at ${MAX_GRAPH_NODES} of ${subgraph.totalDiscoveredNodes} discovered addresses.`
    );
  }
  if (edgesTruncated) {
    reasons.push(
      `Graph edge count was capped at ${MAX_GRAPH_EDGES} of ${totalEdgeCount} aggregated directed edges.`
    );
  }
  if (allNormalized.missingTimestampCount > 0) {
    reasons.push(`${allNormalized.missingTimestampCount} transaction(s) lacked valid timestamps.`);
  }

  const partialHistory = Boolean(
    providerMeta.anyTruncated ||
      providerMeta.anyTokenTruncated ||
      providerMeta.frontierSkippedCount > 0 ||
      providerMeta.failedFetches.length > 0 ||
      subgraph.nodesTruncated ||
      edgesTruncated ||
      (providerMeta.tokenStatusSummary && providerMeta.tokenStatusSummary !== 'ok')
  );

  const insufficientData = subgraph.scopedConfirmed.length === 0;

  return {
    rootWallet: rootWalletAddress,
    rootWalletAddress,
    blockchain,
    nativeSymbol,
    analysisDepth: depth,
    thresholds,
    overviewMetrics,
    connectedWallets,
    relationshipEdges: edges,
    sharedCounterparties: sharedResult.sharedCounterparties,
    sharedCounterpartyAddresses: sharedResult.sharedCounterpartyAddresses,
    repeatedRelationships,
    detectedPatterns,
    riskIndicators,
    networkSummary: {
      narrativeSummary,
      evidenceStatements,
      insufficientDataNotices,
      insufficientData,
      disclaimer: INVESTIGATION_DISCLAIMER,
    },
    dataCoverage: {
      provider: providerMeta.providerName,
      partialHistory,
      insufficientData,
      reasons,
      walletsQueriedCount: providerMeta.queriedWallets.length,
      queriedWallets: providerMeta.queriedWallets,
      failedWalletFetches: providerMeta.failedFetches,
      frontierWalletsSkipped: providerMeta.frontierSkippedCount,
      totalRetrievedUniqueTransactions: allNormalized.transactions.length,
      confirmedTransactionsCount: subgraph.scopedConfirmed.length,
      failedTransactionsCount: allNormalized.failedTransactionsCount,
      duplicatesSkipped: allNormalized.duplicatesSkipped,
      missingTimestampCount: allNormalized.missingTimestampCount,
      tokenStatus: providerMeta.tokenStatusSummary,
    },
    providerMetadata: {
      provider: providerMeta.providerName,
      rateLimited: Boolean(providerMeta.rateLimited),
      retriesPerformed: providerMeta.retriesPerformed || 0,
      maxWalletsQueried: MAX_WALLETS_QUERIED,
    },
    generatedAt: new Date().toISOString(),
  };
}

async function lookupWalletAndContractAssessments(addresses, blockchain, userId) {
  if (!userId || !addresses || addresses.length === 0) {
    return { riskAssessmentsByWallet: {}, contractAnalysesByAddress: {} };
  }

  const [walletRows, contractRows] = await Promise.all([
    WalletAnalysis.find({
      userId,
      blockchain,
      walletAddress: { $in: addresses },
    })
      .sort({ createdAt: -1 })
      .select('walletAddress riskScore riskCategory riskLevel createdAt')
      .lean(),
    ContractAnalysis.find({
      userId,
      blockchain,
      normalizedAddress: { $in: addresses },
    })
      .sort({ generatedAt: -1 })
      .select('normalizedAddress riskScore riskCategory generatedAt')
      .lean(),
  ]);

  const riskAssessmentsByWallet = {};
  for (const row of walletRows) {
    const addr = String(row.walletAddress || '').toLowerCase();
    if (!riskAssessmentsByWallet[addr]) {
      riskAssessmentsByWallet[addr] = {
        analysisId: row._id.toString(),
        riskScore: row.riskScore,
        riskCategory: row.riskCategory,
        riskLevel: row.riskLevel,
        analyzedAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
      };
    }
  }

  const contractAnalysesByAddress = {};
  for (const row of contractRows) {
    const addr = String(row.normalizedAddress || '').toLowerCase();
    if (!contractAnalysesByAddress[addr]) {
      contractAnalysesByAddress[addr] = {
        contractAnalysisId: row._id.toString(),
        riskScore: row.riskScore,
        riskCategory: row.riskCategory,
        analyzedAt: row.generatedAt ? new Date(row.generatedAt).toISOString() : null,
      };
    }
  }

  return { riskAssessmentsByWallet, contractAnalysesByAddress };
}

function computeDataSignature({
  userId,
  rootWalletAddress,
  blockchain,
  depth,
  thresholds,
  transactions,
}) {
  const txIds = transactions
    .map((t) => `${t.id}:${t.status}`)
    .sort()
    .join('|');
  const thresholdStr = JSON.stringify(thresholds);
  return crypto
    .createHash('sha256')
    .update(`${userId}:${rootWalletAddress}:${blockchain}:${depth}:${thresholdStr}:${txIds}`)
    .digest('hex');
}

function formatRelationshipDocument(doc) {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const analysisId = plain._id ? plain._id.toString() : plain.analysisId;
  return {
    success: true,
    analysisId,
    rootWallet: plain.rootWalletAddress,
    rootWalletAddress: plain.rootWalletAddress,
    blockchain: plain.blockchain,
    nativeSymbol: CHAIN_SYMBOLS[plain.blockchain] || 'ETH',
    analysisDepth: plain.analysisDepth,
    thresholds: resolveThresholds(plain.thresholds || {}),
    overviewMetrics: plain.overviewMetrics || {},
    connectedWallets: plain.connectedWallets || [],
    relationshipEdges: plain.relationshipEdges || [],
    sharedCounterparties: plain.sharedCounterparties || [],
    repeatedRelationships: plain.repeatedRelationships || [],
    detectedPatterns: plain.detectedPatterns || [],
    riskIndicators: plain.riskIndicators || [],
    networkSummary: plain.networkSummary || {},
    dataCoverage: plain.dataCoverage || {},
    providerMetadata: plain.providerMetadata || {},
    generatedAt:
      plain.generatedAt instanceof Date
        ? plain.generatedAt.toISOString()
        : new Date(plain.generatedAt || Date.now()).toISOString(),
    updatedAt:
      plain.updatedAt instanceof Date
        ? plain.updatedAt.toISOString()
        : plain.updatedAt || undefined,
  };
}

/**
 * Execute live relationship analysis, reuse existing WalletAnalysis records, persist to MongoDB,
 * prevent identical duplicate records, and emit notifications when configured thresholds are met.
 */
async function analyzeAndPersistWalletRelationships(body, userId) {
  if (!userId) {
    throw new AppError('Authentication required.', 401);
  }

  const config = validateRelationshipAnalyzeInput(body);
  const flightKey = `${userId.toString()}:${config.rootWalletAddress}:${config.blockchain}:${config.depth}`;

  if (inFlightAnalyses.has(flightKey)) {
    return inFlightAnalyses.get(flightKey);
  }

  const task = (async () => {
    const nativeSymbol = CHAIN_SYMBOLS[config.blockchain] || 'ETH';
    const providerMeta = await collectRelationshipNetworkData({
      rootWalletAddress: config.rootWalletAddress,
      blockchain: config.blockchain,
      depth: config.depth,
      nativeSymbol,
    });

    const allNormalized = normalizeAndDeduplicateTransactions(
      providerMeta.rawBatches,
      nativeSymbol
    );

    const addrSet = new Set([config.rootWalletAddress]);
    for (const tx of allNormalized.transactions) {
      if (tx.from && tx.from !== ZERO_ADDRESS) addrSet.add(tx.from);
      if (tx.to && tx.to !== ZERO_ADDRESS) addrSet.add(tx.to);
    }

    const { riskAssessmentsByWallet, contractAnalysesByAddress } =
      await lookupWalletAndContractAssessments(
        Array.from(addrSet),
        config.blockchain,
        userId
      );

    const result = buildWalletRelationshipResult({
      config,
      providerMeta,
      allNormalized,
      riskAssessmentsByWallet,
      contractAnalysesByAddress,
    });

    const dataSignature = computeDataSignature({
      userId: userId.toString(),
      rootWalletAddress: config.rootWalletAddress,
      blockchain: config.blockchain,
      depth: config.depth,
      thresholds: config.thresholds,
      transactions: allNormalized.transactions,
    });

    let savedDoc = null;
    if (!config.forceRefresh) {
      const existingDup = await WalletRelationshipAnalysis.findOne({
        userId,
        rootWalletAddress: config.rootWalletAddress,
        blockchain: config.blockchain,
        analysisDepth: config.depth,
        dataSignature,
      }).sort({ generatedAt: -1 });

      if (existingDup) {
        existingDup.connectedWallets = result.connectedWallets;
        existingDup.relationshipEdges = result.relationshipEdges;
        existingDup.sharedCounterparties = result.sharedCounterparties;
        existingDup.repeatedRelationships = result.repeatedRelationships;
        existingDup.detectedPatterns = result.detectedPatterns;
        existingDup.riskIndicators = result.riskIndicators;
        existingDup.overviewMetrics = result.overviewMetrics;
        existingDup.networkSummary = result.networkSummary;
        existingDup.dataCoverage = result.dataCoverage;
        existingDup.providerMetadata = result.providerMetadata;
        existingDup.generatedAt = new Date(result.generatedAt);
        savedDoc = await existingDup.save();
      }
    }

    if (!savedDoc) {
      savedDoc = await WalletRelationshipAnalysis.create({
        userId,
        rootWalletAddress: config.rootWalletAddress,
        blockchain: config.blockchain,
        analysisDepth: config.depth,
        thresholds: config.thresholds,
        dataSignature,
        overviewMetrics: result.overviewMetrics,
        connectedWallets: result.connectedWallets,
        relationshipEdges: result.relationshipEdges,
        sharedCounterparties: result.sharedCounterparties,
        repeatedRelationships: result.repeatedRelationships,
        detectedPatterns: result.detectedPatterns,
        riskIndicators: result.riskIndicators,
        networkSummary: result.networkSummary,
        dataCoverage: result.dataCoverage,
        providerMetadata: result.providerMetadata,
        generatedAt: new Date(result.generatedAt),
      });
    }

    try {
      await notifyRelationshipAlerts({ userId, analysis: savedDoc });
    } catch (notifErr) {
      if (process.env.NODE_ENV !== 'test') {
        console.error('[Notification Error] Relationship alert failed:', notifErr.message);
      }
    }

    return formatRelationshipDocument(savedDoc);
  })();

  inFlightAnalyses.set(flightKey, task);
  try {
    return await task;
  } finally {
    inFlightAnalyses.delete(flightKey);
  }
}

module.exports = {
  buildDepthLimitedNetwork,
  buildRelationshipEdges,
  detectSharedCounterparties,
  detectRepeatedRelationships,
  detectCommonInteractionPatterns,
  buildWalletRelationshipResult,
  formatRelationshipDocument,
  analyzeAndPersistWalletRelationships,
};
