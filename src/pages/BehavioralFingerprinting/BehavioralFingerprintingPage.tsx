import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CalendarClock,
  Clock,
  Coins,
  Fingerprint,
  Gauge,
  GitCompare,
  History,
  Info,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Pagination } from '@/components/common/Pagination';
import {
  SkeletonChart,
  SkeletonList,
  SkeletonStatCard,
} from '@/components/common/Skeleton';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { WalletNetworkGraph } from '@/components/wallet/WalletNetworkGraph';
import { FingerprintHeatmap } from '@/components/behavioralFingerprinting/FingerprintHeatmap';
import {
  EvidenceDrawerTarget,
  TransactionEvidenceDrawer,
} from '@/components/behavioralFingerprinting/TransactionEvidenceDrawer';
import { DeviationCardsPanel } from '@/components/behavioralFingerprinting/DeviationCardsPanel';
import {
  AttachToCaseModal,
  CaseAttachPayload,
} from '@/components/behavioralFingerprinting/AttachToCaseModal';
import { isApiConfigured } from '@/services/api';
import {
  compareBehavioralFingerprint,
  FingerprintListItem,
  generateBehavioralFingerprint,
  getBehavioralCounterparties,
  getBehavioralDeviations,
  getBehavioralFingerprint,
  getBehavioralFingerprintHistory,
  listBehavioralFingerprints,
} from '@/services/behavioralFingerprintingService';
import { getAnalysisHistory } from '@/services/walletService';
import {
  BehavioralDeviationRecord,
  ComparisonPeriodPreset,
  CounterpartyRecord,
  FingerprintComparisonResponse,
  FingerprintHistoryItem,
  WalletBehavioralFingerprintRecord,
} from '@/types/behavioralFingerprinting';
import { AnalysisHistoryItem, BlockchainNetworkId } from '@/types/wallet';
import { formatDateShort, formatDateTime, shortenAddress } from '@/utils/formatters';
import { validateWalletAddress } from '@/utils/validators';
import { useTheme } from '@/context/ThemeContext';

type TabId =
  | 'overview'
  | 'frequency'
  | 'timing'
  | 'size'
  | 'counterparties'
  | 'deviations'
  | 'history';

const TABS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'Overview & Comparison', icon: GitCompare },
  { id: 'frequency', label: 'Frequency', icon: Activity },
  { id: 'timing', label: 'Timing', icon: Clock },
  { id: 'size', label: 'Size & Direction', icon: Coins },
  { id: 'counterparties', label: 'Counterparties', icon: Network },
  { id: 'deviations', label: 'Deviations', icon: AlertTriangle },
  { id: 'history', label: 'Version History', icon: History },
];

const PERIOD_OPTIONS: Array<{ id: ComparisonPeriodPreset; label: string }> = [
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: '90d', label: 'Last 90d' },
  { id: 'custom', label: 'Custom Range' },
];

const TIMEZONE_OPTIONS = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo'];

function fmt(val: number | null | undefined, digits = 2, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Unavailable';
  return `${Number(val).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })}${suffix}`;
}

export function BehavioralFingerprintingPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const initialAddr = (searchParams.get('address') || '').trim();
  const rawChain = (searchParams.get('chain') || 'ethereum').trim().toLowerCase();
  const initialChain: BlockchainNetworkId = ['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(rawChain)
    ? (rawChain as BlockchainNetworkId)
    : 'ethereum';
  const initialTab = (searchParams.get('tab') as TabId) || 'overview';
  const initialVersion = searchParams.get('version') ? Number(searchParams.get('version')) : undefined;

  const [walletInput, setWalletInput] = useState(initialAddr);
  const [walletError, setWalletError] = useState<string | undefined>(undefined);
  const [chain, setChain] = useState<BlockchainNetworkId>(initialChain);
  const [activeWallet, setActiveWallet] = useState(initialAddr);
  const [activeTab, setActiveTab] = useState<TabId>(
    TABS.some((t) => t.id === initialTab) ? initialTab : 'overview'
  );

  // Filters
  const [period, setPeriod] = useState<ComparisonPeriodPreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [baselineStart, setBaselineStart] = useState('');
  const [baselineEnd, setBaselineEnd] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [selectedAsset, setSelectedAsset] = useState('');
  const [freqView, setFreqView] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  // Data state
  const apiConfigured = isApiConfigured();
  const [recentWallets, setRecentWallets] = useState<AnalysisHistoryItem[]>([]);
  const [fingerprintedList, setFingerprintedList] = useState<
    Array<Pick<FingerprintListItem, 'walletAddress' | 'blockchain' | 'fingerprintVersion'>>
  >([]);
  const [quickPickError, setQuickPickError] = useState<string | null>(null);
  const [fingerprint, setFingerprint] = useState<WalletBehavioralFingerprintRecord | null>(null);
  const [deviations, setDeviations] = useState<BehavioralDeviationRecord[]>([]);
  const [comparison, setComparison] = useState<FingerprintComparisonResponse | null>(null);
  const [historyItems, setHistoryItems] = useState<FingerprintHistoryItem[]>([]);

  // Counterparty pagination
  const [cpSearch, setCpSearch] = useState('');
  const [cpDirection, setCpDirection] = useState('all');
  const [cpPage, setCpPage] = useState(1);
  const [cpTotal, setCpTotal] = useState(0);
  const [cpItems, setCpItems] = useState<CounterpartyRecord[]>([]);
  const [cpLoading, setCpLoading] = useState(false);
  const [cpError, setCpError] = useState<string | null>(null);

  // Deviation filters
  const [devMethodFilter, setDevMethodFilter] = useState('all');
  const [devSeverityFilter, setDevSeverityFilter] = useState('all');
  const [devCategoryFilter, setDevCategoryFilter] = useState('all');
  const [devError, setDevError] = useState<string | null>(null);

  // UI states
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notFoundYet, setNotFoundYet] = useState(false);
  const [noTxDataMessage, setNoTxDataMessage] = useState<string | null>(null);
  const [showFormulaInfo, setShowFormulaInfo] = useState(false);
  const [drawerTarget, setDrawerTarget] = useState<EvidenceDrawerTarget>(null);
  const [caseAttachPayload, setCaseAttachPayload] = useState<CaseAttachPayload | null>(null);

  // Abort/sequence refs to prevent stale updates & race conditions
  const loadAbortRef = useRef<AbortController | null>(null);
  const compareAbortRef = useRef<AbortController | null>(null);
  const cpAbortRef = useRef<AbortController | null>(null);
  const devAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const compareSeqRef = useRef(0);
  const cpSeqRef = useRef(0);
  const devSeqRef = useRef(0);

  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0D1526' : '#FFFFFF',
    borderColor: isDark ? '#1E2D47' : '#E2E8F0',
    color: isDark ? '#F8FAFC' : '#0F172A',
    borderRadius: 12,
    fontSize: 12,
  };

  const refreshQuickPicks = useCallback(async (signal?: AbortSignal) => {
    if (!apiConfigured) {
      setRecentWallets([]);
      setFingerprintedList([]);
      setQuickPickError(null);
      return;
    }

    setQuickPickError(null);
    const [histRes, fpRes] = await Promise.allSettled([
      getAnalysisHistory({ useDemoMode: false }),
      listBehavioralFingerprints({ limit: 12, signal }),
    ]);

    if (signal?.aborted) return;

    if (histRes.status === 'fulfilled' && Array.isArray(histRes.value)) {
      setRecentWallets(histRes.value.slice(0, 8));
    } else if (histRes.status === 'rejected' && import.meta.env.DEV) {
      console.warn('[BehavioralFingerprinting] Failed to load recent wallet analyses:', histRes.reason);
    }

    if (fpRes.status === 'fulfilled') {
      const items = fpRes.value?.items;
      if (Array.isArray(items)) {
        setFingerprintedList(items);
      } else {
        setFingerprintedList([]);
        const msg = 'Received an invalid fingerprint list response from the server.';
        setQuickPickError(msg);
        if (import.meta.env.DEV) {
          console.error('[BehavioralFingerprinting] Non-array fingerprintedList payload:', fpRes.value);
        }
      }
    } else if (!signal?.aborted) {
      setFingerprintedList([]);
      const reason = fpRes.reason;
      const msg =
        reason instanceof Error ? reason.message : 'Unable to load saved behavioral fingerprints.';
      setQuickPickError(msg);
      if (import.meta.env.DEV) {
        console.error('[BehavioralFingerprinting] Failed to list fingerprints:', reason);
      }
    }
  }, [apiConfigured]);

  useEffect(() => {
    const controller = new AbortController();
    refreshQuickPicks(controller.signal);
    return () => {
      controller.abort();
      loadAbortRef.current?.abort();
      compareAbortRef.current?.abort();
      cpAbortRef.current?.abort();
      devAbortRef.current?.abort();
    };
  }, [refreshQuickPicks]);

  const loadWalletData = useCallback(
    async (addr: string, targetChain: BlockchainNetworkId, targetVersion?: number) => {
      if (!apiConfigured) {
        setError(
          'Backend API URL (VITE_API_BASE_URL) is not configured. Configure your backend URL in .env to load Behavioral Fingerprinting records.'
        );
        setLoading(false);
        return;
      }

      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      const reqId = ++loadSeqRef.current;

      setLoading(true);
      setError(null);
      setNotFoundYet(false);
      setNoTxDataMessage(null);
      setDevError(null);
      setCpError(null);

      try {
        const [fpRes, histRes] = await Promise.all([
          getBehavioralFingerprint({
            walletAddress: addr,
            blockchain: targetChain,
            version: targetVersion,
            signal: controller.signal,
          }),
          getBehavioralFingerprintHistory({
            walletAddress: addr,
            blockchain: targetChain,
            limit: 20,
            signal: controller.signal,
          }),
        ]);

        if (reqId !== loadSeqRef.current || controller.signal.aborted) return;

        setHistoryItems(Array.isArray(histRes.items) ? histRes.items : []);
        if (!fpRes.found || !fpRes.fingerprint) {
          setFingerprint(null);
          setDeviations([]);
          setNotFoundYet(true);
          return;
        }
        setFingerprint(fpRes.fingerprint);
        setDeviations(Array.isArray(fpRes.deviations) ? fpRes.deviations : []);
        setSelectedAsset((prev) => {
          const assets = Array.isArray(fpRes.fingerprint?.availableAssets)
            ? fpRes.fingerprint.availableAssets
            : [];
          const exists = assets.some((a) => a.asset === prev);
          return exists ? prev : fpRes.fingerprint?.primaryAsset || 'ETH';
        });
      } catch (err) {
        if (reqId !== loadSeqRef.current || controller.signal.aborted) return;
        setFingerprint(null);
        setDeviations([]);
        setHistoryItems([]);
        setError(err instanceof Error ? err.message : 'Failed to load behavioral fingerprint.');
        if (import.meta.env.DEV) {
          console.error('[BehavioralFingerprinting] loadWalletData error:', err);
        }
      } finally {
        if (reqId === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [apiConfigured]
  );

  useEffect(() => {
    if (activeWallet && apiConfigured) {
      loadWalletData(activeWallet, chain, initialVersion);
    }
  }, [activeWallet, chain, initialVersion, apiConfigured, loadWalletData]);

  // Run comparison whenever comparison filters change
  const runComparison = useCallback(async () => {
    if (!apiConfigured || !activeWallet || !fingerprint) return;
    if (period === 'custom' && (!customStart || !customEnd)) return;

    compareAbortRef.current?.abort();
    const controller = new AbortController();
    compareAbortRef.current = controller;
    const reqId = ++compareSeqRef.current;

    setComparing(true);
    try {
      const res = await compareBehavioralFingerprint({
        walletAddress: activeWallet,
        blockchain: chain,
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        baselineStartDate: baselineStart || undefined,
        baselineEndDate: baselineEnd || undefined,
        asset: selectedAsset || undefined,
        timezone,
        signal: controller.signal,
      });
      if (reqId !== compareSeqRef.current || controller.signal.aborted) return;
      setComparison(res);
    } catch (err) {
      if (reqId !== compareSeqRef.current || controller.signal.aborted) return;
      toast.error(err instanceof Error ? err.message : 'Behavioral comparison failed');
      if (import.meta.env.DEV) {
        console.error('[BehavioralFingerprinting] runComparison error:', err);
      }
    } finally {
      if (reqId === compareSeqRef.current) {
        setComparing(false);
      }
    }
  }, [
    apiConfigured,
    activeWallet,
    chain,
    fingerprint,
    period,
    customStart,
    customEnd,
    baselineStart,
    baselineEnd,
    selectedAsset,
    timezone,
  ]);

  useEffect(() => {
    if (activeWallet && fingerprint && apiConfigured) {
      runComparison();
    }
  }, [activeWallet, fingerprint?._id, period, timezone, selectedAsset, customStart, customEnd, baselineStart, baselineEnd, apiConfigured]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load paginated counterparties
  const loadCounterparties = useCallback(async () => {
    if (!apiConfigured || !activeWallet || !fingerprint) return;

    cpAbortRef.current?.abort();
    const controller = new AbortController();
    cpAbortRef.current = controller;
    const reqId = ++cpSeqRef.current;

    setCpLoading(true);
    setCpError(null);
    try {
      const res = await getBehavioralCounterparties({
        walletAddress: activeWallet,
        blockchain: chain,
        search: cpSearch,
        direction: cpDirection,
        asset: selectedAsset || undefined,
        page: cpPage,
        limit: 12,
        signal: controller.signal,
      });
      if (reqId !== cpSeqRef.current || controller.signal.aborted) return;
      setCpItems(Array.isArray(res.items) ? res.items : []);
      setCpTotal(Number.isFinite(res.total) ? res.total : 0);
    } catch (err) {
      if (reqId !== cpSeqRef.current || controller.signal.aborted) return;
      setCpItems([]);
      setCpTotal(0);
      setCpError(err instanceof Error ? err.message : 'Failed to load counterparty records.');
      if (import.meta.env.DEV) {
        console.error('[BehavioralFingerprinting] loadCounterparties error:', err);
      }
    } finally {
      if (reqId === cpSeqRef.current) {
        setCpLoading(false);
      }
    }
  }, [apiConfigured, activeWallet, chain, fingerprint, cpSearch, cpDirection, selectedAsset, cpPage]);

  useEffect(() => {
    if (activeTab === 'counterparties' && activeWallet && fingerprint && apiConfigured) {
      loadCounterparties();
    }
  }, [activeTab, activeWallet, fingerprint, apiConfigured, loadCounterparties]);

  // Filter deviations via backend when filters change
  const reloadDeviations = useCallback(async () => {
    if (!apiConfigured || !activeWallet || !fingerprint) return;

    devAbortRef.current?.abort();
    const controller = new AbortController();
    devAbortRef.current = controller;
    const reqId = ++devSeqRef.current;

    setDevError(null);
    try {
      const res = await getBehavioralDeviations({
        walletAddress: activeWallet,
        blockchain: chain,
        category: devCategoryFilter,
        severity: devSeverityFilter,
        methodology: devMethodFilter,
        version: fingerprint.fingerprintVersion,
        limit: 50,
        signal: controller.signal,
      });
      if (reqId !== devSeqRef.current || controller.signal.aborted) return;
      setDeviations(Array.isArray(res.items) ? res.items : []);
    } catch (err) {
      if (reqId !== devSeqRef.current || controller.signal.aborted) return;
      setDevError(err instanceof Error ? err.message : 'Failed to load behavioral deviations.');
      if (import.meta.env.DEV) {
        console.error('[BehavioralFingerprinting] reloadDeviations error:', err);
      }
    }
  }, [apiConfigured, activeWallet, chain, fingerprint, devCategoryFilter, devSeverityFilter, devMethodFilter]);

  useEffect(() => {
    if (activeTab === 'deviations' && activeWallet && fingerprint && apiConfigured) {
      reloadDeviations();
    }
  }, [activeTab, devCategoryFilter, devSeverityFilter, devMethodFilter, apiConfigured]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWalletAddress(walletInput, chain);
    if (!check.valid) {
      setWalletError(check.error);
      return;
    }
    setWalletError(undefined);
    const normalized = walletInput.trim().toLowerCase();
    setActiveWallet(normalized);
    setComparison(null);
    setSearchParams({ address: normalized, chain });
  };

  const handleGenerate = async (opts?: { refreshFromChain?: boolean; force?: boolean }) => {
    const addr = activeWallet || walletInput.trim();
    const check = validateWalletAddress(addr, chain);
    if (!check.valid) {
      setWalletError(check.error);
      return;
    }
    const normalizedAddr = addr.trim().toLowerCase();
    setWalletError(undefined);
    setGenerating(true);
    setError(null);
    setNoTxDataMessage(null);
    try {
      const res = await generateBehavioralFingerprint({
        walletAddress: normalizedAddr,
        blockchain: chain,
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        baselineStartDate: baselineStart || undefined,
        baselineEndDate: baselineEnd || undefined,
        asset: selectedAsset || undefined,
        timezone,
        refreshFromChain: opts?.refreshFromChain,
        force: opts?.force,
      });

      if (res.status === 'no_data' || !res.fingerprint) {
        setFingerprint(null);
        setDeviations([]);
        setNotFoundYet(true);
        setNoTxDataMessage(
          res.message ||
            'No transaction history is available for this wallet. Analyze the wallet first or enable live blockchain refresh.'
        );
        toast.info(res.message);
        return;
      }

      setActiveWallet(normalizedAddr);
      setWalletInput(normalizedAddr);
      setFingerprint(res.fingerprint);
      setDeviations(Array.isArray(res.deviations) ? res.deviations : []);
      setNotFoundYet(false);
      setNoTxDataMessage(null);
      setSelectedAsset(res.fingerprint.primaryAsset || 'ETH');
      setSearchParams({ address: normalizedAddr, chain });

      if (res.duplicatePrevented) {
        toast.info(res.message);
      } else {
        toast.success(res.message);
      }

      const histRes = await getBehavioralFingerprintHistory({
        walletAddress: normalizedAddr,
        blockchain: chain,
        limit: 20,
      });
      setHistoryItems(Array.isArray(histRes.items) ? histRes.items : []);
      refreshQuickPicks();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate behavioral fingerprint.';
      setError(msg);
      toast.error(msg);
      if (import.meta.env.DEV) {
        console.error('[BehavioralFingerprinting] handleGenerate error:', err);
      }
    } finally {
      setGenerating(false);
    }
  };

  const activeSizeMetrics = useMemo(() => {
    if (!fingerprint?.transactionSizeMetrics) return null;
    if (selectedAsset && fingerprint.transactionSizeMetrics.byAsset?.[selectedAsset]) {
      return fingerprint.transactionSizeMetrics.byAsset[selectedAsset];
    }
    return fingerprint.transactionSizeMetrics;
  }, [fingerprint, selectedAsset]);

  const frequencySeries = useMemo(() => {
    if (!fingerprint?.frequencyMetrics) return [];
    if (freqView === 'weekly') return fingerprint.frequencyMetrics.weeklyTrends || [];
    if (freqView === 'monthly') return fingerprint.frequencyMetrics.monthlyTrends || [];
    return fingerprint.frequencyMetrics.dailyTrends || [];
  }, [fingerprint, freqView]);

  const timingCompareData = useMemo(() => {
    const tc = comparison?.timingComparison || fingerprint?.comparisonSnapshot?.timingComparison;
    if (!tc?.baselineHours || !tc?.currentHours) return [];
    return tc.baselineHours.map((h, i) => ({
      hour: h.label,
      Baseline: h.sharePct ?? 0,
      Current: tc.currentHours[i]?.sharePct ?? 0,
    }));
  }, [comparison, fingerprint]);

  const radarData = useMemo(() => {
    if (!fingerprint?.normalizedProfile?.dimensions) return [];
    return fingerprint.normalizedProfile.dimensions
      .filter((d) => d.value !== null)
      .map((d) => ({
        dimension: d.label,
        score: d.value ?? 0,
        fullMark: 100,
      }));
  }, [fingerprint]);

  const activeDeviationScore = comparison?.deviationScore || fingerprint?.deviationScore || null;
  const activeMetricsTable = Array.isArray(comparison?.metricsTable) && comparison.metricsTable.length
    ? comparison.metricsTable
    : Array.isArray(fingerprint?.comparisonSnapshot?.metricsTable)
      ? fingerprint.comparisonSnapshot.metricsTable
      : [];

  const scoreBadgeClass = (score: number | null) => {
    if (score === null) return 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300';
    if (score >= 75) return 'border-red-300 bg-red-100 text-red-800 dark:border-red-500/40 dark:bg-red-500/20 dark:text-red-300';
    if (score >= 50) return 'border-orange-300 bg-orange-100 text-orange-800 dark:border-orange-500/40 dark:bg-orange-500/20 dark:text-orange-300';
    if (score >= 25) return 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300';
    return 'border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300';
  };

  const quickPickWallets = useMemo(() => {
    const map = new Map<string, { address: string; chain: BlockchainNetworkId; tag: string }>();
    const safeFingerprints = Array.isArray(fingerprintedList) ? fingerprintedList : [];
    for (const fp of safeFingerprints) {
      if (!fp || typeof fp.walletAddress !== 'string') continue;
      map.set(`${fp.walletAddress}:${fp.blockchain}`, {
        address: fp.walletAddress,
        chain: fp.blockchain,
        tag: `v${fp.fingerprintVersion}`,
      });
    }
    const safeRecent = Array.isArray(recentWallets) ? recentWallets : [];
    for (const w of safeRecent) {
      if (!w || typeof w.walletAddress !== 'string') continue;
      const k = `${w.walletAddress.toLowerCase()}:${w.chain}`;
      if (!map.has(k)) {
        map.set(k, { address: w.walletAddress.toLowerCase(), chain: w.chain, tag: 'Analyzed' });
      }
    }
    return Array.from(map.values()).slice(0, 6);
  }, [fingerprintedList, recentWallets]);

  return (
    <DashboardLayout
      title="Wallet Behavioral Fingerprinting"
      subtitle="Understand Wallet Behavior. Detect Behavioral Changes."
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Fingerprint}
          accent="amber"
          badge="Behavioral Analytics"
          title="Wallet Behavioral Fingerprinting"
          description="Understand Wallet Behavior. Detect Behavioral Changes. Build measurable baselines from historical activity and compare against current periods with traceable transaction evidence."
          actions={
            fingerprint && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCaseAttachPayload({
                      evidenceType: 'Behavioral Fingerprint',
                      referenceId: fingerprint._id,
                      title: `Behavioral Fingerprint v${fingerprint.fingerprintVersion}: ${shortenAddress(fingerprint.walletAddress)}`,
                      description: `${fingerprint.totalTransactions} txs analyzed on ${fingerprint.blockchain}. Deviation score: ${activeDeviationScore?.score ?? 'Insufficient Data'}.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm transition hover:border-amber-400 dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-white"
                >
                  <Briefcase className="h-3.5 w-3.5 text-amber-500" />
                  Attach to Case
                </button>
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerate({ force: true })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                  {generating ? 'Generating...' : 'Regenerate Version'}
                </button>
              </div>
            )
          }
        />

        {/* Core Principle Banner */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/25 dark:bg-amber-950/25 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            <strong>Core Principle:</strong> A behavioral fingerprint describes observed wallet activity only — never the identity or intent of its owner. A behavioral deviation is an investigation signal, not proof of fraud.
          </p>
        </div>

        {/* Unconfigured API Banner */}
        {!apiConfigured && (
          <ErrorState
            title="Backend API Not Configured"
            message="Behavioral Fingerprinting requires a configured backend API URL (VITE_API_BASE_URL in your .env file) connected to MongoDB. No fabricated or placeholder fingerprint data is displayed."
          />
        )}

        {/* Quick-Pick Contract / Load Error */}
        {apiConfigured && quickPickError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50/80 px-4 py-2.5 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-950/25 dark:text-red-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              Unable to load saved fingerprints list: {quickPickError}
            </span>
            <button
              type="button"
              onClick={() => refreshQuickPicks()}
              className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:bg-[#0D1526] dark:text-red-300"
            >
              Retry
            </button>
          </div>
        )}

        {/* Search & Controls */}
        <form
          onSubmit={handleSearchSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]"
        >
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <WalletInput
                value={walletInput}
                onChange={(v) => {
                  setWalletInput(v);
                  setWalletError(undefined);
                }}
                error={walletError}
              />
            </div>
            <div className="lg:col-span-3">
              <BlockchainSelector
                value={chain}
                onChange={(c) => {
                  setChain(c);
                  setWalletError(undefined);
                }}
              />
            </div>
            <div className="flex items-end gap-2 lg:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:border-amber-400 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
              >
                <Search className="h-4 w-4" />
                Load
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate({ force: false })}
                className="inline-flex h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
              >
                <Fingerprint className="h-4 w-4" />
                {generating ? 'Working...' : 'Generate'}
              </button>
            </div>
          </div>

          {quickPickWallets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Recent wallets:
              </span>
              {quickPickWallets.map((item) => (
                <button
                  key={`${item.address}:${item.chain}`}
                  type="button"
                  onClick={() => {
                    setWalletInput(item.address);
                    setChain(item.chain);
                    setActiveWallet(item.address);
                    setSearchParams({ address: item.address, chain: item.chain });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:border-amber-500/50"
                >
                  <span>{shortenAddress(item.address)}</span>
                  <span className="rounded bg-amber-200/70 px-1 py-0 text-[9px] font-bold uppercase text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                    {item.tag}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Comparison Period / Asset / Timezone Controls */}
          {fingerprint && (
            <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 dark:border-[#1E2D47] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Comparison Period
                </label>
                <div className="flex flex-wrap gap-1">
                  {PERIOD_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPeriod(opt.id)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                        period === opt.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#0D1526] dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Asset (Kept Strictly Separate)
                </label>
                <select
                  value={selectedAsset}
                  onChange={(e) => setSelectedAsset(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-mono text-slate-900 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                >
                  {(fingerprint.availableAssets || [{ asset: fingerprint.primaryAsset, assetType: 'native', txCount: fingerprint.totalTransactions }]).map((a) => (
                    <option key={a.asset} value={a.asset}>
                      {a.asset} ({a.assetType.toUpperCase()} · {a.txCount} tx)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Timezone
                </label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={comparing}
                  onClick={runComparison}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${comparing ? 'animate-spin' : ''}`} />
                  {comparing ? 'Comparing...' : 'Run Comparison'}
                </button>
              </div>

              {period === 'custom' && (
                <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-4 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">Baseline Start</label>
                    <input
                      type="date"
                      value={baselineStart}
                      onChange={(e) => setBaselineStart(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">Baseline End</label>
                    <input
                      type="date"
                      value={baselineEnd}
                      onChange={(e) => setBaselineEnd(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">Current Start</label>
                    <input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-slate-500">Current End</label>
                    <input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </form>

        {/* Generation Progress Banner */}
        {generating && (
          <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
            <RefreshCw className="h-4 w-4 animate-spin text-amber-600" />
            Building deduplicated behavioral baseline, computing frequency/timing/size/counterparty distributions, and evaluating behavioral deviations...
          </div>
        )}

        {/* Error State */}
        {error && (
          <ErrorState
            title="Behavioral Fingerprinting Error"
            message={error}
            onRetry={() => activeWallet && loadWalletData(activeWallet, chain)}
          />
        )}

        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <SkeletonStatCard key={i} />
              ))}
            </div>
            <SkeletonChart />
            <SkeletonList />
          </div>
        )}

        {/* No Wallet Selected */}
        {!loading && !error && !activeWallet && (
          <EmptyState
            icon={<Fingerprint className="h-6 w-6" />}
            title="Select a Wallet to Build a Behavioral Fingerprint"
            description="Enter an analyzed wallet address above or pick one from your recent analyses to generate a measurable historical baseline and detect behavioral changes."
          />
        )}

        {/* Wallet Has No Fingerprint Yet / Empty Transaction History */}
        {!loading && !error && activeWallet && notFoundYet && (
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-600 dark:text-amber-300">
              <Fingerprint className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {noTxDataMessage ? 'No Transaction History Available' : 'No Fingerprint Generated Yet'}
            </h3>
            <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {noTxDataMessage || (
                <>
                  We have not generated a behavioral fingerprint for{' '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {shortenAddress(activeWallet, 8, 6)}
                  </span>{' '}
                  on <span className="uppercase font-semibold">{chain}</span> yet. Generate one from stored transaction analyses or refresh live from a configured blockchain provider.
                </>
              )}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate({ force: false })}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                <Fingerprint className="h-4 w-4" />
                Generate from Stored History
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate({ refreshFromChain: true, force: false })}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-800 hover:border-amber-400 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh Live & Generate
              </button>
            </div>
          </div>
        )}

        {/* Active Fingerprint Dashboard */}
        {!loading && !error && fingerprint && (
          <>
            {/* Partial / Limited Coverage Warning */}
            {fingerprint.dataCoverage?.status !== 'complete' && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-orange-300/80 bg-orange-50/80 px-4 py-3 text-xs text-orange-950 dark:border-orange-500/30 dark:bg-orange-950/25 dark:text-orange-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
                <div>
                  <span className="font-bold uppercase">
                    {fingerprint.dataCoverage?.status} Data Coverage:
                  </span>{' '}
                  {fingerprint.dataCoverage?.message}
                  {fingerprint.dataCoverage?.missingMetrics?.length > 0 && (
                    <span className="ml-1">
                      Missing metrics: {fingerprint.dataCoverage.missingMetrics.join(', ')}.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Wallet Overview */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34] lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                        {fingerprint.blockchain}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-200">
                        Fingerprint v{fingerprint.fingerprintVersion}
                        {fingerprint.isLatest ? ' (Latest)' : ' (Historical)'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <p className="break-all font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {fingerprint.walletAddress}
                      </p>
                      <CopyButton value={fingerprint.walletAddress} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/transaction-timeline/${encodeURIComponent(fingerprint.walletAddress)}?chain=${encodeURIComponent(fingerprint.blockchain)}&version=${encodeURIComponent(String(fingerprint.fingerprintVersion))}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 hover:border-amber-400 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-200"
                    >
                      <CalendarClock className="h-3.5 w-3.5 text-amber-500" />
                      Open Timeline
                    </Link>
                    <Link
                      to={`/ai-investigation-assistant?wallet=${encodeURIComponent(fingerprint.walletAddress)}&chain=${encodeURIComponent(fingerprint.blockchain)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask AI Assistant
                    </Link>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Baseline Observation Period</p>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-200">
                      {fingerprint.baselineStartDate && fingerprint.baselineEndDate
                        ? `${formatDateShort(fingerprint.baselineStartDate)} – ${formatDateShort(fingerprint.baselineEndDate)}`
                        : fingerprint.firstObservedTxDate && fingerprint.latestObservedTxDate
                          ? `${formatDateShort(fingerprint.firstObservedTxDate)} – ${formatDateShort(fingerprint.latestObservedTxDate)}`
                          : 'Unavailable'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">First Observed Tx</p>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-200">
                      {fingerprint.firstObservedTxDate ? formatDateShort(fingerprint.firstObservedTxDate) : 'Unavailable'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Latest Observed Tx</p>
                    <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-200">
                      {fingerprint.latestObservedTxDate ? formatDateShort(fingerprint.latestObservedTxDate) : 'Unavailable'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Total Txs Analyzed</p>
                    <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                      {fingerprint.totalTransactions}
                      {fingerprint.duplicateTransactionsRemoved > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-slate-500">
                          ({fingerprint.duplicateTransactionsRemoved} dupes skipped)
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Data Coverage</p>
                    <p className="mt-0.5 font-semibold capitalize text-slate-900 dark:text-slate-200">
                      {fingerprint.dataCoverage?.status || 'Unavailable'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Generated At</p>
                    <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                      {formatDateTime(fingerprint.generatedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-500">Last Compared</p>
                    <p className="mt-0.5 text-slate-800 dark:text-slate-200">
                      {comparison?.comparedAt
                        ? formatDateTime(comparison.comparedAt)
                        : fingerprint.lastComparedAt
                          ? formatDateTime(fingerprint.lastComparedAt)
                          : 'Unavailable'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Behavioral Deviation Score Card (Strictly separate from Risk Score) */}
              <div className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/70 p-5 shadow-card dark:border-amber-500/30 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/15 lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      <Gauge className="h-4 w-4" />
                      Behavioral Deviation Score
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowFormulaInfo((v) => !v)}
                      className="text-[10px] font-semibold underline text-amber-700 dark:text-amber-300"
                    >
                      {showFormulaInfo ? 'Hide formula' : 'Formula'}
                    </button>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-extrabold text-slate-900 dark:text-white">
                      {activeDeviationScore?.score !== null && activeDeviationScore?.score !== undefined
                        ? activeDeviationScore.score
                        : '—'}
                    </span>
                    <span className="font-mono text-xs text-slate-500">/ 100</span>
                  </div>
                  <span
                    className={`mt-2 inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${scoreBadgeClass(
                      activeDeviationScore?.score ?? null
                    )}`}
                  >
                    {activeDeviationScore?.label || 'Insufficient Data'}
                  </span>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Measures divergence from this wallet’s own historical baseline. <strong>NOT a fraud probability or Wallet Risk Score.</strong>
                </p>
              </div>
            </div>

            {showFormulaInfo && activeDeviationScore && (
              <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                <p className="font-bold text-slate-900 dark:text-white">
                  Documented Deviation Score Formula
                </p>
                <p className="text-slate-600 dark:text-slate-300">{activeDeviationScore.formula}</p>
                {activeDeviationScore.sampleDampingFactor !== null && (
                  <p className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                    Sample-size damping factor: {activeDeviationScore.sampleDampingFactor}
                  </p>
                )}
                {activeDeviationScore.components?.length > 0 && (
                  <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-5">
                    {activeDeviationScore.components.map((c) => (
                      <div
                        key={c.key}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]"
                      >
                        <p className="text-[10px] font-semibold text-slate-500">{c.label}</p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {c.normalizedScore}
                          <span className="ml-1 text-[10px] font-normal text-slate-400">
                            (w={c.effectiveWeight})
                          </span>
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{c.detail}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 8 Colorful Behavioral Summary Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  label: 'Avg Transaction Frequency',
                  value: fmt(fingerprint.frequencyMetrics?.txPerDay, 2, ' / day'),
                  sub: `Median interval: ${fmt(fingerprint.frequencyMetrics?.medianIntervalHours, 1, 'h')}`,
                  icon: Activity,
                  accent: 'border-l-amber-400 bg-amber-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-amber-400/20 text-amber-600 dark:text-amber-300',
                },
                {
                  label: `Avg Transaction Size (${activeSizeMetrics?.asset || selectedAsset})`,
                  value: fmt(activeSizeMetrics?.mean, 4, ` ${activeSizeMetrics?.asset || selectedAsset}`),
                  sub: `Median: ${fmt(activeSizeMetrics?.median, 4)}`,
                  icon: Coins,
                  accent: 'border-l-blue-500 bg-blue-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-blue-500/15 text-blue-600 dark:text-sky-300',
                },
                {
                  label: 'Incoming / Outgoing Ratio',
                  value:
                    fingerprint.directionalMetrics?.incomingOutgoingRatio !== null &&
                    fingerprint.directionalMetrics?.incomingOutgoingRatio !== undefined
                      ? `${fingerprint.directionalMetrics.incomingOutgoingRatio}x`
                      : 'Unavailable',
                  sub: `${fingerprint.directionalMetrics?.incomingCount ?? 0} in / ${fingerprint.directionalMetrics?.outgoingCount ?? 0} out`,
                  icon: ArrowLeftRight,
                  accent: 'border-l-emerald-500 bg-emerald-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
                },
                {
                  label: `Most Active Hours (${fingerprint.timingMetrics?.timezone || timezone})`,
                  value:
                    fingerprint.timingMetrics?.mostActiveHours?.length
                      ? fingerprint.timingMetrics.mostActiveHours.slice(0, 2).map((h) => h.label).join(', ')
                      : 'Unavailable',
                  sub: fingerprint.timingMetrics?.timingVariabilityLabel || 'Unavailable',
                  icon: Clock,
                  accent: 'border-l-purple-500 bg-purple-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-purple-500/15 text-purple-600 dark:text-purple-300',
                },
                {
                  label: 'Unique Counterparties',
                  value: String(fingerprint.interactionMetrics?.uniqueCounterparties ?? 0),
                  sub: `${fingerprint.interactionMetrics?.repeatedRelationshipsCount ?? 0} repeated (>=2 tx)`,
                  icon: Users,
                  accent: 'border-l-cyan-500 bg-cyan-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
                },
                {
                  label: `Observed Volume (${activeSizeMetrics?.asset || selectedAsset})`,
                  value: fmt(activeSizeMetrics?.totalVolume, 3, ` ${activeSizeMetrics?.asset || selectedAsset}`),
                  sub: `${activeSizeMetrics?.validValueCount ?? 0} valued txs`,
                  icon: BarChart3,
                  accent: 'border-l-indigo-500 bg-indigo-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
                },
                {
                  label: 'Behavioral Consistency',
                  value:
                    fingerprint.frequencyMetrics?.activityConsistencyScore !== null &&
                    fingerprint.frequencyMetrics?.activityConsistencyScore !== undefined
                      ? `${fingerprint.frequencyMetrics.activityConsistencyScore}/100`
                      : 'Unavailable',
                  sub: fingerprint.frequencyMetrics?.consistencyLabel || 'Insufficient Data',
                  icon: Gauge,
                  accent: 'border-l-teal-500 bg-teal-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
                },
                {
                  label: 'Detected Behavioral Changes',
                  value: String(
                    fingerprint.deviationSummary?.totalDeviations ?? deviations.length
                  ),
                  sub:
                    fingerprint.deviationSummary?.status === 'insufficient_data'
                      ? 'Insufficient data'
                      : `${fingerprint.deviationSummary?.highOrCritical ?? deviations.filter((d) => d.severity === 'high' || d.severity === 'critical').length} high/critical`,
                  icon: AlertTriangle,
                  accent: 'border-l-orange-500 bg-orange-50/40 dark:bg-[#131E34]',
                  iconBg: 'bg-orange-500/15 text-orange-600 dark:text-orange-300',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.label}
                    className={`rounded-2xl border border-slate-200 border-l-4 p-4 shadow-card dark:border-[#1E2D47] ${card.accent}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {card.label}
                      </p>
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${card.iconBg}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <p className="mt-2 font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                      {card.value}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{card.sub}</p>
                  </div>
                );
              })}
            </div>

            {/* Section Tabs */}
            <div className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-amber-400 text-slate-950 shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1A2640] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                    {tab.id === 'deviations' && deviations.length > 0 && (
                      <span className="rounded-full bg-slate-900/15 px-1.5 py-0 font-mono text-[10px] font-bold">
                        {deviations.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: Overview & Historical Comparison */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Comparison Table */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Historical Baseline vs Current Period
                      </h3>
                      {comparison?.comparisonPeriod && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          Baseline: {formatDateShort(comparison.comparisonPeriod.baselineStartDate)} –{' '}
                          {formatDateShort(comparison.comparisonPeriod.baselineEndDate)} ({comparison.comparisonPeriod.baselineTxCount} txs) · Current:{' '}
                          {formatDateShort(comparison.comparisonPeriod.currentStartDate)} –{' '}
                          {formatDateShort(comparison.comparisonPeriod.currentEndDate)} ({comparison.comparisonPeriod.currentTxCount} txs) · Strategy:{' '}
                          <span className="font-mono">{comparison.comparisonPeriod.baselineStrategy}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {comparison?.status === 'insufficient_data' ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
                      <strong>Insufficient Data for Comparison:</strong> {comparison.reason}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[700px] text-left text-xs">
                        <thead className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-[#1E2D47]">
                          <tr>
                            <th className="py-2.5 pr-4">Metric</th>
                            <th className="py-2.5 px-3">Historical Baseline</th>
                            <th className="py-2.5 px-3">Current Period</th>
                            <th className="py-2.5 px-3">Change</th>
                            <th className="py-2.5 px-3">Trend</th>
                            <th className="py-2.5 pl-3">Sample (B / C)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D47]">
                          {activeMetricsTable.map((row) => (
                            <tr key={row.key}>
                              <td className="py-3 pr-4 font-semibold text-slate-900 dark:text-white">
                                {row.label}
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-300">
                                {row.baselineValue !== null ? String(row.baselineValue) : 'Unavailable'}
                              </td>
                              <td className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-white">
                                {row.currentValue !== null ? String(row.currentValue) : 'Unavailable'}
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-200">
                                {row.percentageChange !== null
                                  ? `${row.percentageChange > 0 ? '+' : ''}${row.percentageChange}%`
                                  : row.absoluteChange !== null
                                    ? `${row.absoluteChange > 0 ? '+' : ''}${row.absoluteChange}`
                                    : 'Unavailable'}
                              </td>
                              <td className="py-3 px-3">
                                <span className="inline-flex items-center gap-1 capitalize text-[11px] font-semibold">
                                  {row.trend === 'increased' && <TrendingUp className="h-3.5 w-3.5 text-amber-500" />}
                                  {row.trend === 'decreased' && <TrendingDown className="h-3.5 w-3.5 text-blue-500" />}
                                  {row.trend}
                                </span>
                              </td>
                              <td className="py-3 pl-3 font-mono text-[11px] text-slate-500">
                                {row.baselineTxCount} / {row.currentTxCount}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Radar Profile + Key Deviations */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34] lg:col-span-5">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Normalized Behavioral Profile
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      0–100 documented scales reflecting behavioral expression (not risk).
                    </p>
                    {radarData.length >= 3 ? (
                      <div className="mt-3 h-72">
                        <ResponsiveContainer width="100%" height="100%">
                          <RadarChart data={radarData}>
                            <PolarGrid stroke={gridColor} />
                            <PolarAngleAxis dataKey="dimension" tick={{ fill: axisColor, fontSize: 10 }} />
                            <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: axisColor, fontSize: 9 }} />
                            <Radar
                              name="Behavior"
                              dataKey="score"
                              stroke="#F59E0B"
                              fill="#FBBF24"
                              fillOpacity={0.35}
                            />
                            <Tooltip contentStyle={tooltipStyle} />
                          </RadarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="py-12 text-center text-xs text-slate-500">
                        Insufficient normalized metrics to render radar chart.
                      </p>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34] lg:col-span-7">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Detected Behavioral Changes
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('deviations')}
                        className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400"
                      >
                        View all →
                      </button>
                    </div>
                    <DeviationCardsPanel
                      deviations={deviations.slice(0, 4)}
                      onInspectEvidence={(record) => setDrawerTarget({ type: 'deviation', record })}
                      onAttachToCase={(record) =>
                        setCaseAttachPayload({
                          evidenceType: 'Behavioral Deviation',
                          referenceId: record.detectionId,
                          title: `${record.title} (${record.detectionId})`,
                          description: record.explanation,
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Frequency Analysis */}
            {activeTab === 'frequency' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Transaction Frequency Over Time
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Week: {fmt(fingerprint.frequencyMetrics?.txPerWeek, 2)} · Month: {fmt(fingerprint.frequencyMetrics?.txPerMonth, 2)} · Max/day: {fmt(fingerprint.frequencyMetrics?.maxDailyFrequency, 0)} · Rapid bursts (≤15m): {fingerprint.frequencyMetrics?.rapidBurstCount ?? 0}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {(['daily', 'weekly', 'monthly'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setFreqView(mode)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize ${
                            freqView === mode
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-100 text-slate-600 dark:bg-[#0D1526] dark:text-slate-300'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={frequencySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 10 }} />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Area type="monotone" dataKey="count" name="Transactions" stroke="#F59E0B" fill="#FBBF24" fillOpacity={0.25} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Daily Frequency Distribution
                    </h3>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={fingerprint.frequencyMetrics?.frequencyDistribution || []}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                          <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 10 }} />
                          <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 10 }} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar dataKey="count" name="Days" fill="#F59E0B" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Inter-Transaction Intervals
                    </h3>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                        <p className="text-[10px] text-slate-500">Average Interval</p>
                        <p className="mt-1 font-mono text-base font-bold">{fmt(fingerprint.frequencyMetrics?.avgIntervalHours, 2, 'h')}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                        <p className="text-[10px] text-slate-500">Median Interval</p>
                        <p className="mt-1 font-mono text-base font-bold">{fmt(fingerprint.frequencyMetrics?.medianIntervalHours, 2, 'h')}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                        <p className="text-[10px] text-slate-500">Shortest Observed</p>
                        <p className="mt-1 font-mono text-base font-bold">{fmt(fingerprint.frequencyMetrics?.minIntervalHours, 3, 'h')}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                        <p className="text-[10px] text-slate-500">Longest Observed</p>
                        <p className="mt-1 font-mono text-base font-bold">{fmt(fingerprint.frequencyMetrics?.maxIntervalHours, 1, 'h')}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Timing Analysis */}
            {activeTab === 'timing' && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                    Hour-of-Day × Weekday Activity Heatmap
                  </h3>
                  <FingerprintHeatmap
                    matrix={fingerprint.timingMetrics?.heatmapMatrix || []}
                    timezone={fingerprint.timingMetrics?.timezone || timezone}
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Day-of-Week Distribution
                    </h3>
                    <div className="h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={fingerprint.timingMetrics?.weekdayDistribution || []}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                          <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 10 }} />
                          <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 10 }} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar dataKey="count" name="Transactions" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Historical vs Current Hourly Share (%)
                    </h3>
                    {timingCompareData.length > 0 ? (
                      <div className="h-60">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={timingCompareData}>
                            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                            <XAxis dataKey="hour" interval={2} tick={{ fill: axisColor, fontSize: 9 }} />
                            <YAxis tick={{ fill: axisColor, fontSize: 10 }} />
                            <Tooltip contentStyle={tooltipStyle} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            <Line type="monotone" dataKey="Baseline" stroke="#64748B" strokeWidth={2} dot={false} />
                            <Line type="monotone" dataKey="Current" stroke="#F59E0B" strokeWidth={2.5} dot={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <p className="py-12 text-center text-xs text-slate-500">
                        Insufficient data to compare historical and current hourly distributions.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Size & Direction */}
            {activeTab === 'size' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    { label: 'Mean', val: fmt(activeSizeMetrics?.mean, 4) },
                    { label: 'Median', val: fmt(activeSizeMetrics?.median, 4) },
                    { label: 'Min / Max', val: `${fmt(activeSizeMetrics?.min, 3)} / ${fmt(activeSizeMetrics?.max, 3)}` },
                    { label: 'Std Dev', val: fmt(activeSizeMetrics?.stdDev, 4) },
                    { label: 'IQR', val: fmt(activeSizeMetrics?.iqr, 4) },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]"
                    >
                      <p className="text-[10px] font-semibold uppercase text-slate-500">
                        {s.label} ({activeSizeMetrics?.asset || selectedAsset})
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-white">{s.val}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Transaction Size Distribution ({activeSizeMetrics?.asset || selectedAsset})
                    </h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activeSizeMetrics?.distribution || []}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                          <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 9 }} />
                          <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 10 }} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Bar dataKey="count" name="Transactions" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Incoming vs Outgoing Volume Over Time ({activeSizeMetrics?.asset || selectedAsset})
                    </h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={activeSizeMetrics?.volumeOverTime || []}>
                          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                          <XAxis dataKey="period" tick={{ fill: axisColor, fontSize: 9 }} />
                          <YAxis tick={{ fill: axisColor, fontSize: 10 }} />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="incomingVolume" name="Incoming" fill="#10B981" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="outgoingVolume" name="Outgoing" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: Counterparty Interaction Fingerprinting */}
            {activeTab === 'counterparties' && (
              <div className="space-y-6">
                {fingerprint.interactionMetrics?.networkGraph?.nodes?.length > 1 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                    <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                      Interactive Counterparty Relationship Graph
                    </h3>
                    <WalletNetworkGraph
                      nodes={fingerprint.interactionMetrics.networkGraph.nodes}
                      edges={fingerprint.interactionMetrics.networkGraph.edges}
                      chain={fingerprint.blockchain}
                      symbol={fingerprint.primaryAsset}
                    />
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Counterparties ({cpTotal})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={cpSearch}
                        onChange={(e) => {
                          setCpSearch(e.target.value);
                          setCpPage(1);
                        }}
                        placeholder="Search address..."
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                      />
                      <select
                        value={cpDirection}
                        onChange={(e) => {
                          setCpDirection(e.target.value);
                          setCpPage(1);
                        }}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                      >
                        <option value="all">All Directions</option>
                        <option value="incoming">Incoming</option>
                        <option value="outgoing">Outgoing</option>
                        <option value="bidirectional">Bidirectional</option>
                      </select>
                    </div>
                  </div>

                  {cpError ? (
                    <ErrorState
                      title="Unable to Load Counterparties"
                      message={cpError}
                      onRetry={loadCounterparties}
                    />
                  ) : cpLoading ? (
                    <SkeletonList />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[680px] text-left text-xs">
                        <thead className="border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500 dark:border-[#1E2D47]">
                          <tr>
                            <th className="py-2.5 pr-4">Counterparty</th>
                            <th className="py-2.5 px-3">Txs</th>
                            <th className="py-2.5 px-3">In / Out</th>
                            <th className="py-2.5 px-3">Volume (by Asset)</th>
                            <th className="py-2.5 px-3">Last Interaction</th>
                            <th className="py-2.5 pl-3 text-right">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D47]">
                          {(Array.isArray(cpItems) ? cpItems : []).map((cp) => (
                            <tr
                              key={cp.walletAddress}
                              className="cursor-pointer hover:bg-amber-50/40 dark:hover:bg-[#1A2640]/50"
                              onClick={() => setDrawerTarget({ type: 'counterparty', record: cp })}
                            >
                              <td className="py-3 pr-4 font-mono font-semibold text-slate-900 dark:text-white">
                                {shortenAddress(cp.walletAddress, 8, 6)}
                                {cp.isRepeated && (
                                  <span className="ml-2 rounded bg-cyan-100 px-1.5 py-0.5 text-[9px] font-sans font-bold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
                                    Repeated
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono font-bold">{cp.txCount}</td>
                              <td className="py-3 px-3 font-mono">
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                                  <ArrowDownLeft className="h-3 w-3" />
                                  {cp.incomingCount}
                                </span>
                                {' / '}
                                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                                  <ArrowUpRight className="h-3 w-3" />
                                  {cp.outgoingCount}
                                </span>
                              </td>
                              <td className="py-3 px-3 font-mono text-[11px]">
                                {Array.isArray(cp.volumeByAsset) && cp.volumeByAsset.length > 0
                                  ? cp.volumeByAsset.map((v) => `${Number(v.totalVolume || 0).toFixed(3)} ${v.asset}`).join(', ')
                                  : 'Unavailable'}
                              </td>
                              <td className="py-3 px-3 text-slate-500">
                                {cp.lastInteractionDate ? formatDateShort(cp.lastInteractionDate) : 'Unavailable'}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDrawerTarget({ type: 'counterparty', record: cp });
                                  }}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:border-amber-400 dark:border-[#1E2D47]"
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {cpTotal > 12 && (
                    <div className="mt-4">
                      <Pagination
                        currentPage={cpPage}
                        totalItems={cpTotal}
                        pageSize={12}
                        onPageChange={setCpPage}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 6: Behavioral Deviations */}
            {activeTab === 'deviations' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <select
                    value={devMethodFilter}
                    onChange={(e) => setDevMethodFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                  >
                    <option value="all">All Methodologies</option>
                    <option value="statistical">Statistical</option>
                    <option value="rule_based">Rule-Based</option>
                    <option value="ml_based">ML-Based</option>
                  </select>
                  <select
                    value={devSeverityFilter}
                    onChange={(e) => setDevSeverityFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                  >
                    <option value="all">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  <select
                    value={devCategoryFilter}
                    onChange={(e) => setDevCategoryFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
                  >
                    <option value="all">All Categories</option>
                    <option value="frequency_increase">Frequency Increase</option>
                    <option value="frequency_decrease">Frequency Decrease</option>
                    <option value="transaction_size_change">Transaction Size Change</option>
                    <option value="large_transaction">Large Transaction</option>
                    <option value="inactive_period_activity">Inactive Period Activity</option>
                    <option value="new_counterparty_spike">New Counterparty Spike</option>
                    <option value="directional_ratio_shift">Directional Ratio Shift</option>
                    <option value="interval_pattern_change">Interval Pattern Change</option>
                    <option value="volume_change">Volume Change</option>
                    <option value="interaction_pattern_change">Interaction Pattern Change</option>
                    <option value="ml_behavioral_outlier">ML Behavioral Outlier</option>
                  </select>
                </div>

                {devError && (
                  <ErrorState
                    title="Unable to Load Behavioral Deviations"
                    message={devError}
                    onRetry={reloadDeviations}
                  />
                )}

                <DeviationCardsPanel
                  deviations={deviations}
                  onInspectEvidence={(record) => setDrawerTarget({ type: 'deviation', record })}
                  onAttachToCase={(record) =>
                    setCaseAttachPayload({
                      evidenceType: 'Behavioral Deviation',
                      referenceId: record.detectionId,
                      title: `${record.title} (${record.detectionId})`,
                      description: record.explanation,
                    })
                  }
                />
              </div>
            )}

            {/* TAB 7: Version History */}
            {activeTab === 'history' && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#1E2D47] dark:bg-[#131E34]">
                <h3 className="mb-4 text-sm font-bold text-slate-900 dark:text-white">
                  Saved Fingerprint Versions ({historyItems.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500 dark:border-[#1E2D47]">
                      <tr>
                        <th className="py-2.5 pr-4">Version</th>
                        <th className="py-2.5 px-3">Transactions</th>
                        <th className="py-2.5 px-3">Tx/Day</th>
                        <th className="py-2.5 px-3">Counterparties</th>
                        <th className="py-2.5 px-3">Deviation Score</th>
                        <th className="py-2.5 px-3">Deviations</th>
                        <th className="py-2.5 px-3">Generated</th>
                        <th className="py-2.5 pl-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D47]">
                      {(Array.isArray(historyItems) ? historyItems : []).map((item) => (
                        <tr key={item._id}>
                          <td className="py-3 pr-4 font-mono font-bold text-slate-900 dark:text-white">
                            v{item.fingerprintVersion}
                            {item.isLatest && (
                              <span className="ml-2 rounded bg-amber-400/20 px-1.5 py-0.5 font-sans text-[9px] font-bold text-amber-800 dark:text-amber-300">
                                Latest
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono">{item.totalTransactions}</td>
                          <td className="py-3 px-3 font-mono">{fmt(item.frequencyMetrics?.txPerDay, 2)}</td>
                          <td className="py-3 px-3 font-mono">{item.interactionMetrics?.uniqueCounterparties ?? '—'}</td>
                          <td className="py-3 px-3 font-mono">
                            {item.deviationScore?.score !== null && item.deviationScore?.score !== undefined
                              ? `${item.deviationScore.score}/100`
                              : 'Insufficient'}
                          </td>
                          <td className="py-3 px-3 font-mono">{item.deviationSummary?.totalDeviations ?? 0}</td>
                          <td className="py-3 px-3 text-slate-500">{formatDateTime(item.generatedAt)}</td>
                          <td className="py-3 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => loadWalletData(activeWallet, chain, item.fingerprintVersion)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:border-amber-400 dark:border-[#1E2D47]"
                            >
                              View Version
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <TransactionEvidenceDrawer
        target={drawerTarget}
        walletAddress={activeWallet}
        blockchain={chain}
        onClose={() => setDrawerTarget(null)}
      />

      <AttachToCaseModal
        payload={caseAttachPayload}
        onClose={() => setCaseAttachPayload(null)}
      />
    </DashboardLayout>
  );
}
