import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  accent?: 'sky' | 'teal' | 'amber' | 'red' | 'emerald';
  badge?: string;
}

const ACCENT_MAP = {
  sky: 'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/20',
  teal: 'bg-[#14B8A6]/10 text-[#14B8A6] border-[#14B8A6]/20',
  amber: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/20',
  red: 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/20',
  emerald: 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/20',
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'sky',
  badge,
}: StatCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-[#263449] dark:bg-[#172033] dark:hover:border-slate-600">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            {title}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {value}
          </p>
        </div>
        <div className={`rounded-lg border p-2.5 ${ACCENT_MAP[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {(subtitle || badge) && (
        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          {subtitle && (
            <span className="text-slate-500 dark:text-[#94A3B8]">{subtitle}</span>
          )}
          {badge && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-[#111827] dark:text-[#94A3B8]">
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
