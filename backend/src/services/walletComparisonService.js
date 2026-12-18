const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const Watchlist = require('../models/Watchlist');
const WalletComparison = require('../models/WalletComparison');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isLiveChainSupported,
  isValidObjectId,
  isValidWalletAddress,
} = require('../utils/validators');
const { analyzeAndPersistWallet } = require('./walletAnalysisService');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;
const OUTDATED_ANALYSIS_MS = 7 * DAY_MS;

const MAX_WALLETS = 4;
const MIN_WALLETS = 2;
const DEFAULT_TX_LIMIT = 200;
const MAX_TX_LIMIT = 500;
const MAX_COMMON_COUNTERPARTIES = 100;
const MAX_GRAPH_COUNTERPARTIES = 40;
const MAX_TX_REFS_PER_CELL = 10;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const RISK_SCORE_DISCLAIMER =
  'Risk scores (0-100) reflect deterministic behavioral heuristics and model outputs over observed on-chain data. They are not calibrated fraud probabilities or proof of illicit activity.';

const COUNTERPARTY_DISCLAIMER =
  'A shared counterparty is an observable on-chain interaction relationship, not proof of common ownership, coordination, or suspicious activity.';

const SUMMARY_DISCLAIMER =
  'Comparison summaries reflect computed differences across available records. Missing or incomplete histories are explicitly separated from zero-value metrics.';

function shortenAddress(address = '', start = 6, end = 4) {
  if (!address) return '';
  if (address.length <= start + end + 3) return address;
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

function roundNum(val, decimals = 6) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 0;
  return Number(Number(val).toFixed(decimals));
}

function parseDateFilters(filters = {}) {
  const safeFilters = filters && typeof filters === 'object' ? filters : {};
  let startMs = null;
  let endMs = null;
  let startDate = null;
  let endDate = null;

  if (
    safeFilters.startDate !== undefined &&
    safeFilters.startDate !== null &&
    String(safeFilters.startDate).trim() !== ''
  ) {
    const raw = String(safeFilters.startDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError(
        'Invalid filters.startDate format. Use ISO-8601 or YYYY-MM-DD.',
        400
      );
    }
    startMs = parsed;
    startDate = new Date(parsed).toISOString();
  }

  if (
    safeFilters.endDate !== undefined &&
    safeFilters.endDate !== null &&
    String(safeFilters.endDate).trim() !== ''
  ) {
    const raw = String(safeFilters.endDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError(
        'Invalid filters.endDate format. Use ISO-8601 or YYYY-MM-DD.',
        400
      );
    }
    endMs = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? parsed + DAY_MS - 1 : parsed;
    endDate = new Date(endMs).toISOString();
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    throw new AppError('filters.startDate cannot be later than filters.endDate.', 400);
  }

  const rawLimit = safeFilters.txLimit;
  const txLimit =
    rawLimit !== undefined && rawLimit !== null && rawLimit !== ''
      ? Math.min(Math.max(Number.parseInt(rawLimit, 10) || DEFAULT_TX_LIMIT, 10), MAX_TX_LIMIT)
      : DEFAULT_TX_LIMIT;

  return {
    startMs,
    endMs,
    startDate,
    endDate,
    dateFilterApplied: startMs !== null || endMs !== null,
    txLimit,
  };
}

function validateComparisonWallets(rawWallets) {
  if (!Array.isArray(rawWallets)) {
    throw new AppError('wallets must be an array of 2 to 4 wallet objects.', 400);
  }
  if (rawWallets.length < MIN_WALLETS || rawWallets.length > MAX_WALLETS) {
    throw new AppError(
      `Comparison requires between ${MIN_WALLETS} and ${MAX_WALLETS} wallets (received ${rawWallets.length}).`,
      400
    );
  }

  const normalizedWallets = [];
  const seenAddresses = new Set();
  const networks = new Set();

  for (let i = 0; i < rawWallets.length; i += 1) {
    const entry = rawWallets[i];
    if (!entry || typeof entry !== 'object') {
      throw new AppError(`Wallet entry at index ${i} must be an object.`, 400);
    }

    const addressInput = entry.address || entry.walletAddress || entry.wallet_address || '';
    const network = String(entry.network || entry.chain || entry.blockchain || 'ethereum')
      .trim()
      .toLowerCase();

    if (!SUPPORTED_CHAINS.includes(network)) {
      throw new AppError(
        `Unsupported blockchain network "${network}" for wallet ${i + 1}. Supported: ${SUPPORTED_CHAINS.join(', ')}.`,
        400
      );
    }

    const check = isValidWalletAddress(addressInput, network);
    if (!check.valid) {
      throw new AppError(`Wallet ${i + 1} invalid: ${check.error}`, 400);
    }

    if (seenAddresses.has(check.normalized)) {
      throw new AppError(
        `Duplicate wallet address detected (${shortenAddress(check.normalized)}). Select distinct wallets to compare.`,
        400
      );
    }
    seenAddresses.add(check.normalized);
    networks.add(network);

    let analysisId = null;
    if (entry.analysisId !== undefined && entry.analysisId !== null && entry.analysisId !== '') {
      if (!isValidObjectId(String(entry.analysisId))) {
        throw new AppError(`Invalid analysisId for wallet ${i + 1}.`, 400);
      }
      analysisId = String(entry.analysisId);
    }

    normalizedWallets.push({
      address: check.normalized,
      network,
      analysisId,
      label: typeof entry.label === 'string' ? entry.label.trim().slice(0, 80) : '',
    });
  }

  if (networks.size > 1) {
    throw new AppError(
      `Incompatible blockchain networks selected (${Array.from(networks).join(', ')}). All compared wallets must belong to the same network.`,
      400
    );
  }

  const network = Array.from(networks)[0];
  return {
    wallets: normalizedWallets,
    network,
    nativeSymbol: CHAIN_SYMBOLS[network] || 'ETH',
  };
}

async function loadWalletRecord({ walletSpec, userId, txLimit, analyzeMissing }) {
  const { address, network, analysisId, label } = walletSpec;

  const watchlistEntry = await Watchlist.findOne({
    userId,
    walletAddress: address,
    blockchain: network,
  }).lean();

  let analysis = null;
  if (analysisId) {
    analysis = await WalletAnalysis.findById(analysisId).lean();
    if (!analysis) {
      throw new AppError(`Referenced analysis record "${analysisId}" was not found.`, 404);
    }
    if (analysis.userId.toString() !== userId.toString()) {
      throw new AppError(
        'You do not have permission to access one of the referenced wallet analyses.',
        403
      );
    }
    if (
      analysis.walletAddress.toLowerCase() !== address ||
      analysis.blockchain.toLowerCase() !== network
    ) {
      throw new AppError(
        'Referenced analysisId does not match the specified wallet address or network.',
        400
      );
    }
  } else {
    analysis = await WalletAnalysis.findOne({
      userId,
      walletAddress: address,
      blockchain: network,
    })
      .sort({ createdAt: -1 })
      .lean();
  }

  if (!analysis && analyzeMissing) {
    if (!isLiveChainSupported(network)) {
      throw new AppError(
        `Cannot run live analysis for ${network}: live transaction indexing is currently supported for Ethereum Mainnet only.`,
        400
      );
    }
    const created = await analyzeAndPersistWallet({
      walletAddress: address,
      chain: network,
      userId,
    });
    if (created && created.analysisId) {
      analysis = await WalletAnalysis.findById(created.analysisId).lean();
    }
  }

  const resolvedLabel = label || (watchlistEntry ? watchlistEntry.label : '') || '';

  if (!analysis) {
    return {
      address,
      shortAddress: shortenAddress(address),
      network,
      label: resolvedLabel,
      isWatched: Boolean(watchlistEntry),
      analysis: null,
      transactions: [],
      analysisStatus: 'missing',
      isOutdated: false,
    };
  }

  const storedTransactions = await Transaction.find({ analysisId: analysis._id })
    .sort({ timestamp: -1 })
    .limit(txLimit)
    .lean();

  const createdMs = new Date(analysis.createdAt).getTime();
  const isOutdated =
    !Number.isNaN(createdMs) && Date.now() - createdMs > OUTDATED_ANALYSIS_MS;

  let analysisStatus = isOutdated ? 'outdated' : 'current';
  if (
    storedTransactions.length === 0 &&
    (analysis.totalTransactions === 0 || analysis.totalTransactions > 0)
  ) {
    analysisStatus = 'insufficient_data';
  }

  return {
    address,
    shortAddress: shortenAddress(address),
    network,
    label: resolvedLabel,
    isWatched: Boolean(watchlistEntry),
    analysis,
    transactions: storedTransactions,
    analysisStatus,
    isOutdated,
  };
}

function normalizeTransactionsForWallet(rawTxs, dateBounds) {
  const mapped = [];
  for (const tx of rawTxs) {
    const tsDate = tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
    const tsMs = tsDate.getTime();
    if (Number.isNaN(tsMs)) continue;

    if (dateBounds.startMs !== null && tsMs < dateBounds.startMs) continue;
    if (dateBounds.endMs !== null && tsMs > dateBounds.endMs) continue;

    const val = Number(tx.value);
    const nativeValue = Number.isNaN(val) ? 0 : roundNum(val, 8);

    mapped.push({
      hash: String(tx.transactionHash || '').toLowerCase(),
      from: String(tx.fromAddress || '').toLowerCase(),
      to: String(tx.toAddress || '').toLowerCase(),
      value: nativeValue,
      timestamp: tsDate.toISOString(),
      timestampMs: tsMs,
      blockNumber: Number(tx.blockNumber) || 0,
      direction: tx.direction === 'incoming' ? 'incoming' : 'outgoing',
      status: tx.status === 'failed' ? 'failed' : 'confirmed',
      counterpartyLabel: tx.counterpartyLabel || undefined,
      flaggedCounterparty: Boolean(tx.flaggedCounterparty),
    });
  }

  mapped.sort((a, b) => a.timestampMs - b.timestampMs);
  return mapped;
}

function computeWalletMetrics(record, filteredTxs, nativeSymbol, dateBounds) {
  const { address, shortAddress, network, label, isWatched, analysis, transactions, isOutdated } =
    record;

  if (!analysis) {
    return {
      address,
      shortAddress,
      network,
      nativeSymbol,
      label,
      isWatched,
      analysisId: null,
      analysisStatus: 'missing',
      hasAnalysis: false,
      riskScore: null,
      riskCategory: null,
      riskLevel: null,
      lastAnalysisDate: null,
      modelVersion: null,
      analysisSource: null,
      activity: {
        totalTransactions: null,
        incomingTransactions: null,
        outgoingTransactions: null,
        totalIncomingVolume: null,
        totalOutgoingVolume: null,
        totalVolume: null,
        averageTransactionValue: null,
        firstTransactionDate: null,
        lastTransactionDate: null,
        transactionFrequency: {
          txPerDay: null,
          activeDays: 0,
          spanDays: 0,
        },
        tokenDataAvailable: false,
        tokenBreakdown: [],
      },
      flow: {
        incomingCount: null,
        outgoingCount: null,
        incomingVolume: null,
        outgoingVolume: null,
        incomingToOutgoingTxRatio: null,
        ratioNote: 'Analysis missing',
        averageIncomingValue: null,
        averageOutgoingValue: null,
        largestIncomingTx: null,
        largestOutgoingTx: null,
      },
      dataCoverage: {
        hasAnalysis: false,
        hasTransactions: false,
        storedTxCount: 0,
        filteredTxCount: 0,
        reportedTotalTx: 0,
        isTruncated: false,
        isOutdated: false,
        dateFilterApplied: dateBounds.dateFilterApplied,
        status: 'missing_analysis',
        note: 'No stored analysis found for this wallet.',
      },
      filteredTransactions: [],
      rawRecord: record,
    };
  }

  const storedCount = transactions.length;
  const reportedTotal = Number(analysis.totalTransactions) || 0;
  const isTruncated =
    Boolean(analysis.featureSummary?.truncated) || reportedTotal > storedCount;

  let incomingCount = 0;
  let outgoingCount = 0;
  let incomingVolume = 0;
  let outgoingVolume = 0;
  let maxValue = 0;
  let failedCount = 0;
  let largestIncomingTx = null;
  let largestOutgoingTx = null;
  const activeDaysSet = new Set();
  const counterpartyMap = new Map();

  for (const tx of filteredTxs) {
    activeDaysSet.add(tx.timestamp.slice(0, 10));
    if (tx.status === 'failed') failedCount += 1;
    if (tx.value > maxValue) maxValue = tx.value;

    const cp = tx.direction === 'incoming' ? tx.from : tx.to;
    if (cp && cp !== address) {
      const cpStats = counterpartyMap.get(cp) || { count: 0, flagged: false };
      cpStats.count += 1;
      if (tx.flaggedCounterparty) cpStats.flagged = true;
      counterpartyMap.set(cp, cpStats);
    }

    if (tx.direction === 'incoming') {
      incomingCount += 1;
      incomingVolume += tx.value;
      if (!largestIncomingTx || tx.value > largestIncomingTx.value) {
        largestIncomingTx = {
          hash: tx.hash,
          value: tx.value,
          timestamp: tx.timestamp,
          counterparty: tx.from,
        };
      }
    } else {
      outgoingCount += 1;
      outgoingVolume += tx.value;
      if (!largestOutgoingTx || tx.value > largestOutgoingTx.value) {
        largestOutgoingTx = {
          hash: tx.hash,
          value: tx.value,
          timestamp: tx.timestamp,
          counterparty: tx.to,
        };
      }
    }
  }

  const filteredCount = filteredTxs.length;
  const totalVolume = roundNum(incomingVolume + outgoingVolume, 6);
  const roundedInVol = roundNum(incomingVolume, 6);
  const roundedOutVol = roundNum(outgoingVolume, 6);

  const firstTxDate =
    filteredCount > 0
      ? filteredTxs[0].timestamp
      : !dateBounds.dateFilterApplied && analysis.analysisPeriod?.firstTransactionDate
        ? analysis.analysisPeriod.firstTransactionDate
        : null;
  const lastTxDate =
    filteredCount > 0
      ? filteredTxs[filteredCount - 1].timestamp
      : !dateBounds.dateFilterApplied && analysis.analysisPeriod?.lastTransactionDate
        ? analysis.analysisPeriod.lastTransactionDate
        : null;

  let spanDays = 0;
  let txPerDay = null;
  if (filteredCount >= 2) {
    const firstMs = filteredTxs[0].timestampMs;
    const lastMs = filteredTxs[filteredCount - 1].timestampMs;
    spanDays = Math.max(1, Number(((lastMs - firstMs) / DAY_MS).toFixed(2)));
    txPerDay = Number((filteredCount / spanDays).toFixed(2));
  } else if (filteredCount === 1) {
    spanDays = 1;
    txPerDay = 1;
  }

  const avgTxValue =
    filteredCount > 0 ? roundNum(totalVolume / filteredCount, 6) : null;
  const avgInValue =
    incomingCount > 0 ? roundNum(roundedInVol / incomingCount, 6) : null;
  const avgOutValue =
    outgoingCount > 0 ? roundNum(roundedOutVol / outgoingCount, 6) : null;

  const inToOutRatio =
    outgoingCount > 0 ? Number((incomingCount / outgoingCount).toFixed(3)) : null;
  let ratioNote = 'Computed from observed incoming and outgoing transfers';
  if (filteredCount === 0) {
    ratioNote = 'No transactions observed in selected range';
  } else if (outgoingCount === 0) {
    ratioNote = 'No outgoing transactions observed (ratio undefined)';
  }

  let coverageStatus = 'complete';
  let coverageNote = `${filteredCount} stored native ${nativeSymbol} transactions available.`;
  if (storedCount === 0) {
    coverageStatus = 'insufficient_data';
    coverageNote =
      reportedTotal > 0
        ? `Analysis recorded ${reportedTotal} transactions, but detailed transaction rows are unavailable.`
        : 'Wallet analysis has 0 recorded transactions.';
  } else if (filteredCount === 0 && dateBounds.dateFilterApplied) {
    coverageStatus = 'insufficient_data';
    coverageNote = `0 of ${storedCount} stored transactions fall within the selected date range.`;
  } else if (isTruncated) {
    coverageStatus = 'partial';
    coverageNote = `Showing ${filteredCount} of ${reportedTotal} reported transactions (stored window capped).`;
  } else if (isOutdated) {
    coverageNote = `Analysis is older than 7 days (${storedCount} stored transactions).`;
  }

  const effectiveStatus =
    coverageStatus === 'insufficient_data'
      ? 'insufficient_data'
      : isOutdated
        ? 'outdated'
        : 'current';

  return {
    address,
    shortAddress,
    network,
    nativeSymbol,
    label,
    isWatched,
    analysisId: analysis._id.toString(),
    analysisStatus: effectiveStatus,
    hasAnalysis: true,
    riskScore: analysis.riskScore,
    riskCategory: analysis.riskCategory,
    riskLevel: analysis.riskLevel,
    lastAnalysisDate: analysis.createdAt
      ? new Date(analysis.createdAt).toISOString()
      : null,
    modelVersion: analysis.modelVersion || null,
    analysisSource: analysis.analysisSource || null,
    activity: {
      totalTransactions: filteredCount,
      incomingTransactions: incomingCount,
      outgoingTransactions: outgoingCount,
      totalIncomingVolume: roundedInVol,
      totalOutgoingVolume: roundedOutVol,
      totalVolume,
      averageTransactionValue: avgTxValue,
      maxTransactionValue: filteredCount > 0 ? roundNum(maxValue, 6) : null,
      uniqueCounterparties: counterpartyMap.size,
      failedTransactions: failedCount,
      firstTransactionDate: firstTxDate,
      lastTransactionDate: lastTxDate,
      transactionFrequency: {
        txPerDay,
        activeDays: activeDaysSet.size,
        spanDays,
      },
      tokenDataAvailable: false,
      tokenBreakdown: [],
    },
    flow: {
      incomingCount,
      outgoingCount,
      incomingVolume: roundedInVol,
      outgoingVolume: roundedOutVol,
      incomingToOutgoingTxRatio: inToOutRatio,
      ratioNote,
      averageIncomingValue: avgInValue,
      averageOutgoingValue: avgOutValue,
      largestIncomingTx,
      largestOutgoingTx,
    },
    dataCoverage: {
      hasAnalysis: true,
      hasTransactions: filteredCount > 0,
      storedTxCount: storedCount,
      filteredTxCount: filteredCount,
      reportedTotalTx: reportedTotal,
      isTruncated,
      isOutdated,
      dateFilterApplied: dateBounds.dateFilterApplied,
      status: coverageStatus,
      note: coverageNote,
    },
    filteredTransactions: filteredTxs,
    counterpartyStats: counterpartyMap,
    rawRecord: record,
  };
}

function buildAlignedTimeline(walletMetrics) {
  const dateMap = new Map();

  for (const w of walletMetrics) {
    for (const tx of w.filteredTransactions) {
      const day = tx.timestamp.slice(0, 10);
      if (!dateMap.has(day)) {
        dateMap.set(day, new Map());
      }
      const perWallet = dateMap.get(day);
      const bucket = perWallet.get(w.address) || {
        address: w.address,
        txCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        nativeVolume: 0,
        incomingVolume: 0,
        outgoingVolume: 0,
      };
      bucket.txCount += 1;
      bucket.nativeVolume = roundNum(bucket.nativeVolume + tx.value, 6);
      if (tx.direction === 'incoming') {
        bucket.incomingCount += 1;
        bucket.incomingVolume = roundNum(bucket.incomingVolume + tx.value, 6);
      } else {
        bucket.outgoingCount += 1;
        bucket.outgoingVolume = roundNum(bucket.outgoingVolume + tx.value, 6);
      }
      perWallet.set(w.address, bucket);
    }
  }

  const sortedDates = Array.from(dateMap.keys()).sort();
  return sortedDates.map((date) => {
    const perWallet = dateMap.get(date);
    return {
      date,
      wallets: walletMetrics.map((w) => {
        const b = perWallet.get(w.address);
        return (
          b || {
            address: w.address,
            txCount: 0,
            incomingCount: 0,
            outgoingCount: 0,
            nativeVolume: 0,
            incomingVolume: 0,
            outgoingVolume: 0,
          }
        );
      }),
    };
  });
}

function buildCommonCounterparties(walletMetrics, nativeSymbol) {
  const selectedSet = new Set(walletMetrics.map((w) => w.address));
  const cpMap = new Map();
  const directPairsMap = new Map();

  for (const w of walletMetrics) {
    for (const tx of w.filteredTransactions) {
      const cp = tx.direction === 'incoming' ? tx.from : tx.to;
      if (!cp || cp === w.address) continue;

      if (selectedSet.has(cp)) {
        const pairKey = [w.address, cp].sort().join('::');
        const direct = directPairsMap.get(pairKey) || {
          walletA: [w.address, cp].sort()[0],
          walletB: [w.address, cp].sort()[1],
          txCount: 0,
          totalNativeVolume: 0,
          txRefs: [],
        };
        if (!direct.txRefs.some((r) => r.hash === tx.hash)) {
          direct.txCount += 1;
          direct.totalNativeVolume = roundNum(direct.totalNativeVolume + tx.value, 6);
          if (direct.txRefs.length < MAX_TX_REFS_PER_CELL) {
            direct.txRefs.push({
              hash: tx.hash,
              from: tx.from,
              to: tx.to,
              value: tx.value,
              timestamp: tx.timestamp,
            });
          }
        }
        directPairsMap.set(pairKey, direct);
        continue;
      }

      if (!cpMap.has(cp)) {
        cpMap.set(cp, {
          address: cp,
          shortAddress: shortenAddress(cp),
          label: tx.counterpartyLabel || '',
          flagged: Boolean(tx.flaggedCounterparty),
          byWallet: new Map(),
        });
      }
      const cpEntry = cpMap.get(cp);
      if (tx.counterpartyLabel && !cpEntry.label) cpEntry.label = tx.counterpartyLabel;
      if (tx.flaggedCounterparty) cpEntry.flagged = true;

      if (!cpEntry.byWallet.has(w.address)) {
        cpEntry.byWallet.set(w.address, {
          walletAddress: w.address,
          shortWalletAddress: w.shortAddress,
          interactionCount: 0,
          incomingCount: 0,
          outgoingCount: 0,
          nativeVolumeIn: 0,
          nativeVolumeOut: 0,
          txRefs: [],
        });
      }

      const cell = cpEntry.byWallet.get(w.address);
      cell.interactionCount += 1;
      if (tx.direction === 'incoming') {
        cell.incomingCount += 1;
        cell.nativeVolumeIn = roundNum(cell.nativeVolumeIn + tx.value, 6);
      } else {
        cell.outgoingCount += 1;
        cell.nativeVolumeOut = roundNum(cell.nativeVolumeOut + tx.value, 6);
      }
      if (cell.txRefs.length < MAX_TX_REFS_PER_CELL) {
        cell.txRefs.push({
          hash: tx.hash,
          timestamp: tx.timestamp,
          value: tx.value,
          direction: tx.direction,
          status: tx.status,
        });
      }
    }
  }

  const allCommon = [];
  for (const entry of cpMap.values()) {
    if (entry.byWallet.size < 2) continue;
    const connectedWallets = Array.from(entry.byWallet.values()).map((c) => {
      const directions = [];
      if (c.incomingCount > 0) directions.push('incoming');
      if (c.outgoingCount > 0) directions.push('outgoing');
      return {
        ...c,
        directions,
        directionLabel:
          c.incomingCount > 0 && c.outgoingCount > 0
            ? 'bidirectional'
            : c.incomingCount > 0
              ? 'incoming'
              : 'outgoing',
      };
    });

    const totalInteractions = connectedWallets.reduce(
      (sum, c) => sum + c.interactionCount,
      0
    );
    const totalNativeVolume = roundNum(
      connectedWallets.reduce(
        (sum, c) => sum + c.nativeVolumeIn + c.nativeVolumeOut,
        0
      ),
      6
    );

    allCommon.push({
      address: entry.address,
      shortAddress: entry.shortAddress,
      label: entry.label || null,
      flagged: entry.flagged,
      connectedWalletsCount: connectedWallets.length,
      totalInteractions,
      totalNativeVolume,
      nativeSymbol,
      connectedWallets,
    });
  }

  allCommon.sort(
    (a, b) =>
      b.connectedWalletsCount - a.connectedWalletsCount ||
      b.totalInteractions - a.totalInteractions ||
      b.totalNativeVolume - a.totalNativeVolume
  );

  const limitedCommon = allCommon.slice(0, MAX_COMMON_COUNTERPARTIES);
  const graphCounterparties = limitedCommon.slice(0, MAX_GRAPH_COUNTERPARTIES);

  const nodes = walletMetrics.map((w, idx) => ({
    id: w.address,
    address: w.address,
    label: w.label ? `${w.label} (${w.shortAddress})` : `Wallet ${idx + 1} (${w.shortAddress})`,
    shortAddress: w.shortAddress,
    nodeType: 'selected_wallet',
    walletIndex: idx,
    riskScore: w.riskScore,
    riskCategory: w.riskCategory,
    analysisStatus: w.analysisStatus,
    txCount: w.activity.totalTransactions ?? 0,
    totalNativeVolume: w.activity.totalVolume ?? 0,
    nativeSymbol,
  }));

  const edges = [];

  for (const cp of graphCounterparties) {
    nodes.push({
      id: cp.address,
      address: cp.address,
      label: cp.label ? `${cp.label} (${cp.shortAddress})` : cp.shortAddress,
      shortAddress: cp.shortAddress,
      nodeType: 'common_counterparty',
      connectedWalletsCount: cp.connectedWalletsCount,
      flagged: cp.flagged,
      txCount: cp.totalInteractions,
      totalNativeVolume: cp.totalNativeVolume,
      nativeSymbol,
    });

    for (const cw of cp.connectedWallets) {
      const isOutOnly = cw.outgoingCount > 0 && cw.incomingCount === 0;
      const source = isOutOnly ? cw.walletAddress : cp.address;
      const target = isOutOnly ? cp.address : cw.walletAddress;

      edges.push({
        id: `${cw.walletAddress}::${cp.address}`,
        source,
        target,
        walletAddress: cw.walletAddress,
        counterpartyAddress: cp.address,
        direction: cw.directionLabel,
        incomingCount: cw.incomingCount,
        outgoingCount: cw.outgoingCount,
        txCount: cw.interactionCount,
        nativeVolumeIn: cw.nativeVolumeIn,
        nativeVolumeOut: cw.nativeVolumeOut,
        totalNativeVolume: roundNum(cw.nativeVolumeIn + cw.nativeVolumeOut, 6),
        nativeSymbol,
        sampleTxRefs: cw.txRefs,
      });
    }
  }

  // Include direct edges between selected wallets when present in observed transactions
  const directInteractions = Array.from(directPairsMap.values());
  for (const dir of directInteractions) {
    edges.push({
      id: `direct::${dir.walletA}::${dir.walletB}`,
      source: dir.walletA,
      target: dir.walletB,
      walletAddress: dir.walletA,
      counterpartyAddress: dir.walletB,
      direction: 'direct',
      incomingCount: 0,
      outgoingCount: dir.txCount,
      txCount: dir.txCount,
      nativeVolumeIn: 0,
      nativeVolumeOut: dir.totalNativeVolume,
      totalNativeVolume: dir.totalNativeVolume,
      nativeSymbol,
      sampleTxRefs: dir.txRefs,
    });
  }

  return {
    commonCounterparties: limitedCommon,
    totalCommonCounterparties: allCommon.length,
    directInteractions,
    counterpartyGraph: {
      nodes,
      edges,
      truncated: allCommon.length > MAX_GRAPH_COUNTERPARTIES,
    },
  };
}

function findBurstWindow(sortedTxs) {
  if (sortedTxs.length < 3) return null;
  let best = null;
  let left = 0;
  for (let right = 0; right < sortedTxs.length; right += 1) {
    while (sortedTxs[right].timestampMs - sortedTxs[left].timestampMs > TEN_MIN_MS) {
      left += 1;
    }
    const count = right - left + 1;
    if (count >= 3 && (!best || count > best.count)) {
      best = {
        count,
        refs: sortedTxs.slice(left, right + 1).slice(0, 5).map((t) => t.hash),
      };
    }
  }
  return best;
}

function countRapidTurnarounds(sortedTxs) {
  let count = 0;
  let lastIncoming = null;
  const refs = [];
  for (const tx of sortedTxs) {
    if (tx.direction === 'incoming') {
      lastIncoming = tx;
    } else if (
      lastIncoming &&
      tx.timestampMs - lastIncoming.timestampMs <= HOUR_MS &&
      tx.timestampMs >= lastIncoming.timestampMs
    ) {
      count += 1;
      if (refs.length < 5) {
        refs.push(tx.hash);
      }
    }
  }
  return { count, refs };
}

function buildRiskIndicatorsComparison(walletMetrics, nativeSymbol) {
  const definitions = [
    {
      id: 'high_tx_frequency',
      name: 'High Transaction Frequency',
      description: 'Elevated daily transfer cadence across the observed activity window.',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length < 2) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'At least 2 timestamped transactions are required to measure cadence.',
            transactionRefs: [],
          };
        }
        const txPerDay = w.activity.transactionFrequency.txPerDay || 0;
        const storedInd = (w.rawRecord.analysis.suspiciousIndicators || []).find(
          (i) => i.id === 'ind-high-frequency' || i.id === 'ind-elevated-frequency'
        );
        if (txPerDay >= 15 || storedInd?.id === 'ind-high-frequency') {
          return {
            status: 'detected',
            severity: 'high',
            explanation: `Observed ${txPerDay} tx/day across ${w.filteredTransactions.length} transfers over ${w.activity.transactionFrequency.spanDays} days.`,
            transactionRefs: w.filteredTransactions.slice(-5).map((t) => t.hash),
          };
        }
        if (txPerDay >= 4 || storedInd?.id === 'ind-elevated-frequency') {
          return {
            status: 'detected',
            severity: 'medium',
            explanation: `Elevated cadence of ${txPerDay} tx/day across ${w.filteredTransactions.length} transfers.`,
            transactionRefs: w.filteredTransactions.slice(-5).map((t) => t.hash),
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `Observed ${txPerDay} tx/day is below the elevated frequency threshold (4 tx/day).`,
          transactionRefs: [],
        };
      },
    },
    {
      id: 'volume_spike',
      name: 'Sudden Transaction Volume Spikes',
      description: 'Single transfers that significantly exceed the wallet average transfer value.',
      evaluate(w) {
        const nonZero = w.filteredTransactions.filter((t) => t.value > 0);
        if (!w.hasAnalysis || nonZero.length < 3) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'At least 3 non-zero value transfers are required to detect value outliers.',
            transactionRefs: [],
          };
        }
        const avg = w.activity.averageTransactionValue || 0;
        const maxTx = nonZero.reduce((best, cur) => (cur.value > best.value ? cur : best), nonZero[0]);
        const spikeRatio = avg > 0 ? Number((maxTx.value / avg).toFixed(2)) : 0;

        if (spikeRatio >= 8 && maxTx.value >= 1) {
          return {
            status: 'detected',
            severity: 'high',
            explanation: `Peak transfer of ${maxTx.value} ${nativeSymbol} is ${spikeRatio}x the wallet average (${avg} ${nativeSymbol}).`,
            transactionRefs: [maxTx.hash],
          };
        }
        if (spikeRatio >= 4 && maxTx.value >= 0.1) {
          return {
            status: 'detected',
            severity: 'medium',
            explanation: `Transfer of ${maxTx.value} ${nativeSymbol} is ${spikeRatio}x the wallet average (${avg} ${nativeSymbol}).`,
            transactionRefs: [maxTx.hash],
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `Max transfer (${maxTx.value} ${nativeSymbol}, ${spikeRatio}x average) falls within normal spread.`,
          transactionRefs: [],
        };
      },
    },
    {
      id: 'repeated_counterparty_transfers',
      name: 'Repeated Transfers Between Same Addresses',
      description: 'Concentrated repeated transfers with a single counterparty address.',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length < 3) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'At least 3 transactions are required to evaluate counterparty concentration.',
            transactionRefs: [],
          };
        }
        let topCp = null;
        let topCount = 0;
        for (const [cp, stats] of w.counterpartyStats.entries()) {
          if (stats.count > topCount) {
            topCount = stats.count;
            topCp = cp;
          }
        }
        const total = w.filteredTransactions.length;
        const share = total > 0 ? topCount / total : 0;

        if (topCp && ((total >= 8 && share >= 0.6) || (topCount >= 3 && share >= 0.5))) {
          const refs = w.filteredTransactions
            .filter((t) => t.from === topCp || t.to === topCp)
            .slice(0, 5)
            .map((t) => t.hash);
          return {
            status: 'detected',
            severity: share >= 0.7 ? 'high' : 'medium',
            explanation: `${topCount} of ${total} transfers (${(share * 100).toFixed(1)}%) interacted with ${shortenAddress(topCp)}.`,
            transactionRefs: refs,
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `Highest single-counterparty share is ${(share * 100).toFixed(1)}% (${topCount} transfers).`,
          transactionRefs: [],
        };
      },
    },
    {
      id: 'large_transfers',
      name: 'Large Incoming or Outgoing Transactions',
      description: `Individual transfers at or above 10 ${nativeSymbol}.`,
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length === 0) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'No transactions available to evaluate transfer sizes.',
            transactionRefs: [],
          };
        }
        const largeTxs = w.filteredTransactions.filter((t) => t.value >= 10);
        if (largeTxs.length > 0) {
          const sortedLarge = [...largeTxs].sort((a, b) => b.value - a.value);
          const top = sortedLarge[0];
          return {
            status: 'detected',
            severity: top.value >= 50 ? 'high' : 'medium',
            explanation: `${largeTxs.length} transfer(s) >= 10 ${nativeSymbol} observed (largest: ${top.value} ${nativeSymbol} ${top.direction}).`,
            transactionRefs: sortedLarge.slice(0, 5).map((t) => t.hash),
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `All observed transfers are below 10 ${nativeSymbol}.`,
          transactionRefs: [],
        };
      },
    },
    {
      id: 'high_counterparty_count',
      name: 'High Number of Connected Counterparties',
      description: 'Broad network fan-out across 15 or more distinct counterparty addresses.',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length === 0) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'No transactions available to count connected counterparties.',
            transactionRefs: [],
          };
        }
        const count = w.activity.uniqueCounterparties;
        if (count >= 30) {
          return {
            status: 'detected',
            severity: 'high',
            explanation: `Interacted with ${count} unique counterparty addresses in the observed window.`,
            transactionRefs: [],
          };
        }
        if (count >= 15) {
          return {
            status: 'detected',
            severity: 'medium',
            explanation: `Interacted with ${count} unique counterparty addresses.`,
            transactionRefs: [],
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `${count} unique counterparties observed (below threshold of 15).`,
          transactionRefs: [],
        };
      },
    },
    {
      id: 'unusual_timing_passthrough',
      name: 'Unusual Transaction Timing / Rapid Pass-Through',
      description: 'Outgoing transfers occurring within 1 hour of incoming funds or tight 10-minute bursts.',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length < 2) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'At least 2 timestamped transactions are required to assess timing patterns.',
            transactionRefs: [],
          };
        }
        const rapid = countRapidTurnarounds(w.filteredTransactions);
        const burst = findBurstWindow(w.filteredTransactions);

        if (rapid.count >= 2 || burst) {
          const parts = [];
          if (rapid.count >= 2) {
            parts.push(`${rapid.count} outgoing transfer(s) within 1h of receipt`);
          }
          if (burst) {
            parts.push(`${burst.count} transfers clustered within 10 minutes`);
          }
          const refs = Array.from(new Set([...rapid.refs, ...(burst ? burst.refs : [])])).slice(0, 5);
          return {
            status: 'detected',
            severity: rapid.count >= 3 || (burst && burst.count >= 5) ? 'high' : 'medium',
            explanation: parts.join('; ') + '.',
            transactionRefs: refs,
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: 'No rapid (<1h) pass-through sequences or 10-minute transfer bursts observed.',
          transactionRefs: [],
        };
      },
    },
    {
      id: 'flagged_counterparties',
      name: 'Known Flagged Counterparties',
      description: 'Direct transfers involving counterparties flagged in stored transaction records.',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length === 0) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'No transactions available to verify counterparty flags.',
            transactionRefs: [],
          };
        }
        const flaggedTxs = w.filteredTransactions.filter((t) => t.flaggedCounterparty);
        if (flaggedTxs.length > 0) {
          const uniqueFlagged = new Set(
            flaggedTxs.map((t) => (t.direction === 'incoming' ? t.from : t.to))
          );
          return {
            status: 'detected',
            severity: 'high',
            explanation: `${flaggedTxs.length} transfer(s) involving ${uniqueFlagged.size} flagged counterparty address(es).`,
            transactionRefs: flaggedTxs.slice(0, 5).map((t) => t.hash),
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: 'No flagged counterparties recorded in the observed transaction dataset.',
          transactionRefs: [],
        };
      },
    },
    {
      id: 'elevated_failed_txs',
      name: 'Elevated Failed Transaction Rate',
      description: 'Significant share of reverted or failed transactions (>= 25% and >= 3 failed).',
      evaluate(w) {
        if (!w.hasAnalysis || w.filteredTransactions.length < 3) {
          return {
            status: 'insufficient_data',
            severity: null,
            explanation: !w.hasAnalysis
              ? 'Wallet has not been analyzed yet.'
              : 'At least 3 transactions are required to evaluate execution failure rate.',
            transactionRefs: [],
          };
        }
        const failedTxs = w.filteredTransactions.filter((t) => t.status === 'failed');
        const ratio = failedTxs.length / w.filteredTransactions.length;
        if (failedTxs.length >= 3 && ratio >= 0.25) {
          return {
            status: 'detected',
            severity: 'medium',
            explanation: `${failedTxs.length} of ${w.filteredTransactions.length} transfers failed (${(ratio * 100).toFixed(1)}%).`,
            transactionRefs: failedTxs.slice(0, 5).map((t) => t.hash),
          };
        }
        return {
          status: 'not_detected',
          severity: null,
          explanation: `${failedTxs.length} failed transaction(s) observed (${(ratio * 100).toFixed(1)}%).`,
          transactionRefs: [],
        };
      },
    },
  ];

  return definitions.map((def) => {
    const walletStatuses = walletMetrics.map((w) => {
      const result = def.evaluate(w);
      return {
        walletAddress: w.address,
        shortAddress: w.shortAddress,
        ...result,
      };
    });

    const detectedCount = walletStatuses.filter((s) => s.status === 'detected').length;
    const insufficientCount = walletStatuses.filter(
      (s) => s.status === 'insufficient_data'
    ).length;

    let overallStatus = 'not_detected';
    if (detectedCount > 0) {
      overallStatus = 'detected';
    } else if (insufficientCount > 0) {
      overallStatus = 'insufficient_data';
    }

    return {
      id: def.id,
      name: def.name,
      description: def.description,
      overallStatus,
      detectedCount,
      walletStatuses,
    };
  });
}

function buildComparisonSummary({
  walletMetrics,
  commonCounterparties,
  riskIndicators,
  nativeSymbol,
}) {
  const analyzed = walletMetrics.filter((w) => w.hasAnalysis && typeof w.riskScore === 'number');

  let highestRiskScore = null;
  if (analyzed.length > 0) {
    const maxScore = Math.max(...analyzed.map((w) => w.riskScore));
    const topWallets = analyzed.filter((w) => w.riskScore === maxScore);
    highestRiskScore = {
      walletAddress: topWallets[0].address,
      shortAddress: topWallets[0].shortAddress,
      riskScore: maxScore,
      riskCategory: topWallets[0].riskCategory,
      tiedWallets: topWallets.map((w) => w.address),
      note:
        topWallets.length > 1
          ? `${topWallets.length} wallets share the highest stored risk score (${maxScore}/100).`
          : `${topWallets[0].shortAddress} has the highest stored risk score at ${maxScore}/100 (${topWallets[0].riskCategory}).`,
    };
  }

  const withActivity = walletMetrics.filter(
    (w) => w.hasAnalysis && typeof w.activity.totalTransactions === 'number'
  );
  let highestTransactionActivity = null;
  if (withActivity.length > 0) {
    const maxTx = Math.max(...withActivity.map((w) => w.activity.totalTransactions));
    const topAct = withActivity.filter((w) => w.activity.totalTransactions === maxTx);
    highestTransactionActivity = {
      walletAddress: topAct[0].address,
      shortAddress: topAct[0].shortAddress,
      totalTransactions: maxTx,
      note:
        maxTx === 0
          ? 'No transactions were observed for the analyzed wallets in the selected window.'
          : topAct.length > 1
            ? `${topAct.length} wallets tie at ${maxTx} observed transactions.`
            : `${topAct[0].shortAddress} recorded the highest activity with ${maxTx} observed transactions.`,
    };
  }

  // Pairwise shared counterparty overlap count
  const pairCounts = new Map();
  for (const cp of commonCounterparties) {
    const addrs = cp.connectedWallets.map((c) => c.walletAddress).sort();
    for (let i = 0; i < addrs.length; i += 1) {
      for (let j = i + 1; j < addrs.length; j += 1) {
        const key = `${addrs[i]}::${addrs[j]}`;
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
      }
    }
  }

  let topPair = null;
  for (const [key, sharedCount] of pairCounts.entries()) {
    if (!topPair || sharedCount > topPair.sharedCount) {
      const [walletA, walletB] = key.split('::');
      topPair = {
        walletA,
        walletB,
        shortWalletA: shortenAddress(walletA),
        shortWalletB: shortenAddress(walletB),
        sharedCount,
      };
    }
  }

  const topCounterparty = commonCounterparties[0]
    ? {
        address: commonCounterparties[0].address,
        shortAddress: commonCounterparties[0].shortAddress,
        connectedWalletsCount: commonCounterparties[0].connectedWalletsCount,
        totalInteractions: commonCounterparties[0].totalInteractions,
      }
    : null;

  const mostCommonCounterparties = {
    totalCommonCounterparties: commonCounterparties.length,
    topPair,
    topCounterparty,
    note:
      commonCounterparties.length === 0
        ? 'No common counterparties were observed across the selected wallets in the available transaction records.'
        : topPair
          ? `${shortenAddress(topPair.walletA)} and ${shortenAddress(topPair.walletB)} share ${topPair.sharedCount} common counterparty address(es) (${commonCounterparties.length} total shared across selection).`
          : `${commonCounterparties.length} common counterparty address(es) observed.`,
  };

  const behavioralDifferences = [];
  const missingCount = walletMetrics.filter((w) => !w.hasAnalysis).length;
  if (missingCount > 0) {
    behavioralDifferences.push(
      `${missingCount} of ${walletMetrics.length} selected wallets do not have a stored analysis record yet.`
    );
  }

  const activeVolWallets = walletMetrics.filter(
    (w) => w.hasAnalysis && w.dataCoverage.hasTransactions
  );
  if (activeVolWallets.length >= 2) {
    const sortedByVol = [...activeVolWallets].sort(
      (a, b) => (b.activity.totalVolume || 0) - (a.activity.totalVolume || 0)
    );
    const highestVol = sortedByVol[0];
    const lowestVol = sortedByVol[sortedByVol.length - 1];
    behavioralDifferences.push(
      `Observed native volume ranges from ${lowestVol.activity.totalVolume} ${nativeSymbol} (${lowestVol.shortAddress}) to ${highestVol.activity.totalVolume} ${nativeSymbol} (${highestVol.shortAddress}).`
    );

    const netInflowWallets = activeVolWallets.filter(
      (w) => (w.flow.incomingVolume || 0) > (w.flow.outgoingVolume || 0)
    );
    const netOutflowWallets = activeVolWallets.filter(
      (w) => (w.flow.outgoingVolume || 0) > (w.flow.incomingVolume || 0)
    );
    if (netInflowWallets.length > 0 && netOutflowWallets.length > 0) {
      behavioralDifferences.push(
        `Flow direction diverges: ${netInflowWallets.map((w) => w.shortAddress).join(', ')} received more ${nativeSymbol} than sent, whereas ${netOutflowWallets.map((w) => w.shortAddress).join(', ')} sent more than received.`
      );
    }

    const withFreq = activeVolWallets.filter(
      (w) => typeof w.activity.transactionFrequency.txPerDay === 'number'
    );
    if (withFreq.length >= 2) {
      const sortedFreq = [...withFreq].sort(
        (a, b) =>
          (b.activity.transactionFrequency.txPerDay || 0) -
          (a.activity.transactionFrequency.txPerDay || 0)
      );
      behavioralDifferences.push(
        `Transfer cadence spans ${sortedFreq[sortedFreq.length - 1].activity.transactionFrequency.txPerDay} tx/day (${sortedFreq[sortedFreq.length - 1].shortAddress}) up to ${sortedFreq[0].activity.transactionFrequency.txPerDay} tx/day (${sortedFreq[0].shortAddress}).`
      );
    }
  }

  const sharedRiskIndicators = riskIndicators
    .filter((ind) => ind.detectedCount >= 2)
    .map((ind) => ({
      id: ind.id,
      name: ind.name,
      count: ind.detectedCount,
      walletAddresses: ind.walletStatuses
        .filter((ws) => ws.status === 'detected')
        .map((ws) => ws.walletAddress),
    }));

  return {
    highestRiskScore,
    highestTransactionActivity,
    mostCommonCounterparties,
    behavioralDifferences,
    sharedRiskIndicators,
    disclaimer: SUMMARY_DISCLAIMER,
  };
}

/**
 * Compare 2-4 wallets using actual stored analyses & transaction records (and optional live analysis for missing wallets).
 */
async function compareMultipleWallets({
  wallets: rawWallets,
  filters = {},
  analyzeMissing = false,
  userId,
}) {
  const { wallets, network, nativeSymbol } = validateComparisonWallets(rawWallets);
  const dateBounds = parseDateFilters(filters);

  const records = await Promise.all(
    wallets.map((walletSpec) =>
      loadWalletRecord({
        walletSpec,
        userId,
        txLimit: dateBounds.txLimit,
        analyzeMissing: Boolean(analyzeMissing),
      })
    )
  );

  const walletMetrics = records.map((record) => {
    const filteredTxs = record.analysis
      ? normalizeTransactionsForWallet(record.transactions, dateBounds)
      : [];
    return computeWalletMetrics(record, filteredTxs, nativeSymbol, dateBounds);
  });

  const timeline = buildAlignedTimeline(walletMetrics);
  const {
    commonCounterparties,
    totalCommonCounterparties,
    directInteractions,
    counterpartyGraph,
  } = buildCommonCounterparties(walletMetrics, nativeSymbol);

  const riskIndicators = buildRiskIndicatorsComparison(walletMetrics, nativeSymbol);
  const summary = buildComparisonSummary({
    walletMetrics,
    commonCounterparties,
    riskIndicators,
    nativeSymbol,
  });

  const coverageDifferences = [];
  const missingWallets = walletMetrics.filter((w) => !w.hasAnalysis);
  const truncatedWallets = walletMetrics.filter((w) => w.dataCoverage.isTruncated);
  const outdatedWallets = walletMetrics.filter((w) => w.dataCoverage.isOutdated);
  const zeroFiltered = walletMetrics.filter(
    (w) => w.hasAnalysis && w.dataCoverage.storedTxCount > 0 && w.dataCoverage.filteredTxCount === 0
  );

  if (missingWallets.length > 0) {
    coverageDifferences.push(
      `Missing stored analysis for: ${missingWallets.map((w) => w.shortAddress).join(', ')}.`
    );
  }
  if (truncatedWallets.length > 0) {
    coverageDifferences.push(
      `Stored transaction history is capped (truncated) for: ${truncatedWallets.map((w) => w.shortAddress).join(', ')}.`
    );
  }
  if (outdatedWallets.length > 0) {
    coverageDifferences.push(
      `Analysis is older than 7 days for: ${outdatedWallets.map((w) => w.shortAddress).join(', ')}.`
    );
  }
  if (zeroFiltered.length > 0) {
    coverageDifferences.push(
      `Selected date range excluded all stored transactions for: ${zeroFiltered.map((w) => w.shortAddress).join(', ')}.`
    );
  }
  if (dateBounds.dateFilterApplied) {
    coverageDifferences.push(
      'Date filters apply to transaction activity, flow, and counterparty metrics; stored risk scores reflect each wallet’s original analysis window.'
    );
  }

  const analyzedScores = walletMetrics
    .filter((w) => w.hasAnalysis && typeof w.riskScore === 'number')
    .map((w) => w.riskScore);

  const walletSummaries = walletMetrics.map((w) => ({
    address: w.address,
    shortAddress: w.shortAddress,
    network: w.network,
    nativeSymbol: w.nativeSymbol,
    label: w.label,
    isWatched: w.isWatched,
    analysisId: w.analysisId,
    analysisStatus: w.analysisStatus,
    hasAnalysis: w.hasAnalysis,
    riskScore: w.riskScore,
    riskCategory: w.riskCategory,
    riskLevel: w.riskLevel,
    lastAnalysisDate: w.lastAnalysisDate,
    modelVersion: w.modelVersion,
    analysisSource: w.analysisSource,
    dataCoverage: w.dataCoverage,
  }));

  return {
    success: true,
    wallets: walletSummaries,
    riskComparison: {
      wallets: walletSummaries,
      scoreSpread:
        analyzedScores.length >= 2
          ? Math.max(...analyzedScores) - Math.min(...analyzedScores)
          : null,
      disclaimer: RISK_SCORE_DISCLAIMER,
    },
    activityComparison: {
      nativeSymbol,
      wallets: walletMetrics.map((w) => ({
        address: w.address,
        shortAddress: w.shortAddress,
        analysisStatus: w.analysisStatus,
        hasAnalysis: w.hasAnalysis,
        dataCoverage: w.dataCoverage,
        ...w.activity,
      })),
      timeline,
      coverageDifferences,
      unitSeparationNote: `All volume metrics reflect native ${nativeSymbol} transfers only. Token values are never summed with native currency or across distinct token contracts.`,
    },
    commonCounterparties,
    directInteractions,
    counterpartyGraph,
    counterpartyDisclaimer: COUNTERPARTY_DISCLAIMER,
    flowComparison: {
      nativeSymbol,
      wallets: walletMetrics.map((w) => ({
        address: w.address,
        shortAddress: w.shortAddress,
        analysisStatus: w.analysisStatus,
        hasAnalysis: w.hasAnalysis,
        ...w.flow,
      })),
    },
    riskIndicators,
    summary,
    metadata: {
      comparedWallets: walletMetrics.length,
      analyzedWallets: walletMetrics.filter((w) => w.hasAnalysis).length,
      missingAnalysisCount: missingWallets.length,
      network,
      nativeSymbol,
      filters: {
        startDate: dateBounds.startDate,
        endDate: dateBounds.endDate,
        txLimit: dateBounds.txLimit,
      },
      totalCommonCounterparties,
      dataCoverage: Object.fromEntries(
        walletMetrics.map((w) => [w.address, w.dataCoverage])
      ),
    },
  };
}

async function saveComparisonRecord({
  userId,
  title,
  notes = '',
  wallets: rawWallets,
  filters = {},
}) {
  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  if (!trimmedTitle) {
    throw new AppError('Comparison title is required.', 400);
  }

  const comparison = await compareMultipleWallets({
    wallets: rawWallets,
    filters,
    analyzeMissing: false,
    userId,
  });

  const walletRefs = comparison.wallets.map((w) => ({
    address: w.address,
    network: w.network,
    analysisId: w.analysisId || null,
    label: w.label || '',
  }));

  const saved = await WalletComparison.create({
    userId,
    title: trimmedTitle.slice(0, 140),
    notes: typeof notes === 'string' ? notes.trim().slice(0, 1000) : '',
    network: comparison.metadata.network,
    wallets: walletRefs,
    filters: {
      startDate: comparison.metadata.filters.startDate,
      endDate: comparison.metadata.filters.endDate,
    },
    summarySnapshot: {
      comparedWallets: comparison.metadata.comparedWallets,
      analyzedWallets: comparison.metadata.analyzedWallets,
      highestRiskAddress: comparison.summary.highestRiskScore?.walletAddress || null,
      highestRiskScore: comparison.summary.highestRiskScore?.riskScore ?? null,
      commonCounterpartyCount: comparison.metadata.totalCommonCounterparties,
      sharedIndicatorCount: comparison.summary.sharedRiskIndicators.length,
    },
  });

  return formatSavedComparison(saved);
}

function formatSavedComparison(doc) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    notes: doc.notes || '',
    network: doc.network,
    wallets: (doc.wallets || []).map((w) => ({
      address: w.address,
      shortAddress: shortenAddress(w.address),
      network: w.network,
      analysisId: w.analysisId ? w.analysisId.toString() : null,
      label: w.label || '',
    })),
    filters: {
      startDate: doc.filters?.startDate || null,
      endDate: doc.filters?.endDate || null,
    },
    summarySnapshot: doc.summarySnapshot || {},
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  };
}

async function listSavedComparisons({ userId, page = 1, limit = 20 }) {
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 50);

  const [total, docs] = await Promise.all([
    WalletComparison.countDocuments({ userId }),
    WalletComparison.find({ userId })
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit),
    items: docs.map(formatSavedComparison),
  };
}

async function getSavedComparisonById({ id, userId }) {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid saved comparison ID format.', 400);
  }
  const doc = await WalletComparison.findById(id).lean();
  if (!doc) {
    throw new AppError('Saved comparison not found.', 404);
  }
  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this saved comparison.', 403);
  }

  const comparison = await compareMultipleWallets({
    wallets: doc.wallets,
    filters: doc.filters || {},
    analyzeMissing: false,
    userId,
  });

  return {
    savedComparison: formatSavedComparison(doc),
    comparison,
  };
}

async function deleteSavedComparison({ id, userId }) {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid saved comparison ID format.', 400);
  }
  const doc = await WalletComparison.findById(id);
  if (!doc) {
    throw new AppError('Saved comparison not found.', 404);
  }
  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to delete this saved comparison.', 403);
  }

  await WalletComparison.deleteOne({ _id: doc._id });
  return { id };
}

module.exports = {
  compareMultipleWallets,
  saveComparisonRecord,
  listSavedComparisons,
  getSavedComparisonById,
  deleteSavedComparison,
  RISK_SCORE_DISCLAIMER,
  COUNTERPARTY_DISCLAIMER,
  SUMMARY_DISCLAIMER,
};
