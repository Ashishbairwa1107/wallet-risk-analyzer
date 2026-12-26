import {
  Activity,
  AlertTriangle,
  Flame,
  Network,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { StatCard } from '@/components/dashboard/StatCard';
import { SkeletonStatCard } from '@/components/common/Skeleton';
import { HeatmapOverviewResponse } from '@/types/riskHeatmap';

interface HeatmapOverviewCardsProps {
  overview: HeatmapOverviewResponse | null;
  loading: boolean;
}

export function HeatmapOverviewCards({ overview, loading }: HeatmapOverviewCardsProps) {
  if (loading && !overview) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, idx) => (
          <SkeletonStatCard key={idx} />
        ))}
      </div>
    );
  }

  const stats = overview?.stats;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <StatCard
        title="Wallets Analyzed"
        value={stats ? stats.totalWalletsAnalyzed.toLocaleString() : '—'}
        subtitle={
          stats ? `${stats.scoredWalletsCount} scored · ${stats.unscoredWalletsCount} unrated` : 'Awaiting data'
        }
        icon={Wallet}
        accent="amber"
      />
      <StatCard
        title="Transactions"
        value={stats ? stats.totalTransactionsAnalyzed.toLocaleString() : '—'}
        subtitle={
          overview?.dataCoverage.duplicateTransactionsRemoved
            ? `${overview.dataCoverage.duplicateTransactionsRemoved} dupes deduped`
            : 'Unique records'
        }
        icon={Activity}
        accent="blue"
      />
      <StatCard
        title="High-Risk Wallets"
        value={stats ? stats.highRiskWallets.toLocaleString() : '—'}
        subtitle={
          stats && stats.criticalRiskWallets > 0
            ? `${stats.criticalRiskWallets} critical assessments`
            : 'High & Critical'
        }
        icon={ShieldAlert}
        accent="red"
      />
      <StatCard
        title="Unusual Events"
        value={stats ? stats.unusualActivityEvents.toLocaleString() : '—'}
        subtitle="Rule & ML indicators"
        icon={AlertTriangle}
        accent="orange"
      />
      <StatCard
        title="Active Clusters"
        value={stats ? stats.activeRelationshipClusters.toLocaleString() : '—'}
        subtitle="Graph groupings"
        icon={Network}
        accent="purple"
      />
      <StatCard
        title="Peak Risk Score"
        value={
          stats && stats.highestObservedRiskScore !== null
            ? `${stats.highestObservedRiskScore}`
            : 'N/A'
        }
        subtitle={
          stats && stats.highestObservedRiskScore !== null ? 'Highest observed / 100' : 'No scored wallets'
        }
        icon={Flame}
        accent="cyan"
      />
    </div>
  );
}
