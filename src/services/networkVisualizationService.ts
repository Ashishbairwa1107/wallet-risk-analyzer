import { apiClient, ApiError, isApiConfigured } from './api';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  ClusterAlgorithm,
  ClusterDetectionResponse,
  CommonCounterpartyGroup,
  ConnectionsExpansionResponse,
  EdgeDirectionFilter,
  NetworkCluster,
  NetworkVizEdge,
  NetworkVizNode,
  NetworkVizResponse,
  WalletDetailsResponse,
} from '@/types/networkVisualization';

export interface NetworkVizServiceOptions {
  useDemoMode?: boolean;
}

function ensureNetworkVizReady(options: NetworkVizServiceOptions = {}): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Advanced Network Visualization requires live stored blockchain records.',
      { isNotConfigured: true }
    );
  }
  if (options.useDemoMode) {
    throw new ApiError(
      'Demo Mode is enabled. Advanced Network Visualization does not fabricate static or hardcoded wallet graphs — switch to API Mode to inspect real stored blockchain relationships.',
      { isNotConfigured: true }
    );
  }
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasAuthToken) {
    throw new ApiError(
      'Authentication required. Please sign in to explore your wallet network visualizations.',
      { status: 401 }
    );
  }
}

export interface FetchNetworkParams {
  blockchain?: BlockchainNetworkId;
  depth?: number;
  limit?: number;
  edgeLimit?: number;
  minTxCount?: number;
  direction?: EdgeDirectionFilter;
  riskCategory?: string;
  startDate?: string;
  endDate?: string;
  includeClusters?: boolean;
  algorithm?: ClusterAlgorithm;
}

export async function fetchInitialNetwork(
  address: string,
  params: FetchNetworkParams = {},
  options: NetworkVizServiceOptions = {}
): Promise<NetworkVizResponse> {
  ensureNetworkVizReady(options);
  const { data } = await apiClient.get<NetworkVizResponse>(
    `/api/network-visualization/${encodeURIComponent(address.trim())}`,
    { params }
  );
  return data;
}

export async function expandWalletConnections(
  address: string,
  params: {
    blockchain?: BlockchainNetworkId;
    depth?: number;
    limit?: number;
    edgeLimit?: number;
    excludeNodes?: string[];
    minTxCount?: number;
    direction?: EdgeDirectionFilter;
    startDate?: string;
    endDate?: string;
  } = {},
  options: NetworkVizServiceOptions = {}
): Promise<ConnectionsExpansionResponse> {
  ensureNetworkVizReady(options);
  const queryParams: Record<string, string | number> = {};
  if (params.blockchain) queryParams.blockchain = params.blockchain;
  if (params.depth) queryParams.depth = params.depth;
  if (params.limit) queryParams.limit = params.limit;
  if (params.edgeLimit) queryParams.edgeLimit = params.edgeLimit;
  if (params.minTxCount && params.minTxCount > 1) queryParams.minTxCount = params.minTxCount;
  if (params.direction && params.direction !== 'all') queryParams.direction = params.direction;
  if (params.startDate) queryParams.startDate = params.startDate;
  if (params.endDate) queryParams.endDate = params.endDate;
  if (params.excludeNodes && params.excludeNodes.length > 0) {
    queryParams.excludeNodes = params.excludeNodes.slice(0, 200).join(',');
  }

  const { data } = await apiClient.get<ConnectionsExpansionResponse>(
    `/api/network-visualization/${encodeURIComponent(address.trim())}/connections`,
    { params: queryParams }
  );
  return data;
}

export async function detectNetworkClusters(
  nodes: NetworkVizNode[],
  edges: NetworkVizEdge[],
  algorithm: ClusterAlgorithm = 'label-propagation',
  options: NetworkVizServiceOptions = {}
): Promise<ClusterDetectionResponse> {
  ensureNetworkVizReady(options);
  // Send compact topology payload to respect API body size limits
  const compactNodes = nodes.slice(0, 500).map((n) => ({
    id: n.id,
    address: n.address,
    riskCategory: n.riskCategory,
    riskScore: n.riskScore,
  }));
  const compactEdges = edges.slice(0, 2000).map((e) => ({
    source: e.source,
    target: e.target,
    transactionCount: e.transactionCount,
    sharedRelationship: e.sharedRelationship,
  }));

  const { data } = await apiClient.post<ClusterDetectionResponse>(
    '/api/network-visualization/clusters',
    {
      nodes: compactNodes,
      edges: compactEdges,
      algorithm,
    }
  );
  return data;
}

export async function fetchWalletDetails(
  address: string,
  blockchain: BlockchainNetworkId = 'ethereum',
  options: NetworkVizServiceOptions = {}
): Promise<WalletDetailsResponse> {
  ensureNetworkVizReady(options);
  const { data } = await apiClient.get<WalletDetailsResponse>(
    `/api/network-visualization/wallet/${encodeURIComponent(address.trim())}/details`,
    { params: { blockchain } }
  );
  return data;
}

export async function fetchFilteredRelationships(
  params: {
    blockchain?: BlockchainNetworkId;
    addresses?: string[];
    riskCategory?: string;
    minTxCount?: number;
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {},
  options: NetworkVizServiceOptions = {}
): Promise<{
  success: boolean;
  network: BlockchainNetworkId;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  nodes: NetworkVizNode[];
  edges: NetworkVizEdge[];
}> {
  ensureNetworkVizReady(options);
  const queryParams: Record<string, string | number> = {};
  if (params.blockchain) queryParams.blockchain = params.blockchain;
  if (params.addresses && params.addresses.length > 0) {
    queryParams.addresses = params.addresses.join(',');
  }
  if (params.riskCategory && params.riskCategory !== 'All') {
    queryParams.riskCategory = params.riskCategory;
  }
  if (params.minTxCount && params.minTxCount > 1) queryParams.minTxCount = params.minTxCount;
  if (params.startDate) queryParams.startDate = params.startDate;
  if (params.endDate) queryParams.endDate = params.endDate;
  if (params.search) queryParams.search = params.search;
  if (params.page) queryParams.page = params.page;
  if (params.limit) queryParams.limit = params.limit;

  const { data } = await apiClient.get('/api/network-visualization/relationships', {
    params: queryParams,
  });
  return data;
}

/**
 * Identify common counterparties shared among currently selected wallets using loaded edges.
 */
export function computeCommonCounterparties(
  selectedIds: string[],
  nodes: NetworkVizNode[],
  edges: NetworkVizEdge[]
): CommonCounterpartyGroup[] {
  if (selectedIds.length < 2) return [];
  const selectedSet = new Set(selectedIds);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const map = new Map<
    string,
    { wallets: Set<string>; txCount: number }
  >();

  for (const e of edges) {
    const srcSel = selectedSet.has(e.source);
    const tgtSel = selectedSet.has(e.target);
    if (srcSel && !tgtSel) {
      if (!map.has(e.target)) map.set(e.target, { wallets: new Set(), txCount: 0 });
      const entry = map.get(e.target)!;
      entry.wallets.add(e.source);
      entry.txCount += e.transactionCount;
    } else if (tgtSel && !srcSel) {
      if (!map.has(e.source)) map.set(e.source, { wallets: new Set(), txCount: 0 });
      const entry = map.get(e.source)!;
      entry.wallets.add(e.target);
      entry.txCount += e.transactionCount;
    }
  }

  const results: CommonCounterpartyGroup[] = [];
  for (const [addr, info] of map.entries()) {
    if (info.wallets.size >= 2) {
      const node = nodeMap.get(addr);
      results.push({
        address: addr,
        shortAddress: node?.shortAddress || `${addr.slice(0, 6)}...${addr.slice(-4)}`,
        riskCategory: node?.riskCategory || 'Unknown',
        riskScore: node?.riskScore ?? null,
        connectedSelectedWallets: Array.from(info.wallets),
        totalSharedTransactions: info.txCount,
      });
    }
  }

  return results.sort((a, b) => {
    if (b.connectedSelectedWallets.length !== a.connectedSelectedWallets.length) {
      return b.connectedSelectedWallets.length - a.connectedSelectedWallets.length;
    }
    return b.totalSharedTransactions - a.totalSharedTransactions;
  });
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportNetworkAsJson(payload: {
  rootWallet: string;
  network: BlockchainNetworkId;
  nodes: NetworkVizNode[];
  edges: NetworkVizEdge[];
  clusters: NetworkCluster[];
}): void {
  const exportObj = {
    exportedAt: new Date().toISOString(),
    disclaimer:
      'Exported graph contains only currently loaded authorized blockchain relationships. Visual connectivity does not prove ownership or wrongdoing.',
    ...payload,
  };
  triggerDownload(
    JSON.stringify(exportObj, null, 2),
    `wallet-network-${payload.rootWallet.slice(0, 10)}.json`,
    'application/json'
  );
}

function csvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportRelationshipsAsCsv(
  rootWallet: string,
  edges: NetworkVizEdge[]
): void {
  const headers = [
    'source',
    'target',
    'transactionCount',
    'direction',
    'volume',
    'assetSymbol',
    'mixedUnits',
    'sharedRelationship',
    'riskAssociation',
    'firstInteractionAt',
    'lastInteractionAt',
    'sampleTxHashes',
  ];
  const rows = edges.map((e) => [
    e.source,
    e.target,
    e.transactionCount,
    e.direction,
    e.volume ?? '',
    e.assetSymbol ?? '',
    e.mixedUnits ? 'true' : 'false',
    e.sharedRelationship ? 'true' : 'false',
    e.riskAssociation ? `${e.riskAssociation.level}: ${e.riskAssociation.reason}` : '',
    e.firstInteractionAt ?? '',
    e.lastInteractionAt ?? '',
    (e.txHashes || []).slice(0, 5).join('; '),
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  triggerDownload(
    csv,
    `wallet-relationships-${rootWallet.slice(0, 10)}.csv`,
    'text/csv;charset=utf-8'
  );
}
