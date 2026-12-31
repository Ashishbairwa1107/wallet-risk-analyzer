import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ExternalLink,
  Network,
  Plus,
  Trash2,
} from 'lucide-react';
import { CaseRelationshipReference } from '@/types/investigation';
import { RelationshipHistoryItem } from '@/types/wallet';
import { getRelationshipHistory } from '@/services/walletRelationshipService';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface CaseRelationshipFindingsProps {
  references: CaseRelationshipReference[];
  onAttachRelationship: (payload: {
    relationshipAnalysisId: string;
    notes?: string;
  }) => Promise<void>;
  onRemoveRelationship: (refId: string) => Promise<void>;
}

export function CaseRelationshipFindings({
  references,
  onAttachRelationship,
  onRemoveRelationship,
}: CaseRelationshipFindingsProps) {
  const [history, setHistory] = useState<RelationshipHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [selectedId, setSelectedId] = useState('');
  const [notes, setNotes] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CaseRelationshipReference | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingHistory(true);
      try {
        const res = await getRelationshipHistory({ limit: 50 });
        if (active) setHistory(res.items || []);
      } catch {
        if (active) setHistory([]);
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const linkedSet = new Set(references.map((r) => r.relationshipAnalysisId));
  const available = history.filter((item) => !linkedSet.has(item.analysisId));

  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setAttaching(true);
    try {
      await onAttachRelationship({
        relationshipAnalysisId: selectedId,
        notes: notes.trim() || undefined,
      });
      setSelectedId('');
      setNotes('');
    } finally {
      setAttaching(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-slate-700 dark:text-slate-300">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <p>
          <strong>Analytical Scope Limitation:</strong> Shared counterparties and graph proximity do not establish common ownership, coordinated control, or illicit intent without independent corroborating evidence.
        </p>
      </div>
      <form
        onSubmit={handleAttach}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Attach Suspicious Wallet Relationship Analysis
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Connects saved relationship findings directly by reference without recalculating or fabricating network patterns.
            </p>
          </div>
          <Link
            to="/suspicious-wallets"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
          >
            Open Relationship Detection
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-9">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={loadingHistory}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              <option value="">
                {loadingHistory
                  ? 'Loading relationship analyses...'
                  : available.length === 0
                    ? 'No unlinked relationship analyses found'
                    : 'Select a saved wallet relationship analysis...'}
              </option>
              {available.map((item) => (
                <option key={item.analysisId} value={item.analysisId}>
                  {shortenAddress(item.rootWalletAddress)} ({item.blockchain.toUpperCase()}, depth{' '}
                  {item.analysisDepth}) — {item.overviewMetrics?.connectedWallets ?? 0} connected
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!selectedId || attaching}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {attaching ? 'Linking...' : 'Attach Analysis'}
            </button>
          </div>

          <div className="md:col-span-12">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional case note for this relationship analysis..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
        </div>
      </form>

      {references.length === 0 ? (
        <EmptyState
          icon={<Network className="h-5 w-5" />}
          title="No Relationship Analyses Linked"
          description="Attach an existing Suspicious Wallet Relationship Detection result to review connected wallets, shared counterparties, and repeated patterns."
        />
      ) : (
        <div className="space-y-4">
          {references.map((rel) => (
            <div
              key={rel.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      Ref: {rel.relationshipAnalysisId}
                    </span>
                    {rel.blockchain && (
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        {rel.blockchain}
                      </span>
                    )}
                    {!rel.referenceAvailable && (
                      <span className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3 w-3" />
                        Original Analysis Unavailable
                      </span>
                    )}
                  </div>
                  {rel.analysisDate && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Generated: {formatDateTime(rel.analysisDate)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {rel.referenceAvailable && (
                    <Link
                      to={`/suspicious-wallets/${rel.relationshipAnalysisId}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                    >
                      Open Relationship Graph
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(rel)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!rel.referenceAvailable ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                  {rel.unavailableReason || 'Original relationship analysis record was deleted or is unavailable.'}
                </p>
              ) : (
                <div className="mt-4 space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Connected Wallets
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {rel.overviewMetrics?.connectedWallets ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Shared Counterparties
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {rel.overviewMetrics?.sharedCounterparties ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Repeated Interactions
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {rel.overviewMetrics?.repeatedRelationships ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Detected Patterns
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {rel.overviewMetrics?.detectedRelationshipPatterns ?? '—'}
                      </p>
                    </div>
                  </div>

                  {rel.detectedPatternsPreview && rel.detectedPatternsPreview.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Detected Interaction Patterns
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {rel.detectedPatternsPreview.map((p) => (
                          <div
                            key={p.patternId}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                {p.patternName}
                              </span>
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                {p.severity}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                              {p.detectionReason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rel.sharedCounterpartiesPreview && rel.sharedCounterpartiesPreview.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Shared Counterparties (Preview)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {rel.sharedCounterpartiesPreview.map((s, idx) => (
                          <span
                            key={`${s.sharedCounterparty}-${idx}`}
                            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                          >
                            {shortenAddress(s.sharedCounterparty)} ({s.interactionCount} txs)
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {rel.notes && (
                    <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                      <strong>Case Note:</strong> {rel.notes}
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
        title="Remove Relationship Reference"
        description="Remove this wallet relationship analysis link from the case? The original analysis record remains preserved."
        confirmLabel="Remove Link"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveRelationship(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
