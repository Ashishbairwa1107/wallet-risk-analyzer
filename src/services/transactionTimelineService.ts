import { apiClient, ApiError, isApiConfigured } from './api';
import {
  OnChainTxDetailResponse,
  TransactionTimelineQuery,
  TransactionTimelineResponse,
} from '@/types/transactionTimeline';
import { BlockchainNetworkId } from '@/types/wallet';

function buildParams(query: TransactionTimelineQuery): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = {
    blockchain: query.blockchain,
  };

  if (query.range) params.range = query.range;
  if (query.startDate) params.startDate = query.startDate;
  if (query.endDate) params.endDate = query.endDate;
  if (query.minAmount !== undefined && query.minAmount !== '') params.minAmount = query.minAmount;
  if (query.maxAmount !== undefined && query.maxAmount !== '') params.maxAmount = query.maxAmount;
  if (query.direction && query.direction !== 'all') params.direction = query.direction;
  if (query.status && query.status !== 'all') params.status = query.status;
  if (query.asset && query.asset !== 'ALL') params.asset = query.asset;
  if (query.search && query.search.trim()) params.search = query.search.trim();
  if (query.suspiciousOnly) params.suspiciousOnly = true;
  if (query.sortOrder) params.sortOrder = query.sortOrder;
  if (query.page) params.page = query.page;
  if (query.limit) params.limit = query.limit;
  if (query.refresh) params.refresh = true;

  return params;
}

export async function fetchTransactionTimeline(
  walletAddress: string,
  query: TransactionTimelineQuery
): Promise<TransactionTimelineResponse> {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. The Advanced Transaction Timeline requires live or stored backend blockchain data.',
      { isNotConfigured: true }
    );
  }

  const { data } = await apiClient.get<TransactionTimelineResponse>(
    `/api/transaction-timeline/${encodeURIComponent(walletAddress.trim())}`,
    { params: buildParams(query) }
  );
  return data;
}

export async function fetchOnChainTransactionDetail(
  walletAddress: string,
  txHash: string,
  blockchain: BlockchainNetworkId
): Promise<OnChainTxDetailResponse> {
  if (!isApiConfigured()) {
    return {
      success: false,
      walletAddress,
      blockchain,
      txHash,
      explorerUrl: null,
      available: false,
      reason: 'Backend API is not configured.',
    };
  }

  const { data } = await apiClient.get<OnChainTxDetailResponse>(
    `/api/transaction-timeline/${encodeURIComponent(walletAddress.trim())}/tx/${encodeURIComponent(txHash.trim())}`,
    { params: { blockchain } }
  );
  return data;
}
