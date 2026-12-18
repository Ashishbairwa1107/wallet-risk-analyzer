import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { CommonCounterpartyItem } from '@/types/walletComparison';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';

interface CommonCounterpartyTableProps {
  counterparties: CommonCounterpartyItem[];
  totalCount: number;
  disclaimer: string;
}

export function CommonCounterpartyTable({
  counterparties,
  totalCount,
  disclaimer,
}: CommonCounterpartyTableProps) {
  const [expandedAddr, setExpandedAddr] = useState<string | null>(null);

  const toggleExpand = (addr: string) => {
    setExpandedAddr((prev) => (prev === addr ? null : addr));
  };

  const renderDirectionBadge = (dir: 'incoming' | 'outgoing' | 'bidirectional') => {
    if (dir === 'bidirectional') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">
          <ArrowLeftRight className="h-3 w-3" />
          In & Out
        </span>
      );
    }
    if (dir === 'incoming') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <ArrowDownLeft className="h-3 w-3" />
          Incoming
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
        <ArrowUpRight className="h-3 w-3" />
        Outgoing
      </span>
    );
  };

  return (
    <div className="wra-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Common Counterparties
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            External addresses observed interacting with 2 or more selected wallets
          </p>
        </div>

        <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-mono text-xs font-semibold text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200">
          {totalCount} Shared Address{totalCount === 1 ? '' : 'es'}
        </span>
      </div>

      {counterparties.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-[#1E2D47] dark:text-slate-400">
          No common counterparties were observed across multiple selected wallets in the current transaction window.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
          <table className="w-full text-left text-xs">
            <thead className="wra-table-head">
              <tr>
                <th className="px-4 py-3">Common Counterparty</th>
                <th className="px-4 py-3">Connected Wallets</th>
                <th className="px-4 py-3">Per-Wallet Interactions & Direction</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
              {counterparties.map((cp) => {
                const isExpanded = expandedAddr === cp.address;
                return (
                  <React.Fragment key={cp.address}>
                    <tr className="wra-table-row">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-mono font-semibold text-slate-900 dark:text-white"
                            title={cp.address}
                          >
                            {cp.shortAddress}
                          </span>
                          <CopyButton
                            value={cp.address}
                            label={`Copy ${cp.shortAddress}`}
                            toastMessage="Counterparty address copied"
                          />
                          {cp.label && (
                            <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                              {cp.label}
                            </span>
                          )}
                          {cp.flagged && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300">
                              <ShieldAlert className="h-3 w-3" />
                              Flagged
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {cp.connectedWalletsCount} wallets · {cp.totalInteractions} tx
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          {cp.connectedWallets.map((cw) => (
                            <div
                              key={cw.walletAddress}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-[#263654] dark:bg-[#0D1526]"
                            >
                              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                                {cw.shortWalletAddress}
                              </span>
                              <span className="font-mono text-slate-500">
                                ({cw.interactionCount}x)
                              </span>
                              {renderDirectionBadge(cw.directionLabel)}
                            </div>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleExpand(cp.address)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-[#263654] dark:text-slate-300 dark:hover:bg-[#1A2640]"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                          Tx Refs
                        </button>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50/90 dark:bg-[#0D1526]/90">
                        <td colSpan={4} className="px-4 py-3">
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {cp.connectedWallets.map((cw) => (
                              <div
                                key={cw.walletAddress}
                                className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-[#1E2D47] dark:bg-[#131E34]"
                              >
                                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  <span className="font-mono">{cw.walletAddress}</span>
                                  <span>
                                    In: {cw.incomingCount} ({formatEth(cw.nativeVolumeIn, 3)}{' '}
                                    {cp.nativeSymbol}) · Out: {cw.outgoingCount} (
                                    {formatEth(cw.nativeVolumeOut, 3)} {cp.nativeSymbol})
                                  </span>
                                </div>
                                <div className="mt-2 space-y-1.5">
                                  {cw.txRefs.map((ref) => (
                                    <div
                                      key={ref.hash}
                                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] dark:bg-[#0D1526]"
                                    >
                                      <span className="truncate" title={ref.hash}>
                                        {shortenAddress(ref.hash, 10, 6)}
                                      </span>
                                      <span className="shrink-0 text-slate-500">
                                        {ref.direction} · {formatEth(ref.value, 4)}{' '}
                                        {cp.nativeSymbol} · {formatDateTime(ref.timestamp)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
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
      )}

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-sky-400" />
        <span>{disclaimer}</span>
      </div>
    </div>
  );
}
