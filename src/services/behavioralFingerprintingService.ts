import { apiClient } from './api';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  BehavioralDeviationRecord,
  ComparisonPeriodPreset,
  CounterpartyRecord,
  FingerprintComparisonResponse,
  FingerprintHistoryItem,
  WalletBehavioralFingerprintRecord,
} from '@/types/behavioralFingerprinting';

export interface GenerateFingerprintParams {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  period?: ComparisonPeriodPreset;
  startDate?: string;
  endDate?: string;
  baselineStartDate?: string;
  baselineEndDate?: string;
  asset?: string;
  timezone?: string;
  refreshFromChain?: boolean;
  force?: boolean;
}

export async function generateBehavioralFingerprint(params: GenerateFingerprintParams) {
  const { walletAddress, ...body } = params;
  const res = await apiClient.post<{
    success: boolean;
    status: string;
    duplicatePrevented: boolean;
    message: string;
    fingerprint: WalletBehavioralFingerprintRecord | null;
    deviations: BehavioralDeviationRecord[];
  }>(`/api/behavioral-fingerprinting/${encodeURIComponent(walletAddress)}/generate`, body);
  return res.data;
}

export async function getBehavioralFingerprint(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  version?: number;
}) {
  const res = await apiClient.get<{
    success: boolean;
    found: boolean;
    message?: string;
    fingerprint: WalletBehavioralFingerprintRecord | null;
    deviations: BehavioralDeviationRecord[];
  }>(`/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}`, {
    params: {
      blockchain: params.blockchain || 'ethereum',
      ...(params.version ? { version: params.version } : {}),
    },
  });
  return res.data;
}

export async function compareBehavioralFingerprint(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  period?: ComparisonPeriodPreset;
  startDate?: string;
  endDate?: string;
  baselineStartDate?: string;
  baselineEndDate?: string;
  asset?: string;
  timezone?: string;
}) {
  const res = await apiClient.get<FingerprintComparisonResponse>(
    `/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/compare`,
    {
      params: {
        blockchain: params.blockchain || 'ethereum',
        period: params.period || '30d',
        ...(params.startDate ? { startDate: params.startDate } : {}),
        ...(params.endDate ? { endDate: params.endDate } : {}),
        ...(params.baselineStartDate ? { baselineStartDate: params.baselineStartDate } : {}),
        ...(params.baselineEndDate ? { baselineEndDate: params.baselineEndDate } : {}),
        ...(params.asset ? { asset: params.asset } : {}),
        ...(params.timezone ? { timezone: params.timezone } : {}),
      },
    }
  );
  return res.data;
}

export async function getBehavioralDeviations(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  category?: string;
  severity?: string;
  methodology?: string;
  version?: number;
  page?: number;
  limit?: number;
}) {
  const res = await apiClient.get<{
    success: boolean;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    items: BehavioralDeviationRecord[];
  }>(`/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/deviations`, {
    params: {
      blockchain: params.blockchain || 'ethereum',
      ...(params.category && params.category !== 'all' ? { category: params.category } : {}),
      ...(params.severity && params.severity !== 'all' ? { severity: params.severity } : {}),
      ...(params.methodology && params.methodology !== 'all' ? { methodology: params.methodology } : {}),
      ...(params.version ? { version: params.version } : {}),
      page: params.page || 1,
      limit: params.limit || 25,
    },
  });
  return res.data;
}

export async function getBehavioralCounterparties(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  search?: string;
  direction?: string;
  asset?: string;
  page?: number;
  limit?: number;
}) {
  const res = await apiClient.get<{
    success: boolean;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    items: CounterpartyRecord[];
    disclaimer: string;
  }>(`/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/counterparties`, {
    params: {
      blockchain: params.blockchain || 'ethereum',
      ...(params.search ? { search: params.search } : {}),
      ...(params.direction && params.direction !== 'all' ? { direction: params.direction } : {}),
      ...(params.asset ? { asset: params.asset } : {}),
      page: params.page || 1,
      limit: params.limit || 15,
    },
  });
  return res.data;
}

export async function getBehavioralFingerprintHistory(params: {
  walletAddress: string;
  blockchain?: BlockchainNetworkId;
  page?: number;
  limit?: number;
}) {
  const res = await apiClient.get<{
    success: boolean;
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    items: FingerprintHistoryItem[];
  }>(`/api/behavioral-fingerprinting/${encodeURIComponent(params.walletAddress)}/history`, {
    params: {
      blockchain: params.blockchain || 'ethereum',
      page: params.page || 1,
      limit: params.limit || 20,
    },
  });
  return res.data;
}

export async function listBehavioralFingerprints(params?: {
  blockchain?: BlockchainNetworkId;
  limit?: number;
}) {
  const res = await apiClient.get<{
    success: boolean;
    items: Array<{
      _id: string;
      walletAddress: string;
      blockchain: BlockchainNetworkId;
      fingerprintVersion: number;
      totalTransactions: number;
      primaryAsset: string;
      deviationScore: { score: number | null; label: string } | null;
      deviationSummary: { totalDeviations: number; highOrCritical: number; status: string };
      dataCoverage: { status: string };
      generatedAt: string;
    }>;
  }>('/api/behavioral-fingerprinting', { params });
  return res.data;
}

export async function listRecentBehavioralDeviations(limit = 20) {
  const res = await apiClient.get<{
    success: boolean;
    items: Array<{
      detectionId: string;
      walletAddress: string;
      blockchain: BlockchainNetworkId;
      fingerprintVersion: number;
      category: string;
      title: string;
      severity: string;
      methodology: string;
      detectedAt: string;
    }>;
  }>('/api/behavioral-fingerprinting/deviations/recent', { params: { limit } });
  return res.data;
}
