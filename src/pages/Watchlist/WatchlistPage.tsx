import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BellOff,
  Bookmark,
  Clock,
  Eye,
  Plus,
  SearchCheck,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { useWatchlist } from '@/context/WatchlistContext';
import { useSettings } from '@/context/SettingsContext';
import { getAnalysisHistory } from '@/services/walletService';
import { AnalysisHistoryItem, BlockchainNetworkId, WatchlistEntry } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

export function WatchlistPage() {
  const { items, addWallet, removeWallet, updateWallet } = useWatchlist();
  const { useDemoMode, settings } = useSettings();
  const navigate = useNavigate();

  const [address, setAddress] = useState('');
  const [chain, setChain] = useState<BlockchainNetworkId>(settings.defaultChain);
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [threshold, setThreshold] = useState(60);
  const [error, setError] = useState<string | undefined>();
  const [history, setHistory] = useState<AnalysisHistoryItem[]>([]);

  useEffect(() => {
    getAnalysisHistory({ useDemoMode, thresholds: settings.riskThresholds })
      .then(setHistory)
      .catch(() => {
        // Non-blocking if backend is offline; watchlist still renders saved addresses
      });
  }, [useDemoMode, settings.riskThresholds]);

  const latestByAddress = useMemo(() => {
    const map = new Map<string, AnalysisHistoryItem>();
    for (const h of history) {
      const key = `${h.walletAddress.toLowerCase()}:${h.chain}`;
      const existing = map.get(key);
      if (
        !existing ||
        new Date(h.analyzedAt).getTime() > new Date(existing.analyzedAt).getTime()
      ) {
        map.set(key, h);
      }
    }
    return map;
  }, [history]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWalletAddress(address, chain);
    if (!check.valid) {
      setError(check.error);
      return;
    }

    const res = addWallet({
      walletAddress: address.trim(),
      chain,
      label: label.trim() || undefined,
      notes: notes.trim() || undefined,
      alertThreshold: threshold,
      monitoringPreference: 'manual',
    });

    if (!res.added) {
      setError(res.reason);
      toast.error(res.reason ?? 'Already on watchlist');
      return;
    }

    setError(undefined);
    setAddress('');
    setLabel('');
    setNotes('');
    toast.success('Wallet saved to watchlist');
  };

  return (
    <DashboardLayout
      title="Wallet Watchlist"
      subtitle="Bookmark public addresses, track latest risk scores, and configure monitoring-ready thresholds"
    >
      <div className="space-y-6">
        {/* Honest Monitoring Readiness Notice */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-sky-500/30 bg-[#38BDF8]/10 p-4 text-xs sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Monitoring Readiness Preview (Manual Re-Check Mode)
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                Watchlist entries and alert thresholds are saved locally in your browser for quick
                re-analysis. Automated background polling and push alerts are not active in this
                release.
              </p>
            </div>
          </div>
          <span className="shrink-0 self-start rounded-full border border-[#38BDF8]/30 bg-white px-2.5 py-1 font-mono text-[10px] font-semibold text-[#0284C7] dark:bg-[#111827] dark:text-[#38BDF8] sm:self-center">
            MANUAL RE-EVALUATION
          </span>
        </div>

        {/* Add Wallet Form */}
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
            <Bookmark className="h-4 w-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Add Address to Watchlist
            </h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-5">
              <WalletInput
                id="watchlist-address"
                label="Public Wallet Address"
                value={address}
                onChange={(val) => {
                  setAddress(val);
                  if (error) setError(undefined);
                }}
                error={error}
              />
            </div>

            <div className="md:col-span-3">
              <BlockchainSelector
                id="watchlist-chain"
                label="Network"
                value={chain}
                onChange={setChain}
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="watchlist-label"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Reference Label
              </label>
              <input
                id="watchlist-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Relay Cluster"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="watchlist-threshold"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Target Alert Score
              </label>
              <input
                id="watchlist-threshold"
                type="number"
                min={10}
                max={99}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div className="md:col-span-9">
              <label
                htmlFor="watchlist-notes"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Investigation Notes (Optional)
              </label>
              <input
                id="watchlist-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reason for tracking or related counterparty context..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div className="flex items-end md:col-span-3">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <Plus className="h-4 w-4" />
                Save to Watchlist
              </button>
            </div>
          </div>
        </form>

        {/* Watchlist Cards */}
        {items.length === 0 ? (
          <EmptyState
            title="Your watchlist is empty"
            description="Bookmark wallets from the Dashboard, Analysis Result page, or add an address above to keep track of latest evaluations."
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {items.map((entry) => {
              const net = getNetworkMeta(entry.chain);
              const latest = latestByAddress.get(
                `${entry.walletAddress.toLowerCase()}:${entry.chain}`
              );
              const exceedsThreshold =
                latest && latest.riskScore >= entry.alertThreshold;

              return (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {entry.label}
                          </h3>
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                            {net.name}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span className="font-mono text-xs text-[#0284C7] dark:text-[#38BDF8]">
                            {shortenAddress(entry.walletAddress, 10, 8)}
                          </span>
                          <CopyButton
                            value={entry.walletAddress}
                            label="Copy watched address"
                            toastMessage="Address copied"
                          />
                        </div>
                      </div>

                      {latest ? (
                        <RiskBadge category={latest.riskCategory} score={latest.riskScore} />
                      ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                          Not Yet Analyzed
                        </span>
                      )}
                    </div>

                    {entry.notes && (
                      <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {entry.notes}
                      </p>
                    )}

                    {/* Latest Assessment & Monitoring-Ready Controls */}
                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827] sm:grid-cols-2">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Latest Assessment
                        </span>
                        <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                          {latest
                            ? `${latest.riskScore}/100 (${latest.dataSource === 'demo' ? 'Demo' : 'Live'})`
                            : 'No analysis record found'}
                        </p>
                        {latest && (
                          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500 dark:text-[#94A3B8]">
                            <Clock className="h-3 w-3" />
                            {formatDateTime(latest.analyzedAt)}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`pref-${entry.id}`}
                          className="text-[11px] text-slate-500 dark:text-[#94A3B8]"
                        >
                          Monitoring Preference (Future)
                        </label>
                        <select
                          id={`pref-${entry.id}`}
                          value={entry.monitoringPreference}
                          onChange={(e) => {
                            updateWallet(entry.id, {
                              monitoringPreference: e.target
                                .value as WatchlistEntry['monitoringPreference'],
                            });
                            toast.info(
                              'Saved monitoring preference (manual re-check active)'
                            );
                          }}
                          className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
                        >
                          <option value="manual">Manual Re-Check (Active)</option>
                          <option value="planned_daily">Daily Digest (Planned)</option>
                          <option value="planned_realtime">Real-Time Webhook (Planned)</option>
                        </select>
                      </div>
                    </div>

                    {exceedsThreshold && (
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] font-medium text-red-600 dark:text-red-400">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Latest score ({latest?.riskScore}) meets or exceeds your configured
                          threshold ({entry.alertThreshold}).
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-[#263449]">
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Threshold ≥ {entry.alertThreshold}
                    </span>

                    <div className="flex items-center gap-2">
                      {latest && (
                        <button
                          type="button"
                          onClick={() => navigate(`/results/${latest.analysisId}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Result
                        </button>
                      )}
                      <Link
                        to={`/analyze?address=${encodeURIComponent(entry.walletAddress)}&chain=${entry.chain}&autorun=1`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                      >
                        <SearchCheck className="h-3.5 w-3.5" />
                        Re-Analyze
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          removeWallet(entry.walletAddress, entry.chain);
                          toast.info(`Removed ${entry.label} from watchlist`);
                        }}
                        title="Remove from watchlist"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500 dark:border-[#263449]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
