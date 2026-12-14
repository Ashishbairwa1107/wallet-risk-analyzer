import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookmarkPlus, X } from 'lucide-react';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { useWatchlist } from '@/context/WatchlistContext';
import { useSettings } from '@/context/SettingsContext';
import { BlockchainNetworkId, WatchlistEntry } from '@/types/wallet';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

interface AddToWatchlistModalProps {
  open: boolean;
  onClose: () => void;
  initialAddress?: string;
  initialChain?: BlockchainNetworkId;
  suggestedLabel?: string;
  addressType?: 'wallet' | 'contract';
  contractName?: string;
  onSaved?: (entry: WatchlistEntry) => void;
}

export function AddToWatchlistModal({
  open,
  onClose,
  initialAddress = '',
  initialChain,
  suggestedLabel = '',
  addressType = 'wallet',
  contractName = '',
  onSaved,
}: AddToWatchlistModalProps) {
  const { settings } = useSettings();
  const { addWallet, isWatched } = useWatchlist();

  const [address, setAddress] = useState(initialAddress);
  const [chain, setChain] = useState<BlockchainNetworkId>(
    initialChain ?? settings.defaultChain
  );
  const [entryType, setEntryType] = useState<'wallet' | 'contract'>(addressType);
  const [label, setLabel] = useState(suggestedLabel);
  const [notes, setNotes] = useState('');
  const [addressError, setAddressError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setAddress(initialAddress);
      setChain(initialChain ?? settings.defaultChain);
      setEntryType(addressType);
      setLabel(suggestedLabel);
      setNotes('');
      setAddressError(undefined);
      setSubmitError(null);
      setSaving(false);
    }
  }, [open, initialAddress, initialChain, addressType, suggestedLabel, settings.defaultChain]);

  if (!open) return null;

  const trimmedAddress = address.trim();
  const duplicateDetected = Boolean(trimmedAddress && isWatched(trimmedAddress, chain));
  const networkMeta = getNetworkMeta(chain);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const check = validateWalletAddress(address, chain);
    if (!check.valid) {
      setAddressError(check.error);
      return;
    }

    if (duplicateDetected) {
      const msg = `This wallet is already saved in your watchlist for ${networkMeta.name}.`;
      setSubmitError(msg);
      toast.error(msg);
      return;
    }

    setSaving(true);
    try {
      const created = await addWallet({
        walletAddress: trimmedAddress,
        blockchain: chain,
        addressType: entryType,
        contractName: entryType === 'contract' ? contractName || label.trim() : undefined,
        label: label.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success('Wallet saved to watchlist');
      onSaved?.(created);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save wallet to watchlist.';
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-watchlist-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#263654] dark:bg-[#131E34]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-500/12 p-2 text-emerald-600 dark:border-emerald-500/30 dark:text-emerald-400">
              <BookmarkPlus className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="add-watchlist-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]"
              >
                Add Wallet to Watchlist
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Save a wallet address for future manual review and re-analysis.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#111827] dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <WalletInput
            id="modal-watchlist-address"
            label="Wallet Address"
            value={address}
            onChange={(val) => {
              setAddress(val);
              if (addressError) setAddressError(undefined);
              if (submitError) setSubmitError(null);
            }}
            error={addressError}
            disabled={saving}
            placeholder="0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a"
          />

          <BlockchainSelector
            id="modal-watchlist-chain"
            label="Blockchain Network"
            value={chain}
            onChange={(val) => {
              setChain(val);
              if (submitError) setSubmitError(null);
            }}
            disabled={saving}
          />

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Address Type
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(['wallet', 'contract'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={saving}
                  onClick={() => setEntryType(t)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium capitalize transition ${
                    entryType === t
                      ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
                  }`}
                >
                  {t === 'contract' ? 'Smart Contract' : 'Wallet Address'}
                </button>
              ))}
            </div>
          </div>

          {duplicateDetected && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <span>
                Duplicate wallet detected: this address is already in your watchlist for{' '}
                <strong>{networkMeta.name}</strong>.
              </span>
            </div>
          )}

          <div>
            <label
              htmlFor="modal-watchlist-label"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Custom Label <span className="text-slate-400">(optional)</span>
            </label>
            <input
              id="modal-watchlist-label"
              type="text"
              maxLength={80}
              value={label}
              disabled={saving}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Treasury Hot Wallet, Relay Cluster"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/20 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div>
            <label
              htmlFor="modal-watchlist-notes"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes <span className="text-slate-400">(optional)</span>
            </label>
            <textarea
              id="modal-watchlist-notes"
              rows={3}
              maxLength={1000}
              value={notes}
              disabled={saving}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Investigation context, counterparty references, or reason for tracking..."
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/20 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          {submitError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-[#263449]">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1e293b]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || duplicateDetected}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Wallet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
