import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Eye,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CaseAttachedTransaction,
  CaseAttachedWallet,
} from '@/types/investigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { SUPPORTED_NETWORKS, validateTransactionHash } from '@/utils/validators';

interface CaseTransactionsProps {
  transactions: CaseAttachedTransaction[];
  wallets: CaseAttachedWallet[];
  defaultChain?: BlockchainNetworkId;
  onAddTransaction: (payload: {
    transactionHash: string;
    blockchain: BlockchainNetworkId;
    description?: string;
    linkedWalletIds?: string[];
  }) => Promise<void>;
  onRemoveTransaction: (transactionId: string) => Promise<void>;
}

export function CaseTransactions({
  transactions,
  wallets,
  defaultChain = 'ethereum',
  onAddTransaction,
  onRemoveTransaction,
}: CaseTransactionsProps) {
  const [txHash, setTxHash] = useState('');
  const [blockchain, setBlockchain] = useState<BlockchainNetworkId>(defaultChain);
  const [description, setDescription] = useState('');
  const [linkedWalletIds, setLinkedWalletIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailTarget, setDetailTarget] = useState<CaseAttachedTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CaseAttachedTransaction | null>(null);

  const toggleWalletLink = (walletId: string) => {
    setLinkedWalletIds((prev) =>
      prev.includes(walletId) ? prev.filter((id) => id !== walletId) : [...prev, walletId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateTransactionHash(txHash, blockchain);
    if (!check.valid) {
      setFormError(check.error || 'Invalid transaction hash.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onAddTransaction({
        transactionHash: txHash.trim(),
        blockchain,
        description: description.trim() || undefined,
        linkedWalletIds,
      });
      setTxHash('');
      setDescription('');
      setLinkedWalletIds([]);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Transaction Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="border-b border-slate-200 pb-3 dark:border-[#263449]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Attach Transaction Evidence
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Retrieves on-chain details via the configured blockchain provider when available, or attaches as a reference-only entry without inventing missing fields.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Transaction Hash
            </label>
            <input
              type="text"
              value={txHash}
              onChange={(e) => setTxHash(e.target.value)}
              placeholder="0x... (66-character hash)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Blockchain
            </label>
            <select
              value={blockchain}
              onChange={(e) => setBlockchain(e.target.value as BlockchainNetworkId)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {SUPPORTED_NETWORKS.map((net) => (
                <option key={net.id} value={net.id}>
                  {net.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end md:col-span-3">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Attaching...' : 'Attach Transaction'}
            </button>
          </div>

          <div className="md:col-span-12">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Investigation Description / Notes
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Why is this transaction relevant to the investigation?"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          {wallets.length > 0 && (
            <div className="md:col-span-12">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Link to Case Wallets (Optional)
              </span>
              <div className="flex flex-wrap gap-2">
                {wallets.map((w) => {
                  const active = linkedWalletIds.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleWalletLink(w.id)}
                      className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                          : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
                      }`}
                    >
                      {shortenAddress(w.walletAddress, 6, 4)} ({w.investigationLabel})
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {formError && <p className="mt-2 text-xs text-red-500">{formError}</p>}
      </form>

      {/* Transactions Table */}
      {transactions.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-5 w-5" />}
          title="No Transaction References Attached"
          description="Attach transaction hashes to preserve on-chain transfer references and investigator notes within this case."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3">Transaction Hash</th>
                  <th className="px-4 py-3">Chain</th>
                  <th className="px-4 py-3">From / To</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Status & Block</th>
                  <th className="px-4 py-3">Investigation Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-[#111827]/60">
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
                          {shortenAddress(tx.transactionHash, 10, 8)}
                        </span>
                        <CopyButton value={tx.transactionHash} />
                      </div>
                      {!tx.detailsAvailable && (
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          Transaction Details Unavailable – Reference Only
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        {tx.blockchain}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {tx.detailsAvailable ? (
                        <div className="space-y-0.5">
                          <p>From: {tx.fromAddress ? shortenAddress(tx.fromAddress) : 'Unavailable'}</p>
                          <p>To: {tx.toAddress ? shortenAddress(tx.toAddress) : 'Unavailable'}</p>
                        </div>
                      ) : (
                        <span className="text-slate-400">Unavailable</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-slate-900 dark:text-[#F8FAFC]">
                      {tx.detailsAvailable && tx.value !== null
                        ? `${tx.value} ${tx.assetSymbol || 'ETH'}`
                        : 'Unavailable'}
                    </td>
                    <td className="px-4 py-3.5 align-top text-[11px]">
                      <p className="font-medium capitalize text-slate-700 dark:text-slate-200">
                        {tx.status === 'unavailable' ? 'Reference Only' : tx.status}
                      </p>
                      <p className="text-slate-500 dark:text-[#94A3B8]">
                        Block: {tx.blockNumber !== null ? tx.blockNumber : 'Unavailable'}
                      </p>
                    </td>
                    <td className="max-w-xs px-4 py-3.5 align-top text-[11px] text-slate-600 dark:text-[#94A3B8]">
                      <p>{tx.description || '—'}</p>
                      {tx.linkedWalletAddresses.length > 0 && (
                        <p className="mt-1 font-mono text-[10px] text-[#0284C7] dark:text-[#38BDF8]">
                          Linked: {tx.linkedWalletAddresses.map((a) => shortenAddress(a)).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(tx)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tx)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transaction Details Modal */}
      {detailTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-start justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Transaction Reference Details
              </h3>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#111827]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!detailTarget.detailsAvailable && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                Transaction Details Unavailable – Reference Only. On-chain metadata was not retrieved from a provider; no missing fields were fabricated.
              </div>
            )}

            <dl className="mt-4 space-y-2 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-[#94A3B8]">Transaction Hash</dt>
                <dd className="break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                  {detailTarget.transactionHash}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Blockchain</dt>
                  <dd className="font-semibold uppercase text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.blockchain}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Status</dt>
                  <dd className="capitalize text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.status}
                  </dd>
                </div>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-[#94A3B8]">Sender Address</dt>
                <dd className="break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                  {detailTarget.fromAddress || 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-[#94A3B8]">Receiver Address</dt>
                <dd className="break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                  {detailTarget.toAddress || 'Unavailable'}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Value</dt>
                  <dd className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.value !== null
                      ? `${detailTarget.value} ${detailTarget.assetSymbol || 'ETH'}`
                      : 'Unavailable'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Block Number</dt>
                  <dd className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.blockNumber ?? 'Unavailable'}
                  </dd>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Transaction Timestamp</dt>
                  <dd className="text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.timestamp ? formatDateTime(detailTarget.timestamp) : 'Unavailable'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Added To Case</dt>
                  <dd className="text-slate-900 dark:text-[#F8FAFC]">
                    {detailTarget.addedAt ? formatDateTime(detailTarget.addedAt) : '—'}
                  </dd>
                </div>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-[#94A3B8]">Investigation Notes</dt>
                <dd className="text-slate-800 dark:text-slate-200">
                  {detailTarget.description || 'None recorded.'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Remove Transaction Reference"
        description={
          deleteTarget
            ? `Remove transaction reference ${shortenAddress(deleteTarget.transactionHash, 10, 8)} from this case?`
            : ''
        }
        confirmLabel="Remove Transaction"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveTransaction(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
