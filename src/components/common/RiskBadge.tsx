import { RiskCategory } from '@/types/wallet';

interface RiskBadgeProps {
  category: RiskCategory;
  score?: number;
  size?: 'sm' | 'md';
}

const BADGE_STYLES: Record<RiskCategory, string> = {
  Low: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  Medium: 'border-amber-500/30 bg-amber-500/12 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
  High: 'border-orange-500/30 bg-orange-500/12 text-orange-700 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-300',
  Critical: 'border-red-500/30 bg-red-500/12 text-red-700 dark:border-red-400/30 dark:bg-red-500/15 dark:text-red-300',
};

const DOT_STYLES: Record<RiskCategory, string> = {
  Low: 'bg-emerald-500',
  Medium: 'bg-amber-500',
  High: 'bg-orange-500',
  Critical: 'bg-red-500',
};

export function RiskBadge({ category, score, size = 'sm' }: RiskBadgeProps) {
  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${padding} ${BADGE_STYLES[category]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[category]}`} />
      <span>{category} Risk</span>
      {typeof score === 'number' && (
        <span className="ml-0.5 font-mono opacity-85">({score})</span>
      )}
    </span>
  );
}
