import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Bell,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Brain,
  Briefcase,
  Eye,
  GitBranch,
  PieChart as PieChartIcon,
  Plus,
  Search,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { InteractiveStatCard } from '@/components/dashboard/InteractiveStatCard';
import { CustomizableDashboard } from '@/components/dashboard/CustomizableDashboard';
import { WatchlistOverviewWidget } from '@/components/dashboard/WatchlistOverviewWidget';
import { RiskDistributionChart } from '@/components/charts/RiskDistributionChart';
import {
  ActivityTrendChart,
  IncomingOutgoingChart,
  VolumeBarChart,
} from '@/components/charts/DashboardCharts';
import { RiskBadge } from '@/components/common/RiskBadge';
import { Pagination } from '@/components/common/Pagination';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { CopyButton } from '@/components/common/CopyButton';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { DashboardSkeleton, NotificationsSkeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { CasePriorityBadge, CaseStatusBadge } from '@/components/investigations/CaseBadges';
import {
  formatRelativeTime,
  getNotificationTargetRoute,
  NOTIFICATION_CATEGORY_META,
} from '@/components/notifications/notificationHelpers';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { useNotifications } from '@/context/NotificationContext';
import { useDashboardPreferences } from '@/hooks/useDashboardPreferences';
import {
  DashboardWidgetConfig,
  getWidgetDataDependencies,
} from '@/types/dashboard';
import { getAnalysisHistory, getDashboardMetrics } from '@/services/walletService';
import { listInvestigationCases } from '@/services/investigationService';
import { InvestigationListItem, InvestigationStats } from '@/types/investigation';
import {
  AnalysisHistoryItem,
  BlockchainNetworkId,
  DashboardDateRange,
  DashboardMetrics,
  RiskCategory,
  WatchlistEntry,
} from '@/types/wallet';
import { formatDateShort, formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

export function DashboardPage() {
  const { user, isDemoSession } = useAuth();
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const { isWatched, findWatchedEntry, removeWallet } = useWatchlist();
  const {
    notifications,
    unreadCount,
    loading: notificationsLoading,
    error: notificationsError,
    refreshUnreadCount,
  } = useNotifications();
  const prefs = useDashboardPreferences();

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentAnalyses, setRecentAnalyses] = useState<AnalysisHistoryItem[]>([]);
  const [recentCases, setRecentCases] = useState<InvestigationListItem[]>([]);
  const [casesStats, setCasesStats] = useState<InvestigationStats | null>(null);
  const [casesError, setCasesError] = useState(false);

  const [metricsLoading, setMetricsLoading] = useState(false);
  const [analysesLoading, setAnalysesLoading] = useState(false);
  const [casesLoading, setCasesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadedScopeRef = useRef<string>('');
  const loadedKeysRef = useRef<Set<string>>(new Set());

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskCategory>('All');
  const [dateRange, setDateRange] = useState<DashboardDateRange>('all');
  const [page, setPage] = useState(1);
  const [watchlistModalTarget, setWatchlistModalTarget] = useState<{
    address?: string;
    chain?: BlockchainNetworkId;
  } | null>(null);
  const [removeWatchlistTarget, setRemoveWatchlistTarget] = useState<WatchlistEntry | null>(null);
  const pageSize = 5;
  const navigate = useNavigate();

  const activeDeps = useMemo(
    () => getWidgetDataDependencies(prefs.layout),
    [prefs.layout]
  );
  const needsMetrics = activeDeps.has('metrics');
  const needsAnalyses = activeDeps.has('analyses');
  const needsCases = activeDeps.has('cases');
  const needsNotifications = activeDeps.has('notifications');

  const fetchScopeKey = useMemo(
    () => `${useDemoMode}:${dateRange}:${JSON.stringify(settings.riskThresholds)}:${user?.id ?? 'anon'}`,
    [useDemoMode, dateRange, settings.riskThresholds, user?.id]
  );

  const fetchRequiredData = useCallback(
    async (force = false) => {
      if (prefs.loading) return;

      if (loadedScopeRef.current !== fetchScopeKey || force) {
        loadedScopeRef.current = fetchScopeKey;
        loadedKeysRef.current = new Set();
        if (force) {
          setError(null);
        }
      }

      const loaded = loadedKeysRef.current;
      const tasks: Promise<void>[] = [];

      if (needsMetrics && !loaded.has('metrics')) {
        loaded.add('metrics');
        setMetricsLoading(true);
        tasks.push(
          getDashboardMetrics({ useDemoMode, thresholds: settings.riskThresholds, range: dateRange })
            .then((m) => {
              setMetrics(m);
              setError(null);
            })
            .catch((err) => {
              loaded.delete('metrics');
              setError(
                err instanceof Error ? err.message : 'Failed to load dashboard metrics.'
              );
            })
            .finally(() => setMetricsLoading(false))
        );
      }

      if (needsAnalyses && !loaded.has('analyses')) {
        loaded.add('analyses');
        setAnalysesLoading(true);
        tasks.push(
          getAnalysisHistory({ useDemoMode, thresholds: settings.riskThresholds })
            .then((hist) => setRecentAnalyses(hist))
            .catch((err) => {
              loaded.delete('analyses');
              setError((prev) =>
                prev || (err instanceof Error ? err.message : 'Failed to load analysis history.')
              );
            })
            .finally(() => setAnalysesLoading(false))
        );
      }

      if (needsCases && !loaded.has('cases')) {
        loaded.add('cases');
        setCasesLoading(true);
        setCasesError(false);
        tasks.push(
          listInvestigationCases({ limit: 4, sortBy: 'updatedAt', order: 'desc' }, { useDemoMode })
            .then((res) => {
              setRecentCases(res.items ?? []);
              setCasesStats(res.stats ?? null);
              setCasesError(!res.stats);
            })
            .catch(() => {
              setRecentCases([]);
              setCasesStats(null);
              setCasesError(true);
            })
            .finally(() => setCasesLoading(false))
        );
      }

      if (needsNotifications && !loaded.has('notifications')) {
        loaded.add('notifications');
        refreshUnreadCount();
      }

      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    },
    [
      prefs.loading,
      fetchScopeKey,
      needsMetrics,
      needsAnalyses,
      needsCases,
      needsNotifications,
      useDemoMode,
      dateRange,
      settings.riskThresholds,
      refreshUnreadCount,
    ]
  );

  useEffect(() => {
    fetchRequiredData(false);
  }, [fetchRequiredData]);

  const recentSuspicious = useMemo(() => {
    return recentAnalyses
      .filter((item) => item.riskCategory === 'High' || item.riskCategory === 'Critical')
      .slice(0, 4);
  }, [recentAnalyses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentAnalyses.filter((item) => {
      if (riskFilter !== 'All' && item.riskCategory !== riskFilter) return false;
      if (!q) return true;
      return (
        item.walletAddress.toLowerCase().includes(q) ||
        item.chain.toLowerCase().includes(q)
      );
    });
  }, [recentAnalyses, search, riskFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const toggleWatchlist = (item: AnalysisHistoryItem) => {
    const existing = findWatchedEntry(item.walletAddress, item.chain);
    if (existing) {
      setRemoveWatchlistTarget(existing);
    } else {
      setWatchlistModalTarget({
        address: item.walletAddress,
        chain: item.chain,
      });
    }
  };

  const handleConfirmRemoveWatchlist = async () => {
    if (!removeWatchlistTarget) return;
    try {
      await removeWallet(removeWatchlistTarget.id);
      toast.success(
        `Removed ${shortenAddress(removeWatchlistTarget.walletAddress)} from watchlist`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove wallet from watchlist');
    } finally {
      setRemoveWatchlistTarget(null);
    }
  };

  const recentNotifications = notifications.slice(0, 4);

  const kpiStats = useMemo(() => {
    if (!metrics) return null;
    const lowEntry = metrics.riskDistribution.find((d) => d.name === 'Low');
    const mediumEntry = metrics.riskDistribution.find((d) => d.name === 'Medium');
    const txTotal =
      typeof metrics.totalTransactions === 'number'
        ? metrics.totalTransactions
        : Array.isArray(metrics.volumeByDay)
          ? metrics.volumeByDay.reduce((sum, d) => sum + (Number(d.txCount) || 0), 0)
          : null;

    return {
      lowRiskWallets:
        typeof metrics.lowRiskWallets === 'number'
          ? metrics.lowRiskWallets
          : lowEntry
            ? lowEntry.value
            : null,
      mediumRiskWallets:
        typeof metrics.mediumRiskWallets === 'number'
          ? metrics.mediumRiskWallets
          : mediumEntry
            ? mediumEntry.value
            : null,
      totalTransactions: txTotal,
      completedMlAnalyses:
        typeof metrics.completedMlAnalyses === 'number'
          ? metrics.completedMlAnalyses
          : null,
      activeInvestigations:
        typeof metrics.activeInvestigations === 'number'
          ? metrics.activeInvestigations
          : casesStats
            ? casesStats.openCases + casesStats.inProgressCases
            : null,
    };
  }, [metrics, casesStats]);

  const dataBadge = metrics?.dataSource === 'demo' ? 'Demo' : 'Live';
  const showInitialSkeleton =
    prefs.loading ||
    (needsMetrics && metricsLoading && !metrics) ||
    (needsAnalyses && analysesLoading && recentAnalyses.length === 0 && !metrics);

  const renderWidget = (config: DashboardWidgetConfig) => {
    switch (config.widgetId) {
      case 'total-wallets':
        return (
          <InteractiveStatCard
            title="Total Wallets Analyzed"
            value={metrics?.totalWalletsAnalyzed}
            loading={metricsLoading && !metrics}
            subtitle="Unique public addresses"
            description="View all previously analyzed wallet addresses, risk scores, categories, and timestamps."
            badge={metrics ? dataBadge : undefined}
            icon={Wallet}
            accentColor="orange"
            destination="/history"
            actionLabel="View history"
          />
        );
      case 'low-risk-wallets':
        return (
          <InteractiveStatCard
            title="Low Risk Wallets"
            value={kpiStats?.lowRiskWallets}
            loading={metricsLoading && !metrics}
            unavailable={Boolean(metrics) && kpiStats?.lowRiskWallets === null}
            subtitle="Normal behavioral baselines"
            description="Open analysis history filtered to wallets classified as Low Risk."
            badge={metrics ? dataBadge : undefined}
            icon={ShieldCheck}
            accentColor="green"
            destination="/history?risk=low"
            actionLabel="Filter low"
          />
        );
      case 'medium-risk-wallets':
        return (
          <InteractiveStatCard
            title="Medium Risk Wallets"
            value={kpiStats?.mediumRiskWallets}
            loading={metricsLoading && !metrics}
            unavailable={Boolean(metrics) && kpiStats?.mediumRiskWallets === null}
            subtitle="Moderate anomaly indicators"
            description="Open analysis history filtered to wallets classified as Medium Risk."
            badge={metrics ? dataBadge : undefined}
            icon={AlertTriangle}
            accentColor="yellow"
            destination="/history?risk=medium"
            actionLabel="Filter medium"
          />
        );
      case 'high-risk-wallets':
        return (
          <InteractiveStatCard
            title="High-Risk Wallets"
            value={metrics?.highRiskWallets}
            loading={metricsLoading && !metrics}
            subtitle="High or Critical potential risk"
            description="Open analysis history filtered to High and Critical risk wallets requiring review."
            badge={metrics ? dataBadge : undefined}
            icon={ShieldAlert}
            accentColor="red"
            destination="/history?risk=high"
            actionLabel="Filter high"
          />
        );
      case 'total-transactions':
        return (
          <InteractiveStatCard
            title="Total Transactions"
            value={kpiStats?.totalTransactions}
            loading={metricsLoading && !metrics}
            unavailable={Boolean(metrics) && kpiStats?.totalTransactions === null}
            subtitle="Observed blockchain transfers"
            description="Explore confirmed and failed transactions across evaluated wallet records."
            badge={metrics ? dataBadge : undefined}
            icon={ArrowLeftRight}
            accentColor="blue"
            destination="/transactions"
            actionLabel="Explore txs"
          />
        );
      case 'suspicious-transactions':
        return (
          <InteractiveStatCard
            title="Suspicious Transactions"
            value={metrics?.suspiciousTransactions}
            loading={metricsLoading && !metrics}
            subtitle="Flagged behavioral patterns"
            description="Inspect transactions linked to flagged counterparties and elevated risk patterns."
            badge={metrics ? dataBadge : undefined}
            icon={Activity}
            accentColor="orange"
            destination="/transactions?flagged=true"
            actionLabel="View flagged"
          />
        );
      case 'ai-analyses':
        return (
          <InteractiveStatCard
            title="AI Analyses"
            value={
              metrics?.dataSource === 'backend' && kpiStats?.completedMlAnalyses !== null
                ? kpiStats?.completedMlAnalyses
                : metrics?.totalAnalyses
            }
            loading={metricsLoading && !metrics}
            subtitle={
              metrics?.dataSource === 'backend' && typeof kpiStats?.completedMlAnalyses === 'number'
                ? `${kpiStats.completedMlAnalyses} ML model · ${Math.max(0, (metrics?.totalAnalyses ?? 0) - kpiStats.completedMlAnalyses)} rule-based`
                : 'Illustrative demo evaluations'
            }
            description="Inspect completed ML wallet evaluations and Explainable AI feature attributions."
            badge={metrics ? dataBadge : undefined}
            icon={Brain}
            accentColor="purple"
            destination="/xai?view=history"
            actionLabel="Open XAI"
          />
        );
      case 'active-investigations':
        return (
          <InteractiveStatCard
            title="Active Investigations"
            value={casesStats ? casesStats.openCases + casesStats.inProgressCases : null}
            loading={casesLoading && !casesStats}
            unavailable={!casesLoading && (casesError || !casesStats)}
            unavailableLabel={useDemoMode ? 'API Only' : 'Unavailable'}
            subtitle={
              casesStats
                ? `${casesStats.openCases} open · ${casesStats.inProgressCases} in progress`
                : useDemoMode
                  ? 'Requires live MongoDB mode'
                  : 'Unable to load case stats'
            }
            description="Open Investigation Case Management filtered to Open and In Progress cases."
            badge={casesStats ? 'MongoDB' : undefined}
            icon={Briefcase}
            accentColor="pink"
            destination="/investigations?status=active"
            actionLabel="View active"
          />
        );
      case 'unread-notifications':
        return (
          <InteractiveStatCard
            title="Notifications"
            value={notificationsError ? null : unreadCount}
            loading={notificationsLoading && notifications.length === 0}
            unavailable={Boolean(notificationsError)}
            subtitle={
              notificationsError
                ? 'Failed to fetch alerts'
                : unreadCount === 1
                  ? '1 unread alert waiting'
                  : `${unreadCount} unread alerts`
            }
            description="Open the Notification Center filtered to unread alerts and risk signals."
            badge={unreadCount > 0 && !notificationsError ? 'Unread' : undefined}
            icon={Bell}
            accentColor="cyan"
            destination="/notifications?filter=unread"
            actionLabel="View unread"
          />
        );

      case 'risk-distribution':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200/75 pb-3 dark:border-[#1E2D47]">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Wallet Risk Distribution
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Breakdown by risk tier
                </p>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/12 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400">
                <PieChartIcon className="h-4 w-4" />
              </span>
            </div>
            <div key={`risk-dist-${config.size}`} className="flex-1">
              {metrics ? (
                <RiskDistributionChart data={metrics.riskDistribution} />
              ) : (
                <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]" />
              )}
            </div>
          </div>
        );

      case 'activity-trend':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200/75 pb-3 dark:border-[#1E2D47]">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Suspicious Activity Trend
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Analyses vs elevated risk indicators
                </p>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div key={`act-trend-${config.size}`} className="flex-1">
              {metrics ? (
                <ActivityTrendChart data={metrics.activityTrend} />
              ) : (
                <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]" />
              )}
            </div>
          </div>
        );

      case 'transaction-volume':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200/75 pb-3 dark:border-[#1E2D47]">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Transaction Volume
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Observed daily ETH volume
                </p>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400">
                <BarChart3 className="h-4 w-4" />
              </span>
            </div>
            <div key={`tx-vol-${config.size}`} className="flex-1">
              {metrics ? (
                <VolumeBarChart data={metrics.volumeByDay} />
              ) : (
                <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]" />
              )}
            </div>
          </div>
        );

      case 'incoming-vs-outgoing':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="mb-3 flex items-center justify-between border-b border-slate-200/75 pb-3 dark:border-[#1E2D47]">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Incoming vs Outgoing Flow
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Daily ETH inflow compared with outflow
                </p>
              </div>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <ArrowLeftRight className="h-4 w-4" />
              </span>
            </div>
            <div key={`in-out-${config.size}`} className="flex-1">
              {metrics ? (
                <IncomingOutgoingChart data={metrics.incomingVsOutgoing ?? []} />
              ) : (
                <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]" />
              )}
            </div>
          </div>
        );

      case 'recent-investigations':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-[#1E2D47]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-pink-500/12 text-pink-600 dark:bg-pink-500/15 dark:text-pink-400">
                  <Briefcase className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Recent Investigation Cases
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Active case workspaces &amp; priority status
                  </p>
                </div>
              </div>
              <Link
                to="/investigations"
                className="inline-flex items-center gap-1 text-xs font-semibold text-pink-600 transition hover:underline dark:text-pink-400"
              >
                View All
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {casesLoading && recentCases.length === 0 ? (
              <div className="mt-4 space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]"
                  />
                ))}
              </div>
            ) : recentCases.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No investigation cases yet"
                  description="Create a structured investigation case to link wallets, fund-flow traces, and evidence notes."
                  action={
                    <Link to="/investigations/new" className="wra-btn-primary">
                      Create Case
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {recentCases.map((c) => (
                  <Link
                    key={c.id}
                    to={`/investigations/${c.caseId}`}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/85 bg-slate-50/75 p-3.5 transition hover:border-pink-300 hover:bg-pink-50/40 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 dark:hover:border-pink-500/40 dark:hover:bg-pink-950/20 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-pink-600 dark:text-pink-400">
                          {c.caseId}
                        </span>
                        <CaseStatusBadge status={c.status} />
                        <CasePriorityBadge priority={c.priority} />
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-slate-900 dark:text-white">
                        {c.title}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{c.counts.wallets} wallets</span>
                      <span>·</span>
                      <span>{formatDateShort(c.updatedAt)}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-pink-500" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        );

      case 'recent-notifications':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-[#1E2D47]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <Bell className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Notifications
                    </h2>
                    {unreadCount > 0 && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Latest alerts &amp; reports
                  </p>
                </div>
              </div>
              <Link
                to="/notifications"
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 transition hover:underline dark:text-amber-400"
              >
                Open Center
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {notificationsLoading && recentNotifications.length === 0 ? (
              <div className="mt-4">
                <NotificationsSkeleton compact items={3} />
              </div>
            ) : notificationsError && recentNotifications.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="Notifications unavailable"
                  description={notificationsError}
                />
              </div>
            ) : recentNotifications.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No notifications yet"
                  description="Alerts for completed analyses, high-risk detections, and generated PDF reports will appear here."
                />
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {recentNotifications.map((item) => {
                  const meta =
                    NOTIFICATION_CATEGORY_META[item.type] ||
                    NOTIFICATION_CATEGORY_META.analysis_completed;
                  const Icon = meta.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(getNotificationTargetRoute(item))}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition hover:border-amber-300 dark:hover:border-amber-500/40 ${
                        !item.isRead
                          ? 'border-blue-200/80 bg-blue-50/50 dark:border-sky-500/25 dark:bg-sky-500/[0.06]'
                          : 'border-slate-200/80 bg-slate-50/70 dark:border-[#1E2D47] dark:bg-[#0D1526]/70'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${meta.iconWrapperClass}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {item.title}
                          </p>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                          {item.message}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'high-risk-alerts':
        return (
          <div className="wra-card flex h-full flex-col p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-500/12 text-red-600 dark:border-red-500/30 dark:text-red-400">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Recent High-Attention &amp; Suspicious Wallets
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Addresses classified as High or Critical risk requiring priority review
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWatchlistModalTarget({})}
                  className="wra-btn-secondary"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-emerald-500" />
                  Add to Watchlist
                </button>
                <Link to="/watchlist" className="wra-btn-secondary">
                  <Bookmark className="h-3.5 w-3.5 text-emerald-500" />
                  Manage Watchlist
                </Link>
              </div>
            </div>

            {analysesLoading && recentAnalyses.length === 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]"
                  />
                ))}
              </div>
            ) : recentSuspicious.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  title="No high-risk wallets recorded yet"
                  description="High and Critical risk wallet evaluations will surface here automatically for quick triage."
                />
              </div>
            ) : (
              <div
                className={`mt-4 grid grid-cols-1 gap-3 ${
                  config.size === 'large' ? 'md:grid-cols-2' : ''
                }`}
              >
                {recentSuspicious.map((item) => {
                  const net = getNetworkMeta(item.chain);
                  const watched = isWatched(item.walletAddress, item.chain);
                  const isCritical = item.riskCategory === 'Critical';
                  return (
                    <div
                      key={item.analysisId}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:flex-row sm:items-center ${
                        isCritical
                          ? 'border-red-200/80 bg-gradient-to-r from-red-50/60 to-white dark:border-red-500/25 dark:from-red-950/25 dark:to-[#0D1526]'
                          : 'border-orange-200/80 bg-gradient-to-r from-orange-50/60 to-white dark:border-orange-500/25 dark:from-orange-950/25 dark:to-[#0D1526]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {shortenAddress(item.walletAddress, 10, 6)}
                          </span>
                          <CopyButton
                            value={item.walletAddress}
                            label="Copy wallet address"
                            toastMessage="Wallet address copied"
                          />
                          <RiskBadge category={item.riskCategory} score={item.riskScore} />
                        </div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {net.name} · {item.totalTransactions} txs · {formatDateTime(item.analyzedAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleWatchlist(item)}
                          title={watched ? 'Remove from watchlist' : 'Save to watchlist'}
                          className={`rounded-xl border p-2 transition ${
                            watched
                              ? 'border-emerald-400/50 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          {watched ? (
                            <BookmarkCheck className="h-3.5 w-3.5" />
                          ) : (
                            <Bookmark className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/results/${item.analysisId}`)}
                          className="inline-flex items-center gap-1 rounded-xl bg-blue-600/12 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-600/20 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                        >
                          Investigate
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );

      case 'recent-analyses':
        return (
          <div className="wra-card flex h-full flex-col overflow-hidden">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 p-5 dark:border-[#1E2D47] sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Recent Wallet Analyses
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Inspect recent risk assessments or start a new wallet scan
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    aria-label="Filter recent analyses by wallet address"
                    placeholder="Filter wallet address..."
                    className="wra-input py-1.5 pl-8 pr-3"
                  />
                </div>

                <select
                  value={riskFilter}
                  onChange={(e) => {
                    setRiskFilter(e.target.value as 'All' | RiskCategory);
                    setPage(1);
                  }}
                  aria-label="Filter by risk level"
                  className="wra-select py-1.5"
                >
                  <option value="All">All Risk Levels</option>
                  <option value="Low">Low Risk</option>
                  <option value="Medium">Medium Risk</option>
                  <option value="High">High Risk</option>
                  <option value="Critical">Critical Risk</option>
                </select>

                <Link to="/analyze" className="wra-btn-primary">
                  New Analysis
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {analysesLoading && recentAnalyses.length === 0 ? (
              <div className="space-y-2 p-5">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]"
                  />
                ))}
              </div>
            ) : paginated.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching analyses"
                  description="Adjust your search filter or run a new wallet analysis."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="wra-table-head">
                    <tr>
                      <th className="px-4 py-3.5">Wallet Address</th>
                      <th className="px-4 py-3.5">Blockchain</th>
                      <th className="px-4 py-3.5">Risk Score</th>
                      <th className="px-4 py-3.5">Risk Level</th>
                      <th className="px-4 py-3.5">Analysis Date</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                    {paginated.map((row) => {
                      const net = getNetworkMeta(row.chain);
                      const watched = isWatched(row.walletAddress, row.chain);
                      const barColor =
                        row.riskCategory === 'Critical'
                          ? 'bg-red-500'
                          : row.riskCategory === 'High'
                            ? 'bg-orange-500'
                            : row.riskCategory === 'Medium'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500';
                      return (
                        <tr key={row.analysisId} className="wra-table-row">
                          <td className="px-4 py-3.5 font-mono font-semibold text-slate-900 dark:text-white">
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] dark:bg-[#0D1526]">
                                {shortenAddress(row.walletAddress, 8, 6)}
                              </span>
                              <CopyButton
                                value={row.walletAddress}
                                label="Copy wallet address"
                                toastMessage="Wallet address copied"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-600 dark:text-slate-300">
                            {net.name}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-14 font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                                {row.riskScore} / 100
                              </span>
                              <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2D47] sm:block">
                                <div
                                  className={`h-full rounded-full ${barColor}`}
                                  style={{ width: `${Math.max(4, row.riskScore)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <RiskBadge category={row.riskCategory} />
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">
                            {formatDateTime(row.analyzedAt)}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleWatchlist(row)}
                                title={watched ? 'Remove from watchlist' : 'Add to watchlist'}
                                className={`rounded-xl border p-1.5 transition ${
                                  watched
                                    ? 'border-emerald-400/50 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                                    : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400 dark:hover:text-white'
                                }`}
                              >
                                {watched ? (
                                  <BookmarkCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Bookmark className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/results/${row.analysisId}`)}
                                className="wra-btn-secondary py-1.5 text-xs"
                              >
                                <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400" />
                                View Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        );

      case 'watchlist-overview':
        return <WatchlistOverviewWidget />;

      default:
        return null;
    }
  };

  return (
    <DashboardLayout
      title="Analytics Overview"
      subtitle="Summary of wallet risk assessments, suspicious activity indicators, and recent analyses"
    >
      <div className="space-y-6">
        {(useDemoMode || metrics?.dataSource === 'demo') && (
          <DemoBanner text="DEMO DATA — Dashboard metrics, charts, and recent records are illustrative sample data until a live ML backend is connected." />
        )}

        {/* Welcome & Quick Actions Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-600/[0.08] via-white to-purple-600/[0.08] p-5 shadow-card dark:border-blue-500/25 dark:from-blue-950/50 dark:via-[#131E34] dark:to-purple-950/35 dark:shadow-card-dark sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-blue-500/15 blur-2xl"
          />
          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-100/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
                  Command Center
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/80 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                  {isDemoSession || useDemoMode ? 'Illustrative Preview' : 'Live Connected'}
                </span>
              </div>
              <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                Welcome back{user?.fullName ? `, ${user.fullName.split(' ')[0]}` : ''} — Blockchain Risk Intelligence
              </h2>
              <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Monitor analyzed wallet addresses, trace multi-hop fund flows, inspect XAI feature attributions, and manage investigation cases from one unified console.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!useDemoMode && (
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DashboardDateRange)}
                  aria-label="Filter dashboard metrics by date range"
                  className="wra-select py-2 text-xs"
                >
                  <option value="all">All Time</option>
                  <option value="7d">Last 7 Days</option>
                  <option value="30d">Last 30 Days</option>
                  <option value="90d">Last 90 Days</option>
                </select>
              )}
              <Link to="/analyze" className="wra-btn-primary">
                <SearchCheck className="h-3.5 w-3.5" />
                Analyze Wallet
              </Link>
              <Link
                to="/fund-flow"
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/80 px-3.5 py-2 text-xs font-semibold text-orange-700 transition hover:border-orange-300 hover:bg-orange-100/80 dark:border-orange-500/30 dark:bg-orange-500/12 dark:text-orange-300 dark:hover:bg-orange-500/20"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Trace Fund Flow
              </Link>
              <Link
                to="/xai"
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/80 px-3.5 py-2 text-xs font-semibold text-purple-700 transition hover:border-purple-300 hover:bg-purple-100/80 dark:border-purple-500/30 dark:bg-purple-500/12 dark:text-purple-300 dark:hover:bg-purple-500/20"
              >
                <Brain className="h-3.5 w-3.5" />
                Explainable AI
              </Link>
              <Link
                to="/investigations/new"
                className="inline-flex items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50/80 px-3.5 py-2 text-xs font-semibold text-pink-700 transition hover:border-pink-300 hover:bg-pink-100/80 dark:border-pink-500/30 dark:bg-pink-500/12 dark:text-pink-300 dark:hover:bg-pink-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                New Case
              </Link>
            </div>
          </div>
        </section>

        {error && !metrics && !prefs.isCustomizing ? (
          <ErrorState
            message={error}
            onRetry={() => fetchRequiredData(true)}
            onUseDemo={() => setUseDemoMode(true)}
          />
        ) : showInitialSkeleton ? (
          <DashboardSkeleton />
        ) : (
          <CustomizableDashboard
            visibleWidgets={prefs.visibleWidgets}
            hiddenWidgets={prefs.hiddenWidgets}
            visibleStatWidgets={prefs.visibleStatWidgets}
            visibleContentWidgets={prefs.visibleContentWidgets}
            isCustomizing={prefs.isCustomizing}
            isPanelOpen={prefs.isPanelOpen}
            hasPendingChanges={prefs.hasPendingChanges}
            saving={prefs.saving}
            resetting={prefs.resetting}
            loadError={prefs.loadError}
            saveError={prefs.saveError}
            onEnterCustomization={prefs.enterCustomization}
            onExitCustomization={prefs.exitCustomization}
            onSetPanelOpen={prefs.setIsPanelOpen}
            onSave={prefs.saveLayout}
            onDiscard={prefs.discardChanges}
            onReset={prefs.resetLayout}
            onRetryLoad={prefs.loadPreferences}
            onHideWidget={prefs.hideWidget}
            onShowWidget={prefs.showWidget}
            onResizeWidget={prefs.resizeWidget}
            onReorderWidget={prefs.reorderWithinCategory}
            onMoveWidgetByOffset={prefs.moveWidgetByOffset}
            renderWidget={renderWidget}
          />
        )}
      </div>

      <AddToWatchlistModal
        open={Boolean(watchlistModalTarget)}
        onClose={() => setWatchlistModalTarget(null)}
        initialAddress={watchlistModalTarget?.address}
        initialChain={watchlistModalTarget?.chain}
      />

      <ConfirmationModal
        open={Boolean(removeWatchlistTarget)}
        title="Remove Wallet from Watchlist"
        description={
          removeWatchlistTarget
            ? `Remove ${
                removeWatchlistTarget.label || shortenAddress(removeWatchlistTarget.walletAddress)
              } from your personal watchlist? Historical analysis records will NOT be deleted.`
            : ''
        }
        confirmLabel="Remove Wallet"
        variant="danger"
        onConfirm={handleConfirmRemoveWatchlist}
        onCancel={() => setRemoveWatchlistTarget(null)}
      />
    </DashboardLayout>
  );
}
