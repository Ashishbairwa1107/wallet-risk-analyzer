const mongoose = require('mongoose');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const InvestigationCase = require('../models/InvestigationCase');
const Watchlist = require('../models/Watchlist');
const WalletIntelligenceProfile = require('../models/WalletIntelligenceProfile');
const { AppError } = require('../middleware/errorMiddleware');
const { SUPPORTED_CHAINS, isValidObjectId } = require('../utils/validators');
const { escapeRegex, CASE_STATUSES } = require('../utils/investigationValidation');

const VALID_SEARCH_TYPES = ['all', 'wallet', 'transaction', 'case', 'analysis'];
const VALID_RISK_CATEGORIES = ['Low', 'Medium', 'High', 'Critical'];
const VALID_TX_STATUSES = ['confirmed', 'failed', 'unavailable'];

function sanitizeSearchQuery(rawQuery) {
  if (typeof rawQuery !== 'string') return '';
  return rawQuery
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 200);
}

function shortenValue(value, start = 6, end = 4) {
  if (!value || typeof value !== 'string') return '';
  if (value.length <= start + end + 3) return value;
  return `${value.slice(0, start)}...${value.slice(-end)}`;
}

function computeMatchScore(queryLower, candidates) {
  let best = 0;
  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const val = raw.toLowerCase();
    if (val === queryLower) return 3;
    if (val.startsWith(queryLower)) best = Math.max(best, 2);
    else if (val.includes(queryLower)) best = Math.max(best, 1);
  }
  return best;
}

function parseSearchParams(rawParams = {}) {
  const query = sanitizeSearchQuery(rawParams.q);
  if (!query || query.length < 2) {
    throw new AppError('Search query (q) must be at least 2 characters.', 400);
  }

  const rawType = typeof rawParams.type === 'string' ? rawParams.type.trim().toLowerCase() : 'all';
  const type = rawType || 'all';
  if (!VALID_SEARCH_TYPES.includes(type)) {
    throw new AppError(
      `Invalid search type "${rawType}". Supported: ${VALID_SEARCH_TYPES.join(', ')}`,
      400
    );
  }

  const parsedPage = Number.parseInt(rawParams.page, 10);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const defaultLimit = type === 'all' ? 5 : 20;
  const parsedLimit = Number.parseInt(rawParams.limit, 10);
  const limit = Number.isFinite(parsedLimit)
    ? Math.min(Math.max(parsedLimit, 1), 50)
    : defaultLimit;

  const rawChain =
    typeof (rawParams.chain ?? rawParams.blockchain) === 'string'
      ? String(rawParams.chain ?? rawParams.blockchain)
          .trim()
          .toLowerCase()
      : '';
  let chain = null;
  if (rawChain && rawChain !== 'all') {
    if (!SUPPORTED_CHAINS.includes(rawChain)) {
      throw new AppError(
        `Unsupported blockchain filter "${rawChain}". Supported: ${SUPPORTED_CHAINS.join(', ')}`,
        400
      );
    }
    chain = rawChain;
  }

  const rawRiskCategory =
    typeof rawParams.riskCategory === 'string' ? rawParams.riskCategory.trim() : '';
  let riskCategory = null;
  if (rawRiskCategory && rawRiskCategory.toLowerCase() !== 'all') {
    const matched = VALID_RISK_CATEGORIES.find(
      (c) => c.toLowerCase() === rawRiskCategory.toLowerCase()
    );
    if (!matched) {
      throw new AppError(
        `Invalid riskCategory filter "${rawRiskCategory}". Supported: ${VALID_RISK_CATEGORIES.join(', ')}`,
        400
      );
    }
    riskCategory = matched;
  }

  const rawStatus = typeof rawParams.status === 'string' ? rawParams.status.trim() : '';
  const status = rawStatus && rawStatus.toLowerCase() !== 'all' ? rawStatus : null;

  return {
    query,
    type,
    page,
    limit,
    chain,
    riskCategory,
    status,
  };
}

async function searchWallets({ userId, regex, queryLower, chain, riskCategory }) {
  const analysisMatch = {
    userId,
    walletAddress: regex,
    ...(chain ? { blockchain: chain } : {}),
  };

  const watchlistMatch = {
    userId,
    ...(chain ? { blockchain: chain } : {}),
    $or: [{ walletAddress: regex }, { label: regex }, { contractName: regex }],
  };

  const profileMatch = {
    userId,
    walletAddress: regex,
    ...(chain ? { blockchain: chain } : {}),
  };

  const caseWalletMatch = {
    userId,
    isDeleted: { $ne: true },
    'wallets.walletAddress': regex,
    ...(chain ? { 'wallets.blockchain': chain } : {}),
  };

  const [analysisGroups, watchlistDocs, profileGroups, caseDocs] = await Promise.all([
    WalletAnalysis.aggregate([
      { $match: analysisMatch },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { walletAddress: '$walletAddress', blockchain: '$blockchain' },
          latestAnalysisId: { $first: '$_id' },
          riskScore: { $first: '$riskScore' },
          riskLevel: { $first: '$riskLevel' },
          riskCategory: { $first: '$riskCategory' },
          lastAnalyzedAt: { $first: '$createdAt' },
          analysisCount: { $sum: 1 },
        },
      },
    ]),
    Watchlist.find(watchlistMatch)
      .select('walletAddress blockchain label addressType contractName createdAt')
      .lean(),
    WalletIntelligenceProfile.aggregate([
      { $match: profileMatch },
      { $sort: { generatedAt: -1 } },
      {
        $group: {
          _id: { walletAddress: '$walletAddress', blockchain: '$blockchain' },
          latestProfileId: { $first: '$_id' },
          generatedAt: { $first: '$generatedAt' },
        },
      },
    ]),
    InvestigationCase.find(caseWalletMatch)
      .select('caseId title wallets updatedAt')
      .lean(),
  ]);

  const walletMap = new Map();

  const ensureEntry = (walletAddress, blockchain) => {
    const addr = String(walletAddress || '').toLowerCase();
    const net = String(blockchain || 'ethereum').toLowerCase();
    const key = `${addr}:${net}`;
    if (!walletMap.has(key)) {
      walletMap.set(key, {
        id: key,
        walletAddress: addr,
        shortAddress: shortenValue(addr, 6, 4),
        blockchain: net,
        label: null,
        addressType: 'wallet',
        watchlistId: null,
        latestAnalysisId: null,
        latestProfileId: null,
        riskScore: null,
        riskLevel: null,
        riskCategory: null,
        lastAnalyzedAt: null,
        analysisCount: 0,
        linkedCaseCount: 0,
        _activityDate: 0,
      });
    }
    return walletMap.get(key);
  };

  for (const grp of analysisGroups) {
    const entry = ensureEntry(grp._id.walletAddress, grp._id.blockchain);
    entry.latestAnalysisId = grp.latestAnalysisId ? grp.latestAnalysisId.toString() : null;
    entry.riskScore = typeof grp.riskScore === 'number' ? grp.riskScore : null;
    entry.riskLevel = grp.riskLevel || null;
    entry.riskCategory = grp.riskCategory || null;
    entry.lastAnalyzedAt = grp.lastAnalyzedAt ? new Date(grp.lastAnalyzedAt).toISOString() : null;
    entry.analysisCount = grp.analysisCount || 0;
    entry._activityDate = Math.max(
      entry._activityDate,
      grp.lastAnalyzedAt ? new Date(grp.lastAnalyzedAt).getTime() : 0
    );
  }

  // Track watchlisted addresses that might not have matched by walletAddress regex (matched by label)
  const missingAnalysisLookups = [];
  for (const wl of watchlistDocs) {
    const entry = ensureEntry(wl.walletAddress, wl.blockchain);
    entry.watchlistId = wl._id.toString();
    entry.label = wl.label || wl.contractName || null;
    entry.addressType = wl.addressType || 'wallet';
    entry._activityDate = Math.max(
      entry._activityDate,
      wl.createdAt ? new Date(wl.createdAt).getTime() : 0
    );
    if (!entry.latestAnalysisId) {
      missingAnalysisLookups.push({
        walletAddress: entry.walletAddress,
        blockchain: entry.blockchain,
      });
    }
  }

  // Enrich label-matched watchlist items with latest analysis metadata if available
  if (missingAnalysisLookups.length > 0) {
    const extraAnalyses = await WalletAnalysis.aggregate([
      {
        $match: {
          userId,
          $or: missingAnalysisLookups,
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: { walletAddress: '$walletAddress', blockchain: '$blockchain' },
          latestAnalysisId: { $first: '$_id' },
          riskScore: { $first: '$riskScore' },
          riskLevel: { $first: '$riskLevel' },
          riskCategory: { $first: '$riskCategory' },
          lastAnalyzedAt: { $first: '$createdAt' },
          analysisCount: { $sum: 1 },
        },
      },
    ]);

    for (const grp of extraAnalyses) {
      const key = `${grp._id.walletAddress}:${grp._id.blockchain}`;
      const entry = walletMap.get(key);
      if (entry) {
        entry.latestAnalysisId = grp.latestAnalysisId ? grp.latestAnalysisId.toString() : null;
        entry.riskScore = typeof grp.riskScore === 'number' ? grp.riskScore : null;
        entry.riskLevel = grp.riskLevel || null;
        entry.riskCategory = grp.riskCategory || null;
        entry.lastAnalyzedAt = grp.lastAnalyzedAt
          ? new Date(grp.lastAnalyzedAt).toISOString()
          : null;
        entry.analysisCount = grp.analysisCount || 0;
        entry._activityDate = Math.max(
          entry._activityDate,
          grp.lastAnalyzedAt ? new Date(grp.lastAnalyzedAt).getTime() : 0
        );
      }
    }
  }

  for (const prof of profileGroups) {
    const entry = ensureEntry(prof._id.walletAddress, prof._id.blockchain);
    entry.latestProfileId = prof.latestProfileId ? prof.latestProfileId.toString() : null;
    entry._activityDate = Math.max(
      entry._activityDate,
      prof.generatedAt ? new Date(prof.generatedAt).getTime() : 0
    );
  }

  for (const caseDoc of caseDocs) {
    for (const w of caseDoc.wallets || []) {
      if (!w.walletAddress || !regex.test(w.walletAddress)) continue;
      if (chain && w.blockchain !== chain) continue;
      const entry = ensureEntry(w.walletAddress, w.blockchain);
      entry.linkedCaseCount += 1;
      if (!entry.latestAnalysisId && w.linkedAnalysisId) {
        entry.latestAnalysisId = w.linkedAnalysisId.toString();
      }
      entry._activityDate = Math.max(
        entry._activityDate,
        caseDoc.updatedAt ? new Date(caseDoc.updatedAt).getTime() : 0
      );
    }
  }

  // Enrich watchlist labels for entries matched via analysis/profile when not already fetched
  const entriesMissingLabel = Array.from(walletMap.values()).filter((e) => !e.watchlistId);
  if (entriesMissingLabel.length > 0) {
    const wlLookups = await Watchlist.find({
      userId,
      $or: entriesMissingLabel.map((e) => ({
        walletAddress: e.walletAddress,
        blockchain: e.blockchain,
      })),
    })
      .select('walletAddress blockchain label addressType contractName')
      .lean();

    for (const wl of wlLookups) {
      const entry = walletMap.get(`${wl.walletAddress}:${wl.blockchain}`);
      if (entry) {
        entry.watchlistId = wl._id.toString();
        entry.label = wl.label || wl.contractName || null;
        entry.addressType = wl.addressType || 'wallet';
      }
    }
  }

  let items = Array.from(walletMap.values());

  if (riskCategory) {
    items = items.filter((item) => item.riskCategory === riskCategory);
  }

  items = items
    .map((item) => {
      const targetRoute = item.latestAnalysisId
        ? `/results/${item.latestAnalysisId}`
        : item.latestProfileId
          ? `/intelligence-profile/${item.latestProfileId}`
          : item.watchlistId
            ? `/watchlist/${item.watchlistId}`
            : `/analyze?address=${encodeURIComponent(item.walletAddress)}&chain=${encodeURIComponent(item.blockchain)}`;

      return {
        ...item,
        targetRoute,
        _score: computeMatchScore(queryLower, [item.walletAddress, item.label]),
      };
    })
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score;
      return b._activityDate - a._activityDate;
    })
    .map(({ _activityDate, _score, ...clean }) => clean);

  return items;
}

async function searchTransactions({ userId, regex, queryLower, chain, status }) {
  if (status && !VALID_TX_STATUSES.includes(status.toLowerCase())) {
    return [];
  }
  const normalizedStatus = status ? status.toLowerCase() : null;

  const userAnalyses = await WalletAnalysis.find({
    userId,
    ...(chain ? { blockchain: chain } : {}),
  })
    .select('_id walletAddress blockchain')
    .lean();

  const analysisMap = new Map(userAnalyses.map((a) => [a._id.toString(), a]));
  const analysisIds = userAnalyses.map((a) => a._id);

  const txPromise =
    analysisIds.length > 0
      ? Transaction.find({
          analysisId: { $in: analysisIds },
          transactionHash: regex,
          ...(normalizedStatus ? { status: normalizedStatus } : {}),
        })
          .sort({ timestamp: -1 })
          .limit(200)
          .lean()
      : Promise.resolve([]);

  const caseTxPromise = InvestigationCase.find({
    userId,
    isDeleted: { $ne: true },
    'transactions.transactionHash': regex,
    ...(chain ? { 'transactions.blockchain': chain } : {}),
  })
    .select('caseId title transactions updatedAt')
    .lean();

  const [txDocs, caseDocs] = await Promise.all([txPromise, caseTxPromise]);

  const txMap = new Map();

  for (const tx of txDocs) {
    const parent = analysisMap.get(tx.analysisId.toString());
    if (!parent) continue;
    const hashLower = tx.transactionHash.toLowerCase();
    const key = `${hashLower}:${parent.blockchain}`;
    const existing = txMap.get(key);
    const tsMs = tx.timestamp ? new Date(tx.timestamp).getTime() : 0;

    if (!existing || tsMs > existing._tsMs) {
      txMap.set(key, {
        id: tx._id.toString(),
        transactionHash: tx.transactionHash,
        shortHash: shortenValue(tx.transactionHash, 10, 6),
        blockchain: parent.blockchain,
        status: tx.status || 'confirmed',
        timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
        fromAddress: tx.fromAddress || null,
        toAddress: tx.toAddress || null,
        value: typeof tx.value === 'number' ? tx.value : null,
        direction: tx.direction || null,
        blockNumber: typeof tx.blockNumber === 'number' ? tx.blockNumber : null,
        analysisId: parent._id.toString(),
        walletAddress: parent.walletAddress,
        caseId: existing?.caseId || null,
        caseTitle: existing?.caseTitle || null,
        source: 'analysis',
        targetRoute: `/transactions?txHash=${encodeURIComponent(tx.transactionHash)}&search=${encodeURIComponent(tx.transactionHash)}`,
        _tsMs: tsMs,
      });
    }
  }

  for (const caseDoc of caseDocs) {
    for (const cTx of caseDoc.transactions || []) {
      if (!cTx.transactionHash || !regex.test(cTx.transactionHash)) continue;
      if (chain && cTx.blockchain !== chain) continue;
      if (normalizedStatus && (cTx.status || 'unavailable') !== normalizedStatus) continue;

      const hashLower = cTx.transactionHash.toLowerCase();
      const key = `${hashLower}:${cTx.blockchain}`;
      const existing = txMap.get(key);

      if (existing) {
        if (!existing.caseId) {
          existing.caseId = caseDoc.caseId;
          existing.caseTitle = caseDoc.title;
        }
        continue;
      }

      const tsDate = cTx.timestamp || cTx.addedAt || caseDoc.updatedAt;
      const tsMs = tsDate ? new Date(tsDate).getTime() : 0;
      const primaryWallet =
        (cTx.linkedWalletAddresses && cTx.linkedWalletAddresses[0]) ||
        cTx.fromAddress ||
        cTx.toAddress ||
        null;

      txMap.set(key, {
        id: cTx._id.toString(),
        transactionHash: cTx.transactionHash,
        shortHash: shortenValue(cTx.transactionHash, 10, 6),
        blockchain: cTx.blockchain,
        status: cTx.status || 'unavailable',
        timestamp: cTx.timestamp ? new Date(cTx.timestamp).toISOString() : null,
        fromAddress: cTx.fromAddress || null,
        toAddress: cTx.toAddress || null,
        value: typeof cTx.value === 'number' ? cTx.value : null,
        direction: null,
        blockNumber: typeof cTx.blockNumber === 'number' ? cTx.blockNumber : null,
        analysisId: null,
        walletAddress: primaryWallet,
        caseId: caseDoc.caseId,
        caseTitle: caseDoc.title,
        source: 'investigation',
        targetRoute: `/investigations/${encodeURIComponent(caseDoc.caseId)}?tab=transactions`,
        _tsMs: tsMs,
      });
    }
  }

  return Array.from(txMap.values())
    .map((item) => ({
      ...item,
      _score: computeMatchScore(queryLower, [item.transactionHash]),
    }))
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score;
      return b._tsMs - a._tsMs;
    })
    .map(({ _tsMs, _score, ...clean }) => clean);
}

async function searchCases({ userId, regex, queryLower, chain, status }) {
  const query = {
    userId,
    isDeleted: { $ne: true },
    $or: [
      { caseId: regex },
      { title: regex },
      { description: regex },
      { 'wallets.walletAddress': regex },
    ],
  };

  if (chain) {
    query.blockchainNetworks = chain;
  }

  if (status) {
    const matchedStatus = CASE_STATUSES.find((s) => s.toLowerCase() === status.toLowerCase());
    if (!matchedStatus) {
      return [];
    }
    query.status = matchedStatus;
  }

  const docs = await InvestigationCase.find(query)
    .select('caseId title description status priority blockchainNetworks wallets updatedAt createdAt')
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean();

  return docs
    .map((doc) => {
      const wallets = doc.wallets || [];
      const matchedWallets = wallets
        .filter((w) => w.walletAddress && regex.test(w.walletAddress))
        .map((w) => w.walletAddress);

      return {
        id: doc._id.toString(),
        caseId: doc.caseId,
        title: doc.title,
        description: doc.description || '',
        status: doc.status,
        priority: doc.priority,
        blockchainNetworks: doc.blockchainNetworks || [],
        linkedWalletsCount: wallets.length,
        matchedWallets,
        updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
        targetRoute: `/investigations/${encodeURIComponent(doc.caseId)}`,
        _score: computeMatchScore(queryLower, [doc.caseId, doc.title, ...matchedWallets, doc.description]),
        _updatedMs: doc.updatedAt ? new Date(doc.updatedAt).getTime() : 0,
      };
    })
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score;
      return b._updatedMs - a._updatedMs;
    })
    .map(({ _score, _updatedMs, ...clean }) => clean);
}

async function searchAnalyses({ userId, query, regex, queryLower, chain, riskCategory }) {
  const orConditions = [{ walletAddress: regex }, { blockchain: regex }];

  if (isValidObjectId(query)) {
    orConditions.push({ _id: new mongoose.Types.ObjectId(query) });
  } else if (/^[a-f0-9]{4,23}$/i.test(query)) {
    const escapedHex = escapeRegex(query);
    orConditions.push({
      $expr: {
        $regexMatch: {
          input: { $toString: '$_id' },
          regex: escapedHex,
          options: 'i',
        },
      },
    });
  }

  const filter = {
    userId,
    ...(chain ? { blockchain: chain } : {}),
    ...(riskCategory ? { riskCategory } : {}),
    $or: orConditions,
  };

  const docs = await WalletAnalysis.find(filter)
    .select(
      'walletAddress blockchain riskScore riskLevel riskCategory totalTransactions analysisSource mlStatus createdAt'
    )
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  return docs
    .map((doc) => {
      const analysisId = doc._id.toString();
      return {
        id: analysisId,
        analysisId,
        walletAddress: doc.walletAddress,
        shortAddress: shortenValue(doc.walletAddress, 6, 4),
        blockchain: doc.blockchain,
        riskScore: doc.riskScore,
        riskLevel: doc.riskLevel,
        riskCategory: doc.riskCategory,
        totalTransactions: doc.totalTransactions,
        analysisSource: doc.analysisSource,
        mlStatus: doc.mlStatus,
        status: 'Completed',
        analyzedAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
        targetRoute: `/results/${encodeURIComponent(analysisId)}`,
        _score: computeMatchScore(queryLower, [analysisId, doc.walletAddress, doc.blockchain]),
        _createdMs: doc.createdAt ? new Date(doc.createdAt).getTime() : 0,
      };
    })
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score;
      return b._createdMs - a._createdMs;
    })
    .map(({ _score, _createdMs, ...clean }) => clean);
}

async function performGlobalSearch(userId, rawParams = {}) {
  const { query, type, page, limit, chain, riskCategory, status } = parseSearchParams(rawParams);
  const escaped = escapeRegex(query);
  const regex = new RegExp(escaped, 'i');
  const queryLower = query.toLowerCase();

  const [allWallets, allTransactions, allCases, allAnalyses] = await Promise.all([
    searchWallets({ userId, regex, queryLower, chain, riskCategory }),
    searchTransactions({ userId, regex, queryLower, chain, status }),
    searchCases({ userId, regex, queryLower, chain, status }),
    searchAnalyses({ userId, query, regex, queryLower, chain, riskCategory }),
  ]);

  const counts = {
    wallets: allWallets.length,
    transactions: allTransactions.length,
    cases: allCases.length,
    analyses: allAnalyses.length,
  };

  const allTotal = counts.wallets + counts.transactions + counts.cases + counts.analyses;
  const start = (page - 1) * limit;
  const end = start + limit;

  let results;
  let activeTotalItems;

  if (type === 'all') {
    results = {
      wallets: allWallets.slice(0, limit),
      transactions: allTransactions.slice(0, limit),
      cases: allCases.slice(0, limit),
      analyses: allAnalyses.slice(0, limit),
    };
    activeTotalItems = allTotal;
  } else if (type === 'wallet') {
    results = {
      wallets: allWallets.slice(start, end),
      transactions: [],
      cases: [],
      analyses: [],
    };
    activeTotalItems = counts.wallets;
  } else if (type === 'transaction') {
    results = {
      wallets: [],
      transactions: allTransactions.slice(start, end),
      cases: [],
      analyses: [],
    };
    activeTotalItems = counts.transactions;
  } else if (type === 'case') {
    results = {
      wallets: [],
      transactions: [],
      cases: allCases.slice(start, end),
      analyses: [],
    };
    activeTotalItems = counts.cases;
  } else {
    results = {
      wallets: [],
      transactions: [],
      cases: [],
      analyses: allAnalyses.slice(start, end),
    };
    activeTotalItems = counts.analyses;
  }

  const totalPages = Math.max(1, Math.ceil(activeTotalItems / limit));

  return {
    success: true,
    query,
    type,
    results,
    counts: {
      ...counts,
      all: allTotal,
    },
    totalResults: activeTotalItems,
    pagination: {
      page,
      limit,
      totalItems: activeTotalItems,
      totalPages,
      hasMore: page < totalPages,
    },
  };
}

module.exports = {
  performGlobalSearch,
  parseSearchParams,
  sanitizeSearchQuery,
  VALID_SEARCH_TYPES,
};
