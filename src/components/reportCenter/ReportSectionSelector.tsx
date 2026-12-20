import { CheckSquare, Square } from 'lucide-react';
import { ReportSectionKey, SectionDefinition } from '@/types/reportCenter';

interface ReportSectionSelectorProps {
  definitions: SectionDefinition[];
  selectedSections: ReportSectionKey[];
  availabilityMap?: Record<string, boolean>;
  onChange: (next: ReportSectionKey[]) => void;
}

export function ReportSectionSelector({
  definitions,
  selectedSections,
  availabilityMap,
  onChange,
}: ReportSectionSelectorProps) {
  const toggleSection = (key: ReportSectionKey, disabled: boolean) => {
    if (disabled) return;
    if (selectedSections.includes(key)) {
      onChange(selectedSections.filter((s) => s !== key));
    } else {
      onChange([...selectedSections, key]);
    }
  };

  const selectAllAvailable = () => {
    const all = definitions
      .filter((d) => !availabilityMap || availabilityMap[d.key] !== false)
      .map((d) => d.key);
    onChange(all);
  };

  const selectEssential = () => {
    const essential: ReportSectionKey[] = [
      'executive_summary',
      'evidence_references',
      'methodology',
      'limitations',
    ];
    onChange(
      essential.filter((k) => !availabilityMap || availabilityMap[k] !== false)
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Choose which sections to include in the generated PDF. Sections lacking source data are
          disabled automatically.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={selectAllAvailable}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-amber-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
          >
            Select All Available
          </button>
          <button
            type="button"
            onClick={selectEssential}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-amber-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
          >
            Minimal Essential
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {definitions.map((def) => {
          const unavailable = availabilityMap ? availabilityMap[def.key] === false : false;
          const checked = !unavailable && selectedSections.includes(def.key);

          return (
            <button
              key={def.key}
              type="button"
              disabled={unavailable}
              onClick={() => toggleSection(def.key, unavailable)}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                unavailable
                  ? 'cursor-not-allowed border-slate-200/70 bg-slate-100/80 opacity-55 dark:border-[#1E2D47] dark:bg-[#0D1526]/60'
                  : checked
                    ? 'border-[#FFC400] bg-amber-50/70 shadow-sm dark:border-amber-400/70 dark:bg-amber-950/20'
                    : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
              }`}
            >
              {checked ? (
                <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{def.label}</p>
                <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {unavailable ? 'Data unavailable' : def.category}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
