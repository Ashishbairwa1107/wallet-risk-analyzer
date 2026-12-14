import { Info } from 'lucide-react';
import { DEMO_BANNER_TEXT } from '@/data/demoData';

interface DemoBannerProps {
  text?: string;
  compact?: boolean;
}

export function DemoBanner({ text = DEMO_BANNER_TEXT, compact = false }: DemoBannerProps) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl border border-amber-300/80 bg-gradient-to-r from-amber-50/95 via-amber-50/60 to-yellow-50/70 text-amber-900 shadow-sm dark:border-amber-500/30 dark:from-amber-950/35 dark:via-amber-900/20 dark:to-yellow-950/20 dark:text-amber-200 ${
        compact ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-xs'
      }`}
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
        <Info className="h-3.5 w-3.5" />
      </span>
      <span className="font-medium leading-relaxed">{text}</span>
    </div>
  );
}
