import { apiClient, ApiError, isApiConfigured } from './api';
import {
  AnalysisHistoryItem,
  BlockchainNetworkId,
  CreateWatchlistPayload,
  UpdateWatchlistPayload,
  WatchlistDetailResponse,
  WatchlistEntry,
  WatchlistListResponse,
  WatchlistSummary,
} from '@/types/wallet';
import {
  PRIMARY_DEMO_WALLET,
  SECONDARY_DEMO_WALLET,
} from '@/data/demoData';
import { getAnalysisHistory } from './walletService';

export interface WatchlistQueryParams {
  search?: string;
  blockchain?: string;
  riskCategory?: string;
  sortBy?: 'createdAt' | 'lastAnalyzed' | 'riskScore';
  order?: 'asc' | 'desc';
}

export interface WatchlistServiceOptions {
  useDemoMode?: boolean;
}

const RECENTLY_ADDED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Ephemeral in-memory seed for explicit Demo Mode previews only (never used when API mode is active)
let demoWatchlistStore: Array<{
  id: string;
  walletAddress: string;
  addressType?: 'wallet' | 'contract';
  contractName?: string;
  blockchain: BlockchainNetworkId;
  label: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}> = [
  {
    id: 'wl-demo-1',
    walletAddress: PRIMARY_DEMO_WALLET.toLowerCase(),
    blockchain: 'ethereum',
    label: 'Sample Pass-Through Wallet',
    notes: 'Illustrative high-risk pass-through profile for Demo Mode preview.',
    createdAt: '2026-12-01T10:20:00Z',
    updatedAt: '2026-12-01T10:20:00Z',
  },
  {
    id: 'wl-demo-2',
    walletAddress: SECONDARY_DEMO_WALLET.toLowerCase(),
    blockchain: 'ethereum',
    label: 'Sample DeFi Relay Exposure',
    notes: 'Illustrative medium-risk profile with indirect relay link.',
    createdAt: '2026-11-30T16:45:00Z',
    updatedAt: '2026-11-30T16:45:00Z',
  },
];

function enrichDemoEntries(
  entries: typeof demoWatchlistStore,
  history: AnalysisHistoryItem[]
): WatchlistEntry[] {
  return entries.map((doc) => {
    const matching = history
      .filter(
        (h) =>
          h.walletAddress.toLowerCase() === doc.walletAddress.toLowerCase() &&
          h.chain === doc.blockchain
      )
      .sort(
        (a, b) =>
          new Date(b.analyzedAt).getTime() - new Date(a.analyzedAt).getTime()
      );
    const latest = matching[0] ?? null;

    return {
      id: doc.id,
      walletAddress: doc.walletAddress,
      addressType: doc.addressType || 'wallet',
      contractName: doc.contractName || '',
      blockchain: doc.blockchain,
      chain: doc.blockchain,
      label: doc.label,
      notes: doc.notes,
      monitoringStatus: 'manual',
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      addedAt: doc.createdAt,
      analysisCount: matching.length,
      lastAnalyzedAt: latest ? latest.analyzedAt : null,
      latestRiskScore: latest ? latest.riskScore : null,
      latestRiskCategory: latest ? latest.riskCategory : null,
      latestAnalysisId: latest ? latest.analysisId : null,
      latestAnalysis: latest
        ? {
            analysisId: latest.analysisId,
            riskScore: latest.riskScore,
            riskCategory: latest.riskCategory,
            analyzedAt: latest.analyzedAt,
            totalTransactions: latest.totalTransactions,
            analysisSource: 'demo',
          }
        : null,
      status: latest ? 'Analyzed' : 'Not Analyzed',
    };
  });
}

function computeDemoSummary(items: WatchlistEntry[]): WatchlistSummary {
  const cutoff = Date.now() - RECENTLY_ADDED_WINDOW_MS;
  return {
    totalSaved: items.length,
    highCriticalRisk: items.filter(
      (i) => i.latestRiskCategory === 'High' || i.latestRiskCategory === 'Critical'
    ).length,
    notAnalyzed: items.filter((i) => !i.latestAnalysis).length,
    recentlyAdded: items.filter((i) => new Date(i.createdAt).getTime() >= cutoff).length,
  };
}

function requireApiOrDemo(options: WatchlistServiceOptions): boolean {
  if (!options.useDemoMode && isApiConfigured()) {
    return true;
  }
  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode or configure your backend server.',
      { isNotConfigured: true }
    );
  }
  return false;
}

export async function listWatchlist(
  params: WatchlistQueryParams = {},
  options: WatchlistServiceOptions = {}
): Promise<WatchlistListResponse> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<WatchlistListResponse>('/api/watchlist', {
      params,
    });
    return data;
  }

  const history = await getAnalysisHistory({ useDemoMode: true });
  const enriched = enrichDemoEntries(demoWatchlistStore, history);
  const summary = computeDemoSummary(enriched);

  const search = params.search?.trim().toLowerCase() ?? '';
  const chainFilter = params.blockchain?.trim().toLowerCase() ?? '';
  const riskFilter = params.riskCategory?.trim() ?? '';
  const sortBy = params.sortBy ?? 'createdAt';
  const order = params.order === 'asc' ? 1 : -1;

  const filtered = enriched
    .filter((item) => {
      if (chainFilter && chainFilter !== 'all' && item.blockchain !== chainFilter) {
        return false;
      }
      if (riskFilter && riskFilter !== 'All') {
        if (riskFilter === 'Not Analyzed') {
          if (item.latestAnalysis !== null) return false;
        } else if (item.latestRiskCategory !== riskFilter) {
          return false;
        }
      }
      if (search) {
        const matchAddr = item.walletAddress.toLowerCase().includes(search);
        const matchLabel = item.label.toLowerCase().includes(search);
        if (!matchAddr && !matchLabel) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'riskScore') {
        if (a.latestRiskScore === null && b.latestRiskScore === null) return 0;
        if (a.latestRiskScore === null) return 1;
        if (b.latestRiskScore === null) return -1;
        return (a.latestRiskScore - b.latestRiskScore) * order;
      }
      if (sortBy === 'lastAnalyzed') {
        if (!a.lastAnalyzedAt && !b.lastAnalyzedAt) return 0;
        if (!a.lastAnalyzedAt) return 1;
        if (!b.lastAnalyzedAt) return -1;
        return (
          (new Date(a.lastAnalyzedAt).getTime() - new Date(b.lastAnalyzedAt).getTime()) * order
        );
      }
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * order;
    });

  return {
    success: true,
    total: filtered.length,
    summary,
    items: filtered,
  };
}

export async function getWatchlistEntryById(
  id: string,
  options: WatchlistServiceOptions = {}
): Promise<WatchlistDetailResponse> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<WatchlistDetailResponse>(`/api/watchlist/${id}`);
    return data;
  }

  const found = demoWatchlistStore.find((item) => item.id === id);
  if (!found) {
    throw new ApiError('Watchlist entry not found.', { status: 404 });
  }

  const history = await getAnalysisHistory({ useDemoMode: true });
  const [item] = enrichDemoEntries([found], history);
  const recentAnalyses = history
    .filter(
      (h) =>
        h.walletAddress.toLowerCase() === found.walletAddress.toLowerCase() &&
        h.chain === found.blockchain
    )
    .sort((a, b) => new Date(b.analyzedAt).getTime() - new Date(a.analyzedAt).getTime());

  return {
    success: true,
    item,
    recentAnalyses,
  };
}

export async function createWatchlistEntry(
  payload: CreateWatchlistPayload,
  options: WatchlistServiceOptions = {}
): Promise<WatchlistEntry> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.post<{ success: boolean; item: WatchlistEntry }>(
      '/api/watchlist',
      payload
    );
    return data.item;
  }

  const normalized = payload.walletAddress.trim().toLowerCase();
  const exists = demoWatchlistStore.some(
    (item) =>
      item.walletAddress.toLowerCase() === normalized &&
      item.blockchain === payload.blockchain
  );
  if (exists) {
    throw new ApiError(
      'This wallet is already saved in your watchlist for the selected blockchain network.',
      { status: 409 }
    );
  }

  const now = new Date().toISOString();
  const newDoc = {
    id: `wl-demo-${Date.now()}`,
    walletAddress: normalized,
    addressType: payload.addressType || 'wallet',
    contractName: payload.contractName?.trim() ?? '',
    blockchain: payload.blockchain,
    label: payload.label?.trim() ?? '',
    notes: payload.notes?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
  demoWatchlistStore = [newDoc, ...demoWatchlistStore];

  const history = await getAnalysisHistory({ useDemoMode: true });
  return enrichDemoEntries([newDoc], history)[0];
}

export async function updateWatchlistEntry(
  id: string,
  payload: UpdateWatchlistPayload,
  options: WatchlistServiceOptions = {}
): Promise<WatchlistEntry> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.put<{ success: boolean; item: WatchlistEntry }>(
      `/api/watchlist/${id}`,
      payload
    );
    return data.item;
  }

  const target = demoWatchlistStore.find((item) => item.id === id);
  if (!target) {
    throw new ApiError('Watchlist entry not found.', { status: 404 });
  }

  const updated = {
    ...target,
    label: payload.label !== undefined ? payload.label.trim() : target.label,
    notes: payload.notes !== undefined ? payload.notes.trim() : target.notes,
    updatedAt: new Date().toISOString(),
  };
  demoWatchlistStore = demoWatchlistStore.map((item) => (item.id === id ? updated : item));

  const history = await getAnalysisHistory({ useDemoMode: true });
  return enrichDemoEntries([updated], history)[0];
}

export async function deleteWatchlistEntry(
  id: string,
  options: WatchlistServiceOptions = {}
): Promise<void> {
  if (requireApiOrDemo(options)) {
    await apiClient.delete(`/api/watchlist/${id}`);
    return;
  }

  const exists = demoWatchlistStore.some((item) => item.id === id);
  if (!exists) {
    throw new ApiError('Watchlist entry not found.', { status: 404 });
  }
  demoWatchlistStore = demoWatchlistStore.filter((item) => item.id !== id);
}
