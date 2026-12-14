import React from 'react';
import { LucideIcon } from 'lucide-react';

export type ModuleAccent =
  | 'blue'
  | 'purple'
  | 'green'
  | 'amber'
  | 'red'
  | 'cyan'
  | 'pink'
  | 'orange';

interface ModuleHeaderProps {
  icon: LucideIcon;
  badge: string;
  title: string;
  description: string;
  accent?: ModuleAccent;
  actions?: React.ReactNode;
}

const HEADER_ACCENTS: Record<
  ModuleAccent,
  {
    wrapper: string;
    iconBox: string;
    badge: string;
    glow: string;
  }
> = {
  blue: {
    wrapper:
      'border-blue-200/80 bg-gradient-to-r from-blue-50/90 via-white to-sky-50/70 dark:border-blue-500/25 dark:from-blue-950/40 dark:via-[#131E34] dark:to-sky-950/30',
    iconBox:
      'bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-md shadow-blue-500/25',
    badge:
      'border-blue-200 bg-blue-100/80 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300',
    glow: 'bg-blue-500/10',
  },
  purple: {
    wrapper:
      'border-purple-200/80 bg-gradient-to-r from-purple-50/90 via-white to-violet-50/70 dark:border-purple-500/25 dark:from-purple-950/40 dark:via-[#131E34] dark:to-violet-950/30',
    iconBox:
      'bg-gradient-to-br from-purple-600 to-violet-500 text-white shadow-md shadow-purple-500/25',
    badge:
      'border-purple-200 bg-purple-100/80 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
    glow: 'bg-purple-500/10',
  },
  green: {
    wrapper:
      'border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 via-white to-teal-50/70 dark:border-emerald-500/25 dark:from-emerald-950/40 dark:via-[#131E34] dark:to-teal-950/30',
    iconBox:
      'bg-gradient-to-br from-emerald-600 to-green-500 text-white shadow-md shadow-emerald-500/25',
    badge:
      'border-emerald-200 bg-emerald-100/80 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    glow: 'bg-emerald-500/10',
  },
  amber: {
    wrapper:
      'border-amber-200/80 bg-gradient-to-r from-amber-50/90 via-white to-yellow-50/70 dark:border-amber-500/25 dark:from-amber-950/40 dark:via-[#131E34] dark:to-yellow-950/25',
    iconBox:
      'bg-gradient-to-br from-amber-500 to-yellow-500 text-white shadow-md shadow-amber-500/25',
    badge:
      'border-amber-200 bg-amber-100/80 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
    glow: 'bg-amber-500/10',
  },
  red: {
    wrapper:
      'border-red-200/80 bg-gradient-to-r from-red-50/90 via-white to-rose-50/70 dark:border-red-500/25 dark:from-red-950/40 dark:via-[#131E34] dark:to-rose-950/30',
    iconBox:
      'bg-gradient-to-br from-red-600 to-rose-500 text-white shadow-md shadow-red-500/25',
    badge:
      'border-red-200 bg-red-100/80 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
    glow: 'bg-red-500/10',
  },
  cyan: {
    wrapper:
      'border-cyan-200/80 bg-gradient-to-r from-cyan-50/90 via-white to-teal-50/70 dark:border-cyan-500/25 dark:from-cyan-950/40 dark:via-[#131E34] dark:to-teal-950/30',
    iconBox:
      'bg-gradient-to-br from-cyan-600 to-teal-500 text-white shadow-md shadow-cyan-500/25',
    badge:
      'border-cyan-200 bg-cyan-100/80 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300',
    glow: 'bg-cyan-500/10',
  },
  pink: {
    wrapper:
      'border-pink-200/80 bg-gradient-to-r from-pink-50/90 via-white to-rose-50/70 dark:border-pink-500/25 dark:from-pink-950/40 dark:via-[#131E34] dark:to-rose-950/30',
    iconBox:
      'bg-gradient-to-br from-pink-600 to-rose-500 text-white shadow-md shadow-pink-500/25',
    badge:
      'border-pink-200 bg-pink-100/80 text-pink-700 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300',
    glow: 'bg-pink-500/10',
  },
  orange: {
    wrapper:
      'border-orange-200/80 bg-gradient-to-r from-orange-50/90 via-white to-amber-50/70 dark:border-orange-500/25 dark:from-orange-950/40 dark:via-[#131E34] dark:to-amber-950/30',
    iconBox:
      'bg-gradient-to-br from-orange-600 to-amber-500 text-white shadow-md shadow-orange-500/25',
    badge:
      'border-orange-200 bg-orange-100/80 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300',
    glow: 'bg-orange-500/10',
  },
};

export function ModuleHeader({
  icon: Icon,
  badge,
  title,
  description,
  accent = 'blue',
  actions,
}: ModuleHeaderProps) {
  const styles = HEADER_ACCENTS[accent];

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border p-5 shadow-card dark:shadow-card-dark ${styles.wrapper}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-2xl ${styles.glow}`}
      />
      <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${styles.iconBox}`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${styles.badge}`}
              >
                {badge}
              </span>
            </div>
            <h2 className="mt-1.5 text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
              {title}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {description}
            </p>
          </div>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
