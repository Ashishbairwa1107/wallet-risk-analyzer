import { apiClient, ApiError, isApiConfigured } from './api';
import { GlobalSearchParams, GlobalSearchResponse } from '@/types/search';

export interface SearchServiceOptions {
  useDemoMode?: boolean;
  signal?: AbortSignal;
}

export async function searchGlobal(
  params: GlobalSearchParams,
  options: SearchServiceOptions = {}
): Promise<GlobalSearchResponse> {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Global search queries persisted MongoDB records.',
      { isNotConfigured: true }
    );
  }

  if (options.useDemoMode) {
    throw new ApiError(
      'Demo Mode is active. Switch to API Mode to search persisted MongoDB records.',
      { isNotConfigured: true }
    );
  }

  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError('Authentication required. Please sign in to search your workspace records.', {
      status: 401,
    });
  }

  const queryParams: Record<string, string | number> = {
    q: params.q.trim(),
    type: params.type ?? 'all',
  };

  if (params.page) queryParams.page = params.page;
  if (params.limit) queryParams.limit = params.limit;
  if (params.chain && params.chain !== 'all') queryParams.chain = params.chain;
  if (params.riskCategory && params.riskCategory !== 'all') {
    queryParams.riskCategory = params.riskCategory;
  }
  if (params.status && params.status !== 'all') queryParams.status = params.status;

  const { data } = await apiClient.get<GlobalSearchResponse>('/api/search', {
    params: queryParams,
    signal: options.signal,
  });

  return data;
}
