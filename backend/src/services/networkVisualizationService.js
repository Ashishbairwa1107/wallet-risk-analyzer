const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const FundFlowTrace = require('../models/FundFlowTrace');
const ContractAnalysis = require('../models/ContractAnalysis');
const Watchlist = require('../models/Watchlist');
const InvestigationCase = require('../models/InvestigationCase');
const { AppError } = require('../middleware/errorMiddleware');
const { SUPPORTED_CHAINS, isValidWalletAddress } = require('../utils/validators');

const DEFAULT_MAX_DEPTH = 1;
const HARD_MAX_DEPTH = 5;
const DEFAULT_NODE_LIMIT = 80;
const HARD_MAX_NODE_LIMIT = 150;
const DEFAULT_EDGE_LIMIT = 200;
const HARD_MAX_EDGE_LIMIT = 400;
const MAX_CLUSTER_INPUT_NODES = 500;
const MAX_CLUSTER_INPUT_EDGES = 2000;
const LARGE_GRAPH_WARNING_THRESHOLD = 60;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const CLUSTER_COLORS = [
  '#3B82F6', // blue
  '#F59E0B', // amber
  '#10B981', // emerald
  '#8B5CF6', // violet
  '#EC4899', // pink
  '#06B6D4', // cyan
  '#F97316', // orange
  '#6366F1', // indigo
  '#14B8A6', // teal
  '#EF4444', // red
];

const GRAPH_DISCLAIMER =
  'Network relationships and detected clusters reflect structural observations from available blockchain records stored for your workspace. A connection to a high-risk wallet or membership in a graph cluster does not prove common ownership, coordination, or illicit intent.';

function normalizeAddress(addr) {
  return String(addr || '').trim().toLowerCase();
}

function shortenAddress(address = '', startChars = 6, endChars = 4) {
  if (!address) return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

function normalizeBlockchain(chain) {
  const normalized = String(chain || 'ethereum').trim().toLowerCase();
  if (!SUPPORTED_CHAINS.includes(normalized)) {
    throw new AppError(
      `Unsupported blockchain network "${chain}". Supported networks: ${SUPPORTED_CHAINS.join(', ')}.`,
      400
    );
  }
  return normalized;
}

function validateAddressOrThrow(address, blockchain) {
  const check = isValidWalletAddress(address, blockchain);
  if (!check.valid) {
    throw new AppError(check.error, 400);
  }
  return check.normalized;
}

function normalizeRiskCategory(rawCategory, riskScore = null) {
  const val = String(rawCategory || '').trim().toLowerCase();
  if (val === 'critical') return 'Critical';
  if (val === 'high') return 'High';
  if (val === 'medium') return 'Medium';
  if (val === 'low') return 'Low';
  if (val === 'unknown' || val === 'not analyzed' || val === 'insufficient data') {
    return 'Unknown';
  }
  if (typeof riskScore === 'number' && !Number.isNaN(riskScore)) {
    if (riskScore >= 80) return 'Critical';
    if (riskScore >= 60) return 'High';
    if (riskScore >= 30) return 'Medium';
    return 'Low';
  }
  return 'Unknown';
}

function riskSeverityRank(category) {
  switch (category) {
    case 'Critical':
      return 4;
    case 'High':
      return 3;
    case 'Medium':
      return 2;
    case 'Low':
      return 1;
    default:
      return 0;
  }
}

function parseDateBoundary(value, isEnd = false) {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) {
    throw new AppError(`Invalid date format: "${raw}". Use ISO-8601 or YYYY-MM-DD.`, 400);
  }
  if (isEnd && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return ms + 24 * 60 * 60 * 1000 - 1;
  }
  return ms;
}

function roundAmount(value, decimals = 6) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Number(num.toFixed(decimals));
}

function toIsoOrNull(val) {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function createEmptyEdge(source, target) {
  const id = `${source}__${target}`;
  return {
    id,
    source,
    target,
    transactionCount: 0,
    direction: 'outgoing', // relative to source -> target
    volumeByAsset: {},
    txHashes: [],
    txTimestamps: [],
    firstInteractionAt: null,
    lastInteractionAt: null,
    sources: new Set(),
    sharedRelationship: false,
    riskAssociation: null,
  };
}

function mergeTxIntoEdge(edgeMap, { source, target, value = 0, assetSymbol = 'ETH', timestamp = null, txHash = null, dataSource = 'transaction' }) {
  const s = normalizeAddress(source);
  const t = normalizeAddress(target);
  if (!s || !t || s === t || s === ZERO_ADDRESS || t === ZERO_ADDRESS) return;

  const key = `${s}__${t}`;
  if (!edgeMap.has(key)) {
    edgeMap.set(key, createEmptyEdge(s, t));
  }
  const edge = edgeMap.get(key);
  edge.transactionCount += 1;
  edge.sources.add(dataSource);

  const symbol = String(assetSymbol || 'ETH').toUpperCase();
  const numericVal = Number(value);
  if (Number.isFinite(numericVal) && numericVal >= 0) {
    edge.volumeByAsset[symbol] = roundAmount((edge.volumeByAsset[symbol] || 0) + numericVal, 6);
  }

  if (txHash && edge.txHashes.length < 25 && !edge.txHashes.includes(txHash)) {
    edge.txHashes.push(txHash);
  }

  const iso = toIsoOrNull(timestamp);
  if (iso) {
    if (edge.txTimestamps.length < 50) {
      edge.txTimestamps.push(iso);
    }
    if (!edge.firstInteractionAt || iso < edge.firstInteractionAt) {
      edge.firstInteractionAt = iso;
    }
    if (!edge.lastInteractionAt || iso > edge.lastInteractionAt) {
      edge.lastInteractionAt = iso;
    }
  }
}

function ensureNode(nodeMap, address, blockchain, overrides = {}) {
  const addr = normalizeAddress(address);
  if (!addr || addr === ZERO_ADDRESS) return null;

  if (!nodeMap.has(addr)) {
    nodeMap.set(addr, {
      id: addr,
      address: addr,
      label: shortenAddress(addr),
      network: blockchain,
      riskScore: null,
      riskCategory: 'Unknown',
      connectionCount: 0,
      totalTransactions: 0,
      incomingTransactions: 0,
      outgoingTransactions: 0,
      suspiciousIndicatorsCount: 0,
      analysisSource: null,
      latestAnalysisId: null,
      lastAnalyzedAt: null,
      isContract: false,
      contractName: null,
      entityLabel: null,
      flaggedCounterparty: false,
      dataSources: new Set(),
    });
  }

  const node = nodeMap.get(addr);
  if (overrides.dataSource) node.dataSources.add(overrides.dataSource);

  if (typeof overrides.riskScore === 'number' && Number.isFinite(overrides.riskScore)) {
    const incomingRank = riskSeverityRank(normalizeRiskCategory(overrides.riskCategory, overrides.riskScore));
    const currentRank = riskSeverityRank(node.riskCategory);
    if (node.riskScore === null || incomingRank >= currentRank) {
      node.riskScore = roundAmount(overrides.riskScore, 2);
      node.riskCategory = normalizeRiskCategory(overrides.riskCategory, overrides.riskScore);
    }
  } else if (overrides.riskCategory && node.riskCategory === 'Unknown') {
    const normalized = normalizeRiskCategory(overrides.riskCategory, null);
    if (normalized !== 'Unknown') {
      node.riskCategory = normalized;
    }
  }

  if (overrides.latestAnalysisId && !node.latestAnalysisId) {
    node.latestAnalysisId = overrides.latestAnalysisId;
  }
  if (overrides.lastAnalyzedAt) {
    const iso = toIsoOrNull(overrides.lastAnalyzedAt);
    if (iso && (!node.lastAnalyzedAt || iso > node.lastAnalyzedAt)) {
      node.lastAnalyzedAt = iso;
    }
  }
  if (overrides.analysisSource && !node.analysisSource) {
    node.analysisSource = overrides.analysisSource;
  }
  if (typeof overrides.totalTransactions === 'number' && overrides.totalTransactions > node.totalTransactions) {
    node.totalTransactions = overrides.totalTransactions;
  }
  if (typeof overrides.incomingTransactions === 'number' && overrides.incomingTransactions > node.incomingTransactions) {
    node.incomingTransactions = overrides.incomingTransactions;
  }
  if (typeof overrides.outgoingTransactions === 'number' && overrides.outgoingTransactions > node.outgoingTransactions) {
    node.outgoingTransactions = overrides.outgoingTransactions;
  }
  if (typeof overrides.suspiciousIndicatorsCount === 'number' && overrides.suspiciousIndicatorsCount > node.suspiciousIndicatorsCount) {
    node.suspiciousIndicatorsCount = overrides.suspiciousIndicatorsCount;
  }
  if (overrides.isContract) node.isContract = true;
  if (overrides.contractName && !node.contractName) node.contractName = overrides.contractName;
  if (overrides.entityLabel && !node.entityLabel) node.entityLabel = overrides.entityLabel;
  if (overrides.flaggedCounterparty) node.flaggedCounterparty = true;

  return node;
}

/**
 * Load all stored graph data owned by `userId` on `blockchain` from existing MongoDB collections.
 * Never fabricates transactions or nodes.
 */
async function buildUserGraphIndex(userId, blockchain) {
  const nativeSymbol = CHAIN_SYMBOLS[blockchain] || 'ETH';
  const nodeMap = new Map();
  const edgeMap = new Map();
  const sharedCounterpartySet = new Set();

  const [analyses, relDocs, traceDocs, contractDocs] = await Promise.all([
    WalletAnalysis.find({ userId, blockchain })
      .sort({ createdAt: -1 })
      .limit(200)
      .select(
        'walletAddress blockchain riskScore riskCategory totalTransactions incomingTransactions outgoingTransactions suspiciousIndicators analysisSource createdAt networkGraph'
      )
      .lean(),
    WalletRelationshipAnalysis.find({ userId, blockchain })
      .sort({ generatedAt: -1 })
      .limit(50)
      .select('rootWalletAddress connectedWallets relationshipEdges sharedCounterparties generatedAt')
      .lean(),
    FundFlowTrace.find({ userId, blockchain })
      .sort({ generatedAt: -1 })
      .limit(50)
      .select('sourceWallet destinationWallet nodes edges generatedAt')
      .lean(),
    ContractAnalysis.find({ userId, blockchain })
      .sort({ generatedAt: -1 })
      .limit(100)
      .select('contractAddress normalizedAddress contractMetadata.contractName riskScore riskCategory generatedAt')
      .lean(),
  ]);

  // 1. Enrich nodes from WalletAnalysis
  const analysisIds = analyses.map((a) => a._id);
  for (const a of analyses) {
    ensureNode(nodeMap, a.walletAddress, blockchain, {
      riskScore: a.riskScore,
      riskCategory: a.riskCategory,
      totalTransactions: a.totalTransactions,
      incomingTransactions: a.incomingTransactions,
      outgoingTransactions: a.outgoingTransactions,
      suspiciousIndicatorsCount: Array.isArray(a.suspiciousIndicators) ? a.suspiciousIndicators.length : 0,
      analysisSource: a.analysisSource,
      latestAnalysisId: a._id.toString(),
      lastAnalyzedAt: a.createdAt,
      dataSource: 'wallet_analysis',
    });
  }

  // 2. Load actual Transaction records linked to the user's WalletAnalyses
  if (analysisIds.length > 0) {
    const txs = await Transaction.find({ analysisId: { $in: analysisIds } })
      .sort({ timestamp: -1 })
      .limit(5000)
      .select('transactionHash fromAddress toAddress value timestamp status counterpartyLabel flaggedCounterparty')
      .lean();

    const seenTxHashes = new Set();
    for (const tx of txs) {
      if (tx.status === 'failed') continue;
      const from = normalizeAddress(tx.fromAddress);
      const to = normalizeAddress(tx.toAddress);
      if (!from || !to || from === to || from === ZERO_ADDRESS || to === ZERO_ADDRESS) continue;

      const dedupeKey = `${tx.transactionHash}__${from}__${to}`;
      if (seenTxHashes.has(dedupeKey)) continue;
      seenTxHashes.add(dedupeKey);

      ensureNode(nodeMap, from, blockchain, { dataSource: 'transaction' });
      ensureNode(nodeMap, to, blockchain, {
        dataSource: 'transaction',
        entityLabel: tx.counterpartyLabel || undefined,
        flaggedCounterparty: Boolean(tx.flaggedCounterparty),
      });

      mergeTxIntoEdge(edgeMap, {
        source: from,
        target: to,
        value: tx.value,
        assetSymbol: nativeSymbol,
        timestamp: tx.timestamp,
        txHash: tx.transactionHash,
        dataSource: 'transaction',
      });
    }
  }

  // 3. Merge existing WalletRelationshipAnalysis records (deduplicating against already-seen edges)
  for (const rel of relDocs) {
    if (Array.isArray(rel.sharedCounterparties)) {
      for (const sc of rel.sharedCounterparties) {
        if (sc?.sharedCounterparty) {
          sharedCounterpartySet.add(normalizeAddress(sc.sharedCounterparty));
        }
      }
    }

    if (Array.isArray(rel.connectedWallets)) {
      for (const cw of rel.connectedWallets) {
        const addr = normalizeAddress(cw.address || cw.id);
        if (!addr) continue;
        ensureNode(nodeMap, addr, blockchain, {
          riskScore: typeof cw.existingRiskScore === 'number' ? cw.existingRiskScore : cw.riskScore,
          riskCategory: cw.existingRiskCategory || cw.riskCategory,
          entityLabel: cw.label && !String(cw.label).includes('...') ? cw.label : undefined,
          totalTransactions: cw.txCount,
          incomingTransactions: cw.incomingCount,
          outgoingTransactions: cw.outgoingCount,
          isContract: Boolean(cw.isContract),
          contractName: cw.contractName || null,
          lastAnalyzedAt: rel.generatedAt,
          dataSource: 'relationship_analysis',
        });
      }
    }

    if (Array.isArray(rel.relationshipEdges)) {
      for (const re of rel.relationshipEdges) {
        const s = normalizeAddress(re.source);
        const t = normalizeAddress(re.target);
        if (!s || !t || s === t || s === ZERO_ADDRESS || t === ZERO_ADDRESS) continue;
        const key = `${s}__${t}`;
        ensureNode(nodeMap, s, blockchain, { dataSource: 'relationship_analysis' });
        ensureNode(nodeMap, t, blockchain, { dataSource: 'relationship_analysis' });

        if (!edgeMap.has(key)) {
          const edge = createEmptyEdge(s, t);
          edge.transactionCount = Math.max(1, Number(re.transactionCount || re.txCount || 1));
          edge.sources.add('relationship_analysis');
          const assetSym = String(re.assetSymbol || nativeSymbol).toUpperCase();
          if (Array.isArray(re.volumeByAsset) && re.volumeByAsset.length > 0) {
            for (const entry of re.volumeByAsset) {
              const sym = String(entry?.symbol || nativeSymbol).toUpperCase();
              const amt = Number(entry?.totalVolume);
              if (Number.isFinite(amt) && amt >= 0) {
                edge.volumeByAsset[sym] = roundAmount((edge.volumeByAsset[sym] || 0) + amt, 6);
              }
            }
          } else if (typeof re.totalValue === 'number' && Number.isFinite(re.totalValue) && !re.mixedUnits) {
            edge.volumeByAsset[assetSym] = roundAmount(re.totalValue, 6);
          } else if (re.assetVolumes && typeof re.assetVolumes === 'object') {
            for (const [sym, amt] of Object.entries(re.assetVolumes)) {
              const n = Number(amt);
              if (Number.isFinite(n)) edge.volumeByAsset[sym.toUpperCase()] = roundAmount(n, 6);
            }
          }
          edge.firstInteractionAt = toIsoOrNull(re.firstInteractionAt);
          edge.lastInteractionAt = toIsoOrNull(re.lastInteractionAt);
          const hashes = Array.isArray(re.txHashes)
            ? re.txHashes
            : Array.isArray(re.sampleTxHashes)
              ? re.sampleTxHashes
              : [];
          if (hashes.length > 0) {
            edge.txHashes = hashes.slice(0, 25);
          }
          if (Array.isArray(re.txTimestamps)) {
            edge.txTimestamps = re.txTimestamps.slice(0, 50);
          }
          edgeMap.set(key, edge);
        } else {
          const existing = edgeMap.get(key);
          existing.sources.add('relationship_analysis');
          const relCount = Number(re.transactionCount || re.txCount || 0);
          if (relCount > existing.transactionCount) {
            existing.transactionCount = relCount;
          }
          if (Array.isArray(re.volumeByAsset) && Object.keys(existing.volumeByAsset).length === 0) {
            for (const entry of re.volumeByAsset) {
              const sym = String(entry?.symbol || nativeSymbol).toUpperCase();
              const amt = Number(entry?.totalVolume);
              if (Number.isFinite(amt) && amt >= 0) {
                existing.volumeByAsset[sym] = roundAmount((existing.volumeByAsset[sym] || 0) + amt, 6);
              }
            }
          }
          const hashes = Array.isArray(re.txHashes)
            ? re.txHashes
            : Array.isArray(re.sampleTxHashes)
              ? re.sampleTxHashes
              : [];
          for (const h of hashes) {
            if (h && existing.txHashes.length < 25 && !existing.txHashes.includes(h)) {
              existing.txHashes.push(h);
            }
          }
          const isoFirst = toIsoOrNull(re.firstInteractionAt);
          const isoLast = toIsoOrNull(re.lastInteractionAt);
          if (isoFirst && (!existing.firstInteractionAt || isoFirst < existing.firstInteractionAt)) {
            existing.firstInteractionAt = isoFirst;
          }
          if (isoLast && (!existing.lastInteractionAt || isoLast > existing.lastInteractionAt)) {
            existing.lastInteractionAt = isoLast;
          }
        }
      }
    }
  }

  // 4. Merge FundFlowTrace records (nodes & edges)
  for (const trace of traceDocs) {
    if (Array.isArray(trace.nodes)) {
      for (const fn of trace.nodes) {
        const addr = normalizeAddress(fn.address || fn.id);
        if (!addr) continue;
        ensureNode(nodeMap, addr, blockchain, {
          riskScore: typeof fn.riskScore === 'number' ? fn.riskScore : undefined,
          riskCategory: fn.riskCategory,
          isContract: Boolean(fn.isContract),
          dataSource: 'fund_flow',
        });
      }
    }
    if (Array.isArray(trace.edges)) {
      for (const fe of trace.edges) {
        const s = normalizeAddress(fe.source);
        const t = normalizeAddress(fe.target);
        if (!s || !t || s === t || s === ZERO_ADDRESS || t === ZERO_ADDRESS) continue;
        const key = `${s}__${t}`;
        ensureNode(nodeMap, s, blockchain, { dataSource: 'fund_flow' });
        ensureNode(nodeMap, t, blockchain, { dataSource: 'fund_flow' });
        const feHashes = Array.isArray(fe.txHashes)
          ? fe.txHashes
          : Array.isArray(fe.transactions)
            ? fe.transactions.map((x) => x?.txHash || x?.hash || x?.transactionHash).filter(Boolean)
            : fe.txHash
              ? [fe.txHash]
              : [];
        const feCount = Math.max(
          1,
          Number(
            fe.txCount ||
              fe.transactionCount ||
              (Array.isArray(fe.transactions) ? fe.transactions.length : 1)
          )
        );
        if (!edgeMap.has(key)) {
          const edge = createEmptyEdge(s, t);
          edge.transactionCount = feCount;
          edge.sources.add('fund_flow');
          if (Array.isArray(fe.amountsByAsset) && fe.amountsByAsset.length > 0) {
            for (const entry of fe.amountsByAsset) {
              const sym = String(entry?.symbol || entry?.asset || nativeSymbol).toUpperCase();
              const amt = Number(entry?.amount ?? entry?.totalVolume);
              if (Number.isFinite(amt) && amt >= 0) {
                edge.volumeByAsset[sym] = roundAmount((edge.volumeByAsset[sym] || 0) + amt, 6);
              }
            }
          } else {
            const sym = String(fe.assetSymbol || fe.tokenSymbol || nativeSymbol).toUpperCase();
            const amt = Number(fe.totalValue ?? fe.value ?? fe.amount ?? 0);
            if (Number.isFinite(amt) && amt >= 0 && !fe.mixedUnits) {
              edge.volumeByAsset[sym] = roundAmount(amt, 6);
            }
          }
          edge.firstInteractionAt = toIsoOrNull(fe.firstTimestamp || fe.firstInteractionAt);
          edge.lastInteractionAt = toIsoOrNull(fe.lastTimestamp || fe.lastInteractionAt);
          if (feHashes.length > 0) {
            edge.txHashes = feHashes.slice(0, 25);
          }
          edgeMap.set(key, edge);
        } else {
          const existing = edgeMap.get(key);
          existing.sources.add('fund_flow');
          if (feCount > existing.transactionCount) {
            existing.transactionCount = feCount;
          }
          if (Array.isArray(fe.amountsByAsset) && Object.keys(existing.volumeByAsset).length === 0) {
            for (const entry of fe.amountsByAsset) {
              const sym = String(entry?.symbol || entry?.asset || nativeSymbol).toUpperCase();
              const amt = Number(entry?.amount ?? entry?.totalVolume);
              if (Number.isFinite(amt) && amt >= 0) {
                existing.volumeByAsset[sym] = roundAmount((existing.volumeByAsset[sym] || 0) + amt, 6);
              }
            }
          }
          for (const h of feHashes) {
            if (h && existing.txHashes.length < 25 && !existing.txHashes.includes(h)) {
              existing.txHashes.push(h);
            }
          }
          const isoFirst = toIsoOrNull(fe.firstTimestamp || fe.firstInteractionAt);
          const isoLast = toIsoOrNull(fe.lastTimestamp || fe.lastInteractionAt);
          if (isoFirst && (!existing.firstInteractionAt || isoFirst < existing.firstInteractionAt)) {
            existing.firstInteractionAt = isoFirst;
          }
          if (isoLast && (!existing.lastInteractionAt || isoLast > existing.lastInteractionAt)) {
            existing.lastInteractionAt = isoLast;
          }
        }
      }
    }
  }

  // 5. Enrich contract metadata
  for (const c of contractDocs) {
    const addr = normalizeAddress(c.normalizedAddress || c.contractAddress);
    if (!addr) continue;
    ensureNode(nodeMap, addr, blockchain, {
      riskScore: c.riskScore,
      riskCategory: normalizeRiskCategory(c.riskCategory, c.riskScore),
      isContract: true,
      contractName: c.contractMetadata?.contractName || null,
      lastAnalyzedAt: c.generatedAt,
      dataSource: 'contract_analysis',
    });
  }

  // 6. Compute degree/connection counts and adjacency lists
  const adjacency = new Map();
  const inDegreeMap = new Map();
  const outDegreeMap = new Map();
  const neighborSetMap = new Map();

  for (const addr of nodeMap.keys()) {
    adjacency.set(addr, new Set());
    neighborSetMap.set(addr, new Set());
    inDegreeMap.set(addr, 0);
    outDegreeMap.set(addr, 0);
  }

  for (const edge of edgeMap.values()) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, new Set());
    if (!adjacency.has(edge.target)) adjacency.set(edge.target, new Set());
    adjacency.get(edge.source).add(edge.target);
    adjacency.get(edge.target).add(edge.source);

    outDegreeMap.set(edge.source, (outDegreeMap.get(edge.source) || 0) + edge.transactionCount);
    inDegreeMap.set(edge.target, (inDegreeMap.get(edge.target) || 0) + edge.transactionCount);
  }

  for (const [addr, node] of nodeMap.entries()) {
    node.connectionCount = adjacency.get(addr)?.size || 0;
    if (node.incomingTransactions === 0 && (inDegreeMap.get(addr) || 0) > 0) {
      node.incomingTransactions = inDegreeMap.get(addr);
    }
    if (node.outgoingTransactions === 0 && (outDegreeMap.get(addr) || 0) > 0) {
      node.outgoingTransactions = outDegreeMap.get(addr);
    }
    if (node.totalTransactions === 0) {
      node.totalTransactions = (inDegreeMap.get(addr) || 0) + (outDegreeMap.get(addr) || 0);
    }
  }

  return {
    nodeMap,
    edgeMap,
    adjacency,
    sharedCounterpartySet,
    analysesCount: analyses.length,
    relDocsCount: relDocs.length,
    traceDocsCount: traceDocs.length,
    nativeSymbol,
  };
}

/**
 * Serialize a raw internal node into the API response shape.
 */
function serializeNode(node, rootAddress, hopDistance = 0) {
  return {
    id: node.id,
    address: node.address,
    label: node.entityLabel || node.contractName || shortenAddress(node.address),
    shortAddress: shortenAddress(node.address),
    network: node.network,
    riskScore: node.riskScore,
    riskCategory: node.riskCategory || 'Unknown',
    connectionCount: node.connectionCount || 0,
    totalTransactions: node.totalTransactions || 0,
    incomingTransactions: node.incomingTransactions || 0,
    outgoingTransactions: node.outgoingTransactions || 0,
    suspiciousIndicatorsCount: node.suspiciousIndicatorsCount || 0,
    hopDistance,
    isRoot: node.address === rootAddress,
    isContract: Boolean(node.isContract),
    contractName: node.contractName || null,
    flaggedCounterparty: Boolean(node.flaggedCounterparty),
    analysisSource: node.analysisSource || null,
    latestAnalysisId: node.latestAnalysisId || null,
    lastAnalyzedAt: node.lastAnalyzedAt || null,
    dataSources: Array.from(node.dataSources || []),
  };
}

/**
 * Serialize an internal edge into the API response shape without merging incompatible token amounts.
 */
function serializeEdge(edge, nodeMap, rootAddress, sharedCounterpartySet) {
  const sourceNode = nodeMap.get(edge.source);
  const targetNode = nodeMap.get(edge.target);
  const assetEntries = Object.entries(edge.volumeByAsset || {}).filter(([, val]) => Number(val) > 0);
  const hasMixedUnits = assetEntries.length > 1;
  const singleAsset = assetEntries.length === 1 ? assetEntries[0] : null;

  let relativeDirection = 'outgoing';
  if (rootAddress) {
    if (edge.target === rootAddress) relativeDirection = 'incoming';
    else if (edge.source === rootAddress) relativeDirection = 'outgoing';
    else relativeDirection = 'between_connected';
  }

  const srcCat = sourceNode?.riskCategory || 'Unknown';
  const tgtCat = targetNode?.riskCategory || 'Unknown';
  let riskAssociation = null;
  if (srcCat === 'Critical' || tgtCat === 'Critical' || srcCat === 'High' || tgtCat === 'High') {
    const flaggedAddr =
      srcCat === 'Critical' || srcCat === 'High' ? edge.source : edge.target;
    const flaggedCat =
      srcCat === 'Critical' || srcCat === 'High' ? srcCat : tgtCat;
    riskAssociation = {
      level: flaggedCat === 'Critical' ? 'critical' : 'high',
      reason: `Connects with wallet ${shortenAddress(flaggedAddr)} which has a stored ${flaggedCat}-risk assessment. Interaction alone does not establish wrongdoing.`,
    };
  }

  const isShared =
    sharedCounterpartySet?.has(edge.source) || sharedCounterpartySet?.has(edge.target);

  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    transactionCount: edge.transactionCount,
    direction: relativeDirection,
    flowDirection: 'source_to_target',
    volume: singleAsset ? roundAmount(singleAsset[1], 6) : null,
    assetSymbol: singleAsset ? singleAsset[0] : null,
    volumeByAsset: edge.volumeByAsset || {},
    mixedUnits: hasMixedUnits,
    firstInteractionAt: edge.firstInteractionAt || null,
    lastInteractionAt: edge.lastInteractionAt || null,
    txHashes: edge.txHashes || [],
    txTimestamps: edge.txTimestamps || [],
    sharedRelationship: Boolean(isShared),
    riskAssociation,
    dataSources: Array.from(edge.sources || []),
  };
}

/**
 * Check whether an edge matches active filters.
 */
function edgeMatchesFilters(edge, { minTxCount = 1, direction = 'all', startMs = null, endMs = null }, rootAddress) {
  if (edge.transactionCount < minTxCount) return false;

  if (direction === 'incoming' && rootAddress && edge.target !== rootAddress) return false;
  if (direction === 'outgoing' && rootAddress && edge.source !== rootAddress) return false;

  if (startMs !== null || endMs !== null) {
    const timestamps =
      edge.txTimestamps && edge.txTimestamps.length > 0
        ? edge.txTimestamps
        : [edge.firstInteractionAt, edge.lastInteractionAt].filter(Boolean);
    if (timestamps.length === 0) return false;
    const matched = timestamps.some((ts) => {
      const ms = Date.parse(ts);
      if (Number.isNaN(ms)) return false;
      if (startMs !== null && ms < startMs) return false;
      if (endMs !== null && ms > endMs) return false;
      return true;
    });
    if (!matched) return false;
  }

  return true;
}

/**
 * Perform deterministic community / cluster detection on the given graph.
 * Supports:
 * - 'label-propagation' (default): finds denser sub-communities inside connected components
 * - 'connected-components': pure undirected connected components
 *
 * Uses strictly neutral, non-accusatory cluster labels.
 */
function detectGraphClusters(nodes = [], edges = [], algorithm = 'label-propagation') {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    throw new AppError('Both nodes and edges must be arrays.', 400);
  }
  if (nodes.length > MAX_CLUSTER_INPUT_NODES) {
    throw new AppError(
      `Graph exceeds maximum cluster analysis limit of ${MAX_CLUSTER_INPUT_NODES} nodes.`,
      400
    );
  }
  if (edges.length > MAX_CLUSTER_INPUT_EDGES) {
    throw new AppError(
      `Graph exceeds maximum cluster analysis limit of ${MAX_CLUSTER_INPUT_EDGES} edges.`,
      400
    );
  }

  const algo = algorithm === 'connected-components' ? 'connected-components' : 'label-propagation';
  const nodeById = new Map();
  for (const n of nodes) {
    const id = normalizeAddress(n.id || n.address);
    if (!id) continue;
    nodeById.set(id, {
      ...n,
      id,
      address: normalizeAddress(n.address || id),
      riskCategory: normalizeRiskCategory(n.riskCategory || n.existingRiskCategory, n.riskScore),
    });
  }

  const adj = new Map();
  const edgeWeights = new Map();
  for (const id of nodeById.keys()) {
    adj.set(id, new Set());
  }

  const cleanEdges = [];
  const seenPairs = new Set();
  for (const e of edges) {
    const s = normalizeAddress(e.source);
    const t = normalizeAddress(e.target);
    if (!s || !t || s === t || !nodeById.has(s) || !nodeById.has(t)) continue;
    const weight = Math.max(1, Number(e.transactionCount || e.txCount || 1));
    adj.get(s).add(t);
    adj.get(t).add(s);

    const pairKey = s < t ? `${s}|${t}` : `${t}|${s}`;
    edgeWeights.set(pairKey, (edgeWeights.get(pairKey) || 0) + weight);
    if (!seenPairs.has(`${s}__${t}`)) {
      seenPairs.add(`${s}__${t}`);
      cleanEdges.push({ source: s, target: t, weight, sharedRelationship: Boolean(e.sharedRelationship) });
    }
  }

  const sortedNodeIds = Array.from(nodeById.keys()).sort();
  const assignment = new Map();

  if (algo === 'connected-components') {
    const visited = new Set();
    let compIdx = 0;
    for (const startId of sortedNodeIds) {
      if (visited.has(startId)) continue;
      compIdx += 1;
      const queue = [startId];
      visited.add(startId);
      while (queue.length > 0) {
        const current = queue.shift();
        assignment.set(current, `cc-${compIdx}`);
        for (const nbr of adj.get(current) || []) {
          if (!visited.has(nbr)) {
            visited.add(nbr);
            queue.push(nbr);
          }
        }
      }
    }
  } else {
    // Deterministic Label Propagation (weighted by interaction count)
    // Initialize each node with its own sorted index label
    for (const id of sortedNodeIds) {
      assignment.set(id, id);
    }

    const maxIterations = 25;
    for (let iter = 0; iter < maxIterations; iter += 1) {
      let changed = 0;
      for (const id of sortedNodeIds) {
        const nbrs = Array.from(adj.get(id) || []);
        if (nbrs.length === 0) continue;

        const labelScores = new Map();
        for (const nbr of nbrs) {
          const lbl = assignment.get(nbr);
          const pairKey = id < nbr ? `${id}|${nbr}` : `${nbr}|${id}`;
          const w = edgeWeights.get(pairKey) || 1;
          labelScores.set(lbl, (labelScores.get(lbl) || 0) + w);
        }

        let bestLabel = assignment.get(id);
        let bestScore = -1;
        for (const [lbl, score] of Array.from(labelScores.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
          if (score > bestScore || (score === bestScore && lbl < bestLabel)) {
            bestScore = score;
            bestLabel = lbl;
          }
        }

        if (bestLabel !== assignment.get(id)) {
          assignment.set(id, bestLabel);
          changed += 1;
        }
      }
      if (changed === 0) break;
    }
  }

  // Group nodes into clusters
  const groups = new Map();
  for (const id of sortedNodeIds) {
    const lbl = assignment.get(id);
    if (!groups.has(lbl)) groups.set(lbl, []);
    groups.get(lbl).push(id);
  }

  // Build cluster descriptors (exclude isolated singletons with 0 connections)
  const rawClusters = [];
  for (const memberIds of groups.values()) {
    if (memberIds.length < 2) continue;
    const memberSet = new Set(memberIds);
    const internalEdges = cleanEdges.filter(
      (e) => memberSet.has(e.source) && memberSet.has(e.target)
    );
    const totalInteractions = internalEdges.reduce((sum, e) => sum + e.weight, 0);
    const maxPossibleUndirected = (memberIds.length * (memberIds.length - 1)) / 2;
    const uniqueUndirected = new Set(
      internalEdges.map((e) => (e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`))
    );
    const density = maxPossibleUndirected > 0 ? roundAmount(uniqueUndirected.size / maxPossibleUndirected, 3) : 0;

    const riskDistribution = { Low: 0, Medium: 0, High: 0, Critical: 0, Unknown: 0 };
    let hasSharedRelationship = false;
    let highestRank = 0;

    for (const mid of memberIds) {
      const cat = nodeById.get(mid)?.riskCategory || 'Unknown';
      riskDistribution[cat] = (riskDistribution[cat] || 0) + 1;
      highestRank = Math.max(highestRank, riskSeverityRank(cat));
    }

    for (const ie of internalEdges) {
      if (ie.sharedRelationship) {
        hasSharedRelationship = true;
        break;
      }
    }

    // Neutral, explainable cluster label
    let label = 'Interconnected Wallet Group';
    let dominantCategory = 'Unknown';
    const reasons = [];

    if (riskDistribution.Critical > 0 || riskDistribution.High > 0) {
      label = 'High-Risk Relationship Cluster';
      dominantCategory = riskDistribution.Critical > 0 ? 'Critical' : 'High';
      reasons.push(
        `Contains ${riskDistribution.High + riskDistribution.Critical} wallet(s) with High or Critical stored risk assessments.`
      );
    } else if (hasSharedRelationship) {
      label = 'Shared Counterparty Cluster';
      dominantCategory = riskDistribution.Medium > 0 ? 'Medium' : riskDistribution.Low > 0 ? 'Low' : 'Unknown';
      reasons.push('Members interact through one or more shared counterparties.');
    } else if (density >= 0.5 && memberIds.length >= 3) {
      label = 'Highly Connected Cluster';
      dominantCategory = riskDistribution.Medium > 0 ? 'Medium' : riskDistribution.Low > 0 ? 'Low' : 'Unknown';
      reasons.push(`Internal graph density is ${density} across ${memberIds.length} wallets.`);
    } else if (riskDistribution.Medium > 0) {
      label = 'Medium-Risk Relationship Cluster';
      dominantCategory = 'Medium';
      reasons.push(`Contains ${riskDistribution.Medium} wallet(s) with Medium stored risk assessments.`);
    } else if (riskDistribution.Low > 0) {
      label = 'Low-Risk Connected Cluster';
      dominantCategory = 'Low';
      reasons.push('Connected wallets currently carry Low or Unknown risk assessments.');
    } else {
      reasons.push('Connected wallets lack stored risk assessments (Insufficient Data).');
    }

    if (totalInteractions >= memberIds.length * 2) {
      reasons.push(`Observed ${totalInteractions} recorded internal transaction interaction(s).`);
    }

    rawClusters.push({
      nodeIds: memberIds,
      nodeCount: memberIds.length,
      internalEdgeCount: internalEdges.length,
      totalInteractions,
      density,
      riskDistribution,
      dominantCategory,
      highestRank,
      hasSharedRelationship,
      label,
      reasons,
    });
  }

  // Sort deterministically: highest risk first, then size descending
  rawClusters.sort((a, b) => {
    if (b.highestRank !== a.highestRank) return b.highestRank - a.highestRank;
    if (b.nodeCount !== a.nodeCount) return b.nodeCount - a.nodeCount;
    return b.internalEdgeCount - a.internalEdgeCount;
  });

  const clusters = rawClusters.map((c, idx) => ({
    id: `cluster-${idx + 1}`,
    label: c.label,
    algorithm: algo,
    color: CLUSTER_COLORS[idx % CLUSTER_COLORS.length],
    nodeIds: c.nodeIds,
    nodeCount: c.nodeCount,
    internalEdgeCount: c.internalEdgeCount,
    totalInteractions: c.totalInteractions,
    density: c.density,
    riskDistribution: c.riskDistribution,
    dominantCategory: c.dominantCategory,
    hasHighRisk: c.riskDistribution.High > 0 || c.riskDistribution.Critical > 0,
    hasMediumRisk: c.riskDistribution.Medium > 0,
    hasLowRisk: c.riskDistribution.Low > 0,
    hasUnknownRisk: c.riskDistribution.Unknown > 0,
    reasons: c.reasons,
    note: 'A graph community indicates observed transaction connectivity only — it does not prove common ownership, coordinated activity, or malicious intent.',
  }));

  return {
    algorithm: algo,
    clusters,
    summary: {
      totalClusters: clusters.length,
      clusteredWallets: clusters.reduce((s, c) => s + c.nodeCount, 0),
      highRiskClusters: clusters.filter((c) => c.hasHighRisk).length,
      largestClusterSize: clusters.length > 0 ? Math.max(...clusters.map((c) => c.nodeCount)) : 0,
    },
    disclaimer: GRAPH_DISCLAIMER,
  };
}

/**
 * BFS traversal from `rootAddress` with duplicate prevention, cycle safety, and limits.
 */
function traverseSubgraph({
  index,
  rootAddress,
  depth = DEFAULT_MAX_DEPTH,
  nodeLimit = DEFAULT_NODE_LIMIT,
  edgeLimit = DEFAULT_EDGE_LIMIT,
  excludeNodes = new Set(),
  filters = {},
}) {
  const safeDepth = Math.min(Math.max(Number.parseInt(depth, 10) || DEFAULT_MAX_DEPTH, 1), HARD_MAX_DEPTH);
  const safeNodeLimit = Math.min(Math.max(Number.parseInt(nodeLimit, 10) || DEFAULT_NODE_LIMIT, 1), HARD_MAX_NODE_LIMIT);
  const safeEdgeLimit = Math.min(Math.max(Number.parseInt(edgeLimit, 10) || DEFAULT_EDGE_LIMIT, 1), HARD_MAX_EDGE_LIMIT);

  const visitedDepth = new Map();
  const discoveredNodes = [];
  const queue = [{ address: rootAddress, hop: 0 }];
  visitedDepth.set(rootAddress, 0);

  let truncatedNodes = false;
  let totalCandidateNeighbors = 0;

  // Build filtered directed edges lookup for fast traversal
  const outgoingByNode = new Map();
  const incomingByNode = new Map();
  for (const edge of index.edgeMap.values()) {
    if (!edgeMatchesFilters(edge, filters, rootAddress)) continue;
    if (!outgoingByNode.has(edge.source)) outgoingByNode.set(edge.source, []);
    if (!incomingByNode.has(edge.target)) incomingByNode.set(edge.target, []);
    outgoingByNode.get(edge.source).push(edge);
    incomingByNode.get(edge.target).push(edge);
  }

  while (queue.length > 0) {
    const { address, hop } = queue.shift();
    if (!excludeNodes.has(address)) {
      const nodeData = index.nodeMap.get(address);
      if (nodeData) {
        if (
          filters.riskCategory &&
          filters.riskCategory !== 'All' &&
          address !== rootAddress &&
          nodeData.riskCategory !== filters.riskCategory
        ) {
          // Skip node outside risk filter
          continue;
        }
        discoveredNodes.push({ node: nodeData, hop });
      }
    }

    if (hop >= safeDepth) continue;

    // Gather neighbors sorted by transaction volume/count descending
    const neighborScores = new Map();
    const outEdges = outgoingByNode.get(address) || [];
    const inEdges = incomingByNode.get(address) || [];

    for (const e of outEdges) {
      neighborScores.set(e.target, (neighborScores.get(e.target) || 0) + e.transactionCount);
    }
    for (const e of inEdges) {
      neighborScores.set(e.source, (neighborScores.get(e.source) || 0) + e.transactionCount);
    }

    const sortedNeighbors = Array.from(neighborScores.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([nbr]) => nbr);

    totalCandidateNeighbors += sortedNeighbors.length;

    for (const nbr of sortedNeighbors) {
      if (visitedDepth.has(nbr)) continue;
      if (discoveredNodes.length + queue.length >= safeNodeLimit) {
        truncatedNodes = true;
        break;
      }
      visitedDepth.set(nbr, hop + 1);
      queue.push({ address: nbr, hop: hop + 1 });
    }
  }

  const includedSet = new Set(discoveredNodes.map((item) => item.node.address));
  const combinedSet = new Set([...includedSet, ...excludeNodes, rootAddress]);

  const rawEdges = [];
  for (const edge of index.edgeMap.values()) {
    if (!edgeMatchesFilters(edge, filters, rootAddress)) continue;
    // Include edges where both ends are in combined set and at least one end is in the newly included set
    if (
      combinedSet.has(edge.source) &&
      combinedSet.has(edge.target) &&
      (includedSet.has(edge.source) || includedSet.has(edge.target))
    ) {
      rawEdges.push(edge);
    }
  }

  rawEdges.sort((a, b) => b.transactionCount - a.transactionCount);
  const truncatedEdges = rawEdges.length > safeEdgeLimit;
  const scopedEdges = rawEdges.slice(0, safeEdgeLimit);

  const nodes = discoveredNodes.map((item) =>
    serializeNode(item.node, rootAddress, item.hop)
  );
  const edges = scopedEdges.map((e) =>
    serializeEdge(e, index.nodeMap, rootAddress, index.sharedCounterpartySet)
  );

  return {
    nodes,
    edges,
    depth: safeDepth,
    truncated: truncatedNodes || truncatedEdges,
    hasMore: truncatedNodes || truncatedEdges,
    totalCandidateNeighbors,
    largeGraphWarning: nodes.length >= LARGE_GRAPH_WARNING_THRESHOLD,
  };
}

/**
 * GET /api/network-visualization/:address
 */
async function getInitialNetwork(req, res, next) {
  try {
    const blockchain = normalizeBlockchain(req.query.blockchain || req.query.chain);
    const rootAddress = validateAddressOrThrow(req.params.address, blockchain);
    const depth = req.query.depth ? Number.parseInt(req.query.depth, 10) : DEFAULT_MAX_DEPTH;
    const nodeLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : DEFAULT_NODE_LIMIT;
    const edgeLimit = req.query.edgeLimit ? Number.parseInt(req.query.edgeLimit, 10) : DEFAULT_EDGE_LIMIT;
    const minTxCount = Math.max(Number.parseInt(req.query.minTxCount, 10) || 1, 1);
    const direction = ['all', 'incoming', 'outgoing'].includes(req.query.direction)
      ? req.query.direction
      : 'all';
    const riskCategory = req.query.riskCategory ? String(req.query.riskCategory).trim() : 'All';
    const startMs = parseDateBoundary(req.query.startDate, false);
    const endMs = parseDateBoundary(req.query.endDate, true);
    const includeClusters = req.query.includeClusters !== 'false';

    const index = await buildUserGraphIndex(req.user._id, blockchain);

    // Ensure root exists even when no stored transactions exist yet (honest Insufficient Data state)
    const hasRootData = index.nodeMap.has(rootAddress);
    if (!hasRootData) {
      ensureNode(index.nodeMap, rootAddress, blockchain, { dataSource: 'query' });
    }

    const traversal = traverseSubgraph({
      index,
      rootAddress,
      depth,
      nodeLimit,
      edgeLimit,
      filters: { minTxCount, direction, riskCategory, startMs, endMs },
    });

    const clusterResult = includeClusters
      ? detectGraphClusters(traversal.nodes, traversal.edges, req.query.algorithm || 'label-propagation')
      : { clusters: [], summary: { totalClusters: 0, clusteredWallets: 0, highRiskClusters: 0, largestClusterSize: 0 } };

    // Assign primary clusterId onto nodes for convenience
    const nodeClusterMap = new Map();
    for (const c of clusterResult.clusters) {
      for (const nid of c.nodeIds) {
        if (!nodeClusterMap.has(nid)) nodeClusterMap.set(nid, c.id);
      }
    }
    const enrichedNodes = traversal.nodes.map((n) => ({
      ...n,
      clusterId: nodeClusterMap.get(n.id) || null,
    }));

    const hasConnections = traversal.edges.length > 0;
    const notice = !hasRootData
      ? 'No stored blockchain analysis or relationship data was found for this wallet on the selected network. Run a Wallet Analysis or Suspicious Wallet Relationship Detection first.'
      : !hasConnections
        ? 'No connected counterparties match the current filters in your stored blockchain records.'
        : null;

    return res.status(200).json({
      success: true,
      rootWallet: rootAddress,
      network: blockchain,
      nativeSymbol: index.nativeSymbol,
      nodes: enrichedNodes,
      edges: traversal.edges,
      clusters: clusterResult.clusters,
      clusterSummary: clusterResult.summary,
      metadata: {
        depth: traversal.depth,
        totalNodes: enrichedNodes.length,
        totalEdges: traversal.edges.length,
        totalAvailableNodes: index.nodeMap.size,
        totalAvailableEdges: index.edgeMap.size,
        hasMore: traversal.hasMore,
        truncated: traversal.truncated,
        largeGraphWarning: traversal.largeGraphWarning,
        hasData: hasRootData,
        insufficientData: !hasRootData || !hasConnections,
        dataSources: {
          walletAnalyses: index.analysesCount,
          relationshipAnalyses: index.relDocsCount,
          fundFlowTraces: index.traceDocsCount,
        },
        nodeLimit: Math.min(Math.max(Number.parseInt(nodeLimit, 10) || DEFAULT_NODE_LIMIT, 1), HARD_MAX_NODE_LIMIT),
        edgeLimit: Math.min(Math.max(Number.parseInt(edgeLimit, 10) || DEFAULT_EDGE_LIMIT, 1), HARD_MAX_EDGE_LIMIT),
        notice,
        disclaimer: GRAPH_DISCLAIMER,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/network-visualization/:address/connections?depth=2
 */
async function getWalletConnections(req, res, next) {
  try {
    const blockchain = normalizeBlockchain(req.query.blockchain || req.query.chain);
    const rootAddress = validateAddressOrThrow(req.params.address, blockchain);
    const depth = req.query.depth ? Number.parseInt(req.query.depth, 10) : 2;
    const nodeLimit = req.query.limit ? Number.parseInt(req.query.limit, 10) : 40;
    const edgeLimit = req.query.edgeLimit ? Number.parseInt(req.query.edgeLimit, 10) : 120;
    const minTxCount = Math.max(Number.parseInt(req.query.minTxCount, 10) || 1, 1);
    const direction = ['all', 'incoming', 'outgoing'].includes(req.query.direction)
      ? req.query.direction
      : 'all';
    const startMs = parseDateBoundary(req.query.startDate, false);
    const endMs = parseDateBoundary(req.query.endDate, true);

    const excludeNodes = new Set(
      String(req.query.excludeNodes || '')
        .split(',')
        .map((a) => normalizeAddress(a))
        .filter(Boolean)
    );

    const index = await buildUserGraphIndex(req.user._id, blockchain);
    const hasRootData = index.nodeMap.has(rootAddress);
    if (!hasRootData) {
      return res.status(200).json({
        success: true,
        wallet: rootAddress,
        network: blockchain,
        nodes: [],
        edges: [],
        clusters: [],
        metadata: {
          depth: Math.min(Math.max(depth, 1), HARD_MAX_DEPTH),
          totalNodes: 0,
          totalEdges: 0,
          hasMore: false,
          truncated: false,
          hasData: false,
          notice: 'No additional stored connections found for this wallet.',
        },
      });
    }

    const traversal = traverseSubgraph({
      index,
      rootAddress,
      depth,
      nodeLimit,
      edgeLimit,
      excludeNodes,
      filters: { minTxCount, direction, startMs, endMs },
    });

    return res.status(200).json({
      success: true,
      wallet: rootAddress,
      network: blockchain,
      nodes: traversal.nodes,
      edges: traversal.edges,
      clusters: [],
      metadata: {
        depth: traversal.depth,
        totalNodes: traversal.nodes.length,
        totalEdges: traversal.edges.length,
        hasMore: traversal.hasMore,
        truncated: traversal.truncated,
        largeGraphWarning: traversal.largeGraphWarning,
        hasData: hasRootData,
        disclaimer: GRAPH_DISCLAIMER,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/network-visualization/clusters
 */
async function analyzeClusters(req, res, next) {
  try {
    const { nodes = [], edges = [], algorithm = 'label-propagation' } = req.body || {};
    const result = detectGraphClusters(nodes, edges, algorithm);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/network-visualization/wallet/:address/details
 */
async function getWalletDetails(req, res, next) {
  try {
    const blockchain = normalizeBlockchain(req.query.blockchain || req.query.chain);
    const address = validateAddressOrThrow(req.params.address, blockchain);

    const [analyses, contractDoc, watchlistDoc, cases, index] = await Promise.all([
      WalletAnalysis.find({ userId: req.user._id, walletAddress: address, blockchain })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      ContractAnalysis.findOne({ userId: req.user._id, normalizedAddress: address, blockchain })
        .sort({ generatedAt: -1 })
        .select('contractAddress normalizedAddress contractMetadata.contractName riskScore riskCategory analysisType generatedAt')
        .lean(),
      Watchlist.findOne({ userId: req.user._id, walletAddress: address, blockchain })
        .select('_id label notes')
        .lean(),
      InvestigationCase.find({
        userId: req.user._id,
        'wallets.walletAddress': address,
        isDeleted: { $ne: true },
      })
        .select('_id caseId title status')
        .limit(10)
        .lean(),
      buildUserGraphIndex(req.user._id, blockchain),
    ]);

    const latestAnalysis = analyses[0] || null;
    const graphNode = index.nodeMap.get(address) || null;

    // Collect deduplicated connected counterparties directly from the user's graph index
    const cpMap = new Map();
    for (const edge of index.edgeMap.values()) {
      if (edge.source !== address && edge.target !== address) continue;
      const otherAddr = edge.source === address ? edge.target : edge.source;
      const otherNode = index.nodeMap.get(otherAddr);
      const serialized = serializeEdge(edge, index.nodeMap, address, index.sharedCounterpartySet);
      const dir = edge.source === address ? 'outgoing' : 'incoming';
      const existing = cpMap.get(otherAddr);
      if (!existing) {
        cpMap.set(otherAddr, {
          address: otherAddr,
          shortAddress: shortenAddress(otherAddr),
          direction: dir,
          transactionCount: serialized.transactionCount,
          volume: serialized.volume,
          assetSymbol: serialized.assetSymbol,
          mixedUnits: serialized.mixedUnits,
          riskCategory: otherNode?.riskCategory || 'Unknown',
          riskScore: otherNode?.riskScore ?? null,
          lastInteractionAt: serialized.lastInteractionAt,
        });
      } else {
        existing.transactionCount += serialized.transactionCount;
        if (existing.direction !== dir) existing.direction = 'both';
        if (
          serialized.lastInteractionAt &&
          (!existing.lastInteractionAt || serialized.lastInteractionAt > existing.lastInteractionAt)
        ) {
          existing.lastInteractionAt = serialized.lastInteractionAt;
        }
      }
    }
    const counterparties = Array.from(cpMap.values());
    counterparties.sort((a, b) => b.transactionCount - a.transactionCount);

    const hasData = Boolean(latestAnalysis || graphNode || contractDoc);

    // Derive date range from analysisPeriod or observed edges
    let firstTransactionDate = latestAnalysis?.analysisPeriod?.firstTransactionDate || null;
    let lastTransactionDate = latestAnalysis?.analysisPeriod?.lastTransactionDate || null;
    if ((!firstTransactionDate || !lastTransactionDate) && counterparties.length > 0) {
      const dates = [];
      for (const edge of index.edgeMap.values()) {
        if (edge.source === address || edge.target === address) {
          if (edge.firstInteractionAt) dates.push(edge.firstInteractionAt);
          if (edge.lastInteractionAt) dates.push(edge.lastInteractionAt);
        }
      }
      dates.sort();
      if (!firstTransactionDate && dates.length > 0) firstTransactionDate = dates[0];
      if (!lastTransactionDate && dates.length > 0) lastTransactionDate = dates[dates.length - 1];
    }

    return res.status(200).json({
      success: true,
      wallet: {
        address,
        shortAddress: shortenAddress(address),
        network: blockchain,
        riskScore: latestAnalysis?.riskScore ?? graphNode?.riskScore ?? contractDoc?.riskScore ?? null,
        riskCategory: latestAnalysis?.riskCategory
          ? normalizeRiskCategory(latestAnalysis.riskCategory, latestAnalysis.riskScore)
          : graphNode?.riskCategory || normalizeRiskCategory(contractDoc?.riskCategory, contractDoc?.riskScore),
        riskLevel: latestAnalysis?.riskLevel || null,
        totalTransactions: latestAnalysis?.totalTransactions ?? graphNode?.totalTransactions ?? 0,
        incomingTransactions: latestAnalysis?.incomingTransactions ?? graphNode?.incomingTransactions ?? 0,
        outgoingTransactions: latestAnalysis?.outgoingTransactions ?? graphNode?.outgoingTransactions ?? 0,
        incomingValue: latestAnalysis?.incomingValue ?? null,
        outgoingValue: latestAnalysis?.outgoingValue ?? null,
        nativeSymbol: index.nativeSymbol,
        connectedCounterpartiesCount: counterparties.length,
        connectedCounterparties: counterparties.slice(0, 20),
        firstTransactionDate,
        lastTransactionDate,
        riskIndicators: latestAnalysis?.suspiciousIndicators || [],
        lastAnalysisDate: toIsoOrNull(latestAnalysis?.createdAt || graphNode?.lastAnalyzedAt || contractDoc?.generatedAt),
        latestAnalysisId: latestAnalysis?._id?.toString() || null,
        analysisSource: latestAnalysis?.analysisSource || graphNode?.analysisSource || null,
        isContract: Boolean(contractDoc || graphNode?.isContract),
        contractName: contractDoc?.contractMetadata?.contractName || graphNode?.contractName || null,
        inWatchlist: Boolean(watchlistDoc),
        watchlistEntry: watchlistDoc
          ? { id: watchlistDoc._id.toString(), label: watchlistDoc.label, notes: watchlistDoc.notes }
          : null,
        linkedCases: cases.map((c) => ({
          id: c._id.toString(),
          caseId: c.caseId,
          title: c.title,
          status: c.status,
        })),
        insufficientData: !hasData,
        disclaimer: GRAPH_DISCLAIMER,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/network-visualization/relationships
 */
async function getFilteredRelationships(req, res, next) {
  try {
    const blockchain = normalizeBlockchain(req.query.blockchain || req.query.chain);
    const minTxCount = Math.max(Number.parseInt(req.query.minTxCount, 10) || 1, 1);
    const riskCategory = req.query.riskCategory ? String(req.query.riskCategory).trim() : 'All';
    const search = String(req.query.search || '').trim().toLowerCase();
    const startMs = parseDateBoundary(req.query.startDate, false);
    const endMs = parseDateBoundary(req.query.endDate, true);
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);

    const focusAddresses = String(req.query.addresses || '')
      .split(',')
      .map((a) => normalizeAddress(a))
      .filter(Boolean);
    const focusSet = new Set(focusAddresses);

    const index = await buildUserGraphIndex(req.user._id, blockchain);

    const matchingEdges = [];
    for (const edge of index.edgeMap.values()) {
      if (!edgeMatchesFilters(edge, { minTxCount, direction: 'all', startMs, endMs }, null)) {
        continue;
      }
      if (focusSet.size > 0 && !focusSet.has(edge.source) && !focusSet.has(edge.target)) {
        continue;
      }
      if (search && !edge.source.includes(search) && !edge.target.includes(search)) {
        continue;
      }
      const srcNode = index.nodeMap.get(edge.source);
      const tgtNode = index.nodeMap.get(edge.target);
      if (
        riskCategory &&
        riskCategory !== 'All' &&
        srcNode?.riskCategory !== riskCategory &&
        tgtNode?.riskCategory !== riskCategory
      ) {
        continue;
      }
      matchingEdges.push(serializeEdge(edge, index.nodeMap, null, index.sharedCounterpartySet));
    }

    matchingEdges.sort((a, b) => b.transactionCount - a.transactionCount);

    const total = matchingEdges.length;
    const startIdx = (page - 1) * limit;
    const pagedEdges = matchingEdges.slice(startIdx, startIdx + limit);

    const nodeIds = new Set();
    for (const e of pagedEdges) {
      nodeIds.add(e.source);
      nodeIds.add(e.target);
    }
    const nodes = Array.from(nodeIds)
      .map((id) => index.nodeMap.get(id))
      .filter(Boolean)
      .map((n) => serializeNode(n, null, 0));

    return res.status(200).json({
      success: true,
      network: blockchain,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      nodes,
      edges: pagedEdges,
      disclaimer: GRAPH_DISCLAIMER,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getInitialNetwork,
  getWalletConnections,
  analyzeClusters,
  getWalletDetails,
  getFilteredRelationships,
  detectGraphClusters,
  buildUserGraphIndex,
  normalizeRiskCategory,
  riskSeverityRank,
};
