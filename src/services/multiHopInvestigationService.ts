import { apiClient, ApiError, isApiConfigured } from './api';
import {
  MultiHopEdge,
  MultiHopHistoryItem,
  MultiHopInvestigationResult,
  MultiHopNode,
  MultiHopPath,
  MultiHopSearchRequest,
  MultiHopTransactionRef,
  PathComparisonResult,
} from '@/types/multiHopInvestigation';
import { BlockchainNetworkId } from '@/types/wallet';

export interface MultiHopServiceOptions {
  useDemoMode?: boolean;
  signal?: AbortSignal;
}

function ensureApiReady(options: MultiHopServiceOptions = {}): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Multi-Hop Investigation requires a live backend and blockchain provider.',
      { isNotConfigured: true }
    );
  }
  if (options.useDemoMode) {
    throw new ApiError(
      'Demo Mode is currently enabled. Multi-Hop Investigation only traverses real transaction records — switch to API Mode to continue.',
      { isNotConfigured: true }
    );
  }
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError(
      'Authentication required. Please sign in to run multi-hop investigations.',
      { status: 401 }
    );
  }
}

export async function searchMultiHopInvestigation(
  payload: MultiHopSearchRequest,
  options: MultiHopServiceOptions = {}
): Promise<MultiHopInvestigationResult> {
  ensureApiReady(options);
  const { data } = await apiClient.post<MultiHopInvestigationResult>(
    '/api/multi-hop-investigation/search',
    payload,
    { signal: options.signal, timeout: 60000 }
  );
  return data;
}

export async function getMultiHopHistory(
  params?: { saved?: boolean; network?: BlockchainNetworkId; search?: string; limit?: number },
  options: MultiHopServiceOptions = {}
): Promise<MultiHopHistoryItem[]> {
  if (options.useDemoMode || !isApiConfigured()) return [];
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) return [];

  const { data } = await apiClient.get<{ items: MultiHopHistoryItem[] }>(
    '/api/multi-hop-investigation/history',
    { params, signal: options.signal }
  );
  return data.items || [];
}

export async function getMultiHopById(
  id: string,
  options: MultiHopServiceOptions = {}
): Promise<MultiHopInvestigationResult> {
  ensureApiReady(options);
  const { data } = await apiClient.get<MultiHopInvestigationResult>(
    `/api/multi-hop-investigation/${encodeURIComponent(id)}`,
    { signal: options.signal }
  );
  return data;
}

export async function getMultiHopPathsPage(
  id: string,
  params: {
    page?: number;
    limit?: number;
    hopCount?: number;
    chronologicalOnly?: boolean;
    sharedOnly?: boolean;
    search?: string;
    sortBy?: 'hops' | 'transactions' | 'shared' | 'duration';
  },
  options: MultiHopServiceOptions = {}
): Promise<{
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  items: MultiHopPath[];
}> {
  ensureApiReady(options);
  const { data } = await apiClient.get(
    `/api/multi-hop-investigation/${encodeURIComponent(id)}/paths`,
    { params, signal: options.signal }
  );
  return data;
}

export async function getMultiHopPathDetail(
  id: string,
  pathId: string,
  options: MultiHopServiceOptions = {}
): Promise<{ path: MultiHopPath; evidence: MultiHopTransactionRef[] }> {
  ensureApiReady(options);
  const { data } = await apiClient.get(
    `/api/multi-hop-investigation/${encodeURIComponent(id)}/paths/${encodeURIComponent(pathId)}`,
    { signal: options.signal }
  );
  return data;
}

export async function compareMultiHopPaths(
  id: string,
  pathIds: string[],
  options: MultiHopServiceOptions = {}
): Promise<PathComparisonResult> {
  ensureApiReady(options);
  const { data } = await apiClient.get<PathComparisonResult>(
    `/api/multi-hop-investigation/${encodeURIComponent(id)}/compare`,
    {
      params: { pathIds: pathIds.join(',') },
      signal: options.signal,
    }
  );
  return data;
}

export async function saveMultiHopInvestigation(
  id: string,
  payload: { title: string; notes: string },
  options: MultiHopServiceOptions = {}
): Promise<MultiHopInvestigationResult> {
  ensureApiReady(options);
  const { data } = await apiClient.patch<{
    success: boolean;
    investigation: MultiHopInvestigationResult;
  }>(`/api/multi-hop-investigation/${encodeURIComponent(id)}/save`, payload);
  return data.investigation;
}

export async function linkMultiHopToCase(
  id: string,
  payload: { caseId: string; notes?: string },
  options: MultiHopServiceOptions = {}
): Promise<{ caseId: string; caseTitle: string; alreadyLinked: boolean }> {
  ensureApiReady(options);
  const { data } = await apiClient.post(
    `/api/multi-hop-investigation/${encodeURIComponent(id)}/link-case`,
    payload
  );
  return data;
}

export async function deleteMultiHopInvestigation(
  id: string,
  options: MultiHopServiceOptions = {}
): Promise<void> {
  ensureApiReady(options);
  await apiClient.delete(`/api/multi-hop-investigation/${encodeURIComponent(id)}`);
}

export async function expandMultiHopWallet(
  address: string,
  network: BlockchainNetworkId,
  options: MultiHopServiceOptions = {}
): Promise<{ expandedAddress: string; nodes: MultiHopNode[]; edges: MultiHopEdge[]; truncated: boolean }> {
  ensureApiReady(options);
  const { data } = await apiClient.post(
    '/api/multi-hop-investigation/expand-wallet',
    { address, network },
    { signal: options.signal }
  );
  return data;
}
