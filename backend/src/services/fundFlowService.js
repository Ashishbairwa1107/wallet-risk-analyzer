const FundFlowTrace = require('../models/FundFlowTrace');
const WalletAnalysis = require('../models/WalletAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const { isLiveChainSupported, isValidWalletAddress, SUPPORTED_CHAINS } = require('../utils/validators');
const { fetchWalletTransactionsDetailed } = require('./blockchainService');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const DEFAULT_MAX_HOPS = 3;
const MAX_ALLOWED_HOPS = 5;
const MAX_FRONTIER_PER_HOP = 6;
const MAX_TOTAL_WALLETS_QUERIED = 15;
const MAX_PATHS_RETURNED = 25;
const MAX_GRAPH_EDGES = 250;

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

function roundAmount(value, decimals = 8) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return 0;
  return Number(Number(value).toFixed(decimals));
}

function parseDateBounds(startDate, endDate) {
  let startMs = null;
  let endMs = null;
  let normalizedStart = null;
  let normalizedEnd = null;

  if (startDate !== undefined && startDate !== null && String(startDate).trim() !== '') {
    const raw = String(startDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError('Invalid startDate format. Provide an ISO date or YYYY-MM-DD string.', 400);
    }
    startMs = parsed;
    normalizedStart = new Date(parsed).toISOString();
  }

  if (endDate !== undefined && endDate !== null && String(endDate).trim() !== '') {
    const raw = String(endDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError('Invalid endDate format. Provide an ISO date or YYYY-MM-DD string.', 400);
    }
    endMs = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? parsed + DAY_MS - 1 : parsed;
    normalizedEnd = new Date(endMs).toISOString();
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    throw new AppError('startDate cannot be after endDate.', 400);
  }

  return { startMs, endMs, normalizedStart, normalizedEnd };
}

function validateTraceParams(params) {
  const blockchain = String(params.blockchain || params.chain || 'ethereum')
    .trim()
    .toLowerCase();

  if (!SUPPORTED_CHAINS.includes(blockchain)) {
    throw new AppError(`Unsupported blockchain network: ${blockchain}`, 400);
  }

  const srcCheck = isValidWalletAddress(params.sourceWallet || '', blockchain);
  if (!srcCheck.valid) {
    throw new AppError(`Source wallet error: ${srcCheck.error}`, 400);
  }

  let destinationWallet = null;
  if (params.destinationWallet && String(params.destinationWallet).trim() !== '') {
    const dstCheck = isValidWalletAddress(String(params.destinationWallet), blockchain);
    if (!dstCheck.valid) {
      throw new AppError(`Destination wallet error: ${dstCheck.error}`, 400);
    }
    if (dstCheck.normalized === srcCheck.normalized) {
      throw new AppError('Source and destination wallet addresses must be different.', 400);
    }
    destinationWallet = dstCheck.normalized;
  }

  if (!isLiveChainSupported(blockchain)) {
    throw new AppError(
      `Live fund flow tracing is currently supported for Ethereum Mainnet only; "${blockchain}" does not have an active provider configured.`,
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

  const rawMinValue =
    params.minimumValue === undefined || params.minimumValue === null || params.minimumValue === ''
      ? 0
      : Number(params.minimumValue);

  if (Number.isNaN(rawMinValue) || rawMinValue < 0) {
    throw new AppError('minimumValue must be a non-negative number.', 400);
  }

  const traceDirection = ['both', 'outgoing', 'incoming'].includes(params.traceDirection)
    ? params.traceDirection
    : 'both';

  const dateBounds = parseDateBounds(params.startDate, params.endDate);

  return {
    sourceWallet: srcCheck.normalized,
    destinationWallet,
    blockchain,
    nativeSymbol: CHAIN_SYMBOLS[blockchain] || 'ETH',
    maxHops: rawMaxHops,
    minimumValue: rawMinValue,
    traceDirection,
    ...dateBounds,
  };
}

/**
 * Normalize and deduplicate native and ERC-20 transactions collected across one or more wallets.
 * Uses txHash for native transfers and txHash + logIndex/uniqueId (or tuple fallback) for ERC-20 transfers.
 */
function normalizeAndDeduplicateTransactions(rawBatches, nativeSymbol = 'ETH') {
  const dedupMap = new Map();
  let duplicatesSkipped = 0;
  let missingTimestampCount = 0;
  let failedTransactionsCount = 0;

  const pushRecord = (tx, forcedAssetType) => {
    if (!tx || typeof tx !== 'object') return;
    const hash = String(tx.hash || tx.transactionHash || '').toLowerCase().trim();
    const from = String(tx.from || tx.fromAddress || '').toLowerCase().trim();
    const to = String(tx.to || tx.toAddress || '').toLowerCase().trim();
    if (!from || !to) return;

    const assetType = forcedAssetType || (tx.assetType === 'erc20' ? 'erc20' : 'native');
    const isErc20 = assetType === 'erc20';
    const assetSymbol = isErc20
      ? String(tx.tokenSymbol || 'ERC20').trim() || 'ERC20'
      : String(tx.tokenSymbol || nativeSymbol).trim() || nativeSymbol;
    const tokenAddress = isErc20 && tx.tokenAddress ? String(tx.tokenAddress).toLowerCase().trim() : null;

    const rawAmount = isErc20
      ? Number(tx.tokenValue ?? tx.value ?? 0)
      : Number(typeof tx.valueEth === 'number' ? tx.valueEth : tx.value ?? 0);
    const amount = Number.isNaN(rawAmount) ? 0 : Math.max(0, roundAmount(rawAmount, 8));

    const rawTs = tx.rawTimestamp !== undefined ? tx.rawTimestamp : tx.timestamp;
    const parsedMs = rawTs ? Date.parse(rawTs) : Number.NaN;
    const timestampMissing = Boolean(tx.timestampMissing) || Number.isNaN(parsedMs);
    const timestamp = timestampMissing ? null : new Date(parsedMs).toISOString();

    const logIndex =
      tx.logIndex !== undefined && tx.logIndex !== null && String(tx.logIndex).trim() !== ''
        ? String(tx.logIndex).trim()
        : null;
    const uniqueId =
      tx.uniqueId !== undefined && tx.uniqueId !== null && String(tx.uniqueId).trim() !== ''
        ? String(tx.uniqueId).trim()
        : null;

    let dedupKey;
    if (isErc20) {
      if (uniqueId) {
        dedupKey = `erc20:uid:${uniqueId}`;
      } else if (hash && logIndex !== null) {
        dedupKey = `erc20:${hash}:log:${logIndex}`;
      } else {
        dedupKey = `erc20:${hash || 'nohash'}:${tokenAddress || assetSymbol}:${from}:${to}:${amount}`;
      }
    } else {
      dedupKey = hash
        ? `native:${hash}`
        : `native:${from}:${to}:${timestamp || 'nots'}:${amount}`;
    }

    if (dedupMap.has(dedupKey)) {
      duplicatesSkipped += 1;
      return;
    }

    const status = tx.status === 'failed' ? 'failed' : 'confirmed';
    if (timestampMissing) missingTimestampCount += 1;
    if (status === 'failed') failedTransactionsCount += 1;

    dedupMap.set(dedupKey, {
      id: dedupKey,
      hash: hash || dedupKey,
      from,
      to,
      assetType,
      assetSymbol,
      tokenName: isErc20 ? (tx.tokenName || '').trim() || undefined : undefined,
      tokenAddress,
      amount,
      timestamp,
      timestampMs: timestampMissing ? null : parsedMs,
      timestampMissing,
      blockNumber: Number(tx.blockNumber) || 0,
      status,
      logIndex,
      isContractInteraction: Boolean(tx.isContractInteraction),
      isContractDeployment: Boolean(tx.isContractDeployment),
    });
  };

  for (const batch of rawBatches) {
    const nativeList = Array.isArray(batch.transactions) ? batch.transactions : [];
    const tokenList = Array.isArray(batch.tokenTransfers) ? batch.tokenTransfers : [];
    for (const tx of nativeList) pushRecord(tx, tx.assetType === 'erc20' ? 'erc20' : 'native');
    for (const tok of tokenList) pushRecord(tok, 'erc20');
  }

  return {
    transactions: Array.from(dedupMap.values()),
    duplicatesSkipped,
    missingTimestampCount,
    failedTransactionsCount,
  };
}

function filterTransactions(transactions, { startMs, endMs, minimumValue }) {
  let excludedByDateCount = 0;
  let excludedByMinValueCount = 0;
  let excludedMissingTimestampOnDateFilter = 0;

  const filtered = [];
  for (const tx of transactions) {
    if (startMs !== null || endMs !== null) {
      if (tx.timestampMissing || tx.timestampMs === null) {
        excludedMissingTimestampOnDateFilter += 1;
        continue;
      }
      if (startMs !== null && tx.timestampMs < startMs) {
        excludedByDateCount += 1;
        continue;
      }
      if (endMs !== null && tx.timestampMs > endMs) {
        excludedByDateCount += 1;
        continue;
      }
    }

    if (minimumValue > 0 && tx.amount < minimumValue) {
      excludedByMinValueCount += 1;
      continue;
    }

    filtered.push(tx);
  }

  return {
    filtered,
    excludedByDateCount,
    excludedByMinValueCount,
    excludedMissingTimestampOnDateFilter,
  };
}

/**
 * Collect multi-hop on-chain transactions via BFS expansion up to maxHops using the configured provider.
 */
async function collectMultiHopBlockchainData(config) {
  const { sourceWallet, destinationWallet, blockchain, maxHops, traceDirection, startMs, endMs, minimumValue } = config;
  const fetchedByWallet = new Map();
  const failedFetches = [];
  const rawBatches = [];
  let providerName = 'unknown';
  let anyTruncated = false;
  let anyTokenTruncated = false;
  let tokenStatusSummary = 'ok';
  let frontierSkippedCount = 0;

  const fetchOneWallet = async (walletAddr, isRoot = false) => {
    const normalized = walletAddr.toLowerCase();
    if (fetchedByWallet.has(normalized)) return fetchedByWallet.get(normalized);

    try {
      const detail = await fetchWalletTransactionsDetailed(normalized, blockchain, {
        includeTokenTransfers: true,
      });
      providerName = detail.provider || providerName;
      if (detail.truncated) anyTruncated = true;
      if (detail.tokenTruncated) anyTokenTruncated = true;
      if (detail.tokenStatus && detail.tokenStatus !== 'ok' && tokenStatusSummary === 'ok') {
        tokenStatusSummary = detail.tokenStatus;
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
        reason: err.message || 'Provider error during hop expansion',
      });
      return null;
    }
  };

  // Hop 0: Always fetch source wallet
  await fetchOneWallet(sourceWallet, true);

  // If destination wallet is provided, fetch it too so meet-in-the-middle candidates are prioritized
  const destinationCounterparties = new Set();
  if (destinationWallet) {
    const dstRes = await fetchOneWallet(destinationWallet, false);
    if (dstRes) {
      const dstNorm = normalizeAndDeduplicateTransactions([dstRes.detail], config.nativeSymbol);
      for (const tx of dstNorm.transactions) {
        if (tx.from !== destinationWallet) destinationCounterparties.add(tx.from);
        if (tx.to !== destinationWallet) destinationCounterparties.add(tx.to);
      }
    }
  }

  // BFS expansion for Hop 2..maxHops
  let currentFrontier = new Set([sourceWallet]);
  for (let hop = 1; hop < maxHops; hop += 1) {
    if (fetchedByWallet.size >= MAX_TOTAL_WALLETS_QUERIED) {
      break;
    }

    const { transactions: currentNorm } = normalizeAndDeduplicateTransactions(
      rawBatches,
      config.nativeSymbol
    );
    const { filtered: currentFiltered } = filterTransactions(currentNorm, {
      startMs,
      endMs,
      minimumValue,
    });

    const candidateStats = new Map();
    for (const tx of currentFiltered) {
      if (tx.status !== 'confirmed') continue;
      if (traceDirection !== 'incoming' && currentFrontier.has(tx.from)) {
        const nextAddr = tx.to;
        if (
          nextAddr &&
          nextAddr !== ZERO_ADDRESS &&
          !fetchedByWallet.has(nextAddr) &&
          nextAddr !== sourceWallet
        ) {
          const prev = candidateStats.get(nextAddr) || { address: nextAddr, score: 0, txCount: 0 };
          prev.txCount += 1;
          prev.score += (destinationCounterparties.has(nextAddr) ? 1000 : 0) + (tx.assetType === 'native' ? tx.amount * 10 : 1) + 1;
          candidateStats.set(nextAddr, prev);
        }
      }
      if (traceDirection !== 'outgoing' && currentFrontier.has(tx.to)) {
        const prevAddr = tx.from;
        if (
          prevAddr &&
          prevAddr !== ZERO_ADDRESS &&
          !fetchedByWallet.has(prevAddr) &&
          prevAddr !== sourceWallet
        ) {
          const prev = candidateStats.get(prevAddr) || { address: prevAddr, score: 0, txCount: 0 };
          prev.txCount += 1;
          prev.score += (destinationCounterparties.has(prevAddr) ? 1000 : 0) + (tx.assetType === 'native' ? tx.amount * 10 : 1) + 1;
          candidateStats.set(prevAddr, prev);
        }
      }
    }

    const sortedCandidates = Array.from(candidateStats.values()).sort((a, b) => b.score - a.score);
    const remainingBudget = Math.max(0, MAX_TOTAL_WALLETS_QUERIED - fetchedByWallet.size);
    const toQuery = sortedCandidates.slice(0, Math.min(MAX_FRONTIER_PER_HOP, remainingBudget));

    if (sortedCandidates.length > toQuery.length) {
      frontierSkippedCount += sortedCandidates.length - toQuery.length;
    }

    if (toQuery.length === 0) break;

    const nextFrontier = new Set();
    for (const candidate of toQuery) {
      const res = await fetchOneWallet(candidate.address, false);
      if (res) {
        nextFrontier.add(candidate.address);
      }
    }
    currentFrontier = nextFrontier;
  }

  return {
    providerName,
    rawBatches,
    queriedWallets: Array.from(fetchedByWallet.keys()),
    failedFetches,
    anyTruncated,
    anyTokenTruncated,
    tokenStatusSummary,
    frontierSkippedCount,
  };
}

function aggregateByAsset(transactions) {
  const assetMap = new Map();
  for (const tx of transactions) {
    const key = `${tx.assetType}:${tx.assetSymbol}:${tx.tokenAddress || ''}`;
    const current = assetMap.get(key) || {
      symbol: tx.assetSymbol,
      assetType: tx.assetType,
      tokenAddress: tx.tokenAddress || null,
      totalVolume: 0,
      txCount: 0,
      largestTx: null,
    };
    current.totalVolume = roundAmount(current.totalVolume + tx.amount, 8);
    current.txCount += 1;
    if (!current.largestTx || tx.amount > current.largestTx.amount) {
      current.largestTx = {
        txHash: tx.hash,
        amount: tx.amount,
        from: tx.from,
        to: tx.to,
        timestamp: tx.timestamp,
      };
    }
    assetMap.set(key, current);
  }
  return Array.from(assetMap.values()).sort((a, b) => b.txCount - a.txCount || b.totalVolume - a.totalVolume);
}

/**
 * Compute hop distances & reachable confirmed transactions within maxHops from sourceWallet.
 */
function buildReachableSubgraph(confirmedTxs, { sourceWallet, destinationWallet, maxHops, traceDirection }) {
  const outAdj = new Map();
  const inAdj = new Map();

  for (const tx of confirmedTxs) {
    if (!outAdj.has(tx.from)) outAdj.set(tx.from, []);
    outAdj.get(tx.from).push(tx);

    if (!inAdj.has(tx.to)) inAdj.set(tx.to, []);
    inAdj.get(tx.to).push(tx);
  }

  const hopDistances = new Map([[sourceWallet, 0]]);
  const forwardDist = new Map([[sourceWallet, 0]]);
  const backwardDist = new Map([[sourceWallet, 0]]);

  if (traceDirection !== 'incoming') {
    const queue = [sourceWallet];
    while (queue.length > 0) {
      const curr = queue.shift();
      const d = forwardDist.get(curr);
      if (d >= maxHops) continue;
      for (const tx of outAdj.get(curr) || []) {
        const next = tx.to;
        if (!forwardDist.has(next) || forwardDist.get(next) > d + 1) {
          forwardDist.set(next, d + 1);
          if (!hopDistances.has(next) || hopDistances.get(next) > d + 1) {
            hopDistances.set(next, d + 1);
          }
          queue.push(next);
        }
      }
    }
  }

  if (traceDirection !== 'outgoing') {
    const queue = [sourceWallet];
    while (queue.length > 0) {
      const curr = queue.shift();
      const d = backwardDist.get(curr);
      if (d >= maxHops) continue;
      for (const tx of inAdj.get(curr) || []) {
        const prev = tx.from;
        if (!backwardDist.has(prev) || backwardDist.get(prev) > d + 1) {
          backwardDist.set(prev, d + 1);
          if (!hopDistances.has(prev) || hopDistances.get(prev) > d + 1) {
            hopDistances.set(prev, d + 1);
          }
          queue.push(prev);
        }
      }
    }
  }

  // Filter edges that lie within maxHops traversal
  const reachableEdges = [];
  for (const tx of confirmedTxs) {
    const fDist = forwardDist.get(tx.from);
    const bDist = backwardDist.get(tx.to);
    let edgeHop = null;
    let directionFromSource = 'intermediate';

    if (traceDirection !== 'incoming' && fDist !== undefined && fDist < maxHops) {
      edgeHop = fDist + 1;
      directionFromSource = tx.from === sourceWallet ? 'outgoing' : 'intermediate';
    } else if (traceDirection !== 'outgoing' && bDist !== undefined && bDist < maxHops) {
      edgeHop = bDist + 1;
      directionFromSource = tx.to === sourceWallet ? 'incoming' : 'intermediate';
    }

    if (edgeHop !== null) {
      reachableEdges.push({
        ...tx,
        hopNumber: edgeHop,
        directionFromSource,
      });
    }
  }

  // Ensure destinationWallet appears as node if queried, even if 0 reachable paths
  const nodeSet = new Set([sourceWallet]);
  for (const edge of reachableEdges) {
    nodeSet.add(edge.from);
    nodeSet.add(edge.to);
  }
  if (destinationWallet) {
    nodeSet.add(destinationWallet);
  }

  return {
    nodeAddresses: Array.from(nodeSet),
    hopDistances,
    reachableEdges: reachableEdges.slice(0, MAX_GRAPH_EDGES),
    edgesTruncated: reachableEdges.length > MAX_GRAPH_EDGES,
    totalReachableEdgeCount: reachableEdges.length,
  };
}

/**
 * Find chronological simple multi-hop paths up to maxHops without double-counting across hops.
 */
function findMultiHopPaths(
  edges,
  { sourceWallet, destinationWallet = null, maxHops = 3, traceDirection = 'both', maxPaths = MAX_PATHS_RETURNED }
) {
  const results = [];

  const summarizePathValues = (hops) => {
    const byAsset = new Map();
    for (const hop of hops) {
      const key = `${hop.assetType}:${hop.assetSymbol}:${hop.tokenAddress || ''}`;
      const list = byAsset.get(key) || {
        assetSymbol: hop.assetSymbol,
        assetType: hop.assetType,
        tokenAddress: hop.tokenAddress || null,
        amounts: [],
      };
      list.amounts.push(hop.amount);
      byAsset.set(key, list);
    }

    return Array.from(byAsset.values()).map((entry) => ({
      assetSymbol: entry.assetSymbol,
      assetType: entry.assetType,
      tokenAddress: entry.tokenAddress,
      hopCount: entry.amounts.length,
      initialHopAmount: entry.amounts[0],
      terminalHopAmount: entry.amounts[entry.amounts.length - 1],
      boundedObservedValue: roundAmount(Math.min(...entry.amounts), 8),
      note: 'Sequential transfer amounts are bounded (min across hops) rather than summed to avoid double-counting.',
    }));
  };

  const buildPathRecord = (hops, directionMode) => {
    const orderedHops =
      directionMode === 'incoming'
        ? [...hops].reverse().map((tx, idx) => ({
            hopNumber: idx + 1,
            from: tx.from,
            to: tx.to,
            amount: tx.amount,
            assetSymbol: tx.assetSymbol,
            assetType: tx.assetType,
            tokenAddress: tx.tokenAddress || null,
            txHash: tx.hash,
            timestamp: tx.timestamp,
            blockNumber: tx.blockNumber,
          }))
        : hops.map((tx, idx) => ({
            hopNumber: idx + 1,
            from: tx.from,
            to: tx.to,
            amount: tx.amount,
            assetSymbol: tx.assetSymbol,
            assetType: tx.assetType,
            tokenAddress: tx.tokenAddress || null,
            txHash: tx.hash,
            timestamp: tx.timestamp,
            blockNumber: tx.blockNumber,
          }));

    const wallets = [orderedHops[0].from, ...orderedHops.map((h) => h.to)];
    const validTimestamps = orderedHops
      .map((h) => h.timestamp)
      .filter(Boolean)
      .sort((a, b) => Date.parse(a) - Date.parse(b));

    return {
      pathId: `path-${results.length + 1}`,
      directionMode,
      wallets,
      hops: orderedHops,
      totalHops: orderedHops.length,
      totalTransactions: orderedHops.length,
      firstTransactionTimestamp: validTimestamps[0] || null,
      lastTransactionTimestamp: validTimestamps[validTimestamps.length - 1] || null,
      observedValueSummary: summarizePathValues(orderedHops),
      disclaimer:
        'Connected transaction path based on observed on-chain transfers and chronological sequence. Without transaction-level UTXO or internal state attribution, this is not proof that identical funds were forwarded.',
    };
  };

  // Forward DFS (outgoing from sourceWallet)
  if (traceDirection !== 'incoming') {
    const outAdj = new Map();
    for (const edge of edges) {
      if (!outAdj.has(edge.from)) outAdj.set(edge.from, []);
      outAdj.get(edge.from).push(edge);
    }
    for (const list of outAdj.values()) {
      list.sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));
    }

    const forwardPaths = [];
    const dfsForward = (currentAddr, visited, currentHops, lastTsMs) => {
      if (forwardPaths.length >= maxPaths * 4) return;
      if (currentHops.length > 0) {
        if (!destinationWallet || currentAddr === destinationWallet) {
          forwardPaths.push(buildPathRecord(currentHops, 'outgoing'));
        }
      }
      if (currentHops.length >= maxHops) return;
      if (destinationWallet && currentAddr === destinationWallet) return;

      const neighbors = outAdj.get(currentAddr) || [];
      // Cap per-node branching during path enumeration to prevent combinatorial explosion
      const limitedNeighbors = neighbors.slice(0, 12);
      for (const edge of limitedNeighbors) {
        if (visited.has(edge.to)) continue;
        if (
          lastTsMs !== null &&
          edge.timestampMs !== null &&
          edge.timestampMs < lastTsMs
        ) {
          continue; // Chronological order required for sequential fund-flow path
        }
        visited.add(edge.to);
        currentHops.push(edge);
        dfsForward(edge.to, visited, currentHops, edge.timestampMs ?? lastTsMs);
        currentHops.pop();
        visited.delete(edge.to);
      }
    };

    dfsForward(sourceWallet, new Set([sourceWallet]), [], null);
    results.push(...forwardPaths);
  }

  // Backward DFS (incoming to sourceWallet) when traceDirection is 'incoming' (or 'both' if no destinationWallet and no forward paths or to show incoming multi-hop)
  if (traceDirection === 'incoming' || (traceDirection === 'both' && !destinationWallet && results.length < maxPaths)) {
    const inAdj = new Map();
    for (const edge of edges) {
      if (!inAdj.has(edge.to)) inAdj.set(edge.to, []);
      inAdj.get(edge.to).push(edge);
    }
    for (const list of inAdj.values()) {
      list.sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    }

    const backwardPaths = [];
    const dfsBackward = (currentAddr, visited, currentHops, nextTsMs) => {
      if (backwardPaths.length >= maxPaths * 3) return;
      if (currentHops.length > 0) {
        if (!destinationWallet || currentAddr === destinationWallet) {
          backwardPaths.push(buildPathRecord(currentHops, 'incoming'));
        }
      }
      if (currentHops.length >= maxHops) return;

      const incomingEdges = (inAdj.get(currentAddr) || []).slice(0, 10);
      for (const edge of incomingEdges) {
        if (visited.has(edge.from)) continue;
        if (
          nextTsMs !== null &&
          edge.timestampMs !== null &&
          edge.timestampMs > nextTsMs
        ) {
          continue; // Incoming predecessor must occur at or before subsequent transfer
        }
        visited.add(edge.from);
        currentHops.push(edge);
        dfsBackward(edge.from, visited, currentHops, edge.timestampMs ?? nextTsMs);
        currentHops.pop();
        visited.delete(edge.from);
      }
    };

    dfsBackward(sourceWallet, new Set([sourceWallet]), [], null);
    if (traceDirection === 'incoming') {
      results.push(...backwardPaths);
    } else {
      results.push(...backwardPaths.slice(0, Math.max(0, maxPaths - results.length)));
    }
  }

  // Sort: multi-hop paths first (when exploring) or shortest/highest value, then deduplicate path signatures
  const seenSig = new Set();
  const unique = [];
  const sorted = results.sort((a, b) => {
    if (destinationWallet) {
      if (a.totalHops !== b.totalHops) return a.totalHops - b.totalHops;
    } else if (b.totalHops !== a.totalHops) {
      return b.totalHops - a.totalHops;
    }
    const aVal = a.observedValueSummary[0]?.boundedObservedValue || 0;
    const bVal = b.observedValueSummary[0]?.boundedObservedValue || 0;
    return bVal - aVal;
  });

  for (const p of sorted) {
    const sig = p.hops.map((h) => `${h.txHash}:${h.from}:${h.to}:${h.assetSymbol}`).join('|');
    if (seenSig.has(sig)) continue;
    seenSig.add(sig);
    unique.push({ ...p, pathId: `path-${unique.length + 1}` });
    if (unique.length >= maxPaths) break;
  }

  return unique;
}

/**
 * Transparent rule-based unusual fund movement detection.
 * Clearly separates baseline-dependent checks from insufficient-data conditions.
 */
function detectUnusualMovements({
  sourceWallet,
  allSourceHistoryTxs,
  filteredConfirmedTxs,
  paths,
  riskAssessmentsByWallet,
}) {
  const findings = [];
  const insufficientDataNotices = [];
  const seenFindingKey = new Set();

  const pushFinding = (key, finding) => {
    if (seenFindingKey.has(key)) return;
    seenFindingKey.add(key);
    findings.push({
      id: `um-${findings.length + 1}`,
      ...finding,
      disclaimer:
        'Rule-based observation of an unusual transaction pattern. This does not confirm fraud, illicit intent, or ownership.',
    });
  };

  // 1. Sudden high-value transfers compared with source wallet's available historical activity
  const confirmedHistory = allSourceHistoryTxs.filter((tx) => tx.status === 'confirmed');
  const historyByAsset = new Map();
  for (const tx of confirmedHistory) {
    const key = `${tx.assetType}:${tx.assetSymbol}`;
    if (!historyByAsset.has(key)) historyByAsset.set(key, []);
    historyByAsset.get(key).push(tx);
  }

  const nativeHist = confirmedHistory.filter((tx) => tx.assetType === 'native' && tx.amount > 0);
  if (nativeHist.length < 5) {
    insufficientDataNotices.push(
      `Historical baseline check skipped for native transfers: only ${nativeHist.length} non-zero confirmed native transaction(s) retrieved for source wallet (minimum 5 required).`
    );
  }

  for (const [assetKey, list] of historyByAsset.entries()) {
    const nonZero = list.filter((t) => t.amount > 0);
    if (nonZero.length < 5) continue;
    const amounts = nonZero.map((t) => t.amount).sort((a, b) => a - b);
    const mean = amounts.reduce((s, v) => s + v, 0) / amounts.length;
    const mid = Math.floor(amounts.length / 2);
    const median = amounts.length % 2 === 0 ? (amounts[mid - 1] + amounts[mid]) / 2 : amounts[mid];

    const filteredSameAsset = filteredConfirmedTxs.filter(
      (t) =>
        `${t.assetType}:${t.assetSymbol}` === assetKey &&
        (t.from === sourceWallet || t.to === sourceWallet) &&
        t.amount > 0
    );

    const outliers = filteredSameAsset.filter(
      (t) => t.amount >= Math.max(mean * 3, median * 4) && t.amount > 0
    );

    for (const tx of outliers.slice(0, 3)) {
      const ratioToMedian = median > 0 ? roundAmount(tx.amount / median, 1) : null;
      const ratioToMean = mean > 0 ? roundAmount(tx.amount / mean, 1) : null;
      const severity = (ratioToMedian || 0) >= 8 || (ratioToMean || 0) >= 6 ? 'High' : 'Medium';
      pushFinding(`highval:${tx.hash}:${assetKey}`, {
        patternType: 'sudden_high_value',
        patternName: 'Sudden High-Value Transfer',
        severity,
        relevantWallets: [tx.from, tx.to],
        relatedTxHashes: [tx.hash],
        timestamp: tx.timestamp,
        explanation: `Transfer of ${tx.amount} ${tx.assetSymbol} is ${ratioToMean}x the wallet's observed historical average (${roundAmount(mean, 4)} ${tx.assetSymbol}) across ${nonZero.length} historical transfers.`,
      });
    }
  }

  // 2. Rapid transfers between multiple wallets (within 30 min window, >= 4 txs & >= 3 distinct counterparties)
  const timestampedConfirmed = filteredConfirmedTxs
    .filter((tx) => tx.timestampMs !== null)
    .sort((a, b) => a.timestampMs - b.timestampMs);

  const byWalletEvents = new Map();
  for (const tx of timestampedConfirmed) {
    if (!byWalletEvents.has(tx.from)) byWalletEvents.set(tx.from, []);
    byWalletEvents.get(tx.from).push(tx);
  }

  for (const [wallet, txList] of byWalletEvents.entries()) {
    if (txList.length < 4) continue;
    let left = 0;
    for (let right = 0; right < txList.length; right += 1) {
      while (txList[right].timestampMs - txList[left].timestampMs > 30 * MINUTE_MS) {
        left += 1;
      }
      const windowSlice = txList.slice(left, right + 1);
      const distinctReceivers = new Set(windowSlice.map((t) => t.to));
      if (windowSlice.length >= 4 && distinctReceivers.size >= 3) {
        const spanMin = Math.max(
          1,
          Math.round((txList[right].timestampMs - txList[left].timestampMs) / MINUTE_MS)
        );
        pushFinding(`rapidmulti:${wallet}:${txList[left].hash}`, {
          patternType: 'rapid_multi_wallet_transfers',
          patternName: 'Rapid Multi-Wallet Outflows',
          severity: windowSlice.length >= 7 || spanMin <= 10 ? 'High' : 'Medium',
          relevantWallets: [wallet, ...Array.from(distinctReceivers).slice(0, 5)],
          relatedTxHashes: windowSlice.slice(0, 6).map((t) => t.hash),
          timestamp: txList[right].timestamp,
          explanation: `${shortenAddress(wallet)} initiated ${windowSlice.length} transfers to ${distinctReceivers.size} distinct addresses within ${spanMin} minute(s).`,
        });
        break;
      }
    }
  }

  // 3. Repeated transfers between the same wallet pairs (>= 4 confirmed transfers between same from->to)
  const pairMap = new Map();
  for (const tx of filteredConfirmedTxs) {
    const pairKey = `${tx.from}->${tx.to}`;
    if (!pairMap.has(pairKey)) pairMap.set(pairKey, []);
    pairMap.get(pairKey).push(tx);
  }
  for (const [pairKey, list] of pairMap.entries()) {
    if (list.length >= 4) {
      const sorted = [...list].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
      pushFinding(`repeatedpair:${pairKey}`, {
        patternType: 'repeated_pair_transfers',
        patternName: 'Repeated Transfers Between Same Wallet Pair',
        severity: list.length >= 6 ? 'Medium' : 'Low',
        relevantWallets: [list[0].from, list[0].to],
        relatedTxHashes: sorted.slice(0, 6).map((t) => t.hash),
        timestamp: sorted[0].timestamp,
        explanation: `Observed ${list.length} repeated transfers from ${shortenAddress(list[0].from)} to ${shortenAddress(list[0].to)}.`,
      });
    }
  }

  // 4. Large outgoing transfers shortly after incoming transfers (pass-through within 60 min, 50%-110% of incoming)
  const walletInOut = new Map();
  for (const tx of timestampedConfirmed) {
    if (tx.amount <= 0) continue;
    if (!walletInOut.has(tx.to)) walletInOut.set(tx.to, { incoming: [], outgoing: [] });
    walletInOut.get(tx.to).incoming.push(tx);
    if (!walletInOut.has(tx.from)) walletInOut.set(tx.from, { incoming: [], outgoing: [] });
    walletInOut.get(tx.from).outgoing.push(tx);
  }

  for (const [wallet, { incoming, outgoing }] of walletInOut.entries()) {
    for (const inTx of incoming) {
      const matchingOut = outgoing.find(
        (outTx) =>
          outTx.assetType === inTx.assetType &&
          outTx.assetSymbol === inTx.assetSymbol &&
          outTx.timestampMs >= inTx.timestampMs &&
          outTx.timestampMs - inTx.timestampMs <= HOUR_MS &&
          outTx.amount >= inTx.amount * 0.5 &&
          outTx.amount <= inTx.amount * 1.1 &&
          outTx.hash !== inTx.hash
      );
      if (matchingOut) {
        const deltaMin = Math.max(
          1,
          Math.round((matchingOut.timestampMs - inTx.timestampMs) / MINUTE_MS)
        );
        const pct = roundAmount((matchingOut.amount / inTx.amount) * 100, 1);
        pushFinding(`passthrough:${wallet}:${inTx.hash}:${matchingOut.hash}`, {
          patternType: 'rapid_passthrough',
          patternName: 'Rapid Outgoing Transfer After Inflow',
          severity: deltaMin <= 15 && pct >= 80 ? 'High' : 'Medium',
          relevantWallets: [inTx.from, wallet, matchingOut.to],
          relatedTxHashes: [inTx.hash, matchingOut.hash],
          timestamp: matchingOut.timestamp,
          explanation: `${shortenAddress(wallet)} received ${inTx.amount} ${inTx.assetSymbol} and transferred ${matchingOut.amount} ${matchingOut.assetSymbol} (${pct}% of inflow) within ${deltaMin} minute(s).`,
        });
        break;
      }
    }
  }

  // 5. Unusually high transaction frequency vs available daily baseline
  const sourceTimestamped = confirmedHistory.filter((tx) => tx.timestampMs !== null);
  const dailyBuckets = new Map();
  for (const tx of sourceTimestamped) {
    const dayKey = new Date(tx.timestampMs).toISOString().slice(0, 10);
    if (!dailyBuckets.has(dayKey)) dailyBuckets.set(dayKey, []);
    dailyBuckets.get(dayKey).push(tx);
  }

  if (sourceTimestamped.length < 10 || dailyBuckets.size < 3) {
    insufficientDataNotices.push(
      `Frequency anomaly check skipped: requires at least 10 timestamped transactions across 3 active days (observed ${sourceTimestamped.length} tx(s) across ${dailyBuckets.size} day(s)).`
    );
  } else {
    const avgDaily = sourceTimestamped.length / dailyBuckets.size;
    let peakDay = null;
    let peakList = [];
    for (const [day, list] of dailyBuckets.entries()) {
      if (list.length > peakList.length) {
        peakDay = day;
        peakList = list;
      }
    }
    if (peakList.length >= 8 && peakList.length >= avgDaily * 4) {
      pushFinding(`highfreq:${sourceWallet}:${peakDay}`, {
        patternType: 'high_frequency_burst',
        patternName: 'Unusually High Transaction Frequency',
        severity: peakList.length >= avgDaily * 6 ? 'High' : 'Medium',
        relevantWallets: [sourceWallet],
        relatedTxHashes: peakList.slice(0, 6).map((t) => t.hash),
        timestamp: peakList[peakList.length - 1].timestamp,
        explanation: `On ${peakDay}, ${shortenAddress(sourceWallet)} recorded ${peakList.length} transactions compared to an observed daily active average of ${roundAmount(avgDaily, 1)} tx/day.`,
      });
    }
  }

  // 6. Multi-hop movement through several intermediate wallets in a short period (>= 2 hops within <= 60 min)
  for (const path of paths) {
    if (path.totalHops < 2 || !path.firstTransactionTimestamp || !path.lastTransactionTimestamp) {
      continue;
    }
    const spanMs = Date.parse(path.lastTransactionTimestamp) - Date.parse(path.firstTransactionTimestamp);
    if (spanMs >= 0 && spanMs <= HOUR_MS) {
      const spanMin = Math.max(1, Math.round(spanMs / MINUTE_MS));
      pushFinding(`rapidchain:${path.wallets.join('>')}`, {
        patternType: 'rapid_multi_hop_chain',
        patternName: 'Rapid Multi-Hop Fund Chain',
        severity: spanMin <= 15 && path.totalHops >= 3 ? 'High' : 'Medium',
        relevantWallets: path.wallets,
        relatedTxHashes: path.hops.map((h) => h.txHash),
        timestamp: path.lastTransactionTimestamp,
        explanation: `A ${path.totalHops}-hop sequence across ${path.wallets.length} wallets completed within ${spanMin} minute(s).`,
      });
    }
  }

  // 7. Activity involving wallets already classified as High/Critical by existing risk analysis system
  for (const [wallet, assessment] of Object.entries(riskAssessmentsByWallet)) {
    if (assessment && (assessment.riskCategory === 'High' || assessment.riskCategory === 'Critical')) {
      const relatedTxs = filteredConfirmedTxs
        .filter((tx) => tx.from === wallet || tx.to === wallet)
        .slice(0, 5);
      pushFinding(`highrisk:${wallet}`, {
        patternType: 'high_risk_wallet_involved',
        patternName: 'Previously Assessed High-Risk Wallet Involved',
        severity: 'High',
        relevantWallets: [wallet],
        relatedTxHashes: relatedTxs.map((t) => t.hash),
        timestamp: assessment.analyzedAt || relatedTxs[0]?.timestamp || null,
        explanation: `Wallet ${shortenAddress(wallet)} has an existing ${assessment.riskCategory} risk assessment (score ${assessment.riskScore}/100) in your analysis history.`,
      });
    }
  }

  return {
    findings,
    insufficientDataNotices,
    disclaimer:
      'Detected patterns reflect rule-based statistical and temporal heuristics on retrieved public transactions. Unusual patterns do not establish fraud or confirmed malicious behavior.',
  };
}

function buildFlowSummaries(sourceWallet, confirmedFilteredTxs) {
  const incomingTxs = confirmedFilteredTxs
    .filter((tx) => tx.to === sourceWallet && tx.from !== sourceWallet)
    .sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

  const outgoingTxs = confirmedFilteredTxs
    .filter((tx) => tx.from === sourceWallet && tx.to !== sourceWallet)
    .sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

  const summarizeSide = (txList, counterpartField) => {
    const uniqueWallets = new Set(txList.map((t) => t[counterpartField]));
    const byAsset = aggregateByAsset(txList);

    return {
      totalTransactions: txList.length,
      uniqueCounterparties: uniqueWallets.size,
      volumeByAsset: byAsset.map((a) => ({
        symbol: a.symbol,
        assetType: a.assetType,
        tokenAddress: a.tokenAddress,
        totalVolume: a.totalVolume,
        txCount: a.txCount,
      })),
      largestTransactionsByAsset: byAsset
        .filter((a) => a.largestTx)
        .map((a) => ({
          symbol: a.symbol,
          assetType: a.assetType,
          tokenAddress: a.tokenAddress,
          amount: a.largestTx.amount,
          txHash: a.largestTx.txHash,
          from: a.largestTx.from,
          to: a.largestTx.to,
          timestamp: a.largestTx.timestamp,
        })),
      recentTransactions: txList.slice(0, 12).map((t) => ({
        txHash: t.hash,
        from: t.from,
        to: t.to,
        amount: t.amount,
        assetSymbol: t.assetSymbol,
        assetType: t.assetType,
        tokenAddress: t.tokenAddress,
        timestamp: t.timestamp,
        blockNumber: t.blockNumber,
        status: t.status,
      })),
    };
  };

  const incomingSummary = summarizeSide(incomingTxs, 'from');
  const outgoingSummary = summarizeSide(outgoingTxs, 'to');

  // Per-asset side-by-side comparison without ever mixing units
  const comparisonMap = new Map();
  for (const item of incomingSummary.volumeByAsset) {
    const key = `${item.assetType}:${item.symbol}:${item.tokenAddress || ''}`;
    comparisonMap.set(key, {
      symbol: item.symbol,
      assetType: item.assetType,
      tokenAddress: item.tokenAddress,
      incomingVolume: item.totalVolume,
      outgoingVolume: 0,
      incomingCount: item.txCount,
      outgoingCount: 0,
      netFlow: item.totalVolume,
    });
  }
  for (const item of outgoingSummary.volumeByAsset) {
    const key = `${item.assetType}:${item.symbol}:${item.tokenAddress || ''}`;
    const existing = comparisonMap.get(key) || {
      symbol: item.symbol,
      assetType: item.assetType,
      tokenAddress: item.tokenAddress,
      incomingVolume: 0,
      outgoingVolume: 0,
      incomingCount: 0,
      outgoingCount: 0,
      netFlow: 0,
    };
    existing.outgoingVolume = item.totalVolume;
    existing.outgoingCount = item.txCount;
    existing.netFlow = roundAmount(existing.incomingVolume - existing.outgoingVolume, 8);
    comparisonMap.set(key, existing);
  }

  const assetComparison = Array.from(comparisonMap.values()).sort(
    (a, b) => b.incomingCount + b.outgoingCount - (a.incomingCount + a.outgoingCount)
  );

  return {
    incomingSummary: { ...incomingSummary, assetComparison },
    outgoingSummary: { ...outgoingSummary, assetComparison },
  };
}

function buildGraphNodesAndEdges({
  sourceWallet,
  destinationWallet,
  subgraph,
  paths,
  riskAssessmentsByWallet,
}) {
  const pathEdgeIds = new Set();
  const walletPathIds = new Map();

  for (const p of paths) {
    for (const h of p.hops) {
      pathEdgeIds.add(`${h.txHash}:${h.from}:${h.to}:${h.assetSymbol}`);
    }
    for (const w of p.wallets) {
      if (!walletPathIds.has(w)) walletPathIds.set(w, []);
      if (!walletPathIds.get(w).includes(p.pathId)) {
        walletPathIds.get(w).push(p.pathId);
      }
    }
  }

  const nodeStats = new Map();
  for (const addr of subgraph.nodeAddresses) {
    nodeStats.set(addr, {
      inTxs: [],
      outTxs: [],
      connectedMap: new Map(),
      timestamps: [],
    });
  }

  const edges = subgraph.reachableEdges.map((edge, idx) => {
    const fromStat = nodeStats.get(edge.from);
    const toStat = nodeStats.get(edge.to);

    if (fromStat) {
      fromStat.outTxs.push(edge);
      if (edge.timestamp) fromStat.timestamps.push(edge.timestamp);
      const cp = fromStat.connectedMap.get(edge.to) || {
        address: edge.to,
        shortAddress: shortenAddress(edge.to),
        outgoingCount: 0,
        incomingCount: 0,
      };
      cp.outgoingCount += 1;
      fromStat.connectedMap.set(edge.to, cp);
    }

    if (toStat) {
      toStat.inTxs.push(edge);
      if (edge.timestamp) toStat.timestamps.push(edge.timestamp);
      const cp = toStat.connectedMap.get(edge.from) || {
        address: edge.from,
        shortAddress: shortenAddress(edge.from),
        outgoingCount: 0,
        incomingCount: 0,
      };
      cp.incomingCount += 1;
      toStat.connectedMap.set(edge.from, cp);
    }

    return {
      id: edge.id || `edge-${idx + 1}`,
      source: edge.from,
      target: edge.to,
      txHash: edge.hash,
      amount: edge.amount,
      assetSymbol: edge.assetSymbol,
      assetType: edge.assetType,
      tokenAddress: edge.tokenAddress || null,
      timestamp: edge.timestamp,
      blockNumber: edge.blockNumber,
      status: edge.status,
      hopNumber: edge.hopNumber,
      direction: edge.directionFromSource,
      isOnPath: pathEdgeIds.has(`${edge.hash}:${edge.from}:${edge.to}:${edge.assetSymbol}`),
    };
  });

  const nodes = subgraph.nodeAddresses.map((addr) => {
    const stat = nodeStats.get(addr);
    const inByAsset = aggregateByAsset(stat.inTxs).map((a) => ({
      symbol: a.symbol,
      assetType: a.assetType,
      tokenAddress: a.tokenAddress,
      amount: a.totalVolume,
      txCount: a.txCount,
    }));
    const outByAsset = aggregateByAsset(stat.outTxs).map((a) => ({
      symbol: a.symbol,
      assetType: a.assetType,
      tokenAddress: a.tokenAddress,
      amount: a.totalVolume,
      txCount: a.txCount,
    }));

    const sortedTs = [...stat.timestamps].sort((a, b) => Date.parse(a) - Date.parse(b));
    const role =
      addr === sourceWallet
        ? 'source'
        : destinationWallet && addr === destinationWallet
          ? 'destination'
          : (subgraph.hopDistances.get(addr) || 0) > 1
            ? 'intermediate'
            : 'counterparty';

    const connectedWallets = Array.from(stat.connectedMap.values())
      .map((c) => ({
        address: c.address,
        shortAddress: c.shortAddress,
        txCount: c.incomingCount + c.outgoingCount,
        direction:
          c.incomingCount > 0 && c.outgoingCount > 0
            ? 'both'
            : c.incomingCount > 0
              ? 'incoming'
              : 'outgoing',
      }))
      .sort((a, b) => b.txCount - a.txCount)
      .slice(0, 25);

    const nativeIn = inByAsset.find((a) => a.assetType === 'native')?.amount || 0;
    const nativeOut = outByAsset.find((a) => a.assetType === 'native')?.amount || 0;

    return {
      id: addr,
      address: addr,
      shortAddress: shortenAddress(addr),
      role,
      hopDistance: subgraph.hopDistances.has(addr) ? subgraph.hopDistances.get(addr) : null,
      incomingCount: stat.inTxs.length,
      outgoingCount: stat.outTxs.length,
      incomingVolumeByAsset: inByAsset,
      outgoingVolumeByAsset: outByAsset,
      nativeIncomingVolume: nativeIn,
      nativeOutgoingVolume: nativeOut,
      firstObservedAt: sortedTs[0] || null,
      lastObservedAt: sortedTs[sortedTs.length - 1] || null,
      connectedWallets,
      relatedPathIds: walletPathIds.get(addr) || [],
      riskAssessment: riskAssessmentsByWallet[addr] || null,
    };
  });

  return { nodes, edges };
}

function buildTimeline(filteredTxs, reachableEdges, sourceWallet) {
  const edgeLookup = new Map();
  for (const edge of reachableEdges) {
    edgeLookup.set(edge.id, edge);
  }

  const relevantTxs = filteredTxs.filter(
    (tx) => edgeLookup.has(tx.id) || tx.from === sourceWallet || tx.to === sourceWallet
  );

  return relevantTxs
    .map((tx) => {
      const edge = edgeLookup.get(tx.id);
      const direction =
        tx.to === sourceWallet && tx.from !== sourceWallet
          ? 'incoming'
          : tx.from === sourceWallet && tx.to !== sourceWallet
            ? 'outgoing'
            : 'intermediate';

      return {
        id: `tl-${tx.id}`,
        edgeId: edge ? edge.id : null,
        timestamp: tx.timestamp,
        from: tx.from,
        to: tx.to,
        amount: tx.amount,
        assetSymbol: tx.assetSymbol,
        assetType: tx.assetType,
        tokenAddress: tx.tokenAddress || null,
        hopNumber: edge ? edge.hopNumber : tx.from === sourceWallet || tx.to === sourceWallet ? 1 : null,
        status: tx.status,
        txHash: tx.hash,
        blockNumber: tx.blockNumber,
        direction,
      };
    })
    .sort((a, b) => {
      if (!a.timestamp && !b.timestamp) return 0;
      if (!a.timestamp) return 1;
      if (!b.timestamp) return -1;
      return Date.parse(a.timestamp) - Date.parse(b.timestamp);
    })
    .slice(0, 300);
}

async function lookupExistingRiskAssessments(addresses, blockchain, userId) {
  if (!userId || !addresses || addresses.length === 0) return {};

  const rows = await WalletAnalysis.find({
    userId,
    blockchain,
    walletAddress: { $in: addresses },
  })
    .sort({ createdAt: -1 })
    .select('walletAddress riskScore riskCategory riskLevel createdAt')
    .lean();

  const map = {};
  for (const row of rows) {
    const addr = String(row.walletAddress || '').toLowerCase();
    if (!map[addr]) {
      map[addr] = {
        analysisId: row._id.toString(),
        riskScore: row.riskScore,
        riskCategory: row.riskCategory,
        riskLevel: row.riskLevel,
        analyzedAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
      };
    }
  }
  return map;
}

/**
 * Pure computational trace builder (also unit-testable without HTTP/DB mocks).
 */
function buildFundFlowTraceResult({
  config,
  allNormalized,
  providerMeta,
  riskAssessmentsByWallet = {},
}) {
  const {
    filtered: filteredTxs,
    excludedByDateCount,
    excludedByMinValueCount,
    excludedMissingTimestampOnDateFilter,
  } = filterTransactions(allNormalized.transactions, config);

  const confirmedFilteredTxs = filteredTxs.filter((tx) => tx.status === 'confirmed');
  const sourceHistoryTxs = allNormalized.transactions.filter(
    (tx) => tx.from === config.sourceWallet || tx.to === config.sourceWallet
  );

  const subgraph = buildReachableSubgraph(confirmedFilteredTxs, config);
  const paths = findMultiHopPaths(subgraph.reachableEdges, {
    sourceWallet: config.sourceWallet,
    destinationWallet: config.destinationWallet,
    maxHops: config.maxHops,
    traceDirection: config.traceDirection,
  });

  const { nodes, edges } = buildGraphNodesAndEdges({
    sourceWallet: config.sourceWallet,
    destinationWallet: config.destinationWallet,
    subgraph,
    paths,
    riskAssessmentsByWallet,
  });

  const { incomingSummary, outgoingSummary } = buildFlowSummaries(
    config.sourceWallet,
    confirmedFilteredTxs
  );

  const timeline = buildTimeline(filteredTxs, subgraph.reachableEdges, config.sourceWallet);

  const unusualMovements = detectUnusualMovements({
    sourceWallet: config.sourceWallet,
    allSourceHistoryTxs: sourceHistoryTxs,
    filteredConfirmedTxs: confirmedFilteredTxs,
    paths,
    riskAssessmentsByWallet,
  });

  const reasons = [];
  if (providerMeta.anyTruncated) {
    reasons.push(
      'Native transaction history hit the per-wallet retrieval cap for one or more queried wallets.'
    );
  }
  if (providerMeta.anyTokenTruncated) {
    reasons.push('ERC-20 token transfer history was truncated at the provider limit.');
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
      `${providerMeta.failedFetches.length} intermediate wallet query(ies) failed or hit provider rate limits.`
    );
  }
  if (subgraph.edgesTruncated) {
    reasons.push(
      `Graph edge rendering was capped at ${MAX_GRAPH_EDGES} of ${subgraph.totalReachableEdgeCount} reachable transactions.`
    );
  }
  if (allNormalized.missingTimestampCount > 0) {
    reasons.push(
      `${allNormalized.missingTimestampCount} retrieved transaction(s) lacked valid blockchain timestamps.`
    );
  }

  const partialHistory = Boolean(
    providerMeta.anyTruncated ||
      providerMeta.anyTokenTruncated ||
      providerMeta.frontierSkippedCount > 0 ||
      providerMeta.failedFetches.length > 0 ||
      subgraph.edgesTruncated ||
      (providerMeta.tokenStatusSummary && providerMeta.tokenStatusSummary !== 'ok')
  );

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
    confirmedTransactionsCount: confirmedFilteredTxs.length,
    failedTransactionsCount: allNormalized.failedTransactionsCount,
    missingTimestampCount: allNormalized.missingTimestampCount,
    excludedByDateCount,
    excludedByMinValueCount,
    excludedMissingTimestampOnDateFilter,
    tokenStatus: providerMeta.tokenStatusSummary,
  };

  return {
    sourceWallet: config.sourceWallet,
    destinationWallet: config.destinationWallet,
    blockchain: config.blockchain,
    nativeSymbol: config.nativeSymbol,
    filters: {
      maxHops: config.maxHops,
      startDate: config.normalizedStart,
      endDate: config.normalizedEnd,
      minimumValue: config.minimumValue,
      traceDirection: config.traceDirection,
    },
    nodes,
    edges,
    paths,
    incomingSummary,
    outgoingSummary,
    timeline,
    unusualMovements,
    dataCoverage,
    generatedAt: new Date().toISOString(),
  };
}

function formatTraceDocument(doc) {
  return {
    success: true,
    traceId: doc._id.toString(),
    sourceWallet: doc.sourceWallet,
    destinationWallet: doc.destinationWallet || null,
    blockchain: doc.blockchain,
    nativeSymbol: CHAIN_SYMBOLS[doc.blockchain] || 'ETH',
    filters: doc.filters,
    nodes: doc.nodes || [],
    edges: doc.edges || [],
    paths: doc.paths || [],
    incomingSummary: doc.incomingSummary || {},
    outgoingSummary: doc.outgoingSummary || {},
    timeline: doc.timeline || [],
    unusualMovements: doc.unusualMovements || { findings: [], insufficientDataNotices: [] },
    dataCoverage: doc.dataCoverage || {},
    generatedAt: new Date(doc.generatedAt).toISOString(),
  };
}

/**
 * Execute an end-to-end multi-hop fund flow trace from live blockchain data and persist for authenticated users.
 */
async function traceAndPersistFundFlow(params) {
  const config = validateTraceParams(params);
  const userId = params.userId || null;

  const providerMeta = await collectMultiHopBlockchainData(config);
  const allNormalized = normalizeAndDeduplicateTransactions(
    providerMeta.rawBatches,
    config.nativeSymbol
  );

  // Gather all addresses in filtered confirmed transactions for risk lookup
  const addressSet = new Set([config.sourceWallet]);
  if (config.destinationWallet) addressSet.add(config.destinationWallet);
  for (const tx of allNormalized.transactions) {
    addressSet.add(tx.from);
    addressSet.add(tx.to);
  }

  const riskAssessmentsByWallet = await lookupExistingRiskAssessments(
    Array.from(addressSet),
    config.blockchain,
    userId
  );

  const traceResult = buildFundFlowTraceResult({
    config,
    allNormalized,
    providerMeta,
    riskAssessmentsByWallet,
  });

  let traceId = `trace-${Date.now()}`;
  if (userId) {
    const saved = await FundFlowTrace.create({
      userId,
      sourceWallet: traceResult.sourceWallet,
      destinationWallet: traceResult.destinationWallet,
      blockchain: traceResult.blockchain,
      filters: traceResult.filters,
      nodes: traceResult.nodes,
      edges: traceResult.edges,
      paths: traceResult.paths,
      incomingSummary: traceResult.incomingSummary,
      outgoingSummary: traceResult.outgoingSummary,
      timeline: traceResult.timeline,
      unusualMovements: traceResult.unusualMovements,
      dataCoverage: traceResult.dataCoverage,
      generatedAt: new Date(traceResult.generatedAt),
    });
    traceId = saved._id.toString();
  }

  return {
    success: true,
    traceId,
    ...traceResult,
  };
}

module.exports = {
  DEFAULT_MAX_HOPS,
  MAX_ALLOWED_HOPS,
  CHAIN_SYMBOLS,
  shortenAddress,
  roundAmount,
  parseDateBounds,
  validateTraceParams,
  normalizeAndDeduplicateTransactions,
  filterTransactions,
  collectMultiHopBlockchainData,
  lookupExistingRiskAssessments,
  buildReachableSubgraph,
  findMultiHopPaths,
  detectUnusualMovements,
  buildFundFlowTraceResult,
  formatTraceDocument,
  traceAndPersistFundFlow,
};
