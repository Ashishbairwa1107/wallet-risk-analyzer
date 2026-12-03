import { Info } from 'lucide-react';
import { DEMO_BANNER_TEXT } from '@/data/demoData';

interface DemoBannerProps {
  text?: string;
  compact?: boolean;
}

export function DemoBanner({ text = DEMO_BANNER_TEXT, compact = false }: DemoBannerProps) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-xs sm:text-sm'
      }`}
    >
      <Info className="h-4 w-4 shrink-0 text-amber-500" />
      <span className="font-medium">{text}</span>
    </div>
  );
}
