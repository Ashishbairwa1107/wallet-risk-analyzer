import { Skeleton, SkeletonAnimation, SkeletonRegion, SkeletonTheme } from './SkeletonBase';
import { SkeletonCard } from './SkeletonCard';
import { SkeletonChart } from './SkeletonChart';
import { SkeletonGraph } from './SkeletonGraph';
import { SkeletonList } from './SkeletonList';
import { SkeletonProfile } from './SkeletonProfile';
import { SkeletonStatAccent, SkeletonStatCard } from './SkeletonStatCard';
import { SkeletonTable } from './SkeletonTable';

export interface ModuleSkeletonProps {
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

/**
 * Top Navbar / Header Skeleton (Page title, search bar, notification icon, user profile).
 */
export function SkeletonHeader({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-16 items-center justify-between gap-4 rounded-2xl border border-slate-200/85 bg-white/90 px-4 shadow-card dark:border-[#1E2D47] dark:bg-[#0D1526]/90 dark:shadow-card-dark sm:px-6 ${className}`.trim()}
    >
      <div className="min-w-0 space-y-1.5">
        <Skeleton height={18} width={180} borderRadius={6} animation={animation} theme={theme} />
        <Skeleton height={11} width={260} borderRadius={6} animation={animation} theme={theme} className="hidden sm:block" />
      </div>

      <div className="flex items-center gap-2.5">
        <Skeleton height={34} width={220} borderRadius={12} animation={animation} theme={theme} className="hidden md:block" />
        <Skeleton height={34} width={34} borderRadius={12} animation={animation} theme={theme} />
        <Skeleton height={34} width={34} borderRadius={12} animation={animation} theme={theme} />
        <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-2.5 py-1.5 dark:border-[#263654] dark:bg-[#131E34]">
          <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
          <div className="hidden space-y-1 sm:block">
            <Skeleton height={11} width={88} borderRadius={4} animation={animation} theme={theme} />
            <Skeleton height={9} width={64} borderRadius={4} animation={animation} theme={theme} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 1. Dashboard Skeleton matching KPI cards, 3 Recharts panels, Recent Cases & Notifications split,
 * Suspicious Wallets grid, and Recent Wallet Analyses table.
 */
export function DashboardSkeleton({
  showHeader = false,
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps & { showHeader?: boolean }) {
  const primaryAccents: SkeletonStatAccent[] = ['orange', 'green', 'yellow', 'red'];
  const secondaryAccents: SkeletonStatAccent[] = ['blue', 'orange', 'purple', 'pink', 'cyan'];

  return (
    <SkeletonRegion
      label="Loading dashboard analytics"
      className={`space-y-6 ${className}`.trim()}
    >
      {showHeader && <SkeletonHeader animation={animation} theme={theme} />}

      {/* Overview KPI Cards */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {primaryAccents.map((accent, idx) => (
            <SkeletonStatCard
              key={idx}
              accent={accent}
              variant="interactive"
              animation={animation}
              theme={theme}
            />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {secondaryAccents.map((accent, idx) => (
            <SkeletonStatCard
              key={idx}
              accent={accent}
              variant="interactive"
              animation={animation}
              theme={theme}
            />
          ))}
        </div>
      </div>

      {/* Charts Row: Risk Distribution (Donut) + Activity Trend (Area) + Volume (Bar) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <SkeletonChart variant="donut" animation={animation} theme={theme} className="h-full" />
        </div>
        <div className="lg:col-span-4">
          <SkeletonChart variant="area" heightClass="h-64" animation={animation} theme={theme} className="h-full" />
        </div>
        <div className="lg:col-span-4">
          <SkeletonChart variant="bar" heightClass="h-64" animation={animation} theme={theme} className="h-full" />
        </div>
      </div>

      {/* Recent Investigations + Notifications Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="wra-card p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-[#1E2D47]">
            <div className="flex items-center gap-2.5">
              <Skeleton width={32} height={32} borderRadius={12} animation={animation} theme={theme} />
              <div className="space-y-1.5">
                <Skeleton height={14} width={164} borderRadius={6} animation={animation} theme={theme} />
                <Skeleton height={11} width={210} borderRadius={6} animation={animation} theme={theme} />
              </div>
            </div>
            <Skeleton height={14} width={60} borderRadius={6} animation={animation} theme={theme} />
          </div>
          <div className="mt-4">
            <SkeletonList items={3} variant="case" animation={animation} theme={theme} />
          </div>
        </div>

        <div className="wra-card p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-[#1E2D47]">
            <div className="flex items-center gap-2.5">
              <Skeleton width={32} height={32} borderRadius={12} animation={animation} theme={theme} />
              <div className="space-y-1.5">
                <Skeleton height={14} width={110} borderRadius={6} animation={animation} theme={theme} />
                <Skeleton height={11} width={140} borderRadius={6} animation={animation} theme={theme} />
              </div>
            </div>
            <Skeleton height={14} width={78} borderRadius={6} animation={animation} theme={theme} />
          </div>
          <div className="mt-4">
            <SkeletonList items={3} variant="compact" animation={animation} theme={theme} />
          </div>
        </div>
      </div>

      {/* Recent High-Attention & Suspicious Wallets */}
      <div className="wra-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
          <div className="flex items-center gap-2.5">
            <Skeleton width={36} height={36} borderRadius={12} animation={animation} theme={theme} />
            <div className="space-y-1.5">
              <Skeleton height={16} width={240} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={11} width={280} borderRadius={6} animation={animation} theme={theme} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton height={34} width={124} borderRadius={12} animation={animation} theme={theme} />
            <Skeleton height={34} width={128} borderRadius={12} animation={animation} theme={theme} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]/70 sm:flex-row sm:items-center"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Skeleton height={14} width={148} borderRadius={6} animation={animation} theme={theme} />
                  <Skeleton height={22} width={84} borderRadius={9999} animation={animation} theme={theme} />
                </div>
                <Skeleton height={11} width={196} borderRadius={6} animation={animation} theme={theme} />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton height={32} width={32} borderRadius={12} animation={animation} theme={theme} />
                <Skeleton height={32} width={96} borderRadius={12} animation={animation} theme={theme} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Wallet Analyses Table */}
      <SkeletonTable
        rows={5}
        columns={6}
        showHeader
        showToolbar
        label="Loading recent wallet analyses"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 2. Wallet Risk Analysis Result Skeleton.
 */
export function WalletAnalysisSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const txStatAccents: SkeletonStatAccent[] = ['green', 'amber', 'cyan', 'orange', 'blue', 'pink'];

  return (
    <SkeletonRegion
      label="Loading wallet risk analysis results"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* Report Actions Bar */}
      <div className="wra-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton height={24} width={116} borderRadius={8} animation={animation} theme={theme} />
          <Skeleton height={16} width={150} borderRadius={6} animation={animation} theme={theme} />
          <Skeleton height={22} width={86} borderRadius={8} animation={animation} theme={theme} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton height={34} width={142} borderRadius={12} animation={animation} theme={theme} />
          <Skeleton height={34} width={104} borderRadius={12} animation={animation} theme={theme} />
          <Skeleton height={34} width={128} borderRadius={8} animation={animation} theme={theme} />
          <Skeleton height={34} width={148} borderRadius={8} animation={animation} theme={theme} />
        </div>
      </div>

      {/* Wallet Overview (5 cols) + Risk Score Card (7 cols) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SkeletonProfile variant="wallet" animation={animation} theme={theme} className="h-full" />
        </div>

        <div className="wra-card flex flex-col justify-between p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
            <div className="space-y-1.5">
              <Skeleton height={16} width={172} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={11} width={220} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <Skeleton height={28} width={116} borderRadius={9999} animation={animation} theme={theme} />
          </div>

          <div className="my-5 flex flex-col items-center gap-6 sm:flex-row">
            <Skeleton width={128} height={128} borderRadius={9999} animation={animation} theme={theme} className="shrink-0" />
            <div className="w-full flex-1 space-y-3">
              <Skeleton height={14} width="70%" borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={10} width="100%" borderRadius={9999} animation={animation} theme={theme} />
              <div className="grid grid-cols-2 gap-3 pt-1">
                <Skeleton height={44} width="100%" borderRadius={12} animation={animation} theme={theme} />
                <Skeleton height={44} width="100%" borderRadius={12} animation={animation} theme={theme} />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200/80 pt-3 dark:border-[#1E2D47]">
            <Skeleton height={12} width="84%" borderRadius={6} animation={animation} theme={theme} />
          </div>
        </div>
      </div>

      {/* 6 Transaction Statistics Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {txStatAccents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="compact"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      {/* Key Risk Insights */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Skeleton height={16} width={150} borderRadius={6} animation={animation} theme={theme} />
          <Skeleton height={12} width={280} borderRadius={6} animation={animation} theme={theme} />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SkeletonList items={2} variant="insight" animation={animation} theme={theme} />
          <SkeletonList items={2} variant="insight" animation={animation} theme={theme} />
        </div>
      </div>

      {/* Behavioral Timeline & Network Graph */}
      <SkeletonChart variant="area" heightClass="h-72" showControls animation={animation} theme={theme} />
      <SkeletonGraph heightClass="h-[340px]" animation={animation} theme={theme} />

      {/* Transaction History Table */}
      <SkeletonTable
        rows={6}
        columns={6}
        showHeader
        showToolbar
        showPagination
        label="Loading wallet transactions"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 3. Behavioral Timeline Skeleton (Chart area + timeline event placeholders).
 */
export function BehavioralTimelineSkeleton({
  showFullShell = false,
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps & { showFullShell?: boolean }) {
  return (
    <SkeletonRegion
      label="Loading behavioral timeline"
      className={`space-y-4 ${className}`.trim()}
    >
      {showFullShell && (
        <div className="wra-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
            <div className="space-y-1.5">
              <Skeleton height={16} width={180} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={12} width={300} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton height={30} width={96} borderRadius={8} animation={animation} theme={theme} />
              <Skeleton height={30} width={96} borderRadius={8} animation={animation} theme={theme} />
              <Skeleton height={30} width={112} borderRadius={8} animation={animation} theme={theme} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} height={28} width={64} borderRadius={8} animation={animation} theme={theme} />
              ))}
            </div>
            <Skeleton height={28} width={180} borderRadius={8} animation={animation} theme={theme} />
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-5 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton height={14} width={196} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={11} width={260} borderRadius={6} animation={animation} theme={theme} />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton height={22} width={80} borderRadius={9999} animation={animation} theme={theme} />
            <Skeleton height={22} width={88} borderRadius={9999} animation={animation} theme={theme} />
          </div>
        </div>

        <SkeletonChart
          variant="bar"
          heightClass="h-64"
          showHeader={false}
          showLegend
          animation={animation}
          theme={theme}
        />

        <div className="mt-4">
          <SkeletonList items={3} variant="timeline" animation={animation} theme={theme} />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * 4. Wallet Watchlist Skeleton (4 summary cards + table or card grid).
 */
export function WatchlistSkeleton({
  viewMode = 'table',
  includeSummary = true,
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps & { viewMode?: 'table' | 'cards'; includeSummary?: boolean }) {
  const accents: SkeletonStatAccent[] = ['blue', 'red', 'amber', 'green'];

  return (
    <SkeletonRegion
      label="Loading wallet watchlist"
      className={`space-y-6 ${className}`.trim()}
    >
      {includeSummary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {accents.map((accent, idx) => (
            <SkeletonStatCard
              key={idx}
              accent={accent}
              variant="standard"
              showBadge={false}
              animation={animation}
              theme={theme}
            />
          ))}
        </div>
      )}

      {viewMode === 'cards' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((idx) => (
            <SkeletonCard
              key={idx}
              hasHeader
              hasBadge
              lines={2}
              hasFooter
              animation={animation}
              theme={theme}
            />
          ))}
        </div>
      ) : (
        <SkeletonTable
          rows={5}
          columns={7}
          showHeader={false}
          label="Loading watchlist entries"
          animation={animation}
          theme={theme}
        />
      )}
    </SkeletonRegion>
  );
}

/**
 * 5. Notification Center Skeleton.
 */
export function NotificationsSkeleton({
  items = 4,
  compact = false,
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps & { items?: number; compact?: boolean }) {
  return (
    <SkeletonRegion
      label="Loading notifications"
      className={className}
    >
      <SkeletonList
        items={items}
        variant={compact ? 'compact' : 'notification'}
        compact={compact}
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 6. Wallet Intelligence Profile Skeleton.
 */
export function WalletIntelligenceProfileSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const accents: SkeletonStatAccent[] = ['blue', 'pink', 'green', 'amber', 'cyan', 'purple'];

  return (
    <SkeletonRegion
      label="Loading wallet intelligence profile"
      className={`space-y-6 ${className}`.trim()}
    >
      <SkeletonProfile variant="intelligence" animation={animation} theme={theme} />

      {/* 6+ Statistic Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {accents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="standard"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      {/* Behavior Classification + Key Behavioral Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <SkeletonCard hasHeader hasBadge lines={4} hasFooter animation={animation} theme={theme} className="h-full" />
        </div>
        <div className="wra-card p-5 lg:col-span-7">
          <div className="border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <Skeleton height={16} width={190} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={11} width={280} borderRadius={6} animation={animation} theme={theme} className="mt-1.5" />
          </div>
          <div className="mt-4">
            <SkeletonList items={3} variant="insight" animation={animation} theme={theme} />
          </div>
        </div>
      </div>

      {/* Activity Chart & Incoming/Outgoing Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SkeletonChart variant="area" heightClass="h-64" animation={animation} theme={theme} />
        <SkeletonChart variant="bar" heightClass="h-64" animation={animation} theme={theme} />
      </div>

      {/* Counterparty Table */}
      <SkeletonTable
        rows={5}
        columns={6}
        showHeader
        showToolbar
        showPagination
        label="Loading counterparty interactions"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 7. Fund Flow Tracing Skeleton (Summary cards, Graph with nodes/edges + Wallet Details panel,
 * Multi-Hop Paths, Transaction Timeline).
 */
export function FundFlowTracingSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const accents: SkeletonStatAccent[] = ['orange', 'blue', 'red', 'cyan'];

  return (
    <SkeletonRegion
      label="Tracing multi-hop fund flows"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* Source & Destination Wallet Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {accents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="compact"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      {/* Interactive Fund Flow Graph + Wallet Details Side Panel */}
      <SkeletonGraph
        heightClass="h-[420px]"
        showToolbar
        showSidePanel
        animation={animation}
        theme={theme}
      />

      {/* Multi-Hop Paths + Transaction Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SkeletonCard hasHeader hasBadge lines={4} hasFooter animation={animation} theme={theme} />
        <SkeletonList items={4} variant="timeline" showHeader animation={animation} theme={theme} />
      </div>
    </SkeletonRegion>
  );
}

/**
 * 8. Smart Contract Risk Analysis Skeleton.
 */
export function SmartContractAnalysisSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  return (
    <SkeletonRegion
      label="Loading smart contract security analysis"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* Contract Address Header & Verification Status */}
      <SkeletonProfile variant="contract" animation={animation} theme={theme} />

      {/* Overall Risk Assessment + Vulnerability Severity Cards */}
      <div className="wra-card space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
          <div className="flex items-center gap-3">
            <Skeleton width={36} height={36} borderRadius={12} animation={animation} theme={theme} />
            <div className="space-y-1.5">
              <Skeleton height={16} width={210} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={11} width={280} borderRadius={6} animation={animation} theme={theme} />
            </div>
          </div>
          <Skeleton height={26} width={96} borderRadius={9999} animation={animation} theme={theme} />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-5 dark:border-[#1E2D47] dark:bg-[#0D1526]/70 lg:col-span-4">
            <Skeleton height={12} width={128} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={38} width={96} borderRadius={8} animation={animation} theme={theme} className="mt-3" />
            <Skeleton height={10} width="100%" borderRadius={9999} animation={animation} theme={theme} className="mt-4" />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:col-span-8">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
              >
                <Skeleton height={11} width={56} borderRadius={5} animation={animation} theme={theme} />
                <Skeleton height={26} width={36} borderRadius={6} animation={animation} theme={theme} className="mt-3" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Findings Table */}
      <SkeletonTable
        rows={5}
        columns={5}
        showHeader
        label="Loading vulnerability findings"
        animation={animation}
        theme={theme}
      />

      {/* Permissions + Risk Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SkeletonCard hasHeader lines={4} animation={animation} theme={theme} />
        <SkeletonChart variant="bar" heightClass="h-56" animation={animation} theme={theme} />
      </div>
    </SkeletonRegion>
  );
}

/**
 * 9. Explainable AI (XAI) Skeleton.
 */
export function ExplainableAISkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const accents: SkeletonStatAccent[] = ['blue', 'cyan', 'purple', 'green'];

  return (
    <SkeletonRegion
      label="Loading Explainable AI attribution"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* Risk Score & Metadata Overview */}
      <div className="wra-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton height={22} width={116} borderRadius={9999} animation={animation} theme={theme} />
              <Skeleton height={22} width={144} borderRadius={9999} animation={animation} theme={theme} />
            </div>
            <Skeleton height={18} width={330} borderRadius={6} animation={animation} theme={theme} className="max-w-full" />
          </div>
          <div className="flex items-center gap-3">
            <div className="space-y-1 text-right">
              <Skeleton height={11} width={64} borderRadius={5} animation={animation} theme={theme} />
              <Skeleton height={26} width={80} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <Skeleton height={28} width={96} borderRadius={9999} animation={animation} theme={theme} />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
            >
              <Skeleton height={10} width="65%" borderRadius={4} animation={animation} theme={theme} />
              <Skeleton height={14} width="80%" borderRadius={6} animation={animation} theme={theme} className="mt-2" />
            </div>
          ))}
        </div>
      </div>

      {/* 4 Prediction Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {accents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="compact"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      {/* Explanation Narrative Card */}
      <SkeletonCard hasHeader lines={4} animation={animation} theme={theme} />

      {/* Risk Increasing & Risk Reducing Factors */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="wra-card p-6">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <Skeleton height={16} width={180} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={20} width={28} borderRadius={9999} animation={animation} theme={theme} />
          </div>
          <div className="mt-4">
            <SkeletonList items={3} variant="insight" animation={animation} theme={theme} />
          </div>
        </div>
        <div className="wra-card p-6">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <Skeleton height={16} width={180} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={20} width={28} borderRadius={9999} animation={animation} theme={theme} />
          </div>
          <div className="mt-4">
            <SkeletonList items={3} variant="insight" animation={animation} theme={theme} />
          </div>
        </div>
      </div>

      {/* Feature Contribution Bar Chart */}
      <SkeletonChart variant="horizontal-bar" heightClass="h-64" animation={animation} theme={theme} />

      {/* Local Feature Ranking Table */}
      <SkeletonTable
        rows={6}
        columns={6}
        showHeader
        label="Loading feature contribution ranking"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 10. Suspicious Wallet Relationship Detection Skeleton.
 */
export function SuspiciousWalletsSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const accents: SkeletonStatAccent[] = ['blue', 'pink', 'cyan', 'amber', 'red', 'purple'];

  return (
    <SkeletonRegion
      label="Analyzing suspicious wallet relationships"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* 6 Network Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {accents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="standard"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      {/* Interactive Relationship Graph + Node/Edge Inspector */}
      <SkeletonGraph
        heightClass="h-[440px]"
        showToolbar
        showSidePanel
        animation={animation}
        theme={theme}
      />

      {/* Relationship Pattern Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <SkeletonCard hasHeader hasBadge lines={3} animation={animation} theme={theme} />
        <SkeletonCard hasHeader hasBadge lines={3} animation={animation} theme={theme} />
      </div>

      {/* Shared Counterparties & Connected Wallet Risk Tables */}
      <SkeletonTable
        rows={5}
        columns={6}
        showHeader
        label="Loading connected wallet risk indicators"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 11a. Investigation Case Management Dashboard Skeleton.
 */
export function InvestigationDashboardSkeleton({
  includeStats = true,
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps & { includeStats?: boolean }) {
  const accents: SkeletonStatAccent[] = ['pink', 'blue', 'cyan', 'amber', 'green', 'red'];

  return (
    <SkeletonRegion
      label="Loading investigation cases"
      className={`space-y-6 ${className}`.trim()}
    >
      {includeStats && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {accents.map((accent, idx) => (
            <SkeletonStatCard
              key={idx}
              accent={accent}
              variant="standard"
              showBadge={false}
              animation={animation}
              theme={theme}
            />
          ))}
        </div>
      )}

      <SkeletonTable
        rows={5}
        columns={6}
        showHeader={false}
        showPagination
        label="Loading investigation case list"
        animation={animation}
        theme={theme}
      />
    </SkeletonRegion>
  );
}

/**
 * 11b. Investigation Case Details Workspace Skeleton.
 */
export function InvestigationDetailsSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  return (
    <SkeletonRegion
      label="Loading investigation case workspace"
      className={`space-y-6 ${className}`.trim()}
    >
      {/* Tabs Navigation Strip */}
      <div className="wra-card flex items-center gap-2 overflow-x-auto p-2">
        {[110, 96, 122, 108, 128, 104, 96, 90, 96].map((w, idx) => (
          <Skeleton
            key={idx}
            height={34}
            width={w}
            borderRadius={12}
            animation={animation}
            theme={theme}
            className="shrink-0"
          />
        ))}
      </div>

      {/* Case Header & Status/Priority Controls */}
      <div className="wra-card flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton height={34} width={140} borderRadius={8} animation={animation} theme={theme} />
          <Skeleton height={34} width={140} borderRadius={8} animation={animation} theme={theme} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton height={34} width={132} borderRadius={10} animation={animation} theme={theme} />
          <Skeleton height={34} width={148} borderRadius={10} animation={animation} theme={theme} />
        </div>
      </div>

      {/* Overview + Evidence Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SkeletonCard hasHeader hasBadge lines={4} hasFooter animation={animation} theme={theme} />
        </div>
        <div className="lg:col-span-5">
          <SkeletonList items={3} variant="timeline" showHeader animation={animation} theme={theme} />
        </div>
      </div>

      {/* Transaction / Wallet Evidence Table */}
      <SkeletonTable
        rows={4}
        columns={5}
        showHeader
        label="Loading case evidence records"
        animation={animation}
        theme={theme}
      />

      {/* Fund Flow & Report History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SkeletonCard hasHeader lines={3} animation={animation} theme={theme} />
        <SkeletonList items={2} variant="case" animation={animation} theme={theme} />
      </div>
    </SkeletonRegion>
  );
}

/**
 * Wallet / Contract Comparison Skeleton.
 */
export function WalletComparisonSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  return (
    <SkeletonRegion
      label="Comparing records"
      className={`space-y-6 ${className}`.trim()}
    >
      <div className="wra-card p-5">
        <div className="flex items-center justify-between gap-2">
          <Skeleton height={14} width={140} borderRadius={6} animation={animation} theme={theme} />
          <Skeleton height={22} width={120} borderRadius={9999} animation={animation} theme={theme} />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton height={56} width="100%" borderRadius={10} animation={animation} theme={theme} />
          <Skeleton height={56} width="100%" borderRadius={10} animation={animation} theme={theme} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <SkeletonProfile variant="wallet" animation={animation} theme={theme} />
        <SkeletonProfile variant="wallet" animation={animation} theme={theme} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SkeletonChart variant="bar" heightClass="h-64" showControls animation={animation} theme={theme} />
        </div>
        <div className="lg:col-span-5">
          <SkeletonCard hasHeader lines={5} animation={animation} theme={theme} className="h-full" />
        </div>
      </div>
    </SkeletonRegion>
  );
}

/**
 * ML Model Evaluation Skeleton.
 */
export function ModelEvaluationSkeleton({
  animation = 'shimmer',
  theme,
  className = '',
}: ModuleSkeletonProps) {
  const accents: SkeletonStatAccent[] = ['blue', 'purple', 'green', 'cyan'];

  return (
    <SkeletonRegion
      label="Loading ML model evaluation metrics"
      className={`space-y-6 ${className}`.trim()}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {accents.map((accent, idx) => (
          <SkeletonStatCard
            key={idx}
            accent={accent}
            variant="standard"
            showBadge={false}
            animation={animation}
            theme={theme}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <SkeletonCard hasHeader hasBadge lines={5} animation={animation} theme={theme} />
        </div>
        <div className="lg:col-span-6">
          <SkeletonCard hasHeader lines={6} animation={animation} theme={theme} />
        </div>
      </div>
    </SkeletonRegion>
  );
}

export type SkeletonPageVariant =
  | 'dashboard'
  | 'wallet-analysis'
  | 'behavioral-timeline'
  | 'watchlist'
  | 'notifications'
  | 'intelligence-profile'
  | 'fund-flow'
  | 'smart-contract'
  | 'xai'
  | 'suspicious-wallets'
  | 'investigations'
  | 'investigation-detail'
  | 'comparison'
  | 'model-evaluation';

export interface SkeletonPageProps extends ModuleSkeletonProps {
  variant: SkeletonPageVariant;
  showHeader?: boolean;
}

/**
 * Unified page-level skeleton dispatcher for all Wallet Risk Analyzer modules.
 */
export function SkeletonPage({
  variant,
  showHeader = false,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonPageProps) {
  const renderBody = () => {
    switch (variant) {
      case 'dashboard':
        return <DashboardSkeleton animation={animation} theme={theme} />;
      case 'wallet-analysis':
        return <WalletAnalysisSkeleton animation={animation} theme={theme} />;
      case 'behavioral-timeline':
        return <BehavioralTimelineSkeleton showFullShell animation={animation} theme={theme} />;
      case 'watchlist':
        return <WatchlistSkeleton animation={animation} theme={theme} />;
      case 'notifications':
        return <NotificationsSkeleton animation={animation} theme={theme} />;
      case 'intelligence-profile':
        return <WalletIntelligenceProfileSkeleton animation={animation} theme={theme} />;
      case 'fund-flow':
        return <FundFlowTracingSkeleton animation={animation} theme={theme} />;
      case 'smart-contract':
        return <SmartContractAnalysisSkeleton animation={animation} theme={theme} />;
      case 'xai':
        return <ExplainableAISkeleton animation={animation} theme={theme} />;
      case 'suspicious-wallets':
        return <SuspiciousWalletsSkeleton animation={animation} theme={theme} />;
      case 'investigations':
        return <InvestigationDashboardSkeleton animation={animation} theme={theme} />;
      case 'investigation-detail':
        return <InvestigationDetailsSkeleton animation={animation} theme={theme} />;
      case 'comparison':
        return <WalletComparisonSkeleton animation={animation} theme={theme} />;
      case 'model-evaluation':
        return <ModelEvaluationSkeleton animation={animation} theme={theme} />;
      default:
        return <DashboardSkeleton animation={animation} theme={theme} />;
    }
  };

  return (
    <div className={`space-y-6 ${className}`.trim()}>
      {showHeader && <SkeletonHeader animation={animation} theme={theme} />}
      {renderBody()}
    </div>
  );
}
