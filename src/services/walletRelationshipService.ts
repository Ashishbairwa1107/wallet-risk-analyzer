import { apiClient, ApiError, isApiConfigured } from './api';
import {
  BlockchainNetworkId,
  DetectedRelationshipPattern,
  RelationshipEdge,
  RelationshipHistoryItem,
  RelationshipNode,
  SharedCounterpartyRecord,
  WalletRelationshipAnalysisRequest,
  WalletRelationshipAnalysisResult,
} from '@/types/wallet';

export interface RelationshipServiceOptions {
  useDemoMode?: boolean;
}

function ensureLiveRelationshipApiReady(options: RelationshipServiceOptions): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Suspicious Wallet Relationship Detection requires a live backend and blockchain provider.',
      { isNotConfigured: true }
    );
  }
  if (options.useDemoMode) {
    throw new ApiError(
      'Demo Mode is currently enabled. Suspicious Wallet Relationship Detection does not fabricate sample wallet networks — switch to API Mode to analyze real blockchain relationships.',
      { isNotConfigured: true }
    );
  }
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasAuthToken) {
    throw new ApiError(
      'Authentication required. Please sign in with a live account to run and save wallet relationship analyses.',
      { status: 401 }
    );
  }
}

export async function analyzeWalletRelationships(
  payload: WalletRelationshipAnalysisRequest,
  options: RelationshipServiceOptions = {}
): Promise<WalletRelationshipAnalysisResult> {
  ensureLiveRelationshipApiReady(options);
  const { data } = await apiClient.post<WalletRelationshipAnalysisResult>(
    '/api/wallet-relationships/analyze',
    payload
  );
  return data;
}

export async function getRelationshipHistory(
  params?: {
    page?: number;
    limit?: number;
    walletAddress?: string;
    blockchain?: BlockchainNetworkId;
  },
  options: RelationshipServiceOptions = {}
): Promise<{
  items: RelationshipHistoryItem[];
  total: number;
  page: number;
  totalPages: number;
}> {
  if (options.useDemoMode || !isApiConfigured()) {
    return { items: [], total: 0, page: 1, totalPages: 1 };
  }
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasAuthToken) {
    return { items: [], total: 0, page: 1, totalPages: 1 };
  }

  const { data } = await apiClient.get<{
    items: RelationshipHistoryItem[];
    total: number;
    page: number;
    totalPages: number;
  }>('/api/wallet-relationships/history', { params });

  return {
    items: data.items || [],
    total: data.total || 0,
    page: data.page || 1,
    totalPages: data.totalPages || 1,
  };
}

export async function getRelationshipAnalysisById(
  id: string,
  options: RelationshipServiceOptions = {}
): Promise<WalletRelationshipAnalysisResult> {
  ensureLiveRelationshipApiReady(options);
  const { data } = await apiClient.get<WalletRelationshipAnalysisResult>(
    `/api/wallet-relationships/${id}`
  );
  return data;
}

export async function getRelationshipGraph(
  id: string,
  params?: { depth?: number; riskCategory?: string; direction?: string },
  options: RelationshipServiceOptions = {}
): Promise<{ nodes: RelationshipNode[]; edges: RelationshipEdge[] }> {
  ensureLiveRelationshipApiReady(options);
  const { data } = await apiClient.get<{
    nodes: RelationshipNode[];
    edges: RelationshipEdge[];
  }>(`/api/wallet-relationships/${id}/graph`, { params });
  return { nodes: data.nodes || [], edges: data.edges || [] };
}

export async function getRelationshipCounterparties(
  id: string,
  params?: { page?: number; limit?: number; riskCategory?: string; search?: string },
  options: RelationshipServiceOptions = {}
): Promise<{ items: SharedCounterpartyRecord[]; total: number }> {
  ensureLiveRelationshipApiReady(options);
  const { data } = await apiClient.get<{
    items: SharedCounterpartyRecord[];
    total: number;
  }>(`/api/wallet-relationships/${id}/counterparties`, { params });
  return { items: data.items || [], total: data.total || 0 };
}

export async function getRelationshipPatterns(
  id: string,
  params?: { page?: number; limit?: number; severity?: string; patternType?: string },
  options: RelationshipServiceOptions = {}
): Promise<{ items: DetectedRelationshipPattern[]; total: number }> {
  ensureLiveRelationshipApiReady(options);
  const { data } = await apiClient.get<{
    items: DetectedRelationshipPattern[];
    total: number;
  }>(`/api/wallet-relationships/${id}/patterns`, { params });
  return { items: data.items || [], total: data.total || 0 };
}

export async function deleteRelationshipAnalysis(
  id: string,
  options: RelationshipServiceOptions = {}
): Promise<void> {
  ensureLiveRelationshipApiReady(options);
  await apiClient.delete(`/api/wallet-relationships/${id}`);
}
