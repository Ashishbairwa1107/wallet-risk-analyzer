import {
  AlertTriangle,
  ExternalLink,
  FileCheck2,
  Info,
  Wallet,
} from 'lucide-react';
import {
  MultiHopDataCoverage,
  MultiHopEdge,
  MultiHopNode,
  MultiHopPath,
  MultiHopTransactionRef,
} from '@/types/multiHopInvestigation';
import { CopyButton } from '@/components/common/CopyButton';
import { RiskBadge } from '@/components/common/RiskBadge';
import { shortenAddress } from '@/utils/formatters';

interface PathEvidencePanelProps {
  selectedNode: MultiHopNode | null;
  selectedEdge: MultiHopEdge | null;
  selectedPath: MultiHopPath | null;
  dataCoverage: MultiHopDataCoverage;
  limitations: string[];
  onExportEvidence?: () => void;
}

export function PathEvidencePanel({
  selectedNode,
  selectedEdge,
  selectedPath,
  dataCoverage,
  limitations,
  onExportEvidence,
}: PathEvidencePanelProps) {
  const activeTransactions: MultiHopTransactionRef[] = selectedEdge
    ? selectedEdge.transactions
    : selectedPath
      ? selectedPath.hops.flatMap((h) => h.transactions)
      : [];

  const contextLabel = selectedEdge
    ? `Edge ${shortenAddress(selectedEdge.source)} → ${shortenAddress(selectedEdge.target)}`
    : selectedPath
      ? `Path ${selectedPath.pathId}`
      : 'No path or edge selected';

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          E. Evidence & Details
        </h2>
        {onExportEvidence && activeTransactions.length > 0 && (
          <button
            type="button"
            onClick={onExportEvidence}
            className="wra-btn-secondary py-1.5 text-[11px]"
          >
            Export Evidence JSON
          </button>
        )}
      </div>

      {/* Selected Wallet Card */}
      {selectedNode && (
        <div className="wra-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-[#1A2640] dark:text-slate-200">
                <Wallet className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedNode.address}
                  </span>
                  <CopyButton value={selectedNode.address} label="Copy wallet address" />
                  {selectedNode.explorerUrl && (
                    <a
                      href={selectedNode.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline dark:text-sky-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Role: <strong className="uppercase">{selectedNode.role.replace('_', ' ')}</strong> •
                  In: {selectedNode.incomingCount} tx • Out: {selectedNode.outgoingCount} tx •
                  Paths: {selectedNode.pathCount}
                </p>
              </div>
            </div>

            {selectedNode.riskCategory !== 'Unknown' ? (
              <div className="flex items-center gap-2">
                <RiskBadge category={selectedNode.riskCategory} />
                {selectedNode.riskAssessment && (
                  <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                    {selectedNode.riskAssessment.riskScore}/100
                  </span>
                )}
              </div>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-700/60 dark:text-slate-300">
                Unknown Risk
              </span>
            )}
          </div>
        </div>
      )}

      {/* Evidence References Table */}
      <div className="wra-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-[#1E2D47]">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Transaction Evidence References ({activeTransactions.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Showing: {contextLabel} • Source provider:{' '}
                <strong className="uppercase">{dataCoverage.provider || 'unknown'}</strong>
              </p>
            </div>
          </div>
          {dataCoverage.hasIncompleteEvidence && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              <AlertTriangle className="h-3 w-3" /> Incomplete Evidence Detected
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          {activeTransactions.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a path or click a graph edge to inspect supporting transaction evidence.
            </p>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-[#1E2D47]">
              <thead className="wra-table-head">
                <tr>
                  <th className="px-3.5 py-2.5 text-left">Evidence ID</th>
                  <th className="px-3.5 py-2.5 text-left">Tx Hash</th>
                  <th className="px-3.5 py-2.5 text-left">From → To</th>
                  <th className="px-3.5 py-2.5 text-left">Amount</th>
                  <th className="px-3.5 py-2.5 text-left">Block</th>
                  <th className="px-3.5 py-2.5 text-left">Timestamp (UTC)</th>
                  <th className="px-3.5 py-2.5 text-left">Status / Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
                {activeTransactions.map((tx, idx) => (
                  <tr key={`${tx.evidenceId}-${idx}`} className="wra-table-row">
                    <td className="px-3.5 py-2 font-mono text-[11px] font-bold text-blue-700 dark:text-sky-400">
                      {tx.evidenceId}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">
                      {tx.txHash ? (
                        <div className="flex items-center gap-1">
                          <span>{shortenAddress(tx.txHash, 8, 6)}</span>
                          <CopyButton value={tx.txHash} label="Copy transaction hash" />
                          {tx.explorerUrl && (
                            <a
                              href={tx.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 hover:text-blue-800 dark:text-sky-400"
                              title="View on blockchain explorer"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <span className="text-amber-600">Missing</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">
                      {shortenAddress(tx.from)} → {shortenAddress(tx.to)}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] tabular-nums">
                      {tx.amount !== null ? `${tx.amount} ${tx.assetSymbol}` : 'Unavailable'}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px] tabular-nums">
                      {tx.blockNumber ?? 'N/A'}
                    </td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">
                      {tx.timestampUtc ?? <span className="text-amber-600">Unavailable</span>}
                    </td>
                    <td className="px-3.5 py-2 text-[10px]">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                            tx.status === 'confirmed'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                          }`}
                        >
                          {tx.status}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 uppercase text-slate-600 dark:bg-[#1A2640] dark:text-slate-300">
                          {tx.sourceProvider}
                        </span>
                        {!tx.evidenceComplete && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            Incomplete
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Limitations */}
      <div className="rounded-2xl border border-slate-200/90 bg-slate-50/90 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          <Info className="h-4 w-4 text-blue-500" />
          Investigation Limitations & Analytical Boundaries
        </div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
          {limitations.map((lim, idx) => (
            <li key={idx}>{lim}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
