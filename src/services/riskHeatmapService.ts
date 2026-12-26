import { apiClient, ApiError, isApiConfigured } from './api';
import {
  AnomalyHeatmapResponse,
  CellDetailsResponse,
  ClusterHeatmapResponse,
  DrillDownTarget,
  ExportPdfResponse,
  HeatmapFilterState,
  HeatmapOverviewResponse,
  TimeHeatmapResponse,
  VolumeHeatmapResponse,
  WalletHeatmapMetric,
  WalletHeatmapResponse,
  WalletHeatmapSortBy,
} from '@/types/riskHeatmap';

function ensureHeatmapReady(): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Risk Heatmap requires the live backend and MongoDB.',
      { isNotConfigured: true }
    );
  }
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError('Authentication required. Please sign in to view the Risk Heatmap.', {
      status: 401,
    });
  }
}

export function buildHeatmapParams(
  filters: HeatmapFilterState,
  extra: Record<string, string | number | boolean | undefined> = {}
): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = {
    blockchain: filters.blockchain || 'all',
    datePreset: filters.datePreset || 'all',
    direction: filters.direction || 'all',
    riskCategory: filters.riskCategory || 'all',
    interval: filters.interval || 'day',
    asset: filters.asset || 'ALL',
    timezone: filters.timezone || 'UTC',
  };

  if (filters.datePreset === 'custom' || filters.startDate) {
    if (filters.startDate) params.startDate = filters.startDate;
  }
  if (filters.datePreset === 'custom' || filters.endDate) {
    if (filters.endDate) params.endDate = filters.endDate;
  }
  if (filters.minAmount.trim() !== '') params.minAmount = filters.minAmount.trim();
  if (filters.maxAmount.trim() !== '') params.maxAmount = filters.maxAmount.trim();
  if (filters.unusualOnly) params.unusualOnly = true;
  if (filters.activityType && filters.activityType !== 'all') {
    params.activityType = filters.activityType;
  }
  if (filters.wallets.length > 0) params.wallets = filters.wallets.join(',');
  if (filters.clusterIds.length > 0) params.clusterIds = filters.clusterIds.join(',');
  if (filters.search.trim()) params.search = filters.search.trim();

  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== '') {
      params[k] = v;
    }
  }
  return params;
}

export async function fetchHeatmapOverview(
  filters: HeatmapFilterState
): Promise<HeatmapOverviewResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<HeatmapOverviewResponse>('/api/risk-heatmap/overview', {
    params: buildHeatmapParams(filters),
  });
  return data;
}

export async function fetchTimeHeatmap(
  filters: HeatmapFilterState
): Promise<TimeHeatmapResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<TimeHeatmapResponse>('/api/risk-heatmap/time', {
    params: buildHeatmapParams(filters),
  });
  return data;
}

export async function fetchVolumeHeatmap(
  filters: HeatmapFilterState
): Promise<VolumeHeatmapResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<VolumeHeatmapResponse>('/api/risk-heatmap/volume', {
    params: buildHeatmapParams(filters),
  });
  return data;
}

export async function fetchWalletHeatmap(
  filters: HeatmapFilterState,
  options: {
    metric: WalletHeatmapMetric;
    sortBy: WalletHeatmapSortBy;
    sortOrder: 'asc' | 'desc';
    page: number;
    limit: number;
  }
): Promise<WalletHeatmapResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<WalletHeatmapResponse>('/api/risk-heatmap/wallets', {
    params: buildHeatmapParams(filters, options),
  });
  return data;
}

export async function fetchClusterHeatmap(
  filters: HeatmapFilterState
): Promise<ClusterHeatmapResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<ClusterHeatmapResponse>('/api/risk-heatmap/clusters', {
    params: buildHeatmapParams(filters),
  });
  return data;
}

export async function fetchAnomalyHeatmap(
  filters: HeatmapFilterState
): Promise<AnomalyHeatmapResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<AnomalyHeatmapResponse>('/api/risk-heatmap/anomalies', {
    params: buildHeatmapParams(filters),
  });
  return data;
}

export async function fetchCellDetails(
  filters: HeatmapFilterState,
  target: DrillDownTarget,
  page = 1,
  limit = 15
): Promise<CellDetailsResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.get<CellDetailsResponse>('/api/risk-heatmap/cell-details', {
    params: buildHeatmapParams(filters, {
      dimension: target.dimension,
      periodKey: target.periodKey,
      weekday: target.weekday,
      hour: target.hour,
      cellAsset: target.cellAsset,
      cellWallet: target.cellWallet,
      cellClusterId: target.cellClusterId,
      category: target.category,
      page,
      limit,
    }),
  });
  return data;
}

export async function exportHeatmapCsv(
  filters: HeatmapFilterState,
  section: 'summary' | 'time' | 'volume' | 'wallets' | 'clusters' | 'anomalies'
): Promise<string> {
  ensureHeatmapReady();
  const response = await apiClient.get<Blob>('/api/risk-heatmap/export/csv', {
    params: buildHeatmapParams(filters, { section }),
    responseType: 'blob',
    timeout: 60000,
  });

  const disposition = response.headers['content-disposition'] as string | undefined;
  let fileName = `risk-heatmap-${section}.csv`;
  if (disposition) {
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    if (match && match[1]) fileName = match[1];
  }

  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return fileName;
}

export async function exportHeatmapPdf(
  filters: HeatmapFilterState,
  options: {
    section: 'summary' | 'time' | 'volume' | 'wallets' | 'clusters' | 'anomalies';
    registerIntegrity: boolean;
    caseId?: string;
  }
): Promise<ExportPdfResponse> {
  ensureHeatmapReady();
  const { data } = await apiClient.post<ExportPdfResponse>(
    '/api/risk-heatmap/export/pdf',
    {
      section: options.section,
      registerIntegrity: options.registerIntegrity,
      caseId: options.caseId?.trim() || null,
      filters: buildHeatmapParams(filters),
    },
    { timeout: 60000 }
  );
  return data;
}
