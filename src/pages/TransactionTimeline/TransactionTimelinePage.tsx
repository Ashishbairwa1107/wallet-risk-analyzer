import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { FingerprintSummaryBadge } from '@/components/behavioralFingerprinting/FingerprintSummaryBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { CopyButton } from '@/components/common/CopyButton';
import {
  SkeletonChart,
  SkeletonList,
  SkeletonStatCard,
} from '@/components/common/Skeleton';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { TimelineStatsGrid } from '@/components/transactionTimeline/TimelineStatsGrid';
import {
  countActiveFilters,
  TimelineFilters,
  TimelineFilterState,
} from '@/components/transactionTimeline/TimelineFilters';
import { TimelineCharts } from '@/components/transactionTimeline/TimelineCharts';
import { UnusualActivityPanel } from '@/components/transactionTimeline/UnusualActivityPanel';
import { TransactionTimelineList } from '@/components/transactionTimeline/TransactionTimelineList';
import { TransactionDetailPanel } from '@/components/transactionTimeline/TransactionDetailPanel';
import { fetchTransactionTimeline } from '@/services/transactionTimelineService';
import { getAnalysisHistory } from '@/services/walletService';
import {
  TimelineChartBucket,
  TimelineTransaction,
  TransactionTimelineResponse,
} from '@/types/transactionTimeline';
import { AnalysisHistoryItem, BlockchainNetworkId } from '@/types/wallet';
import { shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { useSettings } from '@/context/SettingsContext';

const DEFAULT_FILTERS: TimelineFilterState = {
  range: 'all',
  startDate: '',
  endDate: '',
  minAmount: '',
  maxAmount: '',
  direction: 'all',
  status: 'all',
  asset: 'ALL',
  search: '',
  suspiciousOnly: false,
  sortOrder: 'desc',
};

const PAGE_SIZE = 20;

export function TransactionTimelinePage() {
  const { walletAddress: paramAddress } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { useDemoMode } = useSettings();

  const initialAddress = (paramAddress || searchParams.get('address') || '').trim();
  const initialTxFilter = (searchParams.get('tx') || '').trim();
  const rawChainParam = (searchParams.get('chain') || searchParams.get('blockchain') || 'ethereum')
    .trim()
    .toLowerCase();
  const initialChain: BlockchainNetworkId = ['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(
    rawChainParam
  )
    ? (rawChainParam as BlockchainNetworkId)
    : 'ethereum';

  const [walletInput, setWalletInput] = useState(initialAddress);
  const [walletError, setWalletError] = useState<string | undefined>(undefined);
  const [chain, setChain] = useState<BlockchainNetworkId>(initialChain);
  const [activeWallet, setActiveWallet] = useState(initialAddress);

  const [filters, setFilters] = useState<TimelineFilterState>(() => ({
    ...DEFAULT_FILTERS,
    ...(initialTxFilter ? { search: initialTxFilter } : {}),
  }));
  const [debouncedFilters, setDebouncedFilters] = useState<TimelineFilterState>(() => ({
    ...DEFAULT_FILTERS,
    ...(initialTxFilter ? { search: initialTxFilter } : {}),
  }));
  const [page, setPage] = useState(1);

  const [data, setData] = useState<TransactionTimelineResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedTx, setSelectedTx] = useState<TimelineTransaction | null>(null);
  const [recentWallets, setRecentWallets] = useState<AnalysisHistoryItem[]>([]);

  const debounceRef = useRef<number | null>(null);

  // Sync URL address/chain param changes
  useEffect(() => {
    const qAddr = searchParams.get('address');
    const qChain = searchParams.get('chain') as BlockchainNetworkId | null;
    const targetAddr = paramAddress || qAddr;
    if (targetAddr && targetAddr !== activeWallet) {
      setWalletInput(targetAddr);
      setActiveWallet(targetAddr);
      setPage(1);
    }
    if (qChain && qChain !== chain) {
      setChain(qChain);
      setPage(1);
    }
  }, [paramAddress, searchParams, activeWallet, chain]);

  // Load user's real analyzed wallet history for quick selection
  useEffect(() => {
    if (useDemoMode) {
      setRecentWallets([]);
      return;
    }
    let mounted = true;
    getAnalysisHistory({ useDemoMode: false })
      .then((items) => {
        if (!mounted) return;
        const seen = new Set<string>();
        const unique = items.filter((item) => {
          const key = `${item.walletAddress.toLowerCase()}:${item.chain}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setRecentWallets(unique.slice(0, 6));
      })
      .catch(() => {
        if (mounted) setRecentWallets([]);
      });
    return () => {
      mounted = false;
    };
  }, [useDemoMode]);

  // Debounce free-text and numeric filters to prevent excessive API calls
  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      setDebouncedFilters(filters);
    }, 320);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [filters]);

  const loadTimeline = useCallback(
    async (targetAddress: string, targetChain: BlockchainNetworkId, targetPage: number, refresh = false) => {
      const check = validateWalletAddress(targetAddress, targetChain);
      if (!check.valid) {
        setWalletError(check.error);
        return;
      }

      setWalletError(undefined);
      setLoading(true);
      setError(null);

      try {
        const res = await fetchTransactionTimeline(targetAddress, {
          blockchain: targetChain,
          range: debouncedFilters.range,
          startDate: debouncedFilters.range === 'custom' ? debouncedFilters.startDate : undefined,
          endDate: debouncedFilters.range === 'custom' ? debouncedFilters.endDate : undefined,
          minAmount: debouncedFilters.minAmount,
          maxAmount: debouncedFilters.maxAmount,
          direction: debouncedFilters.direction,
          status: debouncedFilters.status,
          asset: debouncedFilters.asset,
          search: debouncedFilters.search,
          suspiciousOnly: debouncedFilters.suspiciousOnly,
          sortOrder: debouncedFilters.sortOrder,
          page: targetPage,
          limit: PAGE_SIZE,
          refresh,
        });
        setData(res);
      } catch (err) {
        setData(null);
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load transaction timeline from the backend API.'
        );
      } finally {
        setLoading(false);
      }
    },
    [debouncedFilters]
  );

  // Trigger API fetch when activeWallet, chain, page, or debounced filters change
  useEffect(() => {
    if (!activeWallet) return;
    loadTimeline(activeWallet, chain, page, false);
  }, [activeWallet, chain, page, debouncedFilters, loadTimeline]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWalletAddress(walletInput, chain);
    if (!check.valid) {
      setWalletError(check.error);
      return;
    }
    const trimmed = walletInput.trim();
    setWalletError(undefined);
    setSelectedTx(null);
    setPage(1);
    setActiveWallet(trimmed);

    const next = new URLSearchParams(searchParams);
    next.set('address', trimmed);
    next.set('chain', chain);
    setSearchParams(next, { replace: true });
  };

  const handleSelectQuickWallet = (addr: string, targetChain: BlockchainNetworkId) => {
    setWalletInput(addr);
    setChain(targetChain);
    setWalletError(undefined);
    setSelectedTx(null);
    setPage(1);
    setActiveWallet(addr);

    const next = new URLSearchParams(searchParams);
    next.set('address', addr);
    next.set('chain', targetChain);
    setSearchParams(next, { replace: true });
  };

  const handleFilterChange = (patch: Partial<TimelineFilterState>) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const handleClearFilters = () => {
    setPage(1);
    setFilters(DEFAULT_FILTERS);
    setDebouncedFilters(DEFAULT_FILTERS);
  };

  const handleSelectChartBucket = (bucket: TimelineChartBucket) => {
    const startDay = bucket.startIso.slice(0, 10);
    const endDay = bucket.endIso.slice(0, 10);
    handleFilterChange({
      range: 'custom',
      startDate: startDay,
      endDate: endDay,
    });
  };

  const handleSelectTxHash = (hash: string) => {
    if (!data) return;
    const match = data.transactions.find((t) => t.transactionHash === hash);
    if (match) {
      setSelectedTx(match);
    } else {
      handleFilterChange({ search: hash });
    }
  };

  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);
  const networkMeta = getNetworkMeta(chain);

  return (
    <DashboardLayout
      title="Advanced Transaction Timeline"
      subtitle="Chronological wallet investigation with visual analytics and rule-based anomaly detection"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={CalendarClock}
          badge="Transaction Timeline"
          title="Advanced Transaction Timeline"
          description="Explore real incoming and outgoing wallet activity chronologically, filter by date, amount, or asset, and inspect rule-based unusual activity periods."
          accent="amber"
          actions={
            activeWallet && (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/ai-investigation-assistant?wallet=${encodeURIComponent(activeWallet)}&chain=${chain}&source=transaction_timeline`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Ask AI Assistant
                </Link>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => loadTimeline(activeWallet, chain, page, true)}
                  className="wra-btn-secondary"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh Data
                </button>
              </div>
            )
          }
        />

        {/* Notice if Demo Mode toggle is on */}
        {useDemoMode && (
          <div className="rounded-2xl border border-amber-300/80 bg-amber-50/85 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>Live / Stored Backend Data Required:</strong> The Advanced Transaction Timeline never generates synthetic or dummy transactions. Disable Demo Mode in Settings to query live blockchain records or your saved MongoDB analyses.
          </div>
        )}

        {/* Wallet & Network Selector Form */}
        <form onSubmit={handleSubmit} className="wra-card space-y-4 p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-6">
              <WalletInput
                id="timeline-wallet-input"
                label="Wallet Address"
                value={walletInput}
                onChange={(val) => {
                  setWalletInput(val);
                  if (walletError) setWalletError(undefined);
                }}
                error={walletError}
                placeholder="Enter EVM wallet address (0x...)"
              />
            </div>

            <div className="lg:col-span-4">
              <BlockchainSelector
                id="timeline-chain-selector"
                label="Blockchain Network"
                value={chain}
                onChange={(nextChain) => {
                  setChain(nextChain);
                  setPage(1);
                }}
              />
            </div>

            <div className="lg:col-span-2">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                Load Timeline
              </button>
            </div>
          </div>

          {recentWallets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/75 pt-3 text-[11px] dark:border-[#1E2D47]">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Your recent analyses:
              </span>
              {recentWallets.map((item) => (
                <button
                  key={`${item.analysisId}-${item.walletAddress}`}
                  type="button"
                  onClick={() => handleSelectQuickWallet(item.walletAddress, item.chain)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:border-amber-500/40"
                >
                  {shortenAddress(item.walletAddress, 6, 4)} · {getNetworkMeta(item.chain).symbol}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Active Wallet Header Pill */}
        {activeWallet && data && (
          <div className="wra-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-bold text-amber-800 dark:text-amber-300">
                {data.networkName}
              </span>
              <span className="break-all font-mono font-bold text-slate-900 dark:text-white">
                {data.walletAddress}
              </span>
              <CopyButton
                value={data.walletAddress}
                label="Copy wallet address"
                toastMessage="Wallet address copied"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                Source:{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {data.dataCoverage.source === 'live'
                    ? `Live (${data.dataCoverage.provider || 'provider'})`
                    : 'Stored Analysis (MongoDB)'}
                </strong>
              </span>
            </div>
          </div>
        )}

        {/* Partial Data Warning Banner */}
        {data && data.dataCoverage.partialData && data.dataCoverage.warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-300/80 bg-amber-50/80 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">Partial Transaction Coverage</p>
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed">
                  {data.dataCoverage.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <ErrorState
            title="Unable to Load Transaction Timeline"
            message={error}
            onRetry={activeWallet ? () => loadTimeline(activeWallet, chain, page, true) : undefined}
          />
        )}

        {/* Prompt State when no wallet selected yet */}
        {!activeWallet && !loading && !error && (
          <EmptyState
            icon={<CalendarClock className="h-6 w-6 text-amber-600 dark:text-amber-400" />}
            title="Enter a wallet address to inspect its timeline"
            description={`Submit a public ${networkMeta.name} address above (or select one from your recent analyses) to load real chronological transaction history, visual charts, and rule-based anomaly indicators.`}
          />
        )}

        {/* Loading Skeletons */}
        {loading && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {(['amber', 'green', 'amber', 'blue', 'purple', 'cyan'] as const).map(
                (accent, idx) => (
                  <SkeletonStatCard key={idx} accent={accent} variant="compact" showBadge={false} />
                )
              )}
            </div>
            <SkeletonChart variant="bar" heightClass="h-64" showControls />
            <div className="wra-card p-5">
              <SkeletonList items={5} variant="timeline" showHeader />
            </div>
          </div>
        )}

        {/* Loaded Data */}
        {!loading && !error && data && (
          <>
            <TimelineStatsGrid summary={data.summary} />

            <FingerprintSummaryBadge
              walletAddress={data.walletAddress}
              blockchain={chain}
              onSelectTxHash={handleSelectTxHash}
            />

            <TimelineFilters
              filters={filters}
              availableAssets={data.availableAssets}
              onChange={handleFilterChange}
              onClear={handleClearFilters}
              disabled={loading}
            />

            <TimelineCharts
              buckets={data.chartBuckets}
              granularity={data.granularity}
              nativeSymbol={data.nativeSymbol}
              onSelectBucket={handleSelectChartBucket}
            />

            <UnusualActivityPanel
              anomalies={data.anomalies}
              methodology={data.detectionMethodology}
              disclaimer={data.anomalyDisclaimer}
              mlContext={data.mlContext}
              onSelectTxHash={handleSelectTxHash}
            />

            {data.summary.totalAvailableTransactions === 0 ? (
              <EmptyState
                title="No transactions found for this wallet"
                description={`No live or stored transactions were retrieved for ${shortenAddress(data.walletAddress, 6, 4)} on ${data.networkName}.`}
              />
            ) : data.transactions.length === 0 ? (
              <EmptyState
                title="No transactions match your filters"
                description="Adjust your date range, amount bounds, asset, direction, or search query to display matching activity."
                action={
                  activeFilterCount > 0 ? (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      Clear All Filters
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <TransactionTimelineList
                transactions={data.transactions}
                totalItems={data.pagination.total}
                page={data.pagination.page}
                pageSize={data.pagination.limit}
                selectedTxId={selectedTx?.id ?? null}
                onPageChange={setPage}
                onOpenDetails={(tx) => setSelectedTx(tx)}
              />
            )}
          </>
        )}

        {/* Slide-Over Transaction Details Panel */}
        {selectedTx && data && (
          <TransactionDetailPanel
            transaction={selectedTx}
            walletAddress={data.walletAddress}
            blockchain={data.blockchain}
            anomalies={data.anomalies}
            mlContext={data.mlContext}
            onClose={() => setSelectedTx(null)}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
