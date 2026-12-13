import {
  AlertOctagon,
  Briefcase,
  CheckCircle2,
  Clock,
  Eye,
  FolderOpen,
} from 'lucide-react';
import { StatCard } from '@/components/dashboard/StatCard';
import { InvestigationStats as InvestigationStatsData } from '@/types/investigation';

interface InvestigationStatsProps {
  stats: InvestigationStatsData;
}

export function InvestigationStats({ stats }: InvestigationStatsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <StatCard
        title="Total Cases"
        value={stats.totalCases}
        subtitle="Active & archived records"
        icon={Briefcase}
        accent="sky"
      />
      <StatCard
        title="Open Cases"
        value={stats.openCases}
        subtitle="Awaiting triage"
        icon={FolderOpen}
        accent="sky"
      />
      <StatCard
        title="In Progress"
        value={stats.inProgressCases}
        subtitle="Active investigations"
        icon={Clock}
        accent="teal"
      />
      <StatCard
        title="Under Review"
        value={stats.underReviewCases}
        subtitle="Pending verification"
        icon={Eye}
        accent="amber"
      />
      <StatCard
        title="Closed Cases"
        value={stats.closedCases}
        subtitle="Completed cases"
        icon={CheckCircle2}
        accent="emerald"
      />
      <StatCard
        title="High-Priority"
        value={stats.highPriorityCases}
        subtitle="High & Critical priority"
        icon={AlertOctagon}
        accent="red"
      />
    </div>
  );
}
