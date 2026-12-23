import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Fuel,
  Layers,
  Loader2,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  OnChainTxDetailResponse,
  TimelineAnomaly,
  TimelineMlContext,
  TimelineTransaction,
} from '@/types/transactionTimeline';
import { BlockchainNetworkId } from '@/types/wallet';
import { fetchOnChainTransactionDetail } from '@/services/transactionTimelineService';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, formatEth } from '@/utils/formatters';

interface TransactionDetailPanelProps {
  transaction: TimelineTransaction;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  anomalies: TimelineAnomaly[];
  mlContext: TimelineMlContext;
  onClose: () => void;
}

export function TransactionDetailPanel({
  transaction,
  walletAddress,
  blockchain,
  anomalies,
  mlContext,
  onClose,
}: TransactionDetailPanelProps) {
  const [onChainDetail, setOnChainDetail] = useState<OnChainTxDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    let active = true;
    setOnChainDetail(null);
    setLoadingDetail(true);

    fetchOnChainTransactionDetail(walletAddress, transaction.transactionHash, blockchain)
      .then((res) => {
        if (active) setOnChainDetail(res);
      })
      .catch(() => {
        if (active) {
          setOnChainDetail({
            success: false,
            walletAddress,
            blockchain,
            txHash: transaction.transactionHash,
            explorerUrl: transaction.explorerUrl,
            available: false,
            reason: 'Fee/gas lookup unavailable from the configured provider.',
          });
        }
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });

    return () => {
      active = false;
    };
  }, [walletAddress, transaction.transactionHash, transaction.explorerUrl, blockchain]);

  const relatedAnomalies = anomalies.filter((a) =>
    a.relatedTxHashes.includes(transaction.transactionHash)
  );
  const isIncoming = transaction.direction === 'incoming';
  const analysisId = transaction.analysisId || mlContext.analysisId;
  const explorerUrl = transaction.explorerUrl || onChainDetail?.explorerUrl || null;
  const gasTx = onChainDetail?.available ? onChainDetail.transaction : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction details panel"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl dark:border-[#1E2D47] dark:bg-[#0D1526]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#1E2D47]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isIncoming
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
                }`}
              >
                {isIncoming ? (
                  <ArrowDownLeft className="h-3 w-3" />
                ) : (
                  <ArrowUpRight className="h-3 w-3" />
                )}
                {transaction.direction}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-slate-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300">
                {transaction.status}
              </span>
            </div>
            <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
              Transaction Details
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction details"
            className="rounded-xl border border-slate-200 p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#263654] dark:text-slate-400 dark:hover:bg-[#131E34] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Amount & Asset */}
          <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 to-white p-4 dark:border-amber-500/25 dark:from-amber-950/25 dark:to-[#131E34]">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Transfer Amount ({transaction.assetType === 'erc20' ? 'ERC-20 Token' : 'Native Asset'})
            </span>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {isIncoming ? '+' : '-'}
              {formatEth(transaction.amount, 8)}{' '}
              <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                {transaction.assetSymbol}
              </span>
            </p>
            {transaction.tokenName && (
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Token: {transaction.tokenName}
              </p>
            )}
          </div>

          {/* Transaction Hash */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Full Transaction Hash
              </span>
              <CopyButton
                value={transaction.transactionHash}
                label="Copy full transaction hash"
                toastMessage="Transaction hash copied"
              />
            </div>
            <p className="mt-1.5 break-all font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100">
              {transaction.transactionHash}
            </p>
          </div>

          {/* Addresses */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]/60">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  From Address
                </span>
                {transaction.fromAddress && (
                  <CopyButton
                    value={transaction.fromAddress}
                    label="Copy sender address"
                    toastMessage="Sender address copied"
                  />
                )}
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-slate-100">
                {transaction.fromAddress || 'Unavailable'}
              </p>
            </div>

            <div className="border-t border-slate-200 pt-3 dark:border-[#1E2D47]">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  To Address
                </span>
                {transaction.toAddress && (
                  <CopyButton
                    value={transaction.toAddress}
                    label="Copy receiver address"
                    toastMessage="Receiver address copied"
                  />
                )}
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-slate-100">
                {transaction.toAddress || 'Unavailable'}
              </p>
            </div>
          </div>

          {/* Timestamp & Block */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]/60">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Clock className="h-3 w-3" /> Timestamp
              </span>
              <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                {transaction.timestamp ? formatDateTime(transaction.timestamp) : 'Unavailable'}
              </p>
              {transaction.timestamp && (
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {transaction.timestamp}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]/60">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Layers className="h-3 w-3" /> Block Number
              </span>
              <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                {transaction.blockNumber !== null
                  ? `#${transaction.blockNumber.toLocaleString()}`
                  : 'Unavailable'}
              </p>
            </div>
          </div>

          {/* Fee / Gas Information (Lazily fetched, never invented) */}
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]/60">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <Fuel className="h-3.5 w-3.5 text-amber-500" />
                Fee &amp; Gas Details
              </span>
              {loadingDetail && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />}
            </div>

            {loadingDetail ? (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                Requesting on-chain receipt metadata from provider...
              </p>
            ) : gasTx ? (
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 tabular-nums">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Transaction Fee
                  </span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">
                    {gasTx.transactionFeeEth !== null
                      ? `${gasTx.transactionFeeEth} ETH`
                      : 'Unavailable'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Gas Price
                  </span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">
                    {gasTx.gasPriceGwei !== null ? `${gasTx.gasPriceGwei} Gwei` : 'Unavailable'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">Gas Used</span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">
                    {gasTx.gasUsed !== null ? gasTx.gasUsed.toLocaleString() : 'Unavailable'}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Gas Limit
                  </span>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">
                    {gasTx.gasLimit !== null ? gasTx.gasLimit.toLocaleString() : 'Unavailable'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {onChainDetail?.reason || 'Fee and gas metadata unavailable for this transaction.'}
              </p>
            )}
          </div>

          {/* Related Anomaly Indicators */}
          <div className="rounded-xl border border-slate-200 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]/60">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Related Anomaly Indicators ({relatedAnomalies.length})
            </h3>
            {relatedAnomalies.length === 0 ? (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                No rule-based anomaly rules flagged this transaction in the selected timeframe.
              </p>
            ) : (
              <div className="mt-2.5 space-y-2">
                {relatedAnomalies.map((anom) => (
                  <div
                    key={anom.id}
                    className={`rounded-lg border p-2.5 ${
                      anom.classification === 'suspicious'
                        ? 'border-red-200 bg-red-50/70 dark:border-red-500/25 dark:bg-red-950/20'
                        : 'border-amber-200 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {anom.classification === 'suspicious' ? (
                        <ShieldAlert className="h-3.5 w-3.5 text-red-500" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                      )}
                      <span>{anom.categoryLabel}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {anom.reason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Associated Wallet Analysis */}
          {mlContext.available && (
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3.5 dark:border-blue-500/25 dark:bg-blue-950/20">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-blue-800 dark:text-sky-300">
                Associated Wallet Analysis
              </h3>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  Risk Score:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {mlContext.riskScore ?? 'N/A'}/100 ({mlContext.riskCategory || 'N/A'})
                  </strong>
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                  {mlContext.mlStatus === 'trained_model' ? 'ML Model' : 'Rule Baseline'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col gap-2 border-t border-slate-200 px-5 py-4 dark:border-[#1E2D47] sm:flex-row">
          {analysisId && (
            <Link
              to={`/results/${analysisId}`}
              className="wra-btn-primary flex-1 justify-center"
            >
              Open Wallet Analysis
            </Link>
          )}
          {explorerUrl && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="wra-btn-secondary flex-1 justify-center"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View on Explorer
            </a>
          )}
        </div>
      </aside>
    </div>
  );
}
