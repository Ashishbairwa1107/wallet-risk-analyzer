import { RiskCategory } from '@/types/wallet';

interface RiskBadgeProps {
  category: RiskCategory;
  score?: number;
  size?: 'sm' | 'md';
}

const BADGE_STYLES: Record<RiskCategory, string> = {
  Low: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  Medium: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  High: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400',
  Critical: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
};

const DOT_STYLES: Record<RiskCategory, string> = {
  Low: 'bg-[#22C55E]',
  Medium: 'bg-[#F59E0B]',
  High: 'bg-orange-500',
  Critical: 'bg-[#EF4444]',
};

export function RiskBadge({ category, score, size = 'sm' }: RiskBadgeProps) {
  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${padding} ${BADGE_STYLES[category]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[category]}`} />
      <span>{category} Risk</span>
      {typeof score === 'number' && (
        <span className="ml-0.5 font-mono opacity-80">({score})</span>
      )}
    </span>
  );
}
