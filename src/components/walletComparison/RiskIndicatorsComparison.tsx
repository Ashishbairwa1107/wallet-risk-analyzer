import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
} from 'lucide-react';
import {
  ComparedWalletRiskSummary,
  RiskIndicatorComparisonRow,
  RiskIndicatorState,
} from '@/types/walletComparison';
import { shortenAddress } from '@/utils/formatters';

interface RiskIndicatorsComparisonProps {
  indicators: RiskIndicatorComparisonRow[];
  wallets: ComparedWalletRiskSummary[];
}

const STATE_STYLES: Record<
  RiskIndicatorState,
  { label: string; badge: string; Icon: typeof CheckCircle2 }
> = {
  detected: {
    label: 'Detected',
    badge:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
    Icon: AlertTriangle,
  },
  not_detected: {
    label: 'Not detected',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  insufficient_data: {
    label: 'Insufficient data',
    badge:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
    Icon: HelpCircle,
  },
};

export function RiskIndicatorsComparison({
  indicators,
  wallets,
}: RiskIndicatorsComparisonProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section className="wra-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Risk Indicators Comparison
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Observed behavioral indicators across wallets. Missing or incomplete histories are reported as Insufficient data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {(['detected', 'not_detected', 'insufficient_data'] as RiskIndicatorState[]).map(
            (st) => {
              const cfg = STATE_STYLES[st];
              const Icon = cfg.Icon;
              return (
                <span
                  key={st}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${cfg.badge}`}
                >
                  <Icon className="h-3 w-3" />
                  {cfg.label}
                </span>
              );
            }
          )}
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
        <table className="w-full text-left text-xs">
          <thead className="wra-table-head">
            <tr>
              <th className="px-4 py-3">Indicator</th>
              {wallets.map((w, idx) => (
                <th key={w.address} className="px-4 py-3">
                  Wallet {idx + 1} ({w.shortAddress})
                </th>
              ))}
              <th className="px-4 py-3 text-right">Evidence</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
            {indicators.map((ind) => {
              const isOpen = expandedId === ind.id;
              return (
                <React.Fragment key={ind.id}>
                  <tr className="wra-table-row">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {ind.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {ind.description}
                      </p>
                    </td>

                    {ind.walletStatuses.map((ws) => {
                      const cfg = STATE_STYLES[ws.status];
                      const Icon = cfg.Icon;
                      return (
                        <td key={`${ind.id}-${ws.walletAddress}`} className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.badge}`}
                            >
                              <Icon className="h-3 w-3" />
                              {cfg.label}
                              {ws.severity ? ` · ${ws.severity}` : ''}
                            </span>
                            <span className="max-w-[200px] text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                              {ws.explanation}
                            </span>
                          </div>
                        </td>
                      );
                    })}

                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : ind.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-[#263654] dark:text-slate-300 dark:hover:bg-[#1A2640]"
                      >
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        Details
                      </button>
                    </td>
                  </tr>

                  {isOpen && (
                    <tr key={`${ind.id}-details`} className="bg-slate-50/90 dark:bg-[#0D1526]/90">
                      <td colSpan={wallets.length + 2} className="px-4 py-3">
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          {ind.walletStatuses.map((ws) => (
                            <div
                              key={ws.walletAddress}
                              className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#1E2D47] dark:bg-[#131E34]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                                  {ws.shortAddress}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    STATE_STYLES[ws.status].badge
                                  }`}
                                >
                                  {STATE_STYLES[ws.status].label}
                                  {ws.severity ? ` (${ws.severity})` : ''}
                                </span>
                              </div>
                              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                                {ws.explanation}
                              </p>
                              {ws.transactionRefs.length > 0 ? (
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {ws.transactionRefs.map((txHash) => (
                                    <span
                                      key={txHash}
                                      title={txHash}
                                      className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-[#0D1526] dark:text-slate-300"
                                    >
                                      {shortenAddress(txHash, 8, 6)}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p className="mt-1.5 text-[10px] text-slate-400">
                                  No specific transaction hashes flagged for this indicator.
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
