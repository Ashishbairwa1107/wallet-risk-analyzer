import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ShieldCheck } from 'lucide-react';
import { ContractFindingSeverity, ContractVulnerabilityFinding } from '@/types/wallet';

interface ContractFindingsSectionProps {
  findings: ContractVulnerabilityFinding[];
}

const SEVERITY_BADGE: Record<ContractFindingSeverity, string> = {
  Critical: 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-400',
  High: 'border-orange-500/30 bg-orange-500/15 text-orange-700 dark:text-orange-400',
  Medium: 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  Low: 'border-sky-500/30 bg-sky-500/15 text-[#0284C7] dark:text-[#38BDF8]',
  Informational:
    'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const FILTERS: Array<'All' | ContractFindingSeverity> = [
  'All',
  'Critical',
  'High',
  'Medium',
  'Low',
  'Informational',
];

export function ContractFindingsSection({ findings }: ContractFindingsSectionProps) {
  const [severityFilter, setSeverityFilter] = useState<'All' | ContractFindingSeverity>('All');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    if (severityFilter === 'All') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449] md:flex-row md:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            3. Vulnerability Findings ({filtered.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Static analysis and rule-based findings normalized with severity, affected function, evidence, and remediation
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setSeverityFilter(f)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                severityFilter === f
                  ? 'bg-[#38BDF8] text-slate-950'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
              }`}
            >
              {f === 'All' ? 'All Findings' : f}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-500" />
          <span>
            No findings match the "{severityFilter}" filter. Note: absence of automated findings does not guarantee the contract is free of vulnerabilities.
          </span>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {filtered.map((finding) => {
            const isOpen = Boolean(expandedIds[finding.id]);
            return (
              <div
                key={finding.id}
                className="rounded-lg border border-slate-200 bg-slate-50/70 dark:border-[#263449] dark:bg-[#111827]"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(finding.id)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                          SEVERITY_BADGE[finding.severity] || SEVERITY_BADGE.Informational
                        }`}
                      >
                        {finding.severity}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {finding.vulnerabilityName}
                      </span>
                      {finding.findingOrigin && (
                        <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8]">
                          {finding.findingOrigin}
                        </span>
                      )}
                      {finding.confidence && (
                        <span className="rounded border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                          {finding.confidence}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                      Category: <strong className="text-slate-800 dark:text-slate-200">{finding.category}</strong> · Function:{' '}
                      <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[11px] dark:bg-[#1E293B]">
                        {finding.affectedFunction}
                      </code>
                      {finding.sourceLocation?.file && (
                        <span>
                          {' '}
                          · {finding.sourceLocation.file}:{finding.sourceLocation.startLine ?? '?'}
                        </span>
                      )}
                    </p>
                  </div>

                  <span className="mt-1 shrink-0 text-slate-400">
                    {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-3 border-t border-slate-200 px-4 pb-4 pt-3 text-xs dark:border-[#263449]">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Explanation</p>
                      <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {finding.explanation}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">Potential Impact</p>
                        <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                          {finding.potentialImpact}
                        </p>
                      </div>
                      <div>
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          Recommended Mitigation
                        </p>
                        <p className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-300">
                          {finding.recommendedMitigation}
                        </p>
                      </div>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Evidence</p>
                      <pre className="mt-1 overflow-x-auto rounded-md border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 dark:border-[#263449] dark:bg-[#0B1120] dark:text-slate-200">
                        {finding.evidence}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
