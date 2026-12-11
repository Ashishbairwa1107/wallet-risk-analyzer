import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Brain,
  ExternalLink,
  FileCode2,
  GitBranch,
  SearchCheck,
  ShieldAlert,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  BlockchainNetworkId,
  FundFlowEdge,
  FundFlowNode,
  FundFlowPath,
} from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface FundFlowWalletDetailsPanelProps {
  node: FundFlowNode | null;
  selectedEdge: FundFlowEdge | null;
  blockchain: BlockchainNetworkId;
  paths: FundFlowPath[];
  onSelectWalletByAddress: (address: string) => void;
  onHighlightPath: (pathId: string) => void;
  onPivotSourceWallet: (address: string) => void;
}

export function FundFlowWalletDetailsPanel({
  node,
  selectedEdge,
  blockchain,
  paths,
  onSelectWalletByAddress,
  onHighlightPath,
  onPivotSourceWallet,
}: FundFlowWalletDetailsPanelProps) {
  const navigate = useNavigate();
  const network = getNetworkMeta(blockchain);

  const relatedPaths = node
    ? paths.filter((p) => node.relatedPathIds.includes(p.pathId))
    : [];

  return (
    <div className="space-y-4">
      {/* Selected Edge Inspector (when an edge is clicked) */}
      {selectedEdge && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 dark:bg-amber-500/10">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Selected Transaction Edge (Hop {selectedEdge.hopNumber})
            </h3>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
              {selectedEdge.direction}
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">Amount</span>
              <span className="font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">
                {formatEth(selectedEdge.amount, 6)} {selectedEdge.assetSymbol}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">From</span>
              <button
                type="button"
                onClick={() => onSelectWalletByAddress(selectedEdge.source)}
                className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
              >
                {shortenAddress(selectedEdge.source)}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">To</span>
              <button
                type="button"
                onClick={() => onSelectWalletByAddress(selectedEdge.target)}
                className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
              >
                {shortenAddress(selectedEdge.target)}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">Timestamp</span>
              <span className="text-slate-800 dark:text-slate-200">
                {selectedEdge.timestamp ? formatDateTime(selectedEdge.timestamp) : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">Block</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {selectedEdge.blockNumber || '—'}
              </span>
            </div>
            <div className="pt-1">
              <span className="text-slate-500 dark:text-[#94A3B8]">Tx Hash</span>
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="truncate font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
                  {selectedEdge.txHash}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <CopyButton value={selectedEdge.txHash} label="Copy tx hash" toastMessage="Tx hash copied" />
                  <a
                    href={`${network.explorerBaseUrl}/tx/${selectedEdge.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded p-1 text-slate-400 hover:text-[#38BDF8]"
                    title="View on Explorer"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Selected Wallet Node Details Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#38BDF8]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Selected Wallet Details
            </h3>
          </div>
          {node && (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
              {node.role}
              {node.hopDistance !== null ? ` · Hop ${node.hopDistance}` : ''}
            </span>
          )}
        </div>

        {!node ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-[#94A3B8]">
            Click any wallet node in the graph to inspect its address, flow metrics, connected counterparties, and risk status.
          </p>
        ) : (
          <div className="mt-4 space-y-4 text-xs">
            {/* Address & Network */}
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Full Wallet Address</span>
              <div className="mt-1 flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="break-all font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
                  {node.address}
                </span>
                <CopyButton
                  value={node.address}
                  label="Copy wallet address"
                  toastMessage="Wallet address copied"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Network: <span className="font-medium text-slate-700 dark:text-slate-300">{network.name}</span>
              </p>
            </div>

            {/* Existing Risk Assessment */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Existing Risk Assessment
                </span>
                <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
              </div>
              {node.riskAssessment ? (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <RiskBadge
                      category={node.riskAssessment.riskCategory}
                      score={node.riskAssessment.riskScore}
                    />
                    <button
                      type="button"
                      onClick={() => navigate(`/results/${node.riskAssessment?.analysisId}`)}
                      className="text-[11px] font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                    >
                      View Analysis
                    </button>
                  </div>
                  {node.riskAssessment.analyzedAt && (
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Assessed: {formatDateTime(node.riskAssessment.analyzedAt)}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  No existing risk assessment found in your saved analyses for this address.
                </p>
              )}
            </div>

            {/* Counts & Per-Asset Volumes */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Incoming Txs</span>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {node.incomingCount}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Outgoing Txs</span>
                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {node.outgoingCount}
                </p>
              </div>
            </div>

            {/* Incoming & Outgoing Volume Separated by Asset */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Incoming Volume
                </span>
                {node.incomingVolumeByAsset.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">0</p>
                ) : (
                  <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {node.incomingVolumeByAsset.map((v) => (
                      <li key={`in-${v.assetType}-${v.symbol}`}>
                        {formatEth(v.amount ?? 0, 4)} {v.symbol}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] font-medium text-[#0284C7] dark:text-[#38BDF8]">
                  Outgoing Volume
                </span>
                {node.outgoingVolumeByAsset.length === 0 ? (
                  <p className="mt-1 text-[11px] text-slate-500">0</p>
                ) : (
                  <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {node.outgoingVolumeByAsset.map((v) => (
                      <li key={`out-${v.assetType}-${v.symbol}`}>
                        {formatEth(v.amount ?? 0, 4)} {v.symbol}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* First & Last Observed */}
            <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">First Observed:</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {node.firstObservedAt ? formatDateTime(node.firstObservedAt) : 'Unavailable'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">Last Observed:</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {node.lastObservedAt ? formatDateTime(node.lastObservedAt) : 'Unavailable'}
                </span>
              </div>
            </div>

            {/* Connected Wallets */}
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Connected Wallets ({node.connectedWallets.length})
              </span>
              {node.connectedWallets.length === 0 ? (
                <p className="mt-1 text-[11px] text-slate-500">No connected wallets in traced subgraph.</p>
              ) : (
                <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto pr-1">
                  {node.connectedWallets.map((cw) => (
                    <button
                      key={cw.address}
                      type="button"
                      onClick={() => onSelectWalletByAddress(cw.address)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left transition hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827]"
                    >
                      <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                        {cw.shortAddress}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                        {cw.direction} · {cw.txCount} tx
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Related Fund Flow Paths */}
            {relatedPaths.length > 0 && (
              <div>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Related Fund-Flow Paths ({relatedPaths.length})
                </span>
                <div className="mt-1.5 space-y-1">
                  {relatedPaths.slice(0, 5).map((p) => (
                    <button
                      key={p.pathId}
                      type="button"
                      onClick={() => onHighlightPath(p.pathId)}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] hover:border-amber-500/50 dark:border-[#263449] dark:bg-[#111827]"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                        <GitBranch className="h-3 w-3 text-[#38BDF8]" />
                        {p.pathId} ({p.totalHops} hop{p.totalHops > 1 ? 's' : ''})
                      </span>
                      <span className="text-[#0284C7] dark:text-[#38BDF8]">Highlight</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Integration Action Buttons */}
            <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-[#263449]">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/intelligence-profile?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Open Wallet Profile
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/analyze?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/20 dark:text-[#38BDF8]"
              >
                <SearchCheck className="h-3.5 w-3.5" />
                Run Wallet Risk Analysis
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    node.riskAssessment?.analysisId
                      ? `/xai/${node.riskAssessment.analysisId}`
                      : `/xai?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
              >
                <Brain className="h-3.5 w-3.5" />
                {node.riskAssessment?.analysisId ? 'Inspect XAI Explanation' : 'Explain Risk in XAI'}
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/contracts?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-xs font-semibold text-[#0F766E] transition hover:bg-[#14B8A6]/20 dark:text-[#14B8A6]"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Inspect Smart Contract
              </button>

              {node.role !== 'source' && (
                <button
                  type="button"
                  onClick={() => onPivotSourceWallet(node.address)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  Trace From This Wallet
                </button>
              )}

              <a
                href={`${network.explorerBaseUrl}/address/${node.address}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                View on {network.name}
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
