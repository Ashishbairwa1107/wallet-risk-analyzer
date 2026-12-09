import { apiClient, ApiError, isApiConfigured } from './api';
import {
  BlockchainNetworkId,
  FundFlowHistoryItem,
  FundFlowTraceRequest,
  FundFlowTraceResult,
} from '@/types/wallet';

export interface FundFlowServiceOptions {
  useDemoMode?: boolean;
}

function ensureLiveApiReady(options: FundFlowServiceOptions): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Fund Flow Tracing requires a live backend and blockchain provider to trace real on-chain transactions.',
      { isNotConfigured: true }
    );
  }
  if (options.useDemoMode) {
    throw new ApiError(
      'Demo Mode is currently enabled. Fund Flow Tracing does not fabricate sample wallet graphs — switch to API Mode to trace real on-chain transactions.',
      { isNotConfigured: true }
    );
  }
}

export async function traceFundFlow(
  payload: FundFlowTraceRequest,
  options: FundFlowServiceOptions = {}
): Promise<FundFlowTraceResult> {
  ensureLiveApiReady(options);
  const { data } = await apiClient.post<FundFlowTraceResult>('/api/fund-flow/trace', payload);
  return data;
}

export async function getFundFlowHistory(
  params?: { sourceWallet?: string; blockchain?: BlockchainNetworkId; limit?: number },
  options: FundFlowServiceOptions = {}
): Promise<FundFlowHistoryItem[]> {
  if (options.useDemoMode || !isApiConfigured()) {
    return [];
  }
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasAuthToken) return [];

  const { data } = await apiClient.get<{ items: FundFlowHistoryItem[] }>(
    '/api/fund-flow/history',
    { params }
  );
  return data.items || [];
}

export async function getFundFlowById(
  traceId: string,
  options: FundFlowServiceOptions = {}
): Promise<FundFlowTraceResult> {
  ensureLiveApiReady(options);
  const { data } = await apiClient.get<FundFlowTraceResult>(`/api/fund-flow/${traceId}`);
  return data;
}

export async function deleteFundFlowTrace(
  traceId: string,
  options: FundFlowServiceOptions = {}
): Promise<void> {
  ensureLiveApiReady(options);
  await apiClient.delete(`/api/fund-flow/${traceId}`);
}
