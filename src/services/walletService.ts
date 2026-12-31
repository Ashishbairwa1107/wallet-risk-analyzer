import { apiClient, ApiError, isApiConfigured } from './api';
import {
  AnalysisHistoryItem,
  AnalyzeWalletRequest,
  BehavioralTimelineFilterState,
  BehavioralTimelineResult,
  BlockchainNetworkId,
  DashboardMetrics,
  ReportRecord,
  RiskThresholds,
  SystemHealthResponse,
  TransactionRecord,
  WalletAnalysisResult,
  WalletComparisonResult,
  WalletIntelligenceProfileHistoryItem,
  WalletIntelligenceProfileRequest,
  WalletIntelligenceProfileResult,
} from '@/types/wallet';
import {
  createDemoResultForAddress,
  DEMO_ANALYSES,
  DEMO_DASHBOARD_METRICS,
  DEMO_HISTORY_ITEMS,
  DEMO_REPORTS,
  LOW_RISK_DEMO_WALLET,
  PRIMARY_DEMO_WALLET,
} from '@/data/demoData';
import { classifyRiskScore, DEFAULT_RISK_THRESHOLDS } from '@/utils/formatters';
import { buildBehavioralTimeline } from '@/utils/behavioralTimeline';
import { buildDemoIntelligenceProfile } from '@/utils/intelligenceProfile';
import { generateWalletAnalysisPdf } from '@/utils/pdfReport';

const SAVED_HISTORY_KEY = 'wra_saved_demo_history';
const SAVED_ANALYSES_KEY = 'wra_saved_demo_analyses';

function loadLocalSavedAnalyses(): Record<string, WalletAnalysisResult> {
  try {
    const raw = localStorage.getItem(SAVED_ANALYSES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, WalletAnalysisResult>) : {};
  } catch {
    return {};
  }
}

function loadLocalHistory(): AnalysisHistoryItem[] {
  try {
    const raw = localStorage.getItem(SAVED_HISTORY_KEY);
    if (raw) {
      return JSON.parse(raw) as AnalysisHistoryItem[];
    }
  } catch {
    // ignore storage errors
  }
  return DEMO_HISTORY_ITEMS;
}

function saveLocalHistory(items: AnalysisHistoryItem[]): void {
  try {
    localStorage.setItem(SAVED_HISTORY_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function applyThresholds(
  result: WalletAnalysisResult,
  thresholds: RiskThresholds
): WalletAnalysisResult {
  return {
    ...result,
    riskCategory: classifyRiskScore(result.riskScore, thresholds),
  };
}

export interface ServiceOptions {
  useDemoMode?: boolean;
  thresholds?: RiskThresholds;
}

export async function analyzeWallet(
  payload: AnalyzeWalletRequest,
  options: ServiceOptions = {}
): Promise<WalletAnalysisResult> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;

  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.post<WalletAnalysisResult>('/api/wallet/analyze', payload);
    return applyThresholds({ ...data, dataSource: 'backend' }, thresholds);
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative results.',
      { isNotConfigured: true }
    );
  }

  // Explicit Demo Mode
  const demo = createDemoResultForAddress(payload.wallet_address, payload.chain);
  return applyThresholds(demo, thresholds);
}

export async function getWalletAnalysisById(
  analysisId: string,
  options: ServiceOptions = {}
): Promise<WalletAnalysisResult> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;

  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<WalletAnalysisResult>(`/api/wallet/${analysisId}`);
    return applyThresholds({ ...data, dataSource: 'backend' }, thresholds);
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative records.',
      { isNotConfigured: true }
    );
  }

  const saved = loadLocalSavedAnalyses();
  if (saved[analysisId]) {
    return applyThresholds(saved[analysisId], thresholds);
  }

  const match = Object.values(DEMO_ANALYSES).find((a) => a.analysisId === analysisId);
  if (match) {
    return applyThresholds(match, thresholds);
  }

  // Match history items without bespoke details back to deterministic demo result
  const historyMatch = loadLocalHistory().find((h) => h.analysisId === analysisId);
  if (historyMatch) {
    const generated = createDemoResultForAddress(historyMatch.walletAddress, historyMatch.chain);
    return applyThresholds(
      {
        ...generated,
        analysisId: historyMatch.analysisId,
        riskScore: historyMatch.riskScore,
        analyzedAt: historyMatch.analyzedAt,
      },
      thresholds
    );
  }

  throw new ApiError(`Analysis record "${analysisId}" was not found.`, { status: 404 });
}

export async function getAnalysisHistory(
  options: ServiceOptions = {}
): Promise<AnalysisHistoryItem[]> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;

  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<AnalysisHistoryItem[]>('/api/wallet/history');
    return data.map((item) => ({
      ...item,
      dataSource: 'backend',
      riskCategory: classifyRiskScore(item.riskScore, thresholds),
    }));
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative history.',
      { isNotConfigured: true }
    );
  }

  return loadLocalHistory().map((item) => ({
    ...item,
    riskCategory: classifyRiskScore(item.riskScore, thresholds),
  }));
}

export async function saveAnalysisLocally(result: WalletAnalysisResult): Promise<void> {
  const saved = loadLocalSavedAnalyses();
  saved[result.analysisId] = result;
  try {
    localStorage.setItem(SAVED_ANALYSES_KEY, JSON.stringify(saved));
  } catch {
    // ignore
  }

  const history = loadLocalHistory();
  const existingIdx = history.findIndex((h) => h.analysisId === result.analysisId);
  const entry: AnalysisHistoryItem = {
    analysisId: result.analysisId,
    walletAddress: result.walletAddress,
    chain: result.chain,
    riskScore: result.riskScore,
    riskCategory: result.riskCategory,
    analyzedAt: result.analyzedAt,
    totalTransactions: result.totalTransactions,
    dataSource: result.dataSource,
  };

  if (existingIdx >= 0) {
    history[existingIdx] = entry;
  } else {
    history.unshift(entry);
  }
  saveLocalHistory(history);
}

export async function deleteAnalysisRecord(
  analysisId: string,
  options: ServiceOptions = {}
): Promise<void> {
  if (!options.useDemoMode && isApiConfigured()) {
    await apiClient.delete(`/api/wallet/${analysisId}`);
    return;
  }

  const filtered = loadLocalHistory().filter((item) => item.analysisId !== analysisId);
  saveLocalHistory(filtered);
}

export async function compareWallets(
  walletA: string,
  walletB: string,
  chain: BlockchainNetworkId,
  options: ServiceOptions = {}
): Promise<WalletComparisonResult> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;

  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.post<WalletComparisonResult>('/api/wallet/compare', {
      wallet_a: walletA,
      wallet_b: walletB,
      chain,
    });
    return {
      ...data,
      walletA: applyThresholds(data.walletA, thresholds),
      walletB: applyThresholds(data.walletB, thresholds),
      dataSource: 'backend',
    };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL is not configured. Enable Demo Mode to run an illustrative comparison.',
      { isNotConfigured: true }
    );
  }

  const resA = applyThresholds(createDemoResultForAddress(walletA, chain), thresholds);
  const resB = applyThresholds(createDemoResultForAddress(walletB, chain), thresholds);

  const scoreDiff = Math.abs(resA.riskScore - resB.riskScore);
  const higher = resA.riskScore >= resB.riskScore ? 'Wallet A' : 'Wallet B';

  const behavioralSummary = [
    `${higher} exhibits a higher illustrative risk score (${Math.max(resA.riskScore, resB.riskScore)} vs ${Math.min(resA.riskScore, resB.riskScore)}, difference of ${scoreDiff} points).`,
    `Transaction activity: Wallet A has ${resA.totalTransactions} transfers across ${resA.uniqueCounterparties} counterparties, while Wallet B has ${resB.totalTransactions} transfers across ${resB.uniqueCounterparties} counterparties.`,
    `Flagged counterparty exposure: Wallet A has ${resA.networkGraph.nodes.filter((n) => n.role === 'flagged').length} flagged entity link(s) compared to ${resB.networkGraph.nodes.filter((n) => n.role === 'flagged').length} for Wallet B in this illustrative dataset.`,
  ];

  return {
    walletA: resA,
    walletB: resB,
    behavioralSummary,
    dataSource: 'demo',
  };
}

export async function getDashboardMetrics(
  options: ServiceOptions & { range?: 'all' | '7d' | '30d' | '90d' } = {}
): Promise<DashboardMetrics> {
  if (!options.useDemoMode && isApiConfigured()) {
    const params =
      options.range && options.range !== 'all' ? { range: options.range } : undefined;
    const { data } = await apiClient.get<DashboardMetrics>('/api/dashboard/metrics', { params });
    return { ...data, dataSource: 'backend' };
  }
  return DEMO_DASHBOARD_METRICS;
}

export async function getReportsList(options: ServiceOptions = {}): Promise<ReportRecord[]> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;

  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<ReportRecord[]>('/api/wallet/reports');
    return data.map((r) => ({
      ...r,
      dataSource: 'backend',
      riskCategory: classifyRiskScore(r.riskScore, thresholds),
    }));
  }

  const history = loadLocalHistory();
  if (history.length > 0) {
    return history.map((item, idx) => ({
      reportId: `rep-${idx + 1}`,
      analysisId: item.analysisId,
      reportName: `Risk Assessment — ${item.walletAddress.slice(0, 8)}...${item.walletAddress.slice(-4)}`,
      walletAddress: item.walletAddress,
      chain: item.chain,
      analyzedAt: item.analyzedAt,
      riskScore: item.riskScore,
      riskCategory: classifyRiskScore(item.riskScore, thresholds),
      dataSource: item.dataSource,
    }));
  }

  return DEMO_REPORTS;
}

export async function downloadWalletReportPdf(
  analysisId: string,
  options: ServiceOptions = {}
): Promise<void> {
  if (!options.useDemoMode && isApiConfigured()) {
    const response = await apiClient.get(`/api/wallet/report/${analysisId}`, {
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `wallet-risk-report-${analysisId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return;
  }

  const result = await getWalletAnalysisById(analysisId, {
    useDemoMode: true,
    thresholds: options.thresholds,
  });
  generateWalletAnalysisPdf(result);
}

/**
 * Fetches live backend + ML microservice health & evaluation metrics from /api/health.
 * Returns null if VITE_API_BASE_URL is not configured (never invents metrics).
 */
export async function getSystemHealth(): Promise<SystemHealthResponse | null> {
  if (!isApiConfigured()) {
    return null;
  }
  const { data } = await apiClient.get<SystemHealthResponse>('/api/health');
  return data;
}

export interface ExplorerTransactionItem extends TransactionRecord {
  analysisId: string;
  walletAddress: string;
  chain: BlockchainNetworkId;
  dataSource: 'backend' | 'demo';
}

/**
 * Aggregates transaction records from already-evaluated analyses (local/demo or backend history)
 * for the Transaction Explorer without fabricating transactions.
 */
export async function getExplorerTransactions(
  options: ServiceOptions = {}
): Promise<ExplorerTransactionItem[]> {
  const thresholds = options.thresholds ?? DEFAULT_RISK_THRESHOLDS;
  const collected: ExplorerTransactionItem[] = [];
  const seenKey = new Set<string>();

  const pushAnalysis = (analysis: WalletAnalysisResult) => {
    for (const tx of analysis.transactions) {
      const key = `${analysis.analysisId}:${tx.hash}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      collected.push({
        ...tx,
        analysisId: analysis.analysisId,
        walletAddress: analysis.walletAddress,
        chain: analysis.chain,
        dataSource: analysis.dataSource,
      });
    }
  };

  if (!options.useDemoMode && isApiConfigured()) {
    const history = await getAnalysisHistory({ useDemoMode: false, thresholds });
    const recentSlice = history.slice(0, 10);
    const details = await Promise.allSettled(
      recentSlice.map((item) =>
        getWalletAnalysisById(item.analysisId, { useDemoMode: false, thresholds })
      )
    );
    for (const res of details) {
      if (res.status === 'fulfilled') {
        pushAnalysis(res.value);
      }
    }
    return collected.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }

  // Demo / local mode: combine locally saved analyses and illustrative demo templates
  const saved = loadLocalSavedAnalyses();
  Object.values(saved).forEach(pushAnalysis);
  Object.values(DEMO_ANALYSES).forEach(pushAnalysis);

  return collected.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export interface BehavioralTimelineParams {
  analysisId: string;
  transactions: TransactionRecord[];
  symbol: string;
  dataSource: 'backend' | 'demo';
  filter: BehavioralTimelineFilterState;
}

/**
 * Fetches server-aggregated behavioral timeline for persisted backend analyses,
 * or computes it deterministically from observed transactions for demo/ephemeral runs.
 */
export async function getBehavioralTimeline(
  params: BehavioralTimelineParams,
  options: ServiceOptions = {}
): Promise<BehavioralTimelineResult> {
  const { analysisId, transactions, symbol, dataSource, filter } = params;
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));

  const canUseBackendEndpoint =
    !options.useDemoMode &&
    dataSource === 'backend' &&
    isApiConfigured() &&
    OBJECT_ID_REGEX.test(analysisId) &&
    hasAuthToken;

  if (canUseBackendEndpoint) {
    const query: Record<string, string> = {
      range: filter.rangePreset,
      txFilter: filter.txFilter,
    };
    if (filter.rangePreset === 'custom' && filter.customStart && filter.customEnd) {
      query.startDate = filter.customStart;
      query.endDate = filter.customEnd;
    }

    const { data } = await apiClient.get<BehavioralTimelineResult>(
      `/api/wallet/${analysisId}/timeline`,
      { params: query }
    );
    return { ...data, dataSource: 'backend' };
  }

  return buildBehavioralTimeline(transactions, filter, {
    symbol,
    dataSource,
  });
}

const SAVED_PROFILES_KEY = 'wra_saved_demo_profiles';

function loadLocalSavedProfiles(): Record<string, WalletIntelligenceProfileResult> {
  try {
    const raw = localStorage.getItem(SAVED_PROFILES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, WalletIntelligenceProfileResult>) : {};
  } catch {
    return {};
  }
}

function saveLocalProfile(profile: WalletIntelligenceProfileResult): void {
  try {
    const map = loadLocalSavedProfiles();
    map[profile.profileId] = profile;
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function generateWalletIntelligenceProfile(
  payload: WalletIntelligenceProfileRequest,
  options: ServiceOptions = {}
): Promise<WalletIntelligenceProfileResult> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.post<WalletIntelligenceProfileResult>(
      '/api/wallet/intelligence-profile',
      payload
    );
    return { ...data, dataSource: 'backend' };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to preview intelligence profiles.',
      { isNotConfigured: true }
    );
  }

  const demoAnalysis = createDemoResultForAddress(payload.walletAddress, payload.blockchain);
  const demoProfile = buildDemoIntelligenceProfile(
    payload.walletAddress,
    payload.blockchain,
    demoAnalysis.transactions,
    payload.dateRange,
    payload.dormancyDays
  );
  saveLocalProfile(demoProfile);
  return demoProfile;
}

export async function getIntelligenceProfileHistory(
  params?: { walletAddress?: string; blockchain?: BlockchainNetworkId; limit?: number },
  options: ServiceOptions = {}
): Promise<WalletIntelligenceProfileHistoryItem[]> {
  if (!options.useDemoMode && isApiConfigured()) {
    try {
      const { data } = await apiClient.get<{ items: WalletIntelligenceProfileHistoryItem[] }>(
        '/api/wallet/intelligence-profile/history',
        { params }
      );
      return (data.items || []).map((item) => ({ ...item, dataSource: 'backend' }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return [];
      throw err;
    }
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to preview saved profiles.',
      { isNotConfigured: true }
    );
  }

  const saved = Object.values(loadLocalSavedProfiles());
  return saved
    .filter((p) => {
      if (params?.walletAddress && p.walletAddress !== params.walletAddress.toLowerCase()) {
        return false;
      }
      if (params?.blockchain && p.blockchain !== params.blockchain) {
        return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
    .map((p) => ({
      profileId: p.profileId,
      walletAddress: p.walletAddress,
      blockchain: p.blockchain,
      unit: p.unit,
      totalTransactions: p.totalTransactions,
      totalCounterparties: p.totalCounterparties,
      totalTransactionVolume: p.totalTransactionVolume,
      primaryClassification: p.activityClassification.primaryLabel,
      partialHistory: p.dataCoverage.partialHistory,
      dateRange: p.dateRange,
      generatedAt: p.generatedAt,
      dataSource: 'demo',
    }));
}

export async function getIntelligenceProfileById(
  profileId: string,
  options: ServiceOptions = {}
): Promise<WalletIntelligenceProfileResult> {
  if (!options.useDemoMode && isApiConfigured()) {
    const { data } = await apiClient.get<WalletIntelligenceProfileResult>(
      `/api/wallet/intelligence-profile/${profileId}`
    );
    return { ...data, dataSource: 'backend' };
  }

  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode to inspect illustrative profiles.',
      { isNotConfigured: true }
    );
  }

  const saved = loadLocalSavedProfiles();
  if (saved[profileId]) {
    return saved[profileId];
  }
  throw new ApiError(`Intelligence profile "${profileId}" was not found.`, { status: 404 });
}

export async function deleteIntelligenceProfile(
  profileId: string,
  options: ServiceOptions = {}
): Promise<void> {
  if (!options.useDemoMode && isApiConfigured()) {
    await apiClient.delete(`/api/wallet/intelligence-profile/${profileId}`);
    return;
  }
  const saved = loadLocalSavedProfiles();
  delete saved[profileId];
  try {
    localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(saved));
  } catch {
    // ignore
  }
}

export { PRIMARY_DEMO_WALLET, LOW_RISK_DEMO_WALLET };
