import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  Coins,
  Download,
  Flame,
  Network,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import {
  AnomalyHeatmapResponse,
  ClusterHeatmapResponse,
  DrillDownTarget,
  HeatmapFilterState,
  HeatmapOverviewResponse,
  HeatmapTabId,
  TimeHeatmapResponse,
  VolumeHeatmapResponse,
  WalletHeatmapMetric,
  WalletHeatmapResponse,
  WalletHeatmapSortBy,
} from '@/types/riskHeatmap';
import {
  fetchAnomalyHeatmap,
  fetchClusterHeatmap,
  fetchHeatmapOverview,
  fetchTimeHeatmap,
  fetchVolumeHeatmap,
  fetchWalletHeatmap,
} from '@/services/riskHeatmapService';
import { HeatmapOverviewCards } from '@/components/riskHeatmap/HeatmapOverviewCards';
import { HeatmapFiltersBar } from '@/components/riskHeatmap/HeatmapFiltersBar';
import { HeatmapSkeleton } from '@/components/riskHeatmap/HeatmapSkeleton';
import { HeatmapMethodologyCard } from '@/components/riskHeatmap/HeatmapMethodologyCard';
import { TimeRiskHeatmap } from '@/components/riskHeatmap/TimeRiskHeatmap';
import { TransactionVolumeHeatmap } from '@/components/riskHeatmap/TransactionVolumeHeatmap';
import { WalletRiskHeatmap } from '@/components/riskHeatmap/WalletRiskHeatmap';
import { RelationshipClusterHeatmap } from '@/components/riskHeatmap/RelationshipClusterHeatmap';
import { SuspiciousActivityHeatmap } from '@/components/riskHeatmap/SuspiciousActivityHeatmap';
import { HeatmapDrillDownDrawer } from '@/components/riskHeatmap/HeatmapDrillDownDrawer';
import { HeatmapExportModal } from '@/components/riskHeatmap/HeatmapExportModal';

const DEFAULT_FILTERS: HeatmapFilterState = {
  datePreset: 'all',
  startDate: '',
  endDate: '',
  blockchain: 'all',
  riskCategory: 'all',
  direction: 'all',
  unusualOnly: false,
  activityType: 'all',
  asset: 'ALL',
  minAmount: '',
  maxAmount: '',
  interval: 'day',
  timezone: 'UTC',
  wallets: [],
  clusterIds: [],
  search: '',
};

const TABS: { id: HeatmapTabId; label: string; icon: typeof CalendarClock }[] = [
  { id: 'time', label: 'Time-Based Risk', icon: CalendarClock },
  { id: 'volume', label: 'Transaction Volume', icon: Coins },
  { id: 'wallets', label: 'Wallet Risk', icon: Wallet },
  { id: 'clusters', label: 'Relationship Clusters', icon: Network },
  { id: 'anomalies', label: 'Suspicious Activity', icon: ShieldAlert },
];

export function RiskHeatmapPage() {
  const [activeTab, setActiveTab] = useState<HeatmapTabId>('time');
  const [filters, setFilters] = useState<HeatmapFilterState>(DEFAULT_FILTERS);
  const [debouncedFilters, setDebouncedFilters] = useState<HeatmapFilterState>(DEFAULT_FILTERS);

  const [walletMetric, setWalletMetric] = useState<WalletHeatmapMetric>('avgRiskScore');
  const [walletSortBy, setWalletSortBy] = useState<WalletHeatmapSortBy>('riskScore');
  const [walletSortOrder, setWalletSortOrder] = useState<'asc' | 'desc'>('desc');
  const [walletPage, setWalletPage] = useState(1);

  const [overview, setOverview] = useState<HeatmapOverviewResponse | null>(null);
  const [timeData, setTimeData] = useState<TimeHeatmapResponse | null>(null);
  const [volumeData, setVolumeData] = useState<VolumeHeatmapResponse | null>(null);
  const [walletData, setWalletData] = useState<WalletHeatmapResponse | null>(null);
  const [clusterData, setClusterData] = useState<ClusterHeatmapResponse | null>(null);
  const [anomalyData, setAnomalyData] = useState<AnomalyHeatmapResponse | null>(null);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingTab, setLoadingTab] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [drillDownTarget, setDrillDownTarget] = useState<DrillDownTarget | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const debounceRef = useRef<number | null>(null);

  // Debounce text/number filter changes to minimize redundant API calls
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      setDebouncedFilters(filters);
      setWalletPage(1);
    }, 280);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [filters]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await fetchHeatmapOverview(debouncedFilters);
      setOverview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Risk Heatmap overview.');
    } finally {
      setLoadingOverview(false);
    }
  }, [debouncedFilters]);

  const loadActiveTab = useCallback(async () => {
    setLoadingTab(true);
    setError(null);
    try {
      if (activeTab === 'time') {
        const res = await fetchTimeHeatmap(debouncedFilters);
        setTimeData(res);
      } else if (activeTab === 'volume') {
        const res = await fetchVolumeHeatmap(debouncedFilters);
        setVolumeData(res);
      } else if (activeTab === 'wallets') {
        const res = await fetchWalletHeatmap(debouncedFilters, {
          metric: walletMetric,
          sortBy: walletSortBy,
          sortOrder: walletSortOrder,
          page: walletPage,
          limit: 20,
        });
        setWalletData(res);
      } else if (activeTab === 'clusters') {
        const res = await fetchClusterHeatmap(debouncedFilters);
        setClusterData(res);
      } else if (activeTab === 'anomalies') {
        const res = await fetchAnomalyHeatmap(debouncedFilters);
        setAnomalyData(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load heatmap visualization data.');
    } finally {
      setLoadingTab(false);
    }
  }, [activeTab, debouncedFilters, walletMetric, walletSortBy, walletSortOrder, walletPage]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  const handleRefresh = () => {
    void loadOverview();
    void loadActiveTab();
  };

  const handleResetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setWalletPage(1);
  };

  return (
    <DashboardLayout
      title="Risk Heatmap"
      subtitle="Visualize Risk. Discover Patterns. Investigate Faster."
    >
      <div className="space-y-5">
        <ModuleHeader
          icon={Flame}
          badge="Risk Heatmap & Suspicious Activity Intelligence"
          title="Visualize Risk. Discover Patterns. Investigate Faster."
          description="Data-driven multi-dimensional heatmaps across time, asset-separated volume, individual wallets, relationship clusters, and detected unusual activity. Click any cell to trace underlying transactions."
          accent="amber"
          actions={
            <>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loadingOverview || loadingTab}
                className="wra-btn-secondary"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingOverview || loadingTab ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:from-amber-400 hover:to-yellow-300"
              >
                <Download className="h-3.5 w-3.5" />
                Export Report
              </button>
            </>
          }
        />

        {/* Overview KPIs */}
        <HeatmapOverviewCards overview={overview} loading={loadingOverview} />

        {/* Coverage Warnings */}
        {overview && overview.dataCoverage.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-300/80 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div className="space-y-0.5">
                <p className="font-bold">Data Coverage Notices</p>
                <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                  {overview.dataCoverage.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* Global Filters */}
        <HeatmapFiltersBar
          filters={filters}
          onChange={setFilters}
          onReset={handleResetFilters}
          availableBlockchains={overview?.availableBlockchains || []}
          availableAssets={overview?.availableAssets || []}
          availableClusters={
            overview?.clustersSummary.map((c) => ({
              clusterId: c.id,
              label: c.label,
              blockchain: c.blockchain,
              walletCount: c.walletCount,
            })) || []
          }
          availableWallets={overview?.walletsSummary || []}
        />

        {/* Behavioral Fingerprinting Integration Link */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs dark:border-amber-500/25 dark:bg-amber-950/20">
          <p className="text-amber-950 dark:text-amber-200">
            <strong>Behavioral Deviation View:</strong> Inspect per-wallet hour-of-day timing shifts, frequency spikes, and historical baseline deviations in Wallet Behavioral Fingerprinting.
          </p>
          <Link
            to="/wallet-behavioral-fingerprinting"
            className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-slate-950 transition hover:bg-amber-300"
          >
            Open Fingerprinting →
          </Link>
        </div>

        {/* Tab Switcher */}
        <div
          className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-card dark:border-[#1E2D47] dark:bg-[#0D1526]"
          role="tablist"
          aria-label="Heatmap visualization views"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#131E34] dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Error State */}
        {error && (
          <ErrorState
            title="Unable to Load Risk Heatmap"
            message={error}
            onRetry={handleRefresh}
          />
        )}

        {/* Active Heatmap View */}
        {!error && loadingTab && <HeatmapSkeleton rows={5} cols={10} />}

        {!error && !loadingTab && overview && !overview.dataCoverage.hasData && (
          <EmptyState
            icon={<Flame className="h-5 w-5" />}
            title="No analyzed blockchain data found yet"
            description="Risk Heatmap aggregates real Wallet Analyses, Transactions, Relationship Clusters, and Anomaly records from your workspace. Analyze a wallet first to populate real heatmaps."
            action={
              <Link to="/analyze" className="wra-btn-primary">
                <SearchCheck className="h-4 w-4" />
                Analyze a Wallet
              </Link>
            }
          />
        )}

        {!error && !loadingTab && overview?.dataCoverage.hasData && (
          <>
            {activeTab === 'time' && timeData && (
              <TimeRiskHeatmap data={timeData} onSelectCell={setDrillDownTarget} />
            )}
            {activeTab === 'volume' && volumeData && (
              <TransactionVolumeHeatmap data={volumeData} onSelectCell={setDrillDownTarget} />
            )}
            {activeTab === 'wallets' && walletData && (
              <WalletRiskHeatmap
                data={walletData}
                metric={walletMetric}
                onMetricChange={setWalletMetric}
                sortBy={walletSortBy}
                sortOrder={walletSortOrder}
                onSortChange={(s, order) => {
                  setWalletSortBy(s);
                  setWalletSortOrder(order);
                  setWalletPage(1);
                }}
                onPageChange={setWalletPage}
                onSelectCell={setDrillDownTarget}
              />
            )}
            {activeTab === 'clusters' && clusterData && (
              <RelationshipClusterHeatmap data={clusterData} onSelectCell={setDrillDownTarget} />
            )}
            {activeTab === 'anomalies' && anomalyData && (
              <SuspiciousActivityHeatmap data={anomalyData} onSelectCell={setDrillDownTarget} />
            )}
          </>
        )}

        {/* Methodology & Disclaimers */}
        {overview?.methodology && <HeatmapMethodologyCard methodology={overview.methodology} />}
      </div>

      {/* Drill-Down Drawer */}
      <HeatmapDrillDownDrawer
        target={drillDownTarget}
        filters={debouncedFilters}
        onClose={() => setDrillDownTarget(null)}
      />

      {/* Export Modal */}
      <HeatmapExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        filters={debouncedFilters}
      />
    </DashboardLayout>
  );
}
