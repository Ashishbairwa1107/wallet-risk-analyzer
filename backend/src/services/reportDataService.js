const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const FundFlowTrace = require('../models/FundFlowTrace');
const InvestigationCase = require('../models/InvestigationCase');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const XAIExplanation = require('../models/XAIExplanation');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId, SUPPORTED_CHAINS } = require('../utils/validators');
const { isValidTransactionHash, sanitizeText } = require('../utils/investigationValidation');
const { fetchTransactionByHash } = require('./blockchainService');
const {
  findOwnedCase,
  enrichCaseDocument,
  getCaseActivity,
} = require('./investigationService');

const EXPLORER_BASE = {
  ethereum: 'https://etherscan.io',
  polygon: 'https://polygonscan.com',
  arbitrum: 'https://arbiscan.io',
  bsc: 'https://bscscan.com',
};

const CHAIN_NATIVE_SYMBOL = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const CENTER_REPORT_TYPES = [
  'wallet_analysis',
  'transaction_analysis',
  'fund_flow',
  'complete_investigation',
];

const REPORT_TYPE_LABELS = {
  wallet_analysis: 'Wallet Analysis Report',
  transaction_analysis: 'Transaction Analysis Report',
  fund_flow: 'Fund Flow Investigation Report',
  complete_investigation: 'Complete Investigation Report',
};

const ALL_SECTION_DEFINITIONS = [
  { key: 'executive_summary', label: 'Executive Summary', category: 'Overview' },
  { key: 'investigation_overview', label: 'Investigation Overview', category: 'Overview' },
  { key: 'wallet_profile', label: 'Wallet Profile', category: 'Wallet' },
  { key: 'risk_assessment', label: 'Risk Assessment', category: 'Analysis' },
  { key: 'transaction_statistics', label: 'Transaction Statistics', category: 'Transactions' },
  { key: 'incoming_outgoing_analysis', label: 'Incoming/Outgoing Analysis', category: 'Transactions' },
  { key: 'counterparty_analysis', label: 'Counterparty Analysis', category: 'Network' },
  { key: 'fund_flow_visualization', label: 'Fund Flow Visualization', category: 'Flow' },
  { key: 'network_relationship_graph', label: 'Network Relationship Graph', category: 'Network' },
  { key: 'suspicious_activity_indicators', label: 'Suspicious Activity Indicators', category: 'Analysis' },
  { key: 'evidence_references', label: 'Evidence and Transaction References', category: 'Evidence' },
  { key: 'investigator_notes', label: 'Investigator Notes', category: 'Case' },
  { key: 'methodology', label: 'Methodology', category: 'Governance' },
  { key: 'data_sources', label: 'Data Sources', category: 'Governance' },
  { key: 'limitations', label: 'Limitations and Disclaimer', category: 'Governance' },
];

const DEFAULT_SECTIONS_BY_TYPE = {
  wallet_analysis: [
    'executive_summary',
    'wallet_profile',
    'risk_assessment',
    'transaction_statistics',
    'incoming_outgoing_analysis',
    'counterparty_analysis',
    'network_relationship_graph',
    'suspicious_activity_indicators',
    'evidence_references',
    'methodology',
    'data_sources',
    'limitations',
  ],
  transaction_analysis: [
    'executive_summary',
    'risk_assessment',
    'evidence_references',
    'methodology',
    'data_sources',
    'limitations',
  ],
  fund_flow: [
    'executive_summary',
    'fund_flow_visualization',
    'network_relationship_graph',
    'suspicious_activity_indicators',
    'evidence_references',
    'methodology',
    'data_sources',
    'limitations',
  ],
  complete_investigation: [
    'executive_summary',
    'investigation_overview',
    'wallet_profile',
    'risk_assessment',
    'transaction_statistics',
    'fund_flow_visualization',
    'network_relationship_graph',
    'suspicious_activity_indicators',
    'evidence_references',
    'investigator_notes',
    'methodology',
    'data_sources',
    'limitations',
  ],
};

function getNativeSymbol(blockchain) {
  return CHAIN_NATIVE_SYMBOL[String(blockchain || 'ethereum').toLowerCase()] || 'ETH';
}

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

function toIsoSafe(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function formatReadableDate(value) {
  const iso = toIsoSafe(value);
  if (!iso) return 'Unavailable';
  return `${iso.replace('T', ' ').slice(0, 19)} UTC`;
}

function roundNum(value, decimals = 6) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Number(Number(value).toFixed(decimals));
}

function parseDateRangeInput(dateRange) {
  if (!dateRange || typeof dateRange !== 'object') {
    return { startDate: null, endDate: null, startMs: null, endMs: null };
  }
  let startDate = null;
  let endDate = null;
  let startMs = null;
  let endMs = null;

  if (dateRange.startDate && String(dateRange.startDate).trim()) {
    const raw = String(dateRange.startDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError('Invalid dateRange.startDate format.', 400);
    }
    startMs = parsed;
    startDate = raw.slice(0, 10);
  }

  if (dateRange.endDate && String(dateRange.endDate).trim()) {
    const raw = String(dateRange.endDate).trim();
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) {
      throw new AppError('Invalid dateRange.endDate format.', 400);
    }
    endMs = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? parsed + 24 * 60 * 60 * 1000 - 1 : parsed;
    endDate = raw.slice(0, 10);
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    throw new AppError('dateRange.startDate cannot be after dateRange.endDate.', 400);
  }

  return { startDate, endDate, startMs, endMs };
}

function isWithinDateRange(timestamp, range) {
  if (range.startMs === null && range.endMs === null) return true;
  if (!timestamp) return false;
  const ms = new Date(timestamp).getTime();
  if (Number.isNaN(ms)) return false;
  if (range.startMs !== null && ms < range.startMs) return false;
  if (range.endMs !== null && ms > range.endMs) return false;
  return true;
}

function normalizeSelectedSections(reportType, requestedSections, availabilityMap) {
  const defaultList = DEFAULT_SECTIONS_BY_TYPE[reportType] || [];
  const allowedKeys = new Set(ALL_SECTION_DEFINITIONS.map((s) => s.key));

  const baseList =
    Array.isArray(requestedSections) && requestedSections.length > 0
      ? requestedSections
          .map((s) => String(s || '').trim())
          .filter((s) => allowedKeys.has(s))
      : defaultList;

  const unique = [];
  for (const key of baseList) {
    if (!unique.includes(key)) {
      // Omit sections whose required source data is unavailable
      if (availabilityMap[key] === false) continue;
      unique.push(key);
    }
  }

  // Always preserve limitations if available so reports remain transparent
  if (unique.length === 0) {
    return defaultList.filter((k) => availabilityMap[k] !== false);
  }
  return unique;
}

function computeEvidenceSummary(evidenceItems) {
  const summary = {
    totalEvidenceItems: evidenceItems.length,
    verifiedBlockchainRecords: 0,
    analyticalItems: 0,
    investigatorNotes: 0,
    unavailableItems: 0,
  };
  for (const item of evidenceItems) {
    if (item.verificationCategory === 'blockchain_record') {
      summary.verifiedBlockchainRecords += 1;
    } else if (item.verificationCategory === 'analytical_output') {
      summary.analyticalItems += 1;
    } else if (item.verificationCategory === 'investigator_note') {
      summary.investigatorNotes += 1;
    } else {
      summary.unavailableItems += 1;
    }
  }
  return summary;
}

function computeVolumeDistribution(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  if (clean.length === 0) return [];
  const buckets = [
    { label: '0 – 0.01', min: 0, max: 0.01, count: 0 },
    { label: '0.01 – 0.1', min: 0.01, max: 0.1, count: 0 },
    { label: '0.1 – 1', min: 0.1, max: 1, count: 0 },
    { label: '1 – 10', min: 1, max: 10, count: 0 },
    { label: '10+', min: 10, max: Infinity, count: 0 },
  ];
  for (const v of clean) {
    const b = buckets.find((x) => v >= x.min && (x.max === Infinity ? true : v < x.max));
    if (b) b.count += 1;
  }
  return buckets.map(({ label, count }) => ({ label, count }));
}

function buildTimelineFromTransactions(transactions) {
  const map = new Map();
  for (const tx of transactions) {
    const iso = toIsoSafe(tx.timestamp);
    if (!iso) continue;
    const day = iso.slice(0, 10);
    if (!map.has(day)) {
      map.set(day, { date: day, txCount: 0, incomingCount: 0, outgoingCount: 0, volume: 0 });
    }
    const row = map.get(day);
    row.txCount += 1;
    if (tx.direction === 'incoming') row.incomingCount += 1;
    else row.outgoingCount += 1;
    if (typeof tx.value === 'number' && Number.isFinite(tx.value)) {
      row.volume = Number((row.volume + tx.value).toFixed(6));
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function buildBehavioralObservations(transactions, timeline, nativeSymbol) {
  const observations = [];
  if (transactions.length === 0) {
    return ['Insufficient transaction records available to evaluate behavioral patterns.'];
  }

  if (timeline.length >= 2) {
    const counts = timeline.map((t) => t.txCount);
    const avgCount = counts.reduce((a, b) => a + b, 0) / counts.length;
    const maxDay = timeline.reduce((best, cur) => (cur.txCount > best.txCount ? cur : best), timeline[0]);
    if (maxDay.txCount >= 3 && maxDay.txCount >= avgCount * 2) {
      observations.push(
        `Peak activity frequency observed on ${maxDay.date} with ${maxDay.txCount} transaction(s), compared to an active-day average of ${avgCount.toFixed(1)}.`
      );
    }

    const vols = timeline.map((t) => Number(t.volume || t.volumeEth || 0));
    const avgVol = vols.reduce((a, b) => a + b, 0) / vols.length;
    const maxVolDay = timeline.reduce(
      (best, cur) =>
        Number(cur.volume || cur.volumeEth || 0) > Number(best.volume || best.volumeEth || 0)
          ? cur
          : best,
      timeline[0]
    );
    const maxVol = Number(maxVolDay.volume || maxVolDay.volumeEth || 0);
    if (maxVol > 0 && avgVol > 0 && maxVol >= avgVol * 2.5) {
      observations.push(
        `Highest daily recorded transfer volume occurred on ${maxVolDay.date} (${roundNum(maxVol, 4)} ${nativeSymbol} vs ${roundNum(avgVol, 4)} ${nativeSymbol} daily mean).`
      );
    }
  }

  // Repeated counterparties
  const cpCounts = new Map();
  for (const tx of transactions) {
    const cp = tx.direction === 'incoming' ? tx.fromAddress : tx.toAddress;
    if (!cp) continue;
    cpCounts.set(cp, (cpCounts.get(cp) || 0) + 1);
  }
  const repeated = Array.from(cpCounts.entries()).filter(([, c]) => c >= 3);
  if (repeated.length > 0) {
    observations.push(
      `${repeated.length} counterparty address(es) interacted with this wallet 3 or more times within the observed dataset.`
    );
  }

  const failedCount = transactions.filter((t) => t.status === 'failed').length;
  if (failedCount > 0) {
    observations.push(
      `${failedCount} failed transaction(s) recorded among ${transactions.length} retrieved record(s).`
    );
  }

  if (observations.length === 0) {
    observations.push(
      'No extreme frequency spikes, repeated high-count counterparty loops, or failed transaction anomalies detected within the available sample.'
    );
  }

  return observations;
}

/**
 * List real, user-owned source records for Report Generation Wizard Step 2.
 */
async function listAvailableSources(userId) {
  const [analyses, traces, cases] = await Promise.all([
    WalletAnalysis.find({ userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .select(
        'walletAddress blockchain riskScore riskCategory totalTransactions analysisSource createdAt'
      )
      .lean(),
    FundFlowTrace.find({ userId })
      .sort({ generatedAt: -1 })
      .limit(100)
      .select('sourceWallet destinationWallet blockchain filters paths nodes edges generatedAt')
      .lean(),
    InvestigationCase.find({ userId, isDeleted: { $ne: true } })
      .sort({ updatedAt: -1 })
      .limit(100)
      .select('caseId title status priority blockchainNetworks wallets transactions updatedAt createdAt')
      .lean(),
  ]);

  const analysisIds = analyses.map((a) => a._id);
  const analysisMap = new Map(analyses.map((a) => [a._id.toString(), a]));

  const storedTxs =
    analysisIds.length > 0
      ? await Transaction.find({ analysisId: { $in: analysisIds } })
          .sort({ timestamp: -1 })
          .limit(200)
          .lean()
      : [];

  const txMap = new Map();
  for (const tx of storedTxs) {
    const hash = String(tx.transactionHash || '').toLowerCase();
    if (!hash || txMap.has(hash)) continue;
    const parent = analysisMap.get(tx.analysisId.toString());
    const blockchain = parent?.blockchain || 'ethereum';
    txMap.set(hash, {
      id: tx._id.toString(),
      transactionHash: hash,
      blockchain,
      fromAddress: tx.fromAddress || null,
      toAddress: tx.toAddress || null,
      value: tx.value ?? null,
      assetSymbol: getNativeSymbol(blockchain),
      timestamp: toIsoSafe(tx.timestamp),
      blockNumber: tx.blockNumber ?? null,
      status: tx.status || 'unavailable',
      source: 'wallet_analysis',
      sourceRecordId: tx._id.toString(),
    });
  }

  for (const c of cases) {
    for (const tx of c.transactions || []) {
      const hash = String(tx.transactionHash || '').toLowerCase();
      if (!hash || txMap.has(hash)) continue;
      txMap.set(hash, {
        id: tx._id.toString(),
        transactionHash: hash,
        blockchain: tx.blockchain || 'ethereum',
        fromAddress: tx.fromAddress || null,
        toAddress: tx.toAddress || null,
        value: tx.value ?? null,
        assetSymbol: tx.assetSymbol || getNativeSymbol(tx.blockchain),
        timestamp: toIsoSafe(tx.timestamp),
        blockNumber: tx.blockNumber ?? null,
        status: tx.status || 'unavailable',
        source: 'investigation_case',
        sourceRecordId: tx._id.toString(),
        caseId: c.caseId,
      });
    }
  }

  return {
    walletAnalyses: analyses.map((a) => ({
      id: a._id.toString(),
      walletAddress: a.walletAddress,
      blockchain: a.blockchain,
      riskScore: a.riskScore,
      riskCategory: a.riskCategory,
      totalTransactions: a.totalTransactions,
      analysisSource: a.analysisSource,
      analyzedAt: toIsoSafe(a.createdAt),
    })),
    transactions: Array.from(txMap.values()).slice(0, 150),
    fundFlowTraces: traces.map((t) => ({
      id: t._id.toString(),
      sourceWallet: t.sourceWallet,
      destinationWallet: t.destinationWallet || null,
      blockchain: t.blockchain,
      maxHops: t.filters?.maxHops ?? null,
      pathCount: Array.isArray(t.paths) ? t.paths.length : 0,
      nodeCount: Array.isArray(t.nodes) ? t.nodes.length : 0,
      edgeCount: Array.isArray(t.edges) ? t.edges.length : 0,
      generatedAt: toIsoSafe(t.generatedAt),
    })),
    investigationCases: cases.map((c) => ({
      id: c._id.toString(),
      caseId: c.caseId,
      title: c.title,
      status: c.status,
      priority: c.priority,
      blockchainNetworks: c.blockchainNetworks || [],
      walletCount: Array.isArray(c.wallets) ? c.wallets.length : 0,
      transactionCount: Array.isArray(c.transactions) ? c.transactions.length : 0,
      updatedAt: toIsoSafe(c.updatedAt),
      createdAt: toIsoSafe(c.createdAt),
    })),
    sectionDefinitions: ALL_SECTION_DEFINITIONS,
    defaultSectionsByType: DEFAULT_SECTIONS_BY_TYPE,
  };
}

/**
 * Build Wallet Analysis Report payload from real DB records.
 */
async function buildWalletAnalysisPayload({ sourceId, userId, dateRange, requestedSections }) {
  if (!isValidObjectId(sourceId)) {
    throw new AppError('Invalid wallet analysis ID format.', 400);
  }
  const analysis = await WalletAnalysis.findById(sourceId).lean();
  if (!analysis) {
    throw new AppError('Wallet analysis record not found.', 404);
  }
  if (analysis.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this wallet analysis.', 403);
  }

  const [allTransactions, xaiDoc, relDoc] = await Promise.all([
    Transaction.find({ analysisId: analysis._id }).sort({ timestamp: -1 }).limit(500).lean(),
    XAIExplanation.findOne({ walletAnalysisId: analysis._id, userId })
      .sort({ generatedAt: -1 })
      .lean(),
    WalletRelationshipAnalysis.findOne({
      userId,
      rootWalletAddress: analysis.walletAddress,
      blockchain: analysis.blockchain,
    })
      .sort({ generatedAt: -1 })
      .lean(),
  ]);

  const includedAt = new Date().toISOString();
  const nativeSymbol = getNativeSymbol(analysis.blockchain);
  const filteredTxs = allTransactions.filter((tx) => isWithinDateRange(tx.timestamp, dateRange));
  const hasDateFilter = dateRange.startMs !== null || dateRange.endMs !== null;
  const activeTxs = filteredTxs;

  // Transaction statistics (reflect date range if applied)
  let incomingCount;
  let outgoingCount;
  let incomingVolume;
  let outgoingVolume;
  let totalTxCount;
  let avgTxValue;

  if (hasDateFilter) {
    totalTxCount = activeTxs.length;
    const inTxs = activeTxs.filter((t) => t.direction === 'incoming');
    const outTxs = activeTxs.filter((t) => t.direction === 'outgoing');
    incomingCount = inTxs.length;
    outgoingCount = outTxs.length;
    incomingVolume = roundNum(inTxs.reduce((s, t) => s + Number(t.value || 0), 0), 6);
    outgoingVolume = roundNum(outTxs.reduce((s, t) => s + Number(t.value || 0), 0), 6);
    avgTxValue =
      totalTxCount > 0
        ? roundNum(((incomingVolume || 0) + (outgoingVolume || 0)) / totalTxCount, 6)
        : null;
  } else {
    totalTxCount = analysis.totalTransactions ?? null;
    incomingCount = analysis.incomingTransactions ?? null;
    outgoingCount = analysis.outgoingTransactions ?? null;
    incomingVolume = analysis.incomingValue ?? null;
    outgoingVolume = analysis.outgoingValue ?? null;
    avgTxValue = analysis.averageTransactionValue ?? null;
  }

  // First & last tx dates
  const sortedDates = activeTxs
    .map((t) => toIsoSafe(t.timestamp))
    .filter(Boolean)
    .sort();
  const firstTxDate = hasDateFilter
    ? sortedDates[0] || null
    : analysis.analysisPeriod?.firstTransactionDate || sortedDates[0] || null;
  const lastTxDate = hasDateFilter
    ? sortedDates[sortedDates.length - 1] || null
    : analysis.analysisPeriod?.lastTransactionDate || sortedDates[sortedDates.length - 1] || null;

  let txFrequencyPerDay = null;
  if (firstTxDate && lastTxDate && totalTxCount !== null) {
    const spanDays = Math.max(
      1,
      (new Date(lastTxDate).getTime() - new Date(firstTxDate).getTime()) / (24 * 60 * 60 * 1000)
    );
    txFrequencyPerDay = roundNum(totalTxCount / spanDays, 2);
  }

  // Counterparty aggregation from real transactions
  const cpMap = new Map();
  for (const tx of activeTxs) {
    const cpAddr = tx.direction === 'incoming' ? tx.fromAddress : tx.toAddress;
    if (!cpAddr) continue;
    if (!cpMap.has(cpAddr)) {
      cpMap.set(cpAddr, {
        address: cpAddr,
        interactionCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        totalVolume: 0,
        direction: 'both',
        sampleTxHashes: [],
        flaggedCounterparty: Boolean(tx.flaggedCounterparty),
        label: tx.counterpartyLabel || null,
        explorerUrl: getExplorerAddressUrl(analysis.blockchain, cpAddr),
      });
    }
    const row = cpMap.get(cpAddr);
    row.interactionCount += 1;
    if (tx.direction === 'incoming') row.incomingCount += 1;
    else row.outgoingCount += 1;
    row.totalVolume = roundNum(row.totalVolume + Number(tx.value || 0), 6) || 0;
    if (tx.flaggedCounterparty) row.flaggedCounterparty = true;
    if (row.sampleTxHashes.length < 3 && tx.transactionHash) {
      row.sampleTxHashes.push(tx.transactionHash);
    }
  }
  const counterparties = Array.from(cpMap.values())
    .map((cp) => ({
      ...cp,
      direction:
        cp.incomingCount > 0 && cp.outgoingCount > 0
          ? 'Bidirectional'
          : cp.incomingCount > 0
            ? 'Incoming Source'
            : 'Outgoing Recipient',
    }))
    .sort((a, b) => b.interactionCount - a.interactionCount || b.totalVolume - a.totalVolume)
    .slice(0, 15);

  // Timeline
  const timeline = hasDateFilter
    ? buildTimelineFromTransactions(activeTxs)
    : Array.isArray(analysis.timeline) && analysis.timeline.length > 0
      ? analysis.timeline.map((pt) => ({
          date: pt.date,
          txCount: Number(pt.txCount || 0),
          incomingCount: Number(pt.incomingCount || 0),
          outgoingCount: Number(pt.outgoingCount || 0),
          volume: roundNum(pt.volumeEth ?? pt.volume ?? 0, 6) || 0,
        }))
      : buildTimelineFromTransactions(activeTxs);

  const volumeDistribution = computeVolumeDistribution(activeTxs.map((t) => Number(t.value)));
  const behavioralObservations = buildBehavioralObservations(activeTxs, timeline, nativeSymbol);

  // Relationship graph (from saved WalletRelationshipAnalysis or analysis.networkGraph)
  let relationshipGraph = null;
  if (
    relDoc &&
    Array.isArray(relDoc.connectedWallets) &&
    relDoc.connectedWallets.length > 0
  ) {
    relationshipGraph = {
      source: 'WalletRelationshipAnalysis',
      sourceRecordId: relDoc._id.toString(),
      nodes: [
        {
          id: relDoc.rootWalletAddress,
          label: relDoc.rootWalletAddress,
          type: 'root',
          riskScore: analysis.riskScore,
          riskCategory: analysis.riskCategory,
        },
        ...relDoc.connectedWallets.slice(0, 18).map((w) => ({
          id: String(w.walletAddress || w.address || ''),
          label: String(w.walletAddress || w.address || ''),
          type: 'connected',
          riskScore: w.riskScore ?? null,
          riskCategory: w.riskCategory || null,
          interactionCount: w.interactionCount ?? w.txCount ?? null,
        })),
      ].filter((n) => n.id),
      edges: (relDoc.relationshipEdges || []).slice(0, 30).map((e) => ({
        from: e.source || e.from || e.fromAddress,
        to: e.target || e.to || e.toAddress,
        txCount: e.txCount ?? e.interactionCount ?? null,
        volume: e.totalValue ?? e.value ?? null,
      })).filter((e) => e.from && e.to),
    };
  } else if (
    analysis.networkGraph &&
    Array.isArray(analysis.networkGraph.nodes) &&
    analysis.networkGraph.nodes.length > 0
  ) {
    relationshipGraph = {
      source: 'WalletAnalysis.networkGraph',
      sourceRecordId: analysis._id.toString(),
      nodes: analysis.networkGraph.nodes.slice(0, 18).map((n) => ({
        id: String(n.id || n.address || ''),
        label: String(n.label || n.id || n.address || ''),
        type:
          String(n.id || '').toLowerCase() === analysis.walletAddress ? 'root' : 'connected',
        riskScore: n.riskScore ?? null,
        riskCategory: n.riskCategory || null,
      })).filter((n) => n.id),
      edges: (analysis.networkGraph.edges || []).slice(0, 30).map((e) => ({
        from: e.source || e.from,
        to: e.target || e.to,
        txCount: e.txCount ?? e.count ?? null,
        volume: e.value ?? e.volumeEth ?? null,
      })).filter((e) => e.from && e.to),
    };
  } else if (counterparties.length > 0) {
    relationshipGraph = {
      source: 'Derived from stored wallet transactions',
      sourceRecordId: analysis._id.toString(),
      nodes: [
        {
          id: analysis.walletAddress,
          label: analysis.walletAddress,
          type: 'root',
          riskScore: analysis.riskScore,
          riskCategory: analysis.riskCategory,
        },
        ...counterparties.slice(0, 12).map((cp) => ({
          id: cp.address,
          label: cp.address,
          type: cp.flaggedCounterparty ? 'flagged' : 'connected',
          interactionCount: cp.interactionCount,
          riskScore: null,
          riskCategory: null,
        })),
      ],
      edges: counterparties.slice(0, 12).map((cp) => ({
        from: cp.incomingCount >= cp.outgoingCount ? cp.address : analysis.walletAddress,
        to: cp.incomingCount >= cp.outgoingCount ? analysis.walletAddress : cp.address,
        txCount: cp.interactionCount,
        volume: cp.totalVolume,
      })),
    };
  }

  // Real XAI feature contributions (only when actual XAIExplanation record exists!)
  const modelExplanations = xaiDoc
    ? {
        explanationId: xaiDoc._id.toString(),
        explanationMethod: xaiDoc.explanationMethod,
        explanationStatus: xaiDoc.explanationStatus,
        mlModelAvailable: Boolean(xaiDoc.mlModelAvailable),
        isRuleBasedFallback: Boolean(xaiDoc.isRuleBasedFallback),
        modelName: xaiDoc.modelName,
        modelVersion: xaiDoc.modelVersion,
        generatedAt: toIsoSafe(xaiDoc.generatedAt),
        narrativeSummary: xaiDoc.narrativeSummary || '',
        topContributions: (xaiDoc.featureContributions || [])
          .filter((fc) => fc && (fc.featureName || fc.feature) && typeof fc.contribution === 'number')
          .slice(0, 10)
          .map((fc) => ({
            feature: fc.displayName || fc.featureName || fc.feature,
            contribution: roundNum(fc.contribution, 4),
            value: fc.featureValue ?? fc.value ?? null,
            direction: fc.direction || (fc.contribution >= 0 ? 'increases_risk' : 'reduces_risk'),
          })),
      }
    : null;

  // Build traceable evidence items
  const evidenceItems = [
    {
      evidenceId: `WA-${analysis._id.toString().slice(-8).toUpperCase()}`,
      evidenceType: 'Wallet Analysis',
      relatedWallet: analysis.walletAddress,
      transactionHash: null,
      blockchain: analysis.blockchain,
      sourceRecordId: analysis._id.toString(),
      originalSource: `WalletAnalysis (${analysis.analysisSource})`,
      verificationCategory: 'analytical_output',
      recordedTimestamp: toIsoSafe(analysis.createdAt),
      includedAt,
      explorerUrl: getExplorerAddressUrl(analysis.blockchain, analysis.walletAddress),
      summary: `Risk score ${analysis.riskScore}/100 (${analysis.riskCategory}) via ${analysis.modelVersion}`,
    },
  ];

  if (xaiDoc) {
    evidenceItems.push({
      evidenceId: `XAI-${xaiDoc._id.toString().slice(-8).toUpperCase()}`,
      evidenceType: 'XAI Explanation',
      relatedWallet: analysis.walletAddress,
      transactionHash: null,
      blockchain: analysis.blockchain,
      sourceRecordId: xaiDoc._id.toString(),
      originalSource: `XAIExplanation (${xaiDoc.explanationMethod})`,
      verificationCategory: 'analytical_output',
      recordedTimestamp: toIsoSafe(xaiDoc.generatedAt),
      includedAt,
      explorerUrl: null,
      summary: `Model/fallback attribution (${xaiDoc.explanationStatus})`,
    });
  }

  for (const tx of activeTxs.slice(0, 40)) {
    evidenceItems.push({
      evidenceId: `TX-${tx._id.toString().slice(-8).toUpperCase()}`,
      evidenceType: 'Transaction',
      relatedWallet: analysis.walletAddress,
      transactionHash: tx.transactionHash,
      blockchain: analysis.blockchain,
      sourceRecordId: tx._id.toString(),
      originalSource: `Stored Transaction (${analysis.analysisSource})`,
      verificationCategory: 'blockchain_record',
      recordedTimestamp: toIsoSafe(tx.timestamp),
      includedAt,
      explorerUrl: getExplorerTxUrl(analysis.blockchain, tx.transactionHash),
      summary: `${tx.direction.toUpperCase()} ${tx.value} ${nativeSymbol} (${tx.status})`,
    });
  }

  const indicators = (analysis.suspiciousIndicators || []).map((ind) => ({
    id: ind.id || null,
    title: sanitizeText(ind.title || 'Unnamed Indicator', 180),
    severity: ind.severity || 'low',
    description: sanitizeText(ind.description || '', 800),
    evidence: sanitizeText(ind.evidence || 'Not provided', 600),
    observedPeriod: ind.observedPeriod || null,
  }));

  const sectionAvailability = {
    executive_summary: true,
    investigation_overview: false,
    wallet_profile: true,
    risk_assessment: true,
    transaction_statistics: true,
    incoming_outgoing_analysis: true,
    counterparty_analysis: counterparties.length > 0,
    fund_flow_visualization: false,
    network_relationship_graph: Boolean(relationshipGraph && relationshipGraph.nodes.length > 1),
    suspicious_activity_indicators: true,
    evidence_references: evidenceItems.length > 0,
    investigator_notes: false,
    methodology: true,
    data_sources: true,
    limitations: true,
  };

  const selectedSections = normalizeSelectedSections(
    'wallet_analysis',
    requestedSections,
    sectionAvailability
  );

  return {
    reportType: 'wallet_analysis',
    reportTypeLabel: REPORT_TYPE_LABELS.wallet_analysis,
    title: `Wallet Analysis Report — ${analysis.walletAddress.slice(0, 8)}...${analysis.walletAddress.slice(-6)}`,
    sourceId: analysis._id.toString(),
    sourceType: 'WalletAnalysis',
    sourceRefId: analysis._id,
    analysisId: analysis._id,
    walletAddress: analysis.walletAddress,
    blockchain: analysis.blockchain,
    nativeSymbol,
    dateRange: { startDate: dateRange.startDate, endDate: dateRange.endDate },
    sectionAvailability,
    selectedSections,
    generatedAt: includedAt,
    executiveSummary: {
      headline: `Automated risk screening of ${analysis.walletAddress} on ${analysis.blockchain.toUpperCase()} yielded a score of ${analysis.riskScore}/100 (${analysis.riskCategory} Risk).`,
      highlights: [
        `Total transactions evaluated: ${totalTxCount !== null ? totalTxCount : 'Unavailable'}${hasDateFilter ? ` (filtered from ${allTransactions.length} stored records)` : ''}.`,
        `Incoming volume: ${incomingVolume !== null ? `${incomingVolume} ${nativeSymbol}` : 'Unavailable'} | Outgoing volume: ${outgoingVolume !== null ? `${outgoingVolume} ${nativeSymbol}` : 'Unavailable'}.`,
        `Unique counterparties observed: ${hasDateFilter ? cpMap.size : analysis.uniqueCounterparties ?? cpMap.size}.`,
        `Suspicious activity indicators flagged: ${indicators.length}.`,
        `Assessment method: ${analysis.mlStatus === 'trained_model' ? 'Trained ML Model' : 'Rule-Based Behavioral Baseline'} (${analysis.modelVersion}).`,
      ],
    },
    walletOverview: {
      walletAddress: analysis.walletAddress,
      blockchain: analysis.blockchain,
      firstTransactionDate: firstTxDate,
      lastTransactionDate: lastTxDate,
      analysisTimestamp: toIsoSafe(analysis.createdAt),
      analysisId: analysis._id.toString(),
      analysisSource: analysis.analysisSource,
      explorerUrl: getExplorerAddressUrl(analysis.blockchain, analysis.walletAddress),
    },
    riskAssessment: {
      riskScore: analysis.riskScore,
      riskLevel: analysis.riskLevel,
      riskCategory: analysis.riskCategory,
      method:
        analysis.mlStatus === 'trained_model'
          ? 'Trained Machine Learning Model'
          : 'Rule-Based Behavioral Baseline',
      modelVersion: analysis.modelVersion,
      mlStatus: analysis.mlStatus,
      confidence:
        analysis.confidence !== null && analysis.confidence !== undefined
          ? analysis.confidence
          : null,
      summaryNote: sanitizeText(analysis.summaryNote || '', 1200) || null,
      indicators,
      riskBreakdown: Array.isArray(analysis.riskBreakdown) ? analysis.riskBreakdown : [],
      modelExplanations,
    },
    transactionStats: {
      totalTransactions: totalTxCount,
      incomingTransactions: incomingCount,
      outgoingTransactions: outgoingCount,
      incomingVolume,
      outgoingVolume,
      averageTransactionValue: avgTxValue,
      transactionFrequencyPerDay: txFrequencyPerDay,
      uniqueCounterparties: hasDateFilter ? cpMap.size : analysis.uniqueCounterparties ?? cpMap.size,
      storedRecordsTotal: allTransactions.length,
      filteredRecordsCount: activeTxs.length,
      dateFilterApplied: hasDateFilter,
      nativeSymbol,
    },
    behavioralAnalysis: {
      timeline,
      volumeDistribution,
      observations: behavioralObservations,
    },
    counterparties,
    relationshipGraph,
    transactions: activeTxs.slice(0, 100).map((tx) => ({
      transactionHash: tx.transactionHash,
      fromAddress: tx.fromAddress,
      toAddress: tx.toAddress,
      direction: tx.direction,
      value: tx.value ?? null,
      assetSymbol: nativeSymbol,
      timestamp: toIsoSafe(tx.timestamp),
      blockNumber: tx.blockNumber ?? null,
      status: tx.status || 'unavailable',
      explorerUrl: getExplorerTxUrl(analysis.blockchain, tx.transactionHash),
    })),
    evidenceItems,
    evidenceSummary: computeEvidenceSummary(evidenceItems),
    methodology: [
      `On-chain transaction history was sourced via ${analysis.analysisSource === 'live' ? 'configured live blockchain provider (Etherscan / Alchemy)' : analysis.analysisSource} and normalized into MongoDB records.`,
      `Risk scoring utilized ${analysis.modelVersion} (${analysis.mlStatus === 'trained_model' ? 'trained ML inference' : 'rule-based statistical heuristics'}).`,
      modelExplanations
        ? `Feature attribution was loaded from persisted XAIExplanation record (${modelExplanations.explanationMethod}, status: ${modelExplanations.explanationStatus}).`
        : 'No persisted ML feature-attribution explanation (XAIExplanation) was available for this analysis; only rule/indicator breakdowns are reported.',
      'Evidence entries trace back directly to stored WalletAnalysis, Transaction, and optional XAIExplanation documents without modifying source records.',
    ],
    dataSources: [
      {
        name: 'WalletAnalysis Record',
        recordId: analysis._id.toString(),
        sourceType: analysis.analysisSource,
        recordedAt: toIsoSafe(analysis.createdAt),
        details: `${analysis.blockchain.toUpperCase()} wallet analysis snapshot`,
      },
      {
        name: 'Stored Transaction History',
        recordId: analysis._id.toString(),
        sourceType: analysis.analysisSource,
        recordedAt: lastTxDate,
        details: `${allTransactions.length} normalized transaction record(s)${hasDateFilter ? `; ${activeTxs.length} within selected date range` : ''}`,
      },
      ...(xaiDoc
        ? [
            {
              name: 'Explainable AI Record',
              recordId: xaiDoc._id.toString(),
              sourceType: xaiDoc.explanationMethod,
              recordedAt: toIsoSafe(xaiDoc.generatedAt),
              details: `Status: ${xaiDoc.explanationStatus}`,
            },
          ]
        : []),
      ...(relDoc
        ? [
            {
              name: 'Wallet Relationship Analysis',
              recordId: relDoc._id.toString(),
              sourceType: 'graph_analysis',
              recordedAt: toIsoSafe(relDoc.generatedAt),
              details: `Depth ${relDoc.analysisDepth}, ${relDoc.connectedWallets?.length || 0} connected wallet(s)`,
            },
          ]
        : []),
    ],
    limitations: [
      analysis.disclaimer ||
        'This automated risk assessment is a statistical indicator and does not constitute proof of fraud, criminal activity, or wrongdoing.',
      'Confidence is marked Unavailable whenever calibrated probability estimation is not supported by the active model.',
      hasDateFilter
        ? `Statistics and counterparty metrics were recalculated strictly from the ${activeTxs.length} stored transaction(s) matching ${dateRange.startDate || 'start'} to ${dateRange.endDate || 'present'}.`
        : 'Transaction statistics reflect the retrieved analysis snapshot window and may not encompass the wallet’s entire lifetime on-chain history.',
      'This document is an academic blockchain investigation prototype report and is not legally certified or court-admissible.',
    ],
    metadataSnapshot: {
      riskScore: analysis.riskScore,
      riskCategory: analysis.riskCategory,
      totalTransactions: totalTxCount,
      indicatorCount: indicators.length,
      counterpartyCount: counterparties.length,
    },
  };
}

/**
 * Build Transaction Analysis Report payload from real stored / live blockchain records.
 */
async function buildTransactionAnalysisPayload({
  sourceId,
  transactionHash,
  blockchain,
  userId,
  requestedSections,
}) {
  const rawHash = String(transactionHash || sourceId || '').trim().toLowerCase();
  const requestedChain = String(blockchain || 'ethereum').trim().toLowerCase();
  const chain = SUPPORTED_CHAINS.includes(requestedChain) ? requestedChain : 'ethereum';

  // Look up user's stored analyses first so we enforce ownership strictly
  const userAnalyses = await WalletAnalysis.find({ userId })
    .select('_id walletAddress blockchain riskScore riskCategory riskLevel modelVersion mlStatus createdAt')
    .lean();
  const userAnalysisIds = userAnalyses.map((a) => a._id);
  const analysisById = new Map(userAnalyses.map((a) => [a._id.toString(), a]));

  let txData = null;
  let sourceLabel = null;
  let sourceRecordId = null;
  let txBlockchain = chain;
  let relatedCaseId = null;

  // Match by Transaction ObjectId (must belong to user's WalletAnalysis)
  if (isValidObjectId(sourceId) && !transactionHash) {
    const txDoc = await Transaction.findOne({
      _id: sourceId,
      analysisId: { $in: userAnalysisIds },
    }).lean();
    if (!txDoc) {
      throw new AppError(
        'Transaction record not found or you do not have permission to access it.',
        404
      );
    }
    const parent = analysisById.get(txDoc.analysisId.toString());
    txBlockchain = parent?.blockchain || chain;
    sourceLabel = 'Stored Transaction (WalletAnalysis)';
    sourceRecordId = txDoc._id.toString();
    txData = {
      transactionHash: txDoc.transactionHash.toLowerCase(),
      fromAddress: txDoc.fromAddress,
      toAddress: txDoc.toAddress,
      value: txDoc.value ?? null,
      assetSymbol: getNativeSymbol(txBlockchain),
      timestamp: toIsoSafe(txDoc.timestamp),
      blockNumber: txDoc.blockNumber ?? null,
      status: txDoc.status || 'unavailable',
      gasLimit: null,
      gasUsed: null,
      gasPriceGwei: null,
      transactionFeeEth: null,
      direction: txDoc.direction || null,
      recordedAt: toIsoSafe(txDoc.createdAt),
    };
  } else {
    const hashCheck = isValidTransactionHash(rawHash, chain);
    if (!hashCheck.valid) {
      throw new AppError(hashCheck.error, 400);
    }
    const normalizedHash = hashCheck.normalized;

    // 1. Check user's Transaction collection
    if (userAnalysisIds.length > 0) {
      const txDoc = await Transaction.findOne({
        transactionHash: { $regex: `^${normalizedHash}$`, $options: 'i' },
        analysisId: { $in: userAnalysisIds },
      })
        .sort({ timestamp: -1 })
        .lean();

      if (txDoc) {
        const parent = analysisById.get(txDoc.analysisId.toString());
        txBlockchain = parent?.blockchain || chain;
        sourceLabel = 'Stored Transaction (WalletAnalysis)';
        sourceRecordId = txDoc._id.toString();
        txData = {
          transactionHash: txDoc.transactionHash.toLowerCase(),
          fromAddress: txDoc.fromAddress,
          toAddress: txDoc.toAddress,
          value: txDoc.value ?? null,
          assetSymbol: getNativeSymbol(txBlockchain),
          timestamp: toIsoSafe(txDoc.timestamp),
          blockNumber: txDoc.blockNumber ?? null,
          status: txDoc.status || 'unavailable',
          gasLimit: null,
          gasUsed: null,
          gasPriceGwei: null,
          transactionFeeEth: null,
          direction: txDoc.direction || null,
          recordedAt: toIsoSafe(txDoc.createdAt),
        };
      }
    }

    // 2. Check user's InvestigationCase attached transactions
    if (!txData) {
      const caseDoc = await InvestigationCase.findOne({
        userId,
        isDeleted: { $ne: true },
        'transactions.transactionHash': normalizedHash,
      }).lean();

      if (caseDoc) {
        const match = (caseDoc.transactions || []).find(
          (t) => String(t.transactionHash || '').toLowerCase() === normalizedHash
        );
        if (match) {
          txBlockchain = match.blockchain || chain;
          relatedCaseId = caseDoc.caseId;
          sourceLabel = `Investigation Case ${caseDoc.caseId}`;
          sourceRecordId = match._id.toString();
          txData = {
            transactionHash: normalizedHash,
            fromAddress: match.fromAddress || null,
            toAddress: match.toAddress || null,
            value: match.value ?? null,
            assetSymbol: match.assetSymbol || getNativeSymbol(txBlockchain),
            timestamp: toIsoSafe(match.timestamp),
            blockNumber: match.blockNumber ?? null,
            status: match.status || 'unavailable',
            gasLimit: null,
            gasUsed: null,
            gasPriceGwei: null,
            transactionFeeEth: null,
            direction: null,
            recordedAt: toIsoSafe(match.addedAt),
          };
        }
      }
    }

    // 3. Optional live lookup via configured provider to enrich missing fee/gas or fetch unstored tx
    if (!txData || txData.gasUsed === null || txData.fromAddress === null) {
      const liveRes = await fetchTransactionByHash(normalizedHash, txBlockchain);
      if (liveRes && liveRes.available && liveRes.transaction) {
        const lt = liveRes.transaction;
        if (!txData) {
          sourceLabel = `Live Blockchain Provider (${liveRes.provider})`;
          sourceRecordId = normalizedHash;
          txData = {
            transactionHash: normalizedHash,
            fromAddress: lt.fromAddress || null,
            toAddress: lt.toAddress || null,
            value: lt.value ?? null,
            assetSymbol: lt.assetSymbol || getNativeSymbol(txBlockchain),
            timestamp: toIsoSafe(lt.timestamp),
            blockNumber: lt.blockNumber ?? null,
            status: lt.status || 'unavailable',
            gasLimit: lt.gasLimit ?? null,
            gasUsed: lt.gasUsed ?? null,
            gasPriceGwei: lt.gasPriceGwei ?? null,
            transactionFeeEth: lt.transactionFeeEth ?? null,
            direction: null,
            recordedAt: new Date().toISOString(),
          };
        } else {
          // Enrich missing fields without modifying stored record
          txData.fromAddress = txData.fromAddress || lt.fromAddress || null;
          txData.toAddress = txData.toAddress || lt.toAddress || null;
          txData.value = txData.value ?? lt.value ?? null;
          txData.timestamp = txData.timestamp || toIsoSafe(lt.timestamp);
          txData.blockNumber = txData.blockNumber ?? lt.blockNumber ?? null;
          txData.status = txData.status === 'unavailable' ? lt.status || 'unavailable' : txData.status;
          txData.gasLimit = lt.gasLimit ?? txData.gasLimit;
          txData.gasUsed = lt.gasUsed ?? txData.gasUsed;
          txData.gasPriceGwei = lt.gasPriceGwei ?? txData.gasPriceGwei;
          txData.transactionFeeEth = lt.transactionFeeEth ?? txData.transactionFeeEth;
        }
      }
    }

    if (!txData) {
      throw new AppError(
        'Transaction hash was not found in your stored records and live provider lookup is unavailable.',
        404
      );
    }
  }

  const includedAt = new Date().toISOString();
  const nativeSymbol = txData.assetSymbol || getNativeSymbol(txBlockchain);

  // Associated wallet risk assessments (user-owned only)
  const senderAssessment = txData.fromAddress
    ? userAnalyses
        .filter(
          (a) =>
            a.walletAddress === txData.fromAddress.toLowerCase() &&
            a.blockchain === txBlockchain
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null
    : null;

  const receiverAssessment = txData.toAddress
    ? userAnalyses
        .filter(
          (a) =>
            a.walletAddress === txData.toAddress.toLowerCase() &&
            a.blockchain === txBlockchain
        )
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] || null
    : null;

  // Surrounding transactions in user's stored analyses involving sender or receiver
  let surroundingTransactions = [];
  if (userAnalysisIds.length > 0 && (txData.fromAddress || txData.toAddress)) {
    const orConds = [];
    if (txData.fromAddress) {
      orConds.push({ fromAddress: txData.fromAddress.toLowerCase() });
      orConds.push({ toAddress: txData.fromAddress.toLowerCase() });
    }
    if (txData.toAddress) {
      orConds.push({ fromAddress: txData.toAddress.toLowerCase() });
      orConds.push({ toAddress: txData.toAddress.toLowerCase() });
    }
    const nearby = await Transaction.find({
      analysisId: { $in: userAnalysisIds },
      transactionHash: { $ne: txData.transactionHash },
      $or: orConds,
    })
      .sort({ timestamp: -1 })
      .limit(12)
      .lean();

    const seen = new Set();
    for (const n of nearby) {
      const h = n.transactionHash.toLowerCase();
      if (seen.has(h)) continue;
      seen.add(h);
      surroundingTransactions.push({
        transactionHash: h,
        fromAddress: n.fromAddress,
        toAddress: n.toAddress,
        value: n.value ?? null,
        assetSymbol: nativeSymbol,
        timestamp: toIsoSafe(n.timestamp),
        status: n.status || 'unavailable',
        explorerUrl: getExplorerTxUrl(txBlockchain, h),
      });
    }
  }

  const evidenceItems = [
    {
      evidenceId: `TX-${txData.transactionHash.slice(2, 10).toUpperCase()}`,
      evidenceType: 'Transaction',
      relatedWallet: txData.fromAddress || txData.toAddress || null,
      transactionHash: txData.transactionHash,
      blockchain: txBlockchain,
      sourceRecordId: sourceRecordId || txData.transactionHash,
      originalSource: sourceLabel || 'Stored Record',
      verificationCategory:
        txData.status === 'unavailable' && txData.fromAddress === null
          ? 'unavailable_reference'
          : 'blockchain_record',
      recordedTimestamp: txData.timestamp || txData.recordedAt,
      includedAt,
      explorerUrl: getExplorerTxUrl(txBlockchain, txData.transactionHash),
      summary: `${txData.value !== null ? `${txData.value} ${nativeSymbol}` : 'Value unavailable'} (${txData.status})`,
    },
  ];

  if (senderAssessment) {
    evidenceItems.push({
      evidenceId: `WA-SND-${senderAssessment._id.toString().slice(-6).toUpperCase()}`,
      evidenceType: 'Wallet Analysis',
      relatedWallet: senderAssessment.walletAddress,
      transactionHash: txData.transactionHash,
      blockchain: txBlockchain,
      sourceRecordId: senderAssessment._id.toString(),
      originalSource: 'WalletAnalysis (Sender)',
      verificationCategory: 'analytical_output',
      recordedTimestamp: toIsoSafe(senderAssessment.createdAt),
      includedAt,
      explorerUrl: getExplorerAddressUrl(txBlockchain, senderAssessment.walletAddress),
      summary: `Sender risk score: ${senderAssessment.riskScore}/100 (${senderAssessment.riskCategory})`,
    });
  }

  if (receiverAssessment) {
    evidenceItems.push({
      evidenceId: `WA-RCV-${receiverAssessment._id.toString().slice(-6).toUpperCase()}`,
      evidenceType: 'Wallet Analysis',
      relatedWallet: receiverAssessment.walletAddress,
      transactionHash: txData.transactionHash,
      blockchain: txBlockchain,
      sourceRecordId: receiverAssessment._id.toString(),
      originalSource: 'WalletAnalysis (Receiver)',
      verificationCategory: 'analytical_output',
      recordedTimestamp: toIsoSafe(receiverAssessment.createdAt),
      includedAt,
      explorerUrl: getExplorerAddressUrl(txBlockchain, receiverAssessment.walletAddress),
      summary: `Receiver risk score: ${receiverAssessment.riskScore}/100 (${receiverAssessment.riskCategory})`,
    });
  }

  const observations = [];
  if (txData.status === 'failed') {
    observations.push('Transaction status is recorded as failed; funds may not have settled (gas fees may still apply).');
  } else if (txData.status === 'confirmed') {
    observations.push('Transaction is recorded as confirmed on-chain within the referenced block.');
  }
  if (senderAssessment || receiverAssessment) {
    observations.push(
      'Associated wallet risk scores reflect separate wallet-level behavioral analyses. A high wallet risk score does NOT by itself indicate that this specific transaction is fraudulent.'
    );
  } else {
    observations.push(
      'Neither sender nor receiver currently has a stored WalletAnalysis record owned by your account.'
    );
  }
  if (txData.gasUsed === null && txData.transactionFeeEth === null) {
    observations.push(
      'Gas usage and transaction fee details were not available in the stored snapshot or live provider response.'
    );
  }

  const sectionAvailability = {
    executive_summary: true,
    investigation_overview: false,
    wallet_profile: Boolean(senderAssessment || receiverAssessment),
    risk_assessment: true,
    transaction_statistics: false,
    incoming_outgoing_analysis: false,
    counterparty_analysis: surroundingTransactions.length > 0,
    fund_flow_visualization: false,
    network_relationship_graph: false,
    suspicious_activity_indicators: false,
    evidence_references: true,
    investigator_notes: false,
    methodology: true,
    data_sources: true,
    limitations: true,
  };

  const selectedSections = normalizeSelectedSections(
    'transaction_analysis',
    requestedSections,
    sectionAvailability
  );

  return {
    reportType: 'transaction_analysis',
    reportTypeLabel: REPORT_TYPE_LABELS.transaction_analysis,
    title: `Transaction Analysis — ${txData.transactionHash.slice(0, 10)}...${txData.transactionHash.slice(-6)}`,
    sourceId: txData.transactionHash,
    sourceType: 'Transaction',
    sourceRefId: null,
    transactionHash: txData.transactionHash,
    walletAddress: txData.fromAddress || txData.toAddress || null,
    blockchain: txBlockchain,
    nativeSymbol,
    caseId: relatedCaseId,
    dateRange: { startDate: null, endDate: null },
    sectionAvailability,
    selectedSections,
    generatedAt: includedAt,
    executiveSummary: {
      headline: `Single-transaction factual review for ${txData.transactionHash.slice(0, 14)}... on ${txBlockchain.toUpperCase()}.`,
      highlights: [
        `Recorded value: ${txData.value !== null ? `${txData.value} ${nativeSymbol}` : 'Unavailable'} | Status: ${txData.status}.`,
        `Sender: ${txData.fromAddress || 'Unavailable'} → Receiver: ${txData.toAddress || 'Unavailable'}.`,
        `Block: ${txData.blockNumber ?? 'Unavailable'} | Timestamp: ${formatReadableDate(txData.timestamp)}.`,
        `Associated wallet assessments found: ${(senderAssessment ? 1 : 0) + (receiverAssessment ? 1 : 0)} of 2.`,
      ],
    },
    transactionDetails: {
      ...txData,
      blockchain: txBlockchain,
      nativeSymbol,
      explorerUrl: getExplorerTxUrl(txBlockchain, txData.transactionHash),
      senderExplorerUrl: getExplorerAddressUrl(txBlockchain, txData.fromAddress),
      receiverExplorerUrl: getExplorerAddressUrl(txBlockchain, txData.toAddress),
      sourceLabel,
      sourceRecordId,
    },
    associatedWallets: {
      sender: senderAssessment
        ? {
            analysisId: senderAssessment._id.toString(),
            address: senderAssessment.walletAddress,
            riskScore: senderAssessment.riskScore,
            riskCategory: senderAssessment.riskCategory,
            riskLevel: senderAssessment.riskLevel,
            modelVersion: senderAssessment.modelVersion,
            analyzedAt: toIsoSafe(senderAssessment.createdAt),
            explorerUrl: getExplorerAddressUrl(txBlockchain, senderAssessment.walletAddress),
          }
        : null,
      receiver: receiverAssessment
        ? {
            analysisId: receiverAssessment._id.toString(),
            address: receiverAssessment.walletAddress,
            riskScore: receiverAssessment.riskScore,
            riskCategory: receiverAssessment.riskCategory,
            riskLevel: receiverAssessment.riskLevel,
            modelVersion: receiverAssessment.modelVersion,
            analyzedAt: toIsoSafe(receiverAssessment.createdAt),
            explorerUrl: getExplorerAddressUrl(txBlockchain, receiverAssessment.walletAddress),
          }
        : null,
    },
    surroundingTransactions,
    observations,
    evidenceItems,
    evidenceSummary: computeEvidenceSummary(evidenceItems),
    methodology: [
      `Transaction record retrieved from ${sourceLabel} without altering stored source data.`,
      'Associated sender and receiver risk scores are matched strictly against WalletAnalysis records owned by the authenticated user on the same network.',
      'Surrounding activity shows related transaction hashes stored within the authenticated user’s workspace analyses.',
    ],
    dataSources: [
      {
        name: sourceLabel || 'Transaction Record',
        recordId: sourceRecordId || txData.transactionHash,
        sourceType: 'blockchain_record',
        recordedAt: txData.timestamp || txData.recordedAt,
        details: `${txBlockchain.toUpperCase()} transaction ${txData.transactionHash.slice(0, 14)}...`,
      },
      ...(senderAssessment
        ? [
            {
              name: 'Sender WalletAnalysis',
              recordId: senderAssessment._id.toString(),
              sourceType: 'analytical_output',
              recordedAt: toIsoSafe(senderAssessment.createdAt),
              details: `${senderAssessment.walletAddress} (${senderAssessment.riskScore}/100)`,
            },
          ]
        : []),
      ...(receiverAssessment
        ? [
            {
              name: 'Receiver WalletAnalysis',
              recordId: receiverAssessment._id.toString(),
              sourceType: 'analytical_output',
              recordedAt: toIsoSafe(receiverAssessment.createdAt),
              details: `${receiverAssessment.walletAddress} (${receiverAssessment.riskScore}/100)`,
            },
          ]
        : []),
    ],
    limitations: [
      'A single transaction record cannot establish intent, ownership, or illegality.',
      'Never infer that a transaction is fraudulent solely because either the sender or receiver holds a high wallet-level risk score.',
      'Token transfers, internal contract calls, or off-chain agreements not present in the source snapshot are excluded.',
      'This document is an academic blockchain investigation prototype report and is not legally certified or court-admissible.',
    ],
    metadataSnapshot: {
      value: txData.value,
      assetSymbol: nativeSymbol,
      status: txData.status,
      senderRiskScore: senderAssessment?.riskScore ?? null,
      receiverRiskScore: receiverAssessment?.riskScore ?? null,
    },
  };
}

/**
 * Build Fund Flow Investigation Report payload from real FundFlowTrace document.
 */
async function buildFundFlowPayload({ sourceId, userId, requestedSections }) {
  if (!isValidObjectId(sourceId)) {
    throw new AppError('Invalid fund flow trace ID format.', 400);
  }

  const trace = await FundFlowTrace.findById(sourceId).lean();
  if (!trace) {
    throw new AppError('Fund flow trace record not found.', 404);
  }
  if (trace.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this fund flow trace.', 403);
  }

  const includedAt = new Date().toISOString();
  const nativeSymbol = getNativeSymbol(trace.blockchain);
  const rawNodes = Array.isArray(trace.nodes) ? trace.nodes : [];
  const rawEdges = Array.isArray(trace.edges) ? trace.edges : [];
  const rawPaths = Array.isArray(trace.paths) ? trace.paths : [];

  // Normalize edges and deduplicate by tx hash + from + to to prevent double counting
  const uniqueEdgeMap = new Map();
  for (const e of rawEdges) {
    const from = String(e.from || e.source || e.fromAddress || '').toLowerCase();
    const to = String(e.to || e.target || e.toAddress || '').toLowerCase();
    const txHash = String(e.txHash || e.transactionHash || e.hash || '').toLowerCase();
    if (!from || !to) continue;
    const key = txHash ? `${txHash}:${from}:${to}` : `${from}:${to}:${e.value ?? e.amount ?? ''}`;
    if (uniqueEdgeMap.has(key)) continue;
    uniqueEdgeMap.set(key, {
      from,
      to,
      txHash: txHash || null,
      value: e.value ?? e.amount ?? e.valueEth ?? null,
      assetSymbol: e.assetSymbol || e.tokenSymbol || nativeSymbol,
      timestamp: toIsoSafe(e.timestamp),
      hop: e.hop ?? e.depth ?? null,
      explorerUrl: txHash ? getExplorerTxUrl(trace.blockchain, txHash) : null,
    });
  }
  const uniqueEdges = Array.from(uniqueEdgeMap.values());

  // Normalize paths cleanly
  const paths = rawPaths.map((p, idx) => {
    const addresses = Array.isArray(p.wallets)
      ? p.wallets
      : Array.isArray(p.nodes)
        ? p.nodes
        : Array.isArray(p.path)
          ? p.path
          : [];
    const hops = Array.isArray(p.transactions)
      ? p.transactions
      : Array.isArray(p.edges)
        ? p.edges
        : Array.isArray(p.hops)
          ? p.hops
          : [];
    const txHashes = Array.isArray(p.transactionHashes)
      ? p.transactionHashes
      : hops.map((h) => h.txHash || h.transactionHash || h.hash).filter(Boolean);

    return {
      pathIndex: idx + 1,
      addresses: addresses.map((a) => (typeof a === 'string' ? a : a.address || a.id || '')).filter(Boolean),
      depth: p.hopCount ?? p.depth ?? p.hopsCount ?? Math.max(0, addresses.length - 1),
      sourceAddress: addresses[0]
        ? typeof addresses[0] === 'string'
          ? addresses[0]
          : addresses[0].address || addresses[0].id
        : trace.sourceWallet,
      destinationAddress: addresses.length > 0
        ? typeof addresses[addresses.length - 1] === 'string'
          ? addresses[addresses.length - 1]
          : addresses[addresses.length - 1].address || addresses[addresses.length - 1].id
        : trace.destinationWallet || null,
      transactionHashes: txHashes,
      transfers: hops.map((h) => ({
        from: h.from || h.source || h.fromAddress || null,
        to: h.to || h.target || h.toAddress || null,
        txHash: h.txHash || h.transactionHash || h.hash || null,
        value: h.value ?? h.amount ?? h.valueEth ?? null,
        assetSymbol: h.assetSymbol || h.tokenSymbol || nativeSymbol,
        timestamp: toIsoSafe(h.timestamp),
        explorerUrl: getExplorerTxUrl(trace.blockchain, h.txHash || h.transactionHash || h.hash),
      })),
      totalPathAmount: p.totalValue ?? p.amount ?? null,
      assetSymbol: p.assetSymbol || nativeSymbol,
      note: 'Individual hop values are listed separately to avoid double-counting across overlapping paths.',
    };
  });

  // Compute unique intermediate wallets & repeated counterparties
  const intermediateSet = new Set();
  const nodeAppearanceCount = new Map();
  for (const p of paths) {
    p.addresses.forEach((addr, idx) => {
      const lower = addr.toLowerCase();
      nodeAppearanceCount.set(lower, (nodeAppearanceCount.get(lower) || 0) + 1);
      if (idx > 0 && idx < p.addresses.length - 1) {
        intermediateSet.add(lower);
      }
    });
  }
  const repeatedCounterparties = Array.from(nodeAppearanceCount.entries())
    .filter(([addr, count]) => count > 1 && addr !== trace.sourceWallet.toLowerCase())
    .map(([address, pathAppearances]) => ({ address, pathAppearances }))
    .sort((a, b) => b.pathAppearances - a.pathAppearances)
    .slice(0, 10);

  const uniqueEdgeTotalVolume = uniqueEdges.reduce(
    (sum, e) => (typeof e.value === 'number' && Number.isFinite(e.value) ? sum + e.value : sum),
    0
  );

  const unusualFindings = Array.isArray(trace.unusualMovements?.findings)
    ? trace.unusualMovements.findings.map((f) => ({
        title: sanitizeText(f.title || f.pattern || 'Unusual Movement Pattern', 160),
        severity: f.severity || 'medium',
        description: sanitizeText(f.description || f.explanation || '', 600),
        evidence: sanitizeText(f.evidence || '', 500),
      }))
    : [];

  const nodes = rawNodes.slice(0, 24).map((n) => ({
    id: String(n.id || n.address || '').toLowerCase(),
    label: String(n.label || n.address || n.id || ''),
    role:
      String(n.id || n.address || '').toLowerCase() === trace.sourceWallet.toLowerCase()
        ? 'source'
        : trace.destinationWallet &&
            String(n.id || n.address || '').toLowerCase() === trace.destinationWallet.toLowerCase()
          ? 'destination'
          : 'intermediate',
    riskScore: n.riskScore ?? null,
    riskCategory: n.riskCategory || null,
    hop: n.hop ?? n.depth ?? null,
  })).filter((n) => n.id);

  // Build evidence items
  const evidenceItems = [
    {
      evidenceId: `FF-${trace._id.toString().slice(-8).toUpperCase()}`,
      evidenceType: 'Fund Flow Analysis',
      relatedWallet: trace.sourceWallet,
      transactionHash: null,
      blockchain: trace.blockchain,
      sourceRecordId: trace._id.toString(),
      originalSource: 'FundFlowTrace',
      verificationCategory: 'analytical_output',
      recordedTimestamp: toIsoSafe(trace.generatedAt),
      includedAt,
      explorerUrl: getExplorerAddressUrl(trace.blockchain, trace.sourceWallet),
      summary: `${paths.length} discovered path(s), max depth ${trace.filters?.maxHops ?? 'N/A'}`,
    },
  ];

  for (const edge of uniqueEdges.slice(0, 40)) {
    if (!edge.txHash) continue;
    evidenceItems.push({
      evidenceId: `TX-${edge.txHash.slice(2, 10).toUpperCase()}`,
      evidenceType: 'Transaction',
      relatedWallet: edge.from,
      transactionHash: edge.txHash,
      blockchain: trace.blockchain,
      sourceRecordId: trace._id.toString(),
      originalSource: 'FundFlowTrace edge',
      verificationCategory: 'blockchain_record',
      recordedTimestamp: edge.timestamp,
      includedAt,
      explorerUrl: edge.explorerUrl,
      summary: `${edge.value !== null ? `${edge.value} ${edge.assetSymbol}` : 'Value unavailable'} (${edge.from.slice(0, 8)}... → ${edge.to.slice(0, 8)}...)`,
    });
  }

  const sectionAvailability = {
    executive_summary: true,
    investigation_overview: false,
    wallet_profile: false,
    risk_assessment: false,
    transaction_statistics: false,
    incoming_outgoing_analysis: false,
    counterparty_analysis: repeatedCounterparties.length > 0,
    fund_flow_visualization: nodes.length > 0 || paths.length > 0,
    network_relationship_graph: nodes.length > 1 && uniqueEdges.length > 0,
    suspicious_activity_indicators: true,
    evidence_references: evidenceItems.length > 0,
    investigator_notes: false,
    methodology: true,
    data_sources: true,
    limitations: true,
  };

  const selectedSections = normalizeSelectedSections(
    'fund_flow',
    requestedSections,
    sectionAvailability
  );

  return {
    reportType: 'fund_flow',
    reportTypeLabel: REPORT_TYPE_LABELS.fund_flow,
    title: `Fund Flow Investigation — ${trace.sourceWallet.slice(0, 8)}...${trace.sourceWallet.slice(-4)}`,
    sourceId: trace._id.toString(),
    sourceType: 'FundFlowTrace',
    sourceRefId: trace._id,
    walletAddress: trace.sourceWallet,
    blockchain: trace.blockchain,
    nativeSymbol,
    dateRange: {
      startDate: trace.filters?.startDate || null,
      endDate: trace.filters?.endDate || null,
    },
    sectionAvailability,
    selectedSections,
    generatedAt: includedAt,
    executiveSummary: {
      headline: `Multi-hop fund-flow trace originating from ${trace.sourceWallet} (${trace.blockchain.toUpperCase()}) returned ${paths.length} discovered path(s) across ${nodes.length} unique node(s).`,
      highlights: [
        `Search depth (max hops): ${trace.filters?.maxHops ?? 'Unavailable'} | Direction: ${trace.filters?.traceDirection || 'both'}.`,
        `Target destination: ${trace.destinationWallet || 'Open-ended trace (no destination constraint)'}.`,
        `Unique transfer edges (deduplicated): ${uniqueEdges.length} (aggregate unique edge volume: ${roundNum(uniqueEdgeTotalVolume, 6)} ${nativeSymbol}).`,
        `Intermediate wallets appearing across paths: ${intermediateSet.size}.`,
        `Unusual movement indicators detected: ${unusualFindings.length}.`,
      ],
    },
    flowOverview: {
      traceId: trace._id.toString(),
      sourceWallet: trace.sourceWallet,
      destinationWallet: trace.destinationWallet || null,
      blockchain: trace.blockchain,
      nativeSymbol,
      searchDepth: trace.filters?.maxHops ?? null,
      traceDirection: trace.filters?.traceDirection || 'both',
      minimumValue: trace.filters?.minimumValue ?? 0,
      analysisTimestamp: toIsoSafe(trace.generatedAt),
      discoveredPathsCount: paths.length,
      uniqueNodesCount: nodes.length,
      uniqueEdgesCount: uniqueEdges.length,
      uniqueEdgesTotalVolume: roundNum(uniqueEdgeTotalVolume, 6),
      partialHistory: Boolean(trace.dataCoverage?.partialHistory),
    },
    paths,
    flowGraph: {
      nodes,
      edges: uniqueEdges.slice(0, 40),
      highlightedPath: paths[0]?.addresses || [],
    },
    observations: {
      intermediateWalletCount: intermediateSet.size,
      repeatedCounterparties,
      multiplePathsDetected: paths.length > 1,
      unusualFindings,
      insufficientDataNotices: Array.isArray(trace.unusualMovements?.insufficientDataNotices)
        ? trace.unusualMovements.insufficientDataNotices
        : [],
    },
    evidenceItems,
    evidenceSummary: computeEvidenceSummary(evidenceItems),
    methodology: [
      `Multi-hop breadth-first traversal executed from ${trace.sourceWallet} up to ${trace.filters?.maxHops ?? 'configured'} hop(s) using persisted FundFlowTrace data.`,
      'Edge totals are computed over deduplicated transaction edges only; individual path amounts are never summed across overlapping paths to prevent double-counting.',
      'Repeated counterparties identify addresses appearing in multiple distinct discovered paths.',
    ],
    dataSources: [
      {
        name: 'FundFlowTrace Record',
        recordId: trace._id.toString(),
        sourceType: 'graph_trace',
        recordedAt: toIsoSafe(trace.generatedAt),
        details: `${nodes.length} nodes, ${uniqueEdges.length} unique edges, ${paths.length} paths`,
      },
    ],
    limitations: [
      'A graph path does NOT prove that the exact same funds moved through every intermediate wallet or that wallets share common ownership.',
      'Do not double-count transfer amounts across different paths that share common edges or intermediate wallets.',
      trace.dataCoverage?.partialHistory
        ? 'Partial transaction history was reported during trace execution; additional off-window or unindexed transfers may exist.'
        : 'Trace reflects transactions captured within configured provider limits and filter thresholds.',
      'This document is an academic blockchain investigation prototype report and is not legally certified or court-admissible.',
    ],
    metadataSnapshot: {
      pathCount: paths.length,
      nodeCount: nodes.length,
      edgeCount: uniqueEdges.length,
      maxHops: trace.filters?.maxHops ?? null,
    },
  };
}

/**
 * Build Complete Investigation Report payload from existing InvestigationCase.
 */
async function buildCompleteInvestigationPayload({ sourceId, userId, requestedSections }) {
  const caseDoc = await findOwnedCase(sourceId, userId);
  const enriched = await enrichCaseDocument(caseDoc, userId);
  const activity = await getCaseActivity(sourceId, userId, { limit: 150 });
  const includedAt = new Date().toISOString();

  // Fetch full wallet analyses & indicators for linked wallets (owned by user only)
  const linkedAnalysisIds = (enriched.wallets || [])
    .map((w) => w.linkedAnalysisId)
    .filter((id) => id && isValidObjectId(String(id)));
  const walletAnalyses =
    linkedAnalysisIds.length > 0
      ? await WalletAnalysis.find({ _id: { $in: linkedAnalysisIds }, userId }).lean()
      : [];
  const analysisMap = new Map(walletAnalyses.map((a) => [a._id.toString(), a]));

  // Fetch linked fund flow traces (owned by user only)
  const traceIds = (enriched.fundFlowReferences || [])
    .map((ff) => ff.traceId)
    .filter((id) => id && isValidObjectId(String(id)));
  const fundFlowDocs =
    traceIds.length > 0
      ? await FundFlowTrace.find({ _id: { $in: traceIds }, userId }).lean()
      : [];

  // Fetch linked relationship analyses (owned by user only)
  const relIds = (enriched.relationshipAnalysisReferences || [])
    .map((r) => r.relationshipAnalysisId)
    .filter((id) => id && isValidObjectId(String(id)));
  const relDocs =
    relIds.length > 0
      ? await WalletRelationshipAnalysis.find({ _id: { $in: relIds }, userId }).lean()
      : [];

  const wallets = (enriched.wallets || []).map((w) => {
    const wa = w.linkedAnalysisId ? analysisMap.get(String(w.linkedAnalysisId)) : null;
    return {
      walletAddress: w.walletAddress,
      blockchain: w.blockchain,
      investigationLabel: w.investigationLabel,
      description: sanitizeText(w.description || '', 600),
      addedAt: toIsoSafe(w.addedAt),
      linkedAnalysisId: w.linkedAnalysisId ? String(w.linkedAnalysisId) : null,
      riskScore: wa?.riskScore ?? w.existingRiskScore ?? null,
      riskCategory: wa?.riskCategory ?? w.existingRiskCategory ?? null,
      totalTransactions: wa?.totalTransactions ?? w.totalTransactions ?? null,
      incomingTransactions: wa?.incomingTransactions ?? null,
      outgoingTransactions: wa?.outgoingTransactions ?? null,
      incomingValue: wa?.incomingValue ?? null,
      outgoingValue: wa?.outgoingValue ?? null,
      nativeSymbol: getNativeSymbol(w.blockchain),
      indicators: (wa?.suspiciousIndicators || []).map((ind) => ({
        title: sanitizeText(ind.title || 'Indicator', 160),
        severity: ind.severity || 'low',
        evidence: sanitizeText(ind.evidence || 'Not provided', 400),
        description: sanitizeText(ind.description || '', 500),
      })),
      explorerUrl: getExplorerAddressUrl(w.blockchain, w.walletAddress),
    };
  });

  // Risk distribution across attached wallets
  const riskDistribution = { Low: 0, Medium: 0, High: 0, Critical: 0, Unanalyzed: 0 };
  for (const w of wallets) {
    if (w.riskCategory && riskDistribution[w.riskCategory] !== undefined) {
      riskDistribution[w.riskCategory] += 1;
    } else {
      riskDistribution.Unanalyzed += 1;
    }
  }

  // Risk Indicator Summary across all analyzed wallets
  const riskIndicatorSummary = [];
  for (const w of wallets) {
    for (const ind of w.indicators || []) {
      riskIndicatorSummary.push({
        indicatorName: ind.title,
        walletAddress: w.walletAddress,
        blockchain: w.blockchain,
        severity: ind.severity,
        evidenceReference: w.linkedAnalysisId || w.walletAddress,
        explanation: ind.description || ind.evidence,
      });
    }
  }

  // Transaction Evidence Table
  const transactions = (enriched.transactions || []).map((tx, idx) => ({
    evidenceId: `TX-EV-${String(idx + 1).padStart(3, '0')}`,
    transactionHash: tx.transactionHash,
    blockchain: tx.blockchain,
    fromAddress: tx.fromAddress || null,
    toAddress: tx.toAddress || null,
    value: tx.value ?? null,
    assetSymbol: tx.assetSymbol || getNativeSymbol(tx.blockchain),
    timestamp: toIsoSafe(tx.timestamp),
    status: tx.status || 'unavailable',
    blockNumber: tx.blockNumber ?? null,
    detailsAvailable: Boolean(tx.detailsAvailable),
    relatedWallet: (tx.linkedWalletAddresses && tx.linkedWalletAddresses[0]) || tx.fromAddress || null,
    sourceReference: tx.providerSource || 'Case attached reference',
    description: sanitizeText(tx.description || '', 400),
    explorerUrl: getExplorerTxUrl(tx.blockchain, tx.transactionHash),
  }));

  // Fund Flow summary + graph from linked traces
  const fundFlows = fundFlowDocs.map((t) => ({
    traceId: t._id.toString(),
    sourceWallet: t.sourceWallet,
    destinationWallet: t.destinationWallet || null,
    blockchain: t.blockchain,
    maxHops: t.filters?.maxHops ?? null,
    nodeCount: Array.isArray(t.nodes) ? t.nodes.length : 0,
    edgeCount: Array.isArray(t.edges) ? t.edges.length : 0,
    pathCount: Array.isArray(t.paths) ? t.paths.length : 0,
    generatedAt: toIsoSafe(t.generatedAt),
    samplePaths: (t.paths || []).slice(0, 5).map((p, idx) => {
      const addrs = Array.isArray(p.wallets)
        ? p.wallets
        : Array.isArray(p.nodes)
          ? p.nodes
          : Array.isArray(p.path)
            ? p.path
            : [];
      return {
        pathIndex: idx + 1,
        addresses: addrs.map((a) => (typeof a === 'string' ? a : a.address || a.id || '')).filter(Boolean),
        depth: p.hopCount ?? p.depth ?? Math.max(0, addrs.length - 1),
      };
    }),
  }));

  let primaryFlowGraph = null;
  if (fundFlowDocs.length > 0) {
    const first = fundFlowDocs[0];
    const nodes = (first.nodes || []).slice(0, 20).map((n) => ({
      id: String(n.id || n.address || '').toLowerCase(),
      label: String(n.label || n.address || n.id || ''),
      role:
        String(n.id || n.address || '').toLowerCase() === first.sourceWallet.toLowerCase()
          ? 'source'
          : first.destinationWallet &&
              String(n.id || n.address || '').toLowerCase() === first.destinationWallet.toLowerCase()
            ? 'destination'
            : 'intermediate',
      riskScore: n.riskScore ?? null,
    })).filter((n) => n.id);
    const edges = (first.edges || []).slice(0, 30).map((e) => ({
      from: String(e.from || e.source || e.fromAddress || '').toLowerCase(),
      to: String(e.to || e.target || e.toAddress || '').toLowerCase(),
      txHash: e.txHash || e.transactionHash || null,
      value: e.value ?? e.amount ?? null,
    })).filter((e) => e.from && e.to);
    if (nodes.length > 0) {
      primaryFlowGraph = { traceId: first._id.toString(), nodes, edges };
    }
  }

  // Network relationship summary & graph
  const relationshipSummary = relDocs.map((r) => ({
    relationshipAnalysisId: r._id.toString(),
    rootWalletAddress: r.rootWalletAddress,
    blockchain: r.blockchain,
    analysisDepth: r.analysisDepth,
    connectedWallets: r.overviewMetrics?.connectedWallets ?? (r.connectedWallets?.length || 0),
    sharedCounterparties: r.overviewMetrics?.sharedCounterparties ?? (r.sharedCounterparties?.length || 0),
    repeatedRelationships: r.overviewMetrics?.repeatedRelationships ?? (r.repeatedRelationships?.length || 0),
    detectedPatterns: r.overviewMetrics?.detectedRelationshipPatterns ?? (r.detectedPatterns?.length || 0),
    generatedAt: toIsoSafe(r.generatedAt),
  }));

  let networkGraph = null;
  if (relDocs.length > 0) {
    const r = relDocs[0];
    const nodes = [
      { id: r.rootWalletAddress, label: r.rootWalletAddress, type: 'root', riskScore: null },
      ...(r.connectedWallets || []).slice(0, 16).map((w) => ({
        id: String(w.walletAddress || w.address || '').toLowerCase(),
        label: String(w.walletAddress || w.address || ''),
        type: 'connected',
        riskScore: w.riskScore ?? null,
      })),
    ].filter((n) => n.id);
    const edges = (r.relationshipEdges || []).slice(0, 28).map((e) => ({
      from: String(e.source || e.from || e.fromAddress || '').toLowerCase(),
      to: String(e.target || e.to || e.toAddress || '').toLowerCase(),
      txCount: e.txCount ?? e.interactionCount ?? null,
    })).filter((e) => e.from && e.to);
    if (nodes.length > 1) {
      networkGraph = { source: `Relationship Analysis ${r._id.toString()}`, nodes, edges };
    }
  }

  // Notes clearly separated into investigator vs system
  const notes = (enriched.notes || []).map((n) => ({
    noteId: n.noteId,
    category: n.category,
    authorType: n.authorType === 'system' ? 'system' : 'investigator',
    authorLabel: n.authorType === 'system' ? 'Automated System Finding' : 'Investigator Note',
    createdByName: n.createdByName || 'Investigator',
    content: sanitizeText(n.content || '', 3000),
    createdAt: toIsoSafe(n.createdAt),
    updatedAt: toIsoSafe(n.updatedAt),
  }));

  // Evidence items combining wallet analyses, transactions, fund flows, relationships, and notes
  const evidenceItems = [];
  for (const w of wallets) {
    if (w.linkedAnalysisId) {
      evidenceItems.push({
        evidenceId: `WA-${w.linkedAnalysisId.slice(-6).toUpperCase()}`,
        evidenceType: 'Wallet Analysis',
        relatedWallet: w.walletAddress,
        transactionHash: null,
        blockchain: w.blockchain,
        sourceRecordId: w.linkedAnalysisId,
        originalSource: 'WalletAnalysis (linked to case)',
        verificationCategory: 'analytical_output',
        recordedTimestamp: w.addedAt,
        includedAt,
        explorerUrl: w.explorerUrl,
        summary: `Risk score ${w.riskScore ?? 'N/A'}/100 (${w.riskCategory || 'Unanalyzed'})`,
      });
    }
  }
  for (const tx of transactions) {
    evidenceItems.push({
      evidenceId: tx.evidenceId,
      evidenceType: 'Transaction',
      relatedWallet: tx.relatedWallet,
      transactionHash: tx.transactionHash,
      blockchain: tx.blockchain,
      sourceRecordId: tx.transactionHash,
      originalSource: tx.sourceReference,
      verificationCategory: tx.detailsAvailable ? 'blockchain_record' : 'unavailable_reference',
      recordedTimestamp: tx.timestamp,
      includedAt,
      explorerUrl: tx.explorerUrl,
      summary: tx.detailsAvailable
        ? `${tx.value ?? 'N/A'} ${tx.assetSymbol} (${tx.status})`
        : 'Transaction details unavailable — reference only',
    });
  }
  for (const ff of fundFlows) {
    evidenceItems.push({
      evidenceId: `FF-${ff.traceId.slice(-6).toUpperCase()}`,
      evidenceType: 'Fund Flow Analysis',
      relatedWallet: ff.sourceWallet,
      transactionHash: null,
      blockchain: ff.blockchain,
      sourceRecordId: ff.traceId,
      originalSource: 'FundFlowTrace (linked to case)',
      verificationCategory: 'analytical_output',
      recordedTimestamp: ff.generatedAt,
      includedAt,
      explorerUrl: null,
      summary: `${ff.pathCount} path(s), ${ff.nodeCount} node(s)`,
    });
  }
  for (const n of notes.filter((x) => x.authorType === 'investigator').slice(0, 15)) {
    evidenceItems.push({
      evidenceId: n.noteId,
      evidenceType: 'Investigation Note',
      relatedWallet: null,
      transactionHash: null,
      blockchain: (enriched.blockchainNetworks || ['ethereum'])[0],
      sourceRecordId: n.noteId,
      originalSource: `Investigator Note (${n.createdByName})`,
      verificationCategory: 'investigator_note',
      recordedTimestamp: n.createdAt,
      includedAt,
      explorerUrl: null,
      summary: `${n.category}`,
    });
  }

  const sectionAvailability = {
    executive_summary: true,
    investigation_overview: true,
    wallet_profile: wallets.length > 0,
    risk_assessment: true,
    transaction_statistics: wallets.some((w) => w.totalTransactions !== null),
    incoming_outgoing_analysis: false,
    counterparty_analysis: relationshipSummary.length > 0,
    fund_flow_visualization: fundFlows.length > 0,
    network_relationship_graph: Boolean(networkGraph && networkGraph.nodes.length > 1),
    suspicious_activity_indicators: true,
    evidence_references: evidenceItems.length > 0,
    investigator_notes: notes.length > 0,
    methodology: true,
    data_sources: true,
    limitations: true,
  };

  const selectedSections = normalizeSelectedSections(
    'complete_investigation',
    requestedSections,
    sectionAvailability
  );

  return {
    reportType: 'complete_investigation',
    reportTypeLabel: REPORT_TYPE_LABELS.complete_investigation,
    title: `Complete Investigation Report — ${enriched.caseId}`,
    sourceId: enriched.caseId,
    sourceType: 'InvestigationCase',
    sourceRefId: caseDoc._id,
    caseId: enriched.caseId,
    walletAddress: wallets[0]?.walletAddress || null,
    blockchain: (enriched.blockchainNetworks || ['ethereum'])[0],
    dateRange: { startDate: null, endDate: null },
    sectionAvailability,
    selectedSections,
    generatedAt: includedAt,
    caseOverview: {
      caseId: enriched.caseId,
      title: sanitizeText(enriched.title, 200),
      description: sanitizeText(enriched.description, 4000),
      investigationObjective: sanitizeText(enriched.investigationObjective, 2000),
      status: enriched.status,
      priority: enriched.priority,
      blockchainNetworks: enriched.blockchainNetworks || [],
      createdByName: enriched.createdByName || 'Investigator',
      createdAt: toIsoSafe(enriched.createdAt),
      updatedAt: toIsoSafe(enriched.updatedAt),
      counts: enriched.counts || {},
    },
    executiveSummary: {
      headline: `Consolidated investigation dossier for case ${enriched.caseId}: "${sanitizeText(enriched.title, 120)}" (Status: ${enriched.status}, Priority: ${enriched.priority}).`,
      highlights: [
        `Wallets examined: ${wallets.length} (Low: ${riskDistribution.Low}, Medium: ${riskDistribution.Medium}, High: ${riskDistribution.High}, Critical: ${riskDistribution.Critical}, Unanalyzed: ${riskDistribution.Unanalyzed}).`,
        `Transaction references attached: ${transactions.length}.`,
        `Fund-flow traces linked: ${fundFlows.length} | Relationship analyses linked: ${relationshipSummary.length}.`,
        `Risk indicators surfaced across analyzed wallets: ${riskIndicatorSummary.length}.`,
        `Active notes recorded: ${notes.length} (${notes.filter((n) => n.authorType === 'investigator').length} investigator note(s), ${notes.filter((n) => n.authorType === 'system').length} automated finding note(s)).`,
      ],
    },
    wallets,
    riskDistribution,
    transactions,
    fundFlows,
    primaryFlowGraph,
    relationshipSummary,
    networkGraph,
    riskIndicatorSummary,
    notes,
    activityLog: (activity || []).slice(-30).map((ev) => ({
      timestamp: toIsoSafe(ev.timestamp),
      eventType: ev.eventType,
      user: ev.user,
      description: sanitizeText(ev.description || '', 400),
    })),
    evidenceItems,
    evidenceSummary: computeEvidenceSummary(evidenceItems),
    methodology: [
      `Case data was aggregated from InvestigationCase ${enriched.caseId} and its user-owned linked analyses without altering original records.`,
      'Automated system outputs (risk scores, behavioral indicators, fund-flow traces, relationship graphs) are explicitly tagged separately from user-entered Investigator Notes.',
      'Unavailable or deleted source records are flagged explicitly as Unavailable / Not Analyzed rather than substituted with zero values.',
    ],
    dataSources: [
      {
        name: `InvestigationCase (${enriched.caseId})`,
        recordId: caseDoc._id.toString(),
        sourceType: 'case_record',
        recordedAt: toIsoSafe(enriched.updatedAt),
        details: `${wallets.length} wallets, ${transactions.length} tx refs, ${notes.length} notes`,
      },
      ...walletAnalyses.map((wa) => ({
        name: `WalletAnalysis (${wa.walletAddress.slice(0, 8)}...)`,
        recordId: wa._id.toString(),
        sourceType: wa.analysisSource,
        recordedAt: toIsoSafe(wa.createdAt),
        details: `Score ${wa.riskScore}/100 (${wa.riskCategory})`,
      })),
      ...fundFlowDocs.map((ff) => ({
        name: `FundFlowTrace (${ff.sourceWallet.slice(0, 8)}...)`,
        recordId: ff._id.toString(),
        sourceType: 'graph_trace',
        recordedAt: toIsoSafe(ff.generatedAt),
        details: `${ff.paths?.length || 0} path(s), ${ff.nodes?.length || 0} node(s)`,
      })),
    ],
    limitations: [
      'This report presents factual records, automated statistical indicators, and clearly labeled investigator notes without making unsupported allegations.',
      'Graph paths and shared counterparties do not independently establish common wallet ownership or illicit intent.',
      'User-entered investigator notes reflect qualitative observations and must be distinguished from automated system detections.',
      'This document is an academic blockchain investigation prototype report and is not legally certified or court-admissible.',
    ],
    metadataSnapshot: {
      caseId: enriched.caseId,
      caseStatus: enriched.status,
      walletCount: wallets.length,
      transactionCount: transactions.length,
      indicatorCount: riskIndicatorSummary.length,
      riskDistribution,
    },
  };
}

/**
 * Dispatcher for building real report payloads by reportType.
 */
async function buildReportPayload({
  reportType,
  sourceId,
  transactionHash,
  blockchain,
  sections,
  dateRange,
  userId,
}) {
  if (!CENTER_REPORT_TYPES.includes(reportType)) {
    throw new AppError(
      `Invalid reportType "${reportType}". Allowed: ${CENTER_REPORT_TYPES.join(', ')}`,
      400
    );
  }

  const parsedRange = parseDateRangeInput(dateRange);

  if (reportType === 'wallet_analysis') {
    if (!sourceId) throw new AppError('sourceId (wallet analysis ID) is required.', 400);
    return buildWalletAnalysisPayload({
      sourceId: String(sourceId).trim(),
      userId,
      dateRange: parsedRange,
      requestedSections: sections,
    });
  }

  if (reportType === 'transaction_analysis') {
    if (!sourceId && !transactionHash) {
      throw new AppError('sourceId or transactionHash is required.', 400);
    }
    return buildTransactionAnalysisPayload({
      sourceId: sourceId ? String(sourceId).trim() : null,
      transactionHash: transactionHash ? String(transactionHash).trim() : null,
      blockchain,
      userId,
      requestedSections: sections,
    });
  }

  if (reportType === 'fund_flow') {
    if (!sourceId) throw new AppError('sourceId (fund flow trace ID) is required.', 400);
    return buildFundFlowPayload({
      sourceId: String(sourceId).trim(),
      userId,
      requestedSections: sections,
    });
  }

  if (reportType === 'complete_investigation') {
    if (!sourceId) throw new AppError('sourceId (investigation case ID) is required.', 400);
    return buildCompleteInvestigationPayload({
      sourceId: String(sourceId).trim(),
      userId,
      requestedSections: sections,
    });
  }

  throw new AppError(`Unsupported reportType: ${reportType}`, 400);
}

module.exports = {
  CENTER_REPORT_TYPES,
  REPORT_TYPE_LABELS,
  ALL_SECTION_DEFINITIONS,
  DEFAULT_SECTIONS_BY_TYPE,
  listAvailableSources,
  buildReportPayload,
  getExplorerTxUrl,
  getExplorerAddressUrl,
  formatReadableDate,
};
