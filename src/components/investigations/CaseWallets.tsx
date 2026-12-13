import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookmarkPlus,
  ExternalLink,
  Plus,
  SearchCheck,
  Trash2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  CaseAttachedWallet,
  WalletInvestigationLabel,
} from '@/types/investigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useWatchlist } from '@/context/WatchlistContext';
import { formatDateShort, shortenAddress } from '@/utils/formatters';
import { SUPPORTED_NETWORKS, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

interface CaseWalletsProps {
  wallets: CaseAttachedWallet[];
  defaultChain?: BlockchainNetworkId;
  onAddWallet: (payload: {
    walletAddress: string;
    blockchain: BlockchainNetworkId;
    investigationLabel: WalletInvestigationLabel;
    description?: string;
  }) => Promise<void>;
  onRemoveWallet: (walletId: string) => Promise<void>;
}

const LABELS: WalletInvestigationLabel[] = [
  'Primary Wallet',
  'Suspicious Wallet',
  'Connected Wallet',
  'Counterparty',
  'Recipient',
  'Sender',
  'Unverified Wallet',
];

export function CaseWallets({
  wallets,
  defaultChain = 'ethereum',
  onAddWallet,
  onRemoveWallet,
}: CaseWalletsProps) {
  const { addWallet: addToWatchlist } = useWatchlist();
  const [address, setAddress] = useState('');
  const [blockchain, setBlockchain] = useState<BlockchainNetworkId>(defaultChain);
  const [label, setLabel] = useState<WalletInvestigationLabel>('Suspicious Wallet');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CaseAttachedWallet | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWalletAddress(address, blockchain);
    if (!check.valid) {
      setFormError(check.error || 'Invalid wallet address.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onAddWallet({
        walletAddress: address.trim(),
        blockchain,
        investigationLabel: label,
        description: description.trim() || undefined,
      });
      setAddress('');
      setDescription('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddWatchlist = async (w: CaseAttachedWallet) => {
    try {
      await addToWatchlist({
        walletAddress: w.walletAddress,
        blockchain: w.blockchain,
        label: w.investigationLabel,
        notes: w.description || 'Added from Investigation Case workspace',
      });
      toast.success(`Added ${shortenAddress(w.walletAddress)} to Watchlist`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to add wallet to Watchlist.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Wallet Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Attach Wallet to Investigation
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Existing risk assessments are retrieved from MongoDB. Unanalyzed wallets are marked &quot;Not Analyzed&quot; without generating synthetic scores.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Wallet Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="0x..."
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

          <div className="md:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Investigation Label
            </label>
            <select
              value={label}
              onChange={(e) => setLabel(e.target.value as WalletInvestigationLabel)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {LABELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-9">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Wallet Description / Context
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Role in case, observed behavior, or counterparty context..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="flex items-end md:col-span-3">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Adding...' : 'Add Wallet'}
            </button>
          </div>
        </div>

        {formError && <p className="mt-2 text-xs text-red-500">{formError}</p>}
      </form>

      {/* Wallets List */}
      {wallets.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title="No Wallets Attached"
          description="Attach one or more blockchain wallet addresses to track existing risk scores, intelligence profiles, and watchlist status."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3">Wallet Address</th>
                  <th className="px-4 py-3">Chain</th>
                  <th className="px-4 py-3">Investigation Label</th>
                  <th className="px-4 py-3">Existing Risk Assessment</th>
                  <th className="px-4 py-3">Transactions</th>
                  <th className="px-4 py-3">Added</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                {wallets.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-[#111827]/60">
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
                          {shortenAddress(w.walletAddress, 8, 6)}
                        </span>
                        <CopyButton value={w.walletAddress} />
                      </div>
                      {w.description && (
                        <p className="mt-1 max-w-xs text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {w.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        {w.blockchain}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200">
                        {w.investigationLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      {w.existingRiskCategory && w.existingRiskScore !== null ? (
                        <div className="space-y-1">
                          <RiskBadge category={w.existingRiskCategory} score={w.existingRiskScore} />
                          {w.linkedAnalysisId && (
                            <p className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                              Ref: {w.linkedAnalysisId.slice(0, 10)}...
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                          Not Analyzed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top font-mono text-slate-700 dark:text-slate-300">
                      {w.totalTransactions !== null ? w.totalTransactions : 'Unavailable'}
                    </td>
                    <td className="px-4 py-3.5 align-top text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {w.addedAt ? formatDateShort(w.addedAt) : '—'}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {w.linkedAnalysisId ? (
                          <Link
                            to={`/results/${w.linkedAnalysisId}`}
                            title="Open Existing Wallet Analysis"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Analysis
                          </Link>
                        ) : (
                          <Link
                            to={`/analyze?address=${encodeURIComponent(w.walletAddress)}&chain=${w.blockchain}`}
                            title="Analyze Wallet"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            <SearchCheck className="h-3 w-3" />
                            Analyze
                          </Link>
                        )}

                        <Link
                          to={`/intelligence-profile?address=${encodeURIComponent(w.walletAddress)}&chain=${w.blockchain}`}
                          title="Open Wallet Intelligence Profile"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <UserCheck className="h-3 w-3" />
                          Profile
                        </Link>

                        {!w.isWatchlisted && (
                          <button
                            type="button"
                            onClick={() => void handleAddWatchlist(w)}
                            title="Add Wallet to Existing Watchlist"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            <BookmarkPlus className="h-3 w-3" />
                            Watchlist
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(w)}
                          title="Remove Wallet From Case"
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

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Remove Wallet From Case"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.walletAddress} (${deleteTarget.blockchain.toUpperCase()}) from this investigation case? Existing wallet analyses in your history will not be deleted.`
            : ''
        }
        confirmLabel="Remove Wallet"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveWallet(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
