import { ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
import { MultiHopPath } from '@/types/multiHopInvestigation';
import { RiskBadge } from '@/components/common/RiskBadge';
import { shortenAddress } from '@/utils/formatters';

interface WalletRiskContextProps {
  path: MultiHopPath | null;
}

export function WalletRiskContext({ path }: WalletRiskContextProps) {
  if (!path) return null;

  const dist = path.riskOverview?.categoryDistribution || {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Unknown: 0,
  };

  return (
    <div className="wra-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-orange-500" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Wallet Risk Context — {path.pathId}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Individual wallet risk assessments from existing Wallet Intelligence records.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1 text-[10px] font-bold">
          <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700 dark:bg-red-500/20 dark:text-red-300">
            Crit: {dist.Critical}
          </span>
          <span className="rounded bg-orange-100 px-1.5 py-0.5 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
            High: {dist.High}
          </span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            Med: {dist.Medium}
          </span>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
            Low: {dist.Low}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300">
            Unk: {dist.Unknown}
          </span>
        </div>
      </div>

      <div className="mt-3 divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
        {(path.riskOverview?.wallets || []).map((w) => (
          <div
            key={`${path.pathId}-risk-${w.address}`}
            className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-[#1A2640] dark:text-slate-300">
                {w.role}
              </span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {shortenAddress(w.address)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {w.riskCategory !== 'Unknown' ? (
                <>
                  <RiskBadge category={w.riskCategory} />
                  <span className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    {w.riskScore}/100
                  </span>
                  {w.analysisId && (
                    <a
                      href={`/results/${w.analysisId}`}
                      className="text-blue-600 hover:underline dark:text-sky-400"
                      title="Open Wallet Analysis"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </>
              ) : (
                <span className="text-[11px] text-slate-400">Not previously analyzed</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-3 flex items-start gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
        <span>{path.riskOverview?.disclaimer}</span>
      </p>
    </div>
  );
}
