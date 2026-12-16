import { ArrowUpRight, LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/common/Skeleton';

export type InteractiveStatCardAccent =
  | 'orange'
  | 'green'
  | 'yellow'
  | 'amber'
  | 'red'
  | 'purple'
  | 'blue'
  | 'pink'
  | 'cyan'
  | 'sky'
  | 'teal'
  | 'emerald';

export interface InteractiveStatCardProps {
  title: string;
  value?: string | number | null;
  subtitle?: string;
  icon: LucideIcon;
  accentColor?: InteractiveStatCardAccent;
  description?: string;
  destination?: string;
  onClick?: () => void;
  badge?: string;
  actionLabel?: string;
  selected?: boolean;
  loading?: boolean;
  unavailable?: boolean;
  unavailableLabel?: string;
  disabled?: boolean;
}

type CanonicalAccent =
  | 'orange'
  | 'green'
  | 'yellow'
  | 'red'
  | 'purple'
  | 'blue'
  | 'pink'
  | 'cyan';

const ACCENT_ALIAS_MAP: Record<InteractiveStatCardAccent, CanonicalAccent> = {
  orange: 'orange',
  green: 'green',
  emerald: 'green',
  yellow: 'yellow',
  amber: 'yellow',
  red: 'red',
  purple: 'purple',
  blue: 'blue',
  sky: 'blue',
  pink: 'pink',
  cyan: 'cyan',
  teal: 'cyan',
};

interface AccentStyleConfig {
  card: string;
  interactiveHover: string;
  selectedRing: string;
  focusRing: string;
  topBar: string;
  iconWrap: string;
  valueText: string;
  badge: string;
  actionText: string;
}

const ACCENT_STYLES: Record<CanonicalAccent, AccentStyleConfig> = {
  orange: {
    card: 'border-orange-200/90 bg-gradient-to-br from-orange-50/95 via-white to-amber-50/50 dark:border-orange-500/25 dark:from-orange-950/35 dark:via-[#131E34] dark:to-amber-950/20',
    interactiveHover:
      'hover:border-orange-400/90 hover:shadow-[0_14px_30px_-10px_rgba(234,88,12,0.28)] dark:hover:border-orange-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(251,146,60,0.22)]',
    selectedRing: 'ring-2 ring-orange-500/70 border-orange-400 dark:ring-orange-400/70',
    focusRing: 'focus-visible:ring-orange-500 dark:focus-visible:ring-orange-400',
    topBar: 'from-orange-500 via-orange-400 to-amber-400',
    iconWrap:
      'border-orange-200/90 bg-orange-500/15 text-orange-600 shadow-sm shadow-orange-500/10 dark:border-orange-400/30 dark:bg-orange-500/20 dark:text-orange-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-orange-200/90 bg-orange-100/80 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300',
    actionText: 'text-orange-700 dark:text-orange-300',
  },
  green: {
    card: 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/95 via-white to-green-50/50 dark:border-emerald-500/25 dark:from-emerald-950/35 dark:via-[#131E34] dark:to-green-950/20',
    interactiveHover:
      'hover:border-emerald-400/90 hover:shadow-[0_14px_30px_-10px_rgba(22,163,74,0.26)] dark:hover:border-emerald-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(52,211,153,0.22)]',
    selectedRing: 'ring-2 ring-emerald-500/70 border-emerald-400 dark:ring-emerald-400/70',
    focusRing: 'focus-visible:ring-emerald-500 dark:focus-visible:ring-emerald-400',
    topBar: 'from-emerald-600 via-emerald-500 to-green-400',
    iconWrap:
      'border-emerald-200/90 bg-emerald-500/15 text-emerald-600 shadow-sm shadow-emerald-500/10 dark:border-emerald-400/30 dark:bg-emerald-500/20 dark:text-emerald-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-emerald-200/90 bg-emerald-100/80 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    actionText: 'text-emerald-700 dark:text-emerald-300',
  },
  yellow: {
    card: 'border-amber-200/90 bg-gradient-to-br from-yellow-50/95 via-white to-amber-50/60 dark:border-amber-500/25 dark:from-amber-950/35 dark:via-[#131E34] dark:to-yellow-950/20',
    interactiveHover:
      'hover:border-amber-400/95 hover:shadow-[0_14px_30px_-10px_rgba(217,119,6,0.26)] dark:hover:border-amber-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(251,191,36,0.22)]',
    selectedRing: 'ring-2 ring-amber-500/70 border-amber-400 dark:ring-amber-400/70',
    focusRing: 'focus-visible:ring-amber-500 dark:focus-visible:ring-amber-400',
    topBar: 'from-amber-500 via-yellow-400 to-amber-300',
    iconWrap:
      'border-amber-300/90 bg-amber-400/20 text-amber-700 shadow-sm shadow-amber-500/10 dark:border-amber-400/30 dark:bg-amber-500/20 dark:text-amber-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-amber-300/90 bg-amber-100/85 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
    actionText: 'text-amber-800 dark:text-amber-300',
  },
  red: {
    card: 'border-red-200/90 bg-gradient-to-br from-red-50/95 via-white to-rose-50/50 dark:border-red-500/25 dark:from-red-950/35 dark:via-[#131E34] dark:to-rose-950/20',
    interactiveHover:
      'hover:border-red-400/90 hover:shadow-[0_14px_30px_-10px_rgba(220,38,38,0.26)] dark:hover:border-red-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(248,113,113,0.22)]',
    selectedRing: 'ring-2 ring-red-500/70 border-red-400 dark:ring-red-400/70',
    focusRing: 'focus-visible:ring-red-500 dark:focus-visible:ring-red-400',
    topBar: 'from-red-600 via-red-500 to-rose-400',
    iconWrap:
      'border-red-200/90 bg-red-500/15 text-red-600 shadow-sm shadow-red-500/10 dark:border-red-400/30 dark:bg-red-500/20 dark:text-red-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-red-200/90 bg-red-100/80 text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
    actionText: 'text-red-700 dark:text-red-300',
  },
  purple: {
    card: 'border-purple-200/90 bg-gradient-to-br from-purple-50/95 via-white to-violet-50/50 dark:border-purple-500/25 dark:from-purple-950/35 dark:via-[#131E34] dark:to-violet-950/20',
    interactiveHover:
      'hover:border-purple-400/90 hover:shadow-[0_14px_30px_-10px_rgba(124,58,237,0.26)] dark:hover:border-purple-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(167,139,250,0.22)]',
    selectedRing: 'ring-2 ring-purple-500/70 border-purple-400 dark:ring-purple-400/70',
    focusRing: 'focus-visible:ring-purple-500 dark:focus-visible:ring-purple-400',
    topBar: 'from-purple-600 via-purple-500 to-violet-400',
    iconWrap:
      'border-purple-200/90 bg-purple-500/15 text-purple-600 shadow-sm shadow-purple-500/10 dark:border-purple-400/30 dark:bg-purple-500/20 dark:text-purple-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-purple-200/90 bg-purple-100/80 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
    actionText: 'text-purple-700 dark:text-purple-300',
  },
  blue: {
    card: 'border-blue-200/90 bg-gradient-to-br from-blue-50/95 via-white to-sky-50/50 dark:border-blue-500/25 dark:from-blue-950/35 dark:via-[#131E34] dark:to-sky-950/20',
    interactiveHover:
      'hover:border-blue-400/90 hover:shadow-[0_14px_30px_-10px_rgba(37,99,235,0.26)] dark:hover:border-sky-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(56,189,248,0.22)]',
    selectedRing: 'ring-2 ring-blue-500/70 border-blue-400 dark:ring-sky-400/70',
    focusRing: 'focus-visible:ring-blue-500 dark:focus-visible:ring-sky-400',
    topBar: 'from-blue-600 via-blue-500 to-sky-400',
    iconWrap:
      'border-blue-200/90 bg-blue-500/15 text-blue-600 shadow-sm shadow-blue-500/10 dark:border-blue-400/30 dark:bg-blue-500/20 dark:text-sky-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-blue-200/90 bg-blue-100/80 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300',
    actionText: 'text-blue-700 dark:text-sky-300',
  },
  pink: {
    card: 'border-pink-200/90 bg-gradient-to-br from-pink-50/95 via-white to-rose-50/50 dark:border-pink-500/25 dark:from-pink-950/35 dark:via-[#131E34] dark:to-rose-950/20',
    interactiveHover:
      'hover:border-pink-400/90 hover:shadow-[0_14px_30px_-10px_rgba(219,39,119,0.26)] dark:hover:border-pink-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(244,114,182,0.22)]',
    selectedRing: 'ring-2 ring-pink-500/70 border-pink-400 dark:ring-pink-400/70',
    focusRing: 'focus-visible:ring-pink-500 dark:focus-visible:ring-pink-400',
    topBar: 'from-pink-600 via-pink-500 to-rose-400',
    iconWrap:
      'border-pink-200/90 bg-pink-500/15 text-pink-600 shadow-sm shadow-pink-500/10 dark:border-pink-400/30 dark:bg-pink-500/20 dark:text-pink-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-pink-200/90 bg-pink-100/80 text-pink-800 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300',
    actionText: 'text-pink-700 dark:text-pink-300',
  },
  cyan: {
    card: 'border-cyan-200/90 bg-gradient-to-br from-cyan-50/95 via-white to-teal-50/50 dark:border-cyan-500/25 dark:from-cyan-950/35 dark:via-[#131E34] dark:to-teal-950/20',
    interactiveHover:
      'hover:border-cyan-400/90 hover:shadow-[0_14px_30px_-10px_rgba(8,145,178,0.26)] dark:hover:border-cyan-400/55 dark:hover:shadow-[0_14px_30px_-10px_rgba(34,211,238,0.22)]',
    selectedRing: 'ring-2 ring-cyan-500/70 border-cyan-400 dark:ring-cyan-400/70',
    focusRing: 'focus-visible:ring-cyan-500 dark:focus-visible:ring-cyan-400',
    topBar: 'from-cyan-600 via-cyan-500 to-teal-400',
    iconWrap:
      'border-cyan-200/90 bg-cyan-500/15 text-cyan-700 shadow-sm shadow-cyan-500/10 dark:border-cyan-400/30 dark:bg-cyan-500/20 dark:text-cyan-300',
    valueText: 'text-slate-900 dark:text-white',
    badge:
      'border-cyan-200/90 bg-cyan-100/80 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300',
    actionText: 'text-cyan-700 dark:text-cyan-300',
  },
};

export function InteractiveStatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accentColor = 'blue',
  description,
  destination,
  onClick,
  badge,
  actionLabel = 'View details',
  selected = false,
  loading = false,
  unavailable = false,
  unavailableLabel = 'Unavailable',
  disabled = false,
}: InteractiveStatCardProps) {
  const navigate = useNavigate();
  const canonical = ACCENT_ALIAS_MAP[accentColor] ?? 'blue';
  const style = ACCENT_STYLES[canonical];

  const hasAction = Boolean(destination || onClick);
  const isInteractive = hasAction && !loading && !disabled && !unavailable;

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-live="polite"
        aria-label={`Loading ${title}`}
        className={`wra-skeleton-container relative flex h-full min-h-[150px] flex-col justify-between overflow-hidden rounded-[20px] border p-5 shadow-card dark:shadow-card-dark ${style.card}`}
      >
        <span className="sr-only">Loading {title}</span>
        <div
          aria-hidden="true"
          className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.topBar} opacity-50`}
        />
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2.5">
            <Skeleton height={12} width={112} borderRadius={6} />
            <Skeleton height={32} width={64} borderRadius={8} />
          </div>
          <Skeleton width={44} height={44} borderRadius={12} />
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-slate-200/60 pt-2.5 dark:border-white/[0.06]">
          <Skeleton height={12} width={128} borderRadius={6} />
          <Skeleton height={16} width={48} borderRadius={9999} />
        </div>
      </div>
    );
  }

  const formattedValue = unavailable
    ? unavailableLabel
    : value === null || value === undefined
      ? '—'
      : typeof value === 'number'
        ? value.toLocaleString()
        : value;

  const handleActivate = () => {
    if (!isInteractive) return;
    if (onClick) {
      onClick();
      return;
    }
    if (destination) {
      navigate(destination);
    }
  };

  const cardInner = (
    <>
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-1 rounded-t-[20px] bg-gradient-to-r ${style.topBar} transition-opacity duration-200 ${
          isInteractive ? 'opacity-85 group-hover:opacity-100' : 'opacity-70'
        }`}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {title}
          </p>
          <p
            className={`mt-2 font-extrabold tracking-tight tabular-nums ${
              unavailable
                ? 'text-lg text-slate-500 dark:text-slate-400 sm:text-xl'
                : `text-2xl sm:text-[30px] sm:leading-tight ${style.valueText}`
            }`}
          >
            {formattedValue}
          </p>
        </div>

        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-transform duration-200 ease-out ${
            isInteractive
              ? 'group-hover:scale-110 group-hover:-rotate-3'
              : ''
          } ${style.iconWrap}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 text-xs dark:border-white/[0.08]">
        <span className="truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
          {subtitle || (unavailable ? 'Data currently unavailable' : '')}
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          {badge && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.badge}`}
            >
              {badge}
            </span>
          )}
          {isInteractive && (
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-semibold opacity-80 transition-all duration-200 group-hover:opacity-100 ${style.actionText}`}
            >
              <span className="hidden sm:inline">{actionLabel}</span>
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          )}
        </div>
      </div>
    </>
  );

  const baseCardClasses = `relative flex h-full min-h-[150px] w-full flex-col justify-between overflow-hidden rounded-[20px] border p-5 text-left shadow-card transition-all duration-200 ease-out dark:shadow-card-dark ${style.card} ${
    selected ? style.selectedRing : ''
  }`;

  const tooltip = description ? (
    <div
      role="tooltip"
      className="pointer-events-none invisible absolute left-1/2 bottom-full z-30 mb-2 w-60 -translate-x-1/2 translate-y-1 rounded-xl border border-slate-200/95 bg-slate-900/95 px-3 py-2 text-[11px] font-medium leading-relaxed text-slate-100 opacity-0 shadow-xl backdrop-blur-sm transition-all duration-200 group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100 dark:border-[#2E4263] dark:bg-[#0B1120]/95"
    >
      {description}
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-full -translate-x-1/2 border-4 border-transparent border-t-slate-900/95 dark:border-t-[#0B1120]/95"
      />
    </div>
  ) : null;

  if (!isInteractive) {
    return (
      <div className="group relative h-full">
        {tooltip}
        <div
          aria-disabled={disabled || unavailable ? 'true' : undefined}
          className={`${baseCardClasses} ${
            disabled || unavailable ? 'cursor-not-allowed opacity-80' : 'cursor-default'
          }`}
        >
          {cardInner}
        </div>
      </div>
    );
  }

  return (
    <div className="group relative h-full">
      {tooltip}
      <button
        type="button"
        onClick={handleActivate}
        aria-label={`${title}: ${formattedValue}. ${description ?? subtitle ?? ''} ${actionLabel}`}
        className={`${baseCardClasses} cursor-pointer hover:-translate-y-1 hover:scale-[1.02] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] ${style.interactiveHover} ${style.focusRing}`}
      >
        {cardInner}
      </button>
    </div>
  );
}
