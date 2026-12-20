import { ArrowRight, CheckCircle2, LucideIcon } from 'lucide-react';
import { CenterReportType } from '@/types/reportCenter';

interface ReportTypeCardProps {
  type: CenterReportType;
  title: string;
  description: string;
  features: string[];
  icon: LucideIcon;
  accent: 'amber' | 'blue' | 'orange' | 'purple';
  selected?: boolean;
  availableCount?: number;
  countLabel?: string;
  actionLabel?: string;
  onSelect: (type: CenterReportType) => void;
}

const ACCENT_MAP = {
  amber: {
    border: 'hover:border-amber-400 dark:hover:border-amber-400/70',
    selected: 'border-[#FFC400] ring-2 ring-[#FFC400]/35 bg-amber-50/50 dark:bg-amber-950/20',
    iconBg: 'bg-[#FFC400] text-slate-950 shadow-sm shadow-amber-400/35',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    check: 'text-amber-600 dark:text-amber-400',
    button: 'bg-[#FFC400] text-slate-950 hover:bg-[#FFBF00]',
  },
  blue: {
    border: 'hover:border-blue-400 dark:hover:border-sky-400/70',
    selected: 'border-blue-500 ring-2 ring-blue-500/25 bg-blue-50/40 dark:bg-blue-950/20',
    iconBg: 'bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm shadow-blue-500/30',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-sky-300',
    check: 'text-blue-600 dark:text-sky-400',
    button: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400',
  },
  orange: {
    border: 'hover:border-orange-400 dark:hover:border-orange-400/70',
    selected: 'border-orange-500 ring-2 ring-orange-500/25 bg-orange-50/40 dark:bg-orange-950/20',
    iconBg: 'bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm shadow-orange-500/30',
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300',
    check: 'text-orange-600 dark:text-orange-400',
    button: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-orange-500 dark:text-slate-950 dark:hover:bg-orange-400',
  },
  purple: {
    border: 'hover:border-purple-400 dark:hover:border-purple-400/70',
    selected: 'border-purple-500 ring-2 ring-purple-500/25 bg-purple-50/40 dark:bg-purple-950/20',
    iconBg: 'bg-gradient-to-br from-purple-600 to-violet-500 text-white shadow-sm shadow-purple-500/30',
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
    check: 'text-purple-600 dark:text-purple-400',
    button: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-purple-500 dark:text-white dark:hover:bg-purple-400',
  },
};

export function ReportTypeCard({
  type,
  title,
  description,
  features,
  icon: Icon,
  accent,
  selected = false,
  availableCount,
  countLabel,
  actionLabel = 'Generate Report',
  onSelect,
}: ReportTypeCardProps) {
  const styles = ACCENT_MAP[accent];

  return (
    <div
      className={`group flex h-full flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:bg-[#131E34] ${
        selected ? styles.selected : `border-slate-200/90 dark:border-[#1E2D47] ${styles.border}`
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${styles.iconBg}`}>
            <Icon className="h-5 w-5" />
          </div>
          {availableCount !== undefined && (
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${styles.badge}`}>
              {availableCount} {countLabel || 'available'}
            </span>
          )}
        </div>

        <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>

        <ul className="mt-4 space-y-1.5">
          {features.map((feat) => (
            <li
              key={feat}
              className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300"
            >
              <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${styles.check}`} />
              <span>{feat}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        onClick={() => onSelect(type)}
        className={`mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition active:scale-[0.98] ${styles.button}`}
      >
        <span>{actionLabel}</span>
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}
