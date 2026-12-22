import { Info } from 'lucide-react';

interface HopDepthSelectorProps {
  value: number;
  onChange: (hops: number) => void;
  disabled?: boolean;
}

const HOP_OPTIONS = [
  { value: 1, label: '1 Hop', hint: 'Direct' },
  { value: 2, label: '2 Hops', hint: '1 mid' },
  { value: 3, label: '3 Hops', hint: '2 mid' },
  { value: 4, label: '4 Hops', hint: 'Deep' },
  { value: 5, label: '5 Hops', hint: 'Max' },
];

export function HopDepthSelector({ value, onChange, disabled = false }: HopDepthSelectorProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Maximum Hop Depth
        </label>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          Up to {value} hop{value > 1 ? 's' : ''}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Maximum hop depth">
        {HOP_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50 ${
                active
                  ? 'border-amber-500 bg-gradient-to-b from-amber-400 to-amber-500 text-slate-950 shadow-sm shadow-amber-500/30'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/60 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:border-amber-500/40 dark:hover:bg-amber-500/10'
              }`}
            >
              <span className="text-xs font-bold leading-tight">{opt.label}</span>
              <span
                className={`mt-0.5 text-[10px] font-medium ${
                  active ? 'text-slate-900/80' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {opt.hint}
              </span>
            </button>
          );
        })}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
        <span>
          One hop represents one direct transaction relationship between two wallet addresses.
          {value >= 4 && (
            <span className="ml-1 font-medium text-amber-700 dark:text-amber-300">
              High depths (4–5) apply strict branching and timeout safeguards.
            </span>
          )}
        </span>
      </p>
    </div>
  );
}
