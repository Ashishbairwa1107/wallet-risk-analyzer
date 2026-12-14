import React, { useEffect, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { useWatchlist } from '@/context/WatchlistContext';
import { WatchlistEntry } from '@/types/wallet';
import { shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

interface EditWatchlistModalProps {
  entry: WatchlistEntry | null;
  onClose: () => void;
  onSaved?: (updated: WatchlistEntry) => void;
}

export function EditWatchlistModal({ entry, onClose, onSaved }: EditWatchlistModalProps) {
  const { updateWallet } = useWatchlist();
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (entry) {
      setLabel(entry.label || '');
      setNotes(entry.notes || '');
      setError(null);
      setSaving(false);
    }
  }, [entry]);

  if (!entry) return null;

  const net = getNetworkMeta(entry.blockchain);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await updateWallet(entry.id, {
        label: label.trim(),
        notes: notes.trim(),
      });
      toast.success('Watchlist details updated');
      onSaved?.(updated);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update watchlist entry.';
      setError(msg);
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
      aria-labelledby="edit-watchlist-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#263654] dark:bg-[#131E34]">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-500/12 p-2 text-emerald-600 dark:border-emerald-500/30 dark:text-emerald-400">
              <Pencil className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="edit-watchlist-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]"
              >
                Edit Watchlist Wallet
              </h2>
              <p className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {shortenAddress(entry.walletAddress, 10, 8)} · {net.name}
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
          <div>
            <label
              htmlFor="edit-watchlist-label"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Custom Label
            </label>
            <input
              id="edit-watchlist-label"
              type="text"
              maxLength={80}
              value={label}
              disabled={saving}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Exchange Deposit Wallet"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/20 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div>
            <label
              htmlFor="edit-watchlist-notes"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes
            </label>
            <textarea
              id="edit-watchlist-notes"
              rows={4}
              maxLength={1000}
              value={notes}
              disabled={saving}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add investigation notes or context..."
              className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/20 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              {error}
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
              disabled={saving}
              className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
