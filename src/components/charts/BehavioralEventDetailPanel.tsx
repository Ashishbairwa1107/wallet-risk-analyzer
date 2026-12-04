import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Info,
  Layers,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  BehavioralSeverity,
  BehavioralTimelineEvent,
  BlockchainNetworkId,
  TransactionRecord,
} from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface BehavioralEventDetailPanelProps {
  event: BehavioralTimelineEvent;
  chain: BlockchainNetworkId;
  isDemo?: boolean;
  onClose: () => void;
}

const SEVERITY_BADGE_STYLE: Record<BehavioralSeverity, string> = {
  low: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  medium: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  high: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400',
  critical: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
};

export function BehavioralEventDetailPanel({
  event,
  chain,
  isDemo = false,
  onClose,
}: BehavioralEventDetailPanelProps) {
  const network = getNetworkMeta(chain);
  const [focusedTx, setFocusedTx] = useState<TransactionRecord>(
    () =>
      event.relatedTransactions.find((t) => t.hash === event.primaryTxHash) ??
      event.relatedTransactions[0]
  );

  useEffect(() => {
    setFocusedTx(
      event.relatedTransactions.find((t) => t.hash === event.primaryTxHash) ??
        event.relatedTransactions[0]
    );
  }, [event]);

  const activeHash = focusedTx?.hash ?? event.primaryTxHash;
  const activeSender = focusedTx?.from ?? event.senderAddress;
  const activeReceiver = focusedTx?.to ?? event.receiverAddress;
  const isSuspicious = event.classification === 'suspicious';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.2 }}
      className="rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-[#263449] dark:bg-[#111827]"
      aria-label="Selected behavioral timeline event details"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isSuspicious ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-600 dark:text-red-400">
                <ShieldAlert className="h-3 w-3" />
                Suspicious Indicator
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/30 bg-orange-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                <AlertTriangle className="h-3 w-3" />
                Behavioral Anomaly
              </span>
            )}

            <span className="rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0284C7] dark:text-[#38BDF8]">
              {event.typeLabel}
            </span>

            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${SEVERITY_BADGE_STYLE[event.severity]}`}
            >
              {event.severity} signal
            </span>
          </div>

          <h4 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {event.title}
          </h4>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close event details"
          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Core Metadata Grid */}
      <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <Clock className="h-3 w-3 text-[#38BDF8]" />
            Date &amp; Timestamp
          </span>
          <p className="mt-1 font-medium text-slate-900 dark:text-[#F8FAFC]">
            {formatDateTime(focusedTx?.timestamp ?? event.timestamp)}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
            {event.relatedTxCount > 1 ? 'Aggregate / Tx Amount' : 'Transaction Amount'}
          </span>
          <p className="mt-1 font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {formatEth(event.amountEth)} {network.symbol}
            {focusedTx && event.relatedTxCount > 1 && (
              <span className="block text-[11px] font-normal text-slate-500 dark:text-[#94A3B8]">
                Selected tx: {formatEth(focusedTx.valueEth)} {network.symbol}
              </span>
            )}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <Layers className="h-3 w-3 text-[#14B8A6]" />
            Related Transactions
          </span>
          <p className="mt-1 font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {event.relatedTxCount} transfer{event.relatedTxCount === 1 ? '' : 's'}
            {event.intervalMinutes != null && (
              <span className="block text-[11px] font-normal text-slate-500 dark:text-[#94A3B8]">
                Within {event.comparisonMetric}
              </span>
            )}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Blockchain Explorer</span>
          <div className="mt-1.5">
            {isDemo ? (
              <span
                title="Illustrative demo hash — external explorer links are disabled in Demo Mode"
                className="inline-flex cursor-not-allowed items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-400 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-500"
              >
                <ExternalLink className="h-3 w-3" />
                Demo Hash
              </span>
            ) : (
              <a
                href={`${network.explorerBaseUrl}/tx/${activeHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/20 dark:text-[#38BDF8]"
              >
                <ExternalLink className="h-3 w-3" />
                View on {network.name.split(' ')[0]}
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Hash & Sender / Receiver Addresses */}
      <div className="mt-3 grid grid-cols-1 gap-3 text-xs lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Transaction Hash
            </span>
            <CopyButton
              value={activeHash}
              label="Copy transaction hash"
              toastMessage="Transaction hash copied"
            />
          </div>
          <p className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
            {activeHash}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Sender Address
            </span>
            <CopyButton
              value={activeSender}
              label="Copy sender address"
              toastMessage="Sender address copied"
            />
          </div>
          <p className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
            {activeSender}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Receiver Address
            </span>
            <CopyButton
              value={activeReceiver}
              label="Copy receiver address"
              toastMessage="Receiver address copied"
            />
          </div>
          <p className="mt-1 break-all font-mono text-[11px] text-slate-900 dark:text-[#F8FAFC]">
            {activeReceiver}
          </p>
        </div>
      </div>

      {/* Explanation of Why Activity Was Flagged */}
      <div
        className={`mt-3 rounded-lg border p-3.5 text-xs ${
          isSuspicious
            ? 'border-red-500/30 bg-red-500/5 dark:bg-red-500/10'
            : 'border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/10'
        }`}
      >
        <div className="flex items-start gap-2.5">
          <AlertOctagon
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              isSuspicious ? 'text-[#EF4444]' : 'text-[#F59E0B]'
            }`}
          />
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Why This Activity Was Flagged
            </p>
            <p className="leading-relaxed text-slate-700 dark:text-slate-300">{event.reason}</p>
            <p className="flex items-center gap-1 pt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
              <Info className="h-3 w-3 shrink-0 text-[#38BDF8]" />
              <span>
                {isSuspicious
                  ? 'Suspicious activity indicators highlight elevated exposure signals and require contextual review; they are not proof of fraud.'
                  : 'Statistical anomalies highlight unusual behavioral shifts relative to the wallet baseline and do not label the wallet as fraudulent.'}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Related Transactions Selector when > 1 tx */}
      {event.relatedTransactions.length > 1 && (
        <div className="mt-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            Related Transactions in Event ({event.relatedTransactions.length})
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {event.relatedTransactions.map((tx) => {
              const selected = tx.hash === activeHash;
              return (
                <button
                  key={tx.hash}
                  type="button"
                  onClick={() => setFocusedTx(tx)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                    selected
                      ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {tx.direction === 'incoming' ? (
                        <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                      )}
                      <span className="truncate font-mono text-[11px] font-semibold">
                        {shortenAddress(tx.hash, 6, 4)}
                      </span>
                      {tx.flaggedCounterparty && (
                        <span className="rounded bg-red-500/15 px-1 py-0.5 text-[9px] font-semibold text-red-500">
                          Flagged
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      {formatDateTime(tx.timestamp)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {formatEth(tx.valueEth, 2)} {network.symbol}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </motion.div>
  );
}
