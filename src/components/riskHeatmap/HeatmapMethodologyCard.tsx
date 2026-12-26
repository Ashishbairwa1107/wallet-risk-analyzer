import { useState } from 'react';
import { ChevronDown, ChevronUp, Scale } from 'lucide-react';
import { IntensityMethodology } from '@/types/riskHeatmap';

export function HeatmapMethodologyCard({ methodology }: { methodology: IntensityMethodology }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-950/20">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <Scale className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Methodology &amp; Intensity Calculation ({methodology.indexName})
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              {methodology.scale} — original ML risk scores are never modified.
            </p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        )}
      </button>

      {open && (
        <div className="space-y-3 border-t border-amber-200/70 px-4 py-3.5 text-[11px] leading-relaxed text-slate-700 dark:border-amber-500/20 dark:text-slate-300">
          <p>
            <strong>Composite Formula:</strong> {methodology.formula}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-amber-200/70 bg-white/80 p-2.5 dark:border-amber-500/20 dark:bg-[#0D1526]">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Avg Risk Score ({Math.round(methodology.weights.riskScore * 100)}%)
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {methodology.normalization.riskScore}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200/70 bg-white/80 p-2.5 dark:border-amber-500/20 dark:bg-[#0D1526]">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Anomaly Count ({Math.round(methodology.weights.anomalyCount * 100)}%)
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {methodology.normalization.anomalyCount}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200/70 bg-white/80 p-2.5 dark:border-amber-500/20 dark:bg-[#0D1526]">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Tx Frequency ({Math.round(methodology.weights.txFrequency * 100)}%)
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {methodology.normalization.txFrequency}
              </p>
            </div>
            <div className="rounded-lg border border-amber-200/70 bg-white/80 p-2.5 dark:border-amber-500/20 dark:bg-[#0D1526]">
              <p className="font-semibold text-amber-700 dark:text-amber-300">
                Volume Baseline ({Math.round(methodology.weights.volumeBaseline * 100)}%)
              </p>
              <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                {methodology.normalization.volumeBaseline}
              </p>
            </div>
          </div>
          <ul className="list-disc space-y-1 pl-4">
            <li>
              <strong>Missing Data Policy:</strong> {methodology.missingDataPolicy}
            </li>
            <li>
              <strong>Asset Separation:</strong> {methodology.assetSeparationPolicy}
            </li>
            <li>
              <strong>Duplicate Prevention:</strong> {methodology.duplicatePreventionPolicy}
            </li>
          </ul>
          <p className="rounded-lg border border-amber-300/70 bg-white/70 p-2.5 font-medium text-amber-900 dark:border-amber-500/30 dark:bg-[#0D1526] dark:text-amber-200">
            Disclaimer: {methodology.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}
