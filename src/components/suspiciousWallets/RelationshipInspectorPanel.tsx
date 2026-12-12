import { useNavigate } from 'react-router-dom';
import {
  BookmarkPlus,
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
  RelationshipEdge,
  RelationshipNode,
} from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface RelationshipInspectorPanelProps {
  node: RelationshipNode | null;
  selectedEdge: RelationshipEdge | null;
  rootWalletAddress: string;
  blockchain: BlockchainNetworkId;
  onSelectWalletByAddress: (address: string) => void;
  onAddToWatchlist: (address: string, isContract: boolean) => void;
}

export function RelationshipInspectorPanel({
  node,
  selectedEdge,
  rootWalletAddress,
  blockchain,
  onSelectWalletByAddress,
  onAddToWatchlist,
}: RelationshipInspectorPanelProps) {
  const navigate = useNavigate();
  const network = getNetworkMeta(blockchain);

  return (
    <div className="space-y-4">
      {/* Selected Edge Inspector */}
      {selectedEdge && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 dark:bg-amber-500/10">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Selected Relationship Edge
            </h3>
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">
              {selectedEdge.direction.replace('_', ' ')}
              {selectedEdge.isReciprocal ? ' · Reciprocal' : ''}
            </span>
          </div>

          <div className="mt-3 space-y-2 text-xs">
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
              <span className="text-slate-500 dark:text-[#94A3B8]">Confirmed Interactions</span>
              <span className="font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">
                {selectedEdge.txCount}
                {selectedEdge.failedTxCount > 0 && (
                  <span className="ml-1 text-[11px] font-normal text-slate-500">
                    ({selectedEdge.failedTxCount} failed excluded)
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">First Observed</span>
              <span className="text-slate-800 dark:text-slate-200">
                {selectedEdge.firstInteractionAt
                  ? formatDateTime(selectedEdge.firstInteractionAt)
                  : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-[#94A3B8]">Last Observed</span>
              <span className="text-slate-800 dark:text-slate-200">
                {selectedEdge.lastInteractionAt
                  ? formatDateTime(selectedEdge.lastInteractionAt)
                  : 'Unavailable'}
              </span>
            </div>

            {selectedEdge.volumeByAsset.length > 0 && (
              <div className="pt-1">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  Volume (Separated by Asset Unit)
                </span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {selectedEdge.volumeByAsset.map((v) => (
                    <span
                      key={`${v.assetType}-${v.symbol}`}
                      className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                    >
                      {formatEth(v.totalVolume, 4)} {v.symbol} ({v.txCount} tx)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedEdge.sampleTxHashes.length > 0 && (
              <div className="pt-1">
                <span className="text-slate-500 dark:text-[#94A3B8]">Sample Tx Hashes</span>
                <div className="mt-1 space-y-1">
                  {selectedEdge.sampleTxHashes.slice(0, 3).map((hash) => (
                    <div
                      key={hash}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1 dark:border-[#263449] dark:bg-[#111827]"
                    >
                      <span className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                        {hash}
                      </span>
                      <a
                        href={`${network.explorerBaseUrl}/tx/${hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-slate-400 hover:text-[#38BDF8]"
                        title="View on Explorer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selected Wallet Node Inspector */}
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
              {node.role === 'root' ? 'Root' : `Hop ${node.hopDistance ?? 1}`}
            </span>
          )}
        </div>

        {!node ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-[#94A3B8]">
            Click any wallet node or relationship edge in the graph to inspect risk indicators, activity counts, and cross-module actions.
          </p>
        ) : (
          <div className="mt-4 space-y-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Wallet Address</span>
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
            </div>

            {/* Existing Risk Assessment (never treated as Low when Not Analyzed) */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Existing Wallet Risk Assessment
                </span>
                <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
              </div>

              {node.analysisStatus === 'Analyzed' &&
              node.existingRiskCategory !== 'Not Analyzed' ? (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <RiskBadge
                      category={node.existingRiskCategory}
                      score={node.existingRiskScore ?? undefined}
                    />
                    {node.existingAnalysisId && (
                      <button
                        type="button"
                        onClick={() => navigate(`/results/${node.existingAnalysisId}`)}
                        className="text-[11px] font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        Open Risk Result
                      </button>
                    )}
                  </div>
                  {node.lastAnalyzedAt && (
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Last analyzed: {formatDateTime(node.lastAnalyzedAt)}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-2 space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-200/70 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                    Not Analyzed
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    This address has not been scored by Wallet Risk Analysis. Unanalyzed addresses are not treated as Low Risk.
                  </p>
                </div>
              )}
            </div>

            {/* Graph Metrics */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Txs</span>
                <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {node.totalTransactions}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                  In: {node.incomingTransactions} / Out: {node.outgoingTransactions}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Connections / Shared
                </span>
                <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {node.connectedWalletCount}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {node.sharedCounterpartyCount} shared
                  </span>
                </p>
              </div>
            </div>

            {node.relationshipIndicators.length > 0 && (
              <div>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Relationship Indicators
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {node.relationshipIndicators.map((ind) => (
                    <span
                      key={ind}
                      className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                    >
                      {ind}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Integration Actions */}
            <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 dark:border-[#263449]">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    node.existingAnalysisId
                      ? `/results/${node.existingAnalysisId}`
                      : `/analyze?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <SearchCheck className="h-3.5 w-3.5" />
                {node.existingAnalysisId ? 'View Wallet Risk Analysis' : 'Analyze Wallet Risk'}
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/intelligence-profile?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-3 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/20 dark:text-[#38BDF8]"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Open Intelligence Profile
              </button>

              <button
                type="button"
                onClick={() => {
                  const params = new URLSearchParams({
                    source: rootWalletAddress,
                    chain: blockchain,
                    autorun: '1',
                  });
                  if (node.address !== rootWalletAddress) {
                    params.set('destination', node.address);
                  }
                  navigate(`/fund-flow?${params.toString()}`);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <GitBranch className="h-3.5 w-3.5 text-[#38BDF8]" />
                {node.address === rootWalletAddress
                  ? 'Trace Fund Flow'
                  : 'Trace Flow Root → Wallet'}
              </button>

              {node.existingAnalysisId && (
                <button
                  type="button"
                  onClick={() => navigate(`/xai/${node.existingAnalysisId}`)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                >
                  <Brain className="h-3.5 w-3.5" />
                  View Wallet XAI Explanation
                </button>
              )}

              <button
                type="button"
                onClick={() => onAddToWatchlist(node.address, node.isContract)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-amber-500" />
                Add to Watchlist
              </button>

              {node.isContract && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      node.existingContractAnalysisId
                        ? `/contracts/${node.existingContractAnalysisId}`
                        : `/contracts?address=${encodeURIComponent(node.address)}&chain=${blockchain}&autorun=1`
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-xs font-semibold text-[#0F766E] transition hover:bg-[#14B8A6]/20 dark:text-[#14B8A6]"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  {node.existingContractAnalysisId
                    ? 'Open Contract Risk Report'
                    : 'Analyze Smart Contract'}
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
