import { GitCompare, Info } from 'lucide-react';
import { PathComparisonResult } from '@/types/multiHopInvestigation';
import { shortenAddress } from '@/utils/formatters';

interface PathComparisonTableProps {
  comparison: PathComparisonResult | null;
}

function fmtUtc(ts: string | null): string {
  if (!ts) return 'Unavailable';
  return `${ts.replace('T', ' ').slice(0, 19)} UTC`;
}

export function PathComparisonTable({ comparison }: PathComparisonTableProps) {
  if (!comparison || comparison.paths.length < 2) {
    return (
      <div className="wra-card p-6 text-center">
        <GitCompare className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
        <h3 className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">
          Path Comparison
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Select two or more discovered paths from the list above and click{' '}
          <strong>Compare Selected</strong> to inspect side-by-side metrics.
        </p>
      </div>
    );
  }

  return (
    <div className="wra-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
            <GitCompare className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Path Comparison ({comparison.comparedCount} Paths)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Asset denominations are kept strictly separate. Missing values are labeled Unavailable, never zero.
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-[#1E2D47]">
          <thead className="wra-table-head">
            <tr>
              <th className="px-4 py-2.5 text-left">Metric</th>
              {comparison.paths.map((p) => (
                <th key={p.pathId} className="px-4 py-2.5 text-left font-mono">
                  {p.pathId}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Hop Count
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono font-bold tabular-nums">
                  {p.hopCount}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Path Length (Nodes) / Unique Wallets
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono tabular-nums">
                  {p.pathLength} / {p.uniqueWalletCount}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Intermediate Wallets
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono tabular-nums">
                  {p.intermediateWalletCount}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Transaction References
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono tabular-nums">
                  {p.transactionReferenceCount}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Shared Intermediary Wallets
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5">
                  <span className="font-mono font-bold text-purple-700 dark:text-purple-300">
                    {p.sharedWalletCount}
                  </span>
                  {p.sharedWallets.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.sharedWallets.map((w) => (
                        <span
                          key={w}
                          className="rounded bg-purple-100 px-1.5 py-0.5 font-mono text-[10px] text-purple-800 dark:bg-purple-500/20 dark:text-purple-300"
                        >
                          {shortenAddress(w)}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                First Transaction (UTC)
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono text-[11px]">
                  {fmtUtc(p.firstTransactionTimestamp)}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Last Transaction (UTC)
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono text-[11px]">
                  {fmtUtc(p.lastTransactionTimestamp)}
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Observed Span / Chronological
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5">
                  <span className="font-mono text-[11px]">
                    {p.totalDurationFormatted ?? 'Unavailable'}
                  </span>{' '}
                  <span
                    className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      p.isChronologicallyOrdered
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {p.isChronologicallyOrdered ? 'Ordered' : 'Unordered'}
                  </span>
                </td>
              ))}
            </tr>
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Time Between Consecutive Hops
              </td>
              {comparison.paths.map((p) => (
                <td key={p.pathId} className="px-4 py-2.5 font-mono text-[10px]">
                  {p.interHopGaps.length === 0 ? (
                    <span className="text-slate-400">N/A (1 hop)</span>
                  ) : (
                    <div className="space-y-0.5">
                      {p.interHopGaps.map((g, idx) => (
                        <div key={idx}>
                          H{g.fromHop}→H{g.toHop}:{' '}
                          <span
                            className={
                              g.status === 'non_chronological'
                                ? 'text-amber-600 dark:text-amber-400'
                                : g.status === 'missing_timestamp'
                                  ? 'text-slate-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {g.gapFormatted ?? 'Unavailable'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </td>
              ))}
            </tr>

            {/* Asset-separated recorded values */}
            {comparison.assetDenominations.map((asset) => (
              <tr key={`${asset.assetType}:${asset.assetSymbol}`} className="wra-table-row">
                <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                  Recorded Sum ({asset.assetSymbol})
                  <span className="ml-1 text-[10px] font-normal text-slate-400">
                    ({asset.assetType})
                  </span>
                </td>
                {comparison.paths.map((p) => {
                  const found = p.amountsByAsset.find(
                    (a) => a.assetSymbol === asset.assetSymbol && a.assetType === asset.assetType
                  );
                  return (
                    <td key={p.pathId} className="px-4 py-2.5 font-mono tabular-nums">
                      {found ? (
                        <>
                          {found.totalRecordedAmount} {found.assetSymbol}{' '}
                          <span className="text-[10px] text-slate-400">
                            ({found.txCount} tx)
                          </span>
                        </>
                      ) : (
                        <span className="text-slate-400">Not present</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Individual risk context (no averaging) */}
            <tr className="wra-table-row">
              <td className="px-4 py-2.5 font-semibold text-slate-700 dark:text-slate-200">
                Wallet Risk Context
                <span className="block text-[10px] font-normal text-slate-400">
                  Individual counts (never averaged)
                </span>
              </td>
              {comparison.paths.map((p) => {
                const d = p.riskCategoryDistribution;
                return (
                  <td key={p.pathId} className="px-4 py-2.5 text-[11px]">
                    <div className="flex flex-wrap gap-1">
                      {d.Critical > 0 && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                          Crit: {d.Critical}
                        </span>
                      )}
                      {d.High > 0 && (
                        <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                          High: {d.High}
                        </span>
                      )}
                      {d.Medium > 0 && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          Med: {d.Medium}
                        </span>
                      )}
                      {d.Low > 0 && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          Low: {d.Low}
                        </span>
                      )}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300">
                        Unk: {d.Unknown}
                      </span>
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Pairwise Overlap */}
      {comparison.pairwiseOverlap.length > 0 && (
        <div className="border-t border-slate-200/80 bg-slate-50/70 px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Pairwise Shared Intermediaries
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {comparison.pairwiseOverlap.map((pair) => (
              <div
                key={`${pair.pathA}-${pair.pathB}`}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] dark:border-[#263654] dark:bg-[#131E34]"
              >
                <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                  {pair.pathA} ∩ {pair.pathB}:
                </span>{' '}
                <span className="font-semibold text-purple-700 dark:text-purple-300">
                  {pair.sharedCount} wallet(s)
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500" />
            <span>{comparison.methodologyNote}</span>
          </p>
        </div>
      )}
    </div>
  );
}
