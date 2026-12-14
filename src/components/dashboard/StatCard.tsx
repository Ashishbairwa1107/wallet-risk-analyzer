import { LucideIcon } from 'lucide-react';

export type StatCardAccent =
  | 'blue'
  | 'purple'
  | 'green'
  | 'amber'
  | 'red'
  | 'cyan'
  | 'pink'
  | 'orange'
  | 'sky'
  | 'teal'
  | 'emerald';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  accent?: StatCardAccent;
  badge?: string;
}

type CanonicalAccent = 'blue' | 'purple' | 'green' | 'amber' | 'red' | 'cyan' | 'pink' | 'orange';

const ALIAS_MAP: Record<StatCardAccent, CanonicalAccent> = {
  blue: 'blue',
  sky: 'blue',
  purple: 'purple',
  green: 'green',
  emerald: 'green',
  amber: 'amber',
  red: 'red',
  cyan: 'cyan',
  teal: 'cyan',
  pink: 'pink',
  orange: 'orange',
};

const ACCENT_STYLES: Record<
  CanonicalAccent,
  {
    card: string;
    topBar: string;
    iconWrap: string;
    valueText: string;
    badge: string;
  }
> = {
  blue: {
    card: 'border-blue-200/80 bg-gradient-to-br from-blue-50/90 via-white to-sky-50/40 hover:border-blue-300 dark:border-blue-500/25 dark:from-blue-950/35 dark:via-[#131E34] dark:to-sky-950/20 dark:hover:border-blue-400/45',
    topBar: 'from-blue-600 to-sky-400',
    iconWrap:
      'border-blue-200/80 bg-blue-500/12 text-blue-600 shadow-sm shadow-blue-500/10 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-sky-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-blue-200/80 bg-blue-100/70 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300',
  },
  purple: {
    card: 'border-purple-200/80 bg-gradient-to-br from-purple-50/90 via-white to-violet-50/40 hover:border-purple-300 dark:border-purple-500/25 dark:from-purple-950/35 dark:via-[#131E34] dark:to-violet-950/20 dark:hover:border-purple-400/45',
    topBar: 'from-purple-600 to-violet-400',
    iconWrap:
      'border-purple-200/80 bg-purple-500/12 text-purple-600 shadow-sm shadow-purple-500/10 dark:border-purple-400/25 dark:bg-purple-500/15 dark:text-purple-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-purple-200/80 bg-purple-100/70 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
  },
  green: {
    card: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-green-50/40 hover:border-emerald-300 dark:border-emerald-500/25 dark:from-emerald-950/35 dark:via-[#131E34] dark:to-green-950/20 dark:hover:border-emerald-400/45',
    topBar: 'from-emerald-600 to-green-400',
    iconWrap:
      'border-emerald-200/80 bg-emerald-500/12 text-emerald-600 shadow-sm shadow-emerald-500/10 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-emerald-200/80 bg-emerald-100/70 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  amber: {
    card: 'border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/40 hover:border-amber-300 dark:border-amber-500/25 dark:from-amber-950/35 dark:via-[#131E34] dark:to-yellow-950/20 dark:hover:border-amber-400/45',
    topBar: 'from-amber-500 to-yellow-400',
    iconWrap:
      'border-amber-200/80 bg-amber-500/12 text-amber-600 shadow-sm shadow-amber-500/10 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-amber-200/80 bg-amber-100/70 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  red: {
    card: 'border-red-200/80 bg-gradient-to-br from-red-50/90 via-white to-rose-50/40 hover:border-red-300 dark:border-red-500/25 dark:from-red-950/35 dark:via-[#131E34] dark:to-rose-950/20 dark:hover:border-red-400/45',
    topBar: 'from-red-600 to-rose-400',
    iconWrap:
      'border-red-200/80 bg-red-500/12 text-red-600 shadow-sm shadow-red-500/10 dark:border-red-400/25 dark:bg-red-500/15 dark:text-red-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-red-200/80 bg-red-100/70 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  },
  cyan: {
    card: 'border-cyan-200/80 bg-gradient-to-br from-cyan-50/90 via-white to-teal-50/40 hover:border-cyan-300 dark:border-cyan-500/25 dark:from-cyan-950/35 dark:via-[#131E34] dark:to-teal-950/20 dark:hover:border-cyan-400/45',
    topBar: 'from-cyan-600 to-teal-400',
    iconWrap:
      'border-cyan-200/80 bg-cyan-500/12 text-cyan-700 shadow-sm shadow-cyan-500/10 dark:border-cyan-400/25 dark:bg-cyan-500/15 dark:text-cyan-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-cyan-200/80 bg-cyan-100/70 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300',
  },
  pink: {
    card: 'border-pink-200/80 bg-gradient-to-br from-pink-50/90 via-white to-rose-50/40 hover:border-pink-300 dark:border-pink-500/25 dark:from-pink-950/35 dark:via-[#131E34] dark:to-rose-950/20 dark:hover:border-pink-400/45',
    topBar: 'from-pink-600 to-rose-400',
    iconWrap:
      'border-pink-200/80 bg-pink-500/12 text-pink-600 shadow-sm shadow-pink-500/10 dark:border-pink-400/25 dark:bg-pink-500/15 dark:text-pink-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-pink-200/80 bg-pink-100/70 text-pink-700 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300',
  },
  orange: {
    card: 'border-orange-200/80 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/40 hover:border-orange-300 dark:border-orange-500/25 dark:from-orange-950/35 dark:via-[#131E34] dark:to-amber-950/20 dark:hover:border-orange-400/45',
    topBar: 'from-orange-600 to-amber-400',
    iconWrap:
      'border-orange-200/80 bg-orange-500/12 text-orange-600 shadow-sm shadow-orange-500/10 dark:border-orange-400/25 dark:bg-orange-500/15 dark:text-orange-400',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-orange-200/80 bg-orange-100/70 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300',
  },
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'blue',
  badge,
}: StatCardProps) {
  const canonical = ALIAS_MAP[accent] ?? 'blue';
  const style = ACCENT_STYLES[canonical];

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover dark:shadow-card-dark ${style.card}`}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.topBar} opacity-85 transition-opacity group-hover:opacity-100`}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {title}
          </p>
          <p
            className={`mt-2 text-2xl font-extrabold tracking-tight tabular-nums sm:text-[28px] ${style.valueText}`}
          >
            {value}
          </p>
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 group-hover:scale-105 ${style.iconWrap}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {(subtitle || badge) && (
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-200/60 pt-2.5 text-xs dark:border-white/[0.06]">
          {subtitle && (
            <span className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
              {subtitle}
            </span>
          )}
          {badge && (
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.badge}`}
            >
              {badge}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
