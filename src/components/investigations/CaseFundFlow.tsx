import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ExternalLink,
  GitBranch,
  Info,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { CaseFundFlowReference } from '@/types/investigation';
import { FundFlowHistoryItem } from '@/types/wallet';
import { getFundFlowHistory } from '@/services/fundFlowService';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface CaseFundFlowProps {
  references: CaseFundFlowReference[];
  onAttachFundFlow: (payload: { traceId: string; notes?: string }) => Promise<void>;
  onRemoveFundFlow: (refId: string) => Promise<void>;
}

export function CaseFundFlow({
  references,
  onAttachFundFlow,
  onRemoveFundFlow,
}: CaseFundFlowProps) {
  const [availableTraces, setAvailableTraces] = useState<FundFlowHistoryItem[]>([]);
  const [loadingTraces, setLoadingTraces] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedTraceId, setSelectedTraceId] = useState('');
  const [notes, setNotes] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CaseFundFlowReference | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingTraces(true);
      try {
        const list = await getFundFlowHistory({ limit: 50 });
        if (active) setAvailableTraces(list);
      } catch {
        if (active) setAvailableTraces([]);
      } finally {
        if (active) setLoadingTraces(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const linkedSet = new Set(references.map((r) => r.traceId));
  const filteredTraces = availableTraces.filter((t) => {
    if (linkedSet.has(t.traceId)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.sourceWallet.toLowerCase().includes(q) ||
      (t.destinationWallet || '').toLowerCase().includes(q) ||
      t.traceId.toLowerCase().includes(q)
    );
  });

  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTraceId) return;
    setAttaching(true);
    try {
      await onAttachFundFlow({
        traceId: selectedTraceId,
        notes: notes.trim() || undefined,
      });
      setSelectedTraceId('');
      setNotes('');
    } finally {
      setAttaching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Limitation Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#38BDF8]/30 bg-[#38BDF8]/5 p-4 text-xs text-slate-700 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0284C7] dark:text-[#38BDF8]" />
        <p>
          <strong>Analytical Scope Limitation:</strong> A connected transaction path indicates sequential or graph connectivity in available records, not proof that the exact same funds were transferred through every wallet. Case references reuse saved FundFlow records without duplicating the underlying graph dataset.
        </p>
      </div>

      {/* Attach Fund Flow Trace */}
      <form
        onSubmit={handleAttach}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Attach Previously Generated Fund Flow Analysis
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/multi-hop-investigation"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Run Multi-Hop Investigation
              <ExternalLink className="h-3 w-3" />
            </Link>
            <Link
              to="/fund-flow"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
            >
              Run New Fund Flow Trace
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved traces by wallet or ID..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="md:col-span-5">
            <select
              value={selectedTraceId}
              onChange={(e) => setSelectedTraceId(e.target.value)}
              disabled={loadingTraces}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              <option value="">
                {loadingTraces
                  ? 'Loading fund-flow history...'
                  : filteredTraces.length === 0
                    ? 'No unlinked fund-flow traces available'
                    : 'Select a saved fund-flow trace...'}
              </option>
              {filteredTraces.map((t) => (
                <option key={t.traceId} value={t.traceId}>
                  {shortenAddress(t.sourceWallet)} →{' '}
                  {t.destinationWallet ? shortenAddress(t.destinationWallet) : 'Open trace'} (
                  {t.blockchain.toUpperCase()}, {t.pathCount} paths)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!selectedTraceId || attaching}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {attaching ? 'Linking...' : 'Attach Trace'}
            </button>
          </div>

          <div className="md:col-span-12">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional case note for this fund-flow reference..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
        </div>
      </form>

      {/* Linked Traces */}
      {references.length === 0 ? (
        <EmptyState
          icon={<GitBranch className="h-5 w-5" />}
          title="No Fund Flow Analyses Linked"
          description="Attach an existing Fund Flow Tracing analysis to connect multi-hop paths and intermediate wallets to this case."
        />
      ) : (
        <div className="space-y-4">
          {references.map((ff) => (
            <div
              key={ff.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      Trace Ref: {ff.traceId}
                    </span>
                    {ff.blockchain && (
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        {ff.blockchain}
                      </span>
                    )}
                    {!ff.referenceAvailable && (
                      <span className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3 w-3" />
                        Original Trace Unavailable
                      </span>
                    )}
                  </div>
                  {ff.analysisDate && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Analysis Date: {formatDateTime(ff.analysisDate)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {ff.referenceAvailable && (
                    <Link
                      to={
                        ff.targetRoute ||
                        (ff.mode === 'multi_hop_investigation'
                          ? `/multi-hop-investigation/${ff.traceId}`
                          : `/fund-flow/${ff.traceId}`)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                    >
                      {ff.mode === 'multi_hop_investigation'
                        ? 'Open Multi-Hop Investigation'
                        : 'Open Visualization'}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ff)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!ff.referenceAvailable ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                  {ff.unavailableReason || 'The referenced FundFlowTrace record is no longer available.'}
                </p>
              ) : (
                <div className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Source Wallet
                      </p>
                      <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {ff.sourceWallet ? shortenAddress(ff.sourceWallet, 6, 4) : '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Destination Wallet
                      </p>
                      <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {ff.destinationWallet
                          ? shortenAddress(ff.destinationWallet, 6, 4)
                          : 'Open-ended'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Hops
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {ff.numberOfHops ?? 0}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Intermediate Wallets
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {ff.intermediateWalletCount ?? 0}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Transactions
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {ff.transactionCount ?? 0}
                      </p>
                    </div>
                  </div>

                  {ff.intermediateWallets && ff.intermediateWallets.length > 0 && (
                    <div>
                      <p className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Intermediate Wallets ({ff.intermediateWallets.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ff.intermediateWallets.slice(0, 12).map((addr) => (
                          <span
                            key={addr}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                          >
                            {shortenAddress(addr, 6, 4)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {ff.txReferences && ff.txReferences.length > 0 && (
                    <div>
                      <p className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Transaction References ({ff.txReferences.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {ff.txReferences.slice(0, 8).map((h) => (
                          <span
                            key={h}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-400"
                          >
                            {shortenAddress(h, 8, 6)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {ff.notes && (
                    <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                      <strong>Case Note:</strong> {ff.notes}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Remove Fund Flow Reference"
        description="Remove this fund-flow analysis link from the case? The original trace in Fund Flow Tracing will not be deleted."
        confirmLabel="Remove Link"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveFundFlow(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
