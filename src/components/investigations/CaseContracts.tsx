import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ExternalLink,
  FileCode2,
  Plus,
  Trash2,
} from 'lucide-react';
import { CaseContractReference } from '@/types/investigation';
import { ContractHistoryItem } from '@/types/wallet';
import { getSmartContractHistory } from '@/services/contractService';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface CaseContractsProps {
  references: CaseContractReference[];
  onAttachContract: (payload: { contractAnalysisId: string; notes?: string }) => Promise<void>;
  onRemoveContract: (refId: string) => Promise<void>;
}

export function CaseContracts({
  references,
  onAttachContract,
  onRemoveContract,
}: CaseContractsProps) {
  const [history, setHistory] = useState<ContractHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState('');
  const [notes, setNotes] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CaseContractReference | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const list = await getSmartContractHistory({ limit: 50 });
        if (active) setHistory(list);
      } catch {
        if (active) setHistory([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const linkedSet = new Set(references.map((r) => r.contractAnalysisId));
  const available = history.filter((item) => !linkedSet.has(item.analysisId));

  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    setAttaching(true);
    try {
      await onAttachContract({
        contractAnalysisId: selectedId,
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
      <form
        onSubmit={handleAttach}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Attach Smart Contract Risk Analysis
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Links existing contract screening records by reference without duplicating static analysis logic.
            </p>
          </div>
          <Link
            to="/contracts"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
          >
            Open Smart Contract Analyzer
            <ExternalLink className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-9">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={loading}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              <option value="">
                {loading
                  ? 'Loading contract analyses...'
                  : available.length === 0
                    ? 'No unlinked smart contract analyses available'
                    : 'Select a saved smart contract analysis...'}
              </option>
              {available.map((item) => (
                <option key={item.analysisId} value={item.analysisId}>
                  {item.contractName || shortenAddress(item.normalizedAddress)} ({item.blockchain.toUpperCase()}) —{' '}
                  {item.riskScore}/100 ({item.riskCategory})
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
              {attaching ? 'Linking...' : 'Attach Contract'}
            </button>
          </div>

          <div className="md:col-span-12">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional case note for this smart contract analysis..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
        </div>
      </form>

      {references.length === 0 ? (
        <EmptyState
          icon={<FileCode2 className="h-5 w-5" />}
          title="No Smart Contract Analyses Linked"
          description="Attach an existing Smart Contract Risk Analysis to include verification status, risk scores, and detected findings in this case."
        />
      ) : (
        <div className="space-y-4">
          {references.map((ca) => (
            <div
              key={ca.id}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      Ref: {ca.contractAnalysisId}
                    </span>
                    {ca.blockchain && (
                      <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                        {ca.blockchain}
                      </span>
                    )}
                    {!ca.referenceAvailable && (
                      <span className="inline-flex items-center gap-1 rounded border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
                        <AlertCircle className="h-3 w-3" />
                        Original Analysis Unavailable
                      </span>
                    )}
                  </div>
                  {ca.analysisDate && (
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Analysis Date: {formatDateTime(ca.analysisDate)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {ca.referenceAvailable && (
                    <Link
                      to={`/contracts/${ca.contractAnalysisId}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                    >
                      Open Contract Analysis
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ca)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!ca.referenceAvailable ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                  {ca.unavailableReason || 'Original smart contract analysis record is unavailable.'}
                </p>
              ) : (
                <div className="mt-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Contract Address
                      </p>
                      <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {ca.contractAddress ? shortenAddress(ca.contractAddress, 8, 6) : '—'}
                      </p>
                      {ca.contractName && (
                        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {ca.contractName}
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Verification Status
                      </p>
                      <p className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {ca.verificationStatus || 'Unknown'}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Contract Risk Score
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {ca.riskScore ?? '—'} / 100
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        {ca.riskCategory}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <p className="text-[10px] uppercase text-slate-500 dark:text-[#94A3B8]">
                        Detected Findings
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {ca.detectedFindingsCount ?? 0}
                      </p>
                    </div>
                  </div>

                  {ca.detectedFindingsPreview && ca.detectedFindingsPreview.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        Top Detected Findings
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {ca.detectedFindingsPreview.map((f) => (
                          <div
                            key={f.id}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263449] dark:bg-[#111827]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                {f.vulnerabilityName}
                              </span>
                              <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-600 dark:text-red-400">
                                {f.severity}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                              {f.category} • {f.affectedFunction || 'Contract-level'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {ca.notes && (
                    <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                      <strong>Case Note:</strong> {ca.notes}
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
        title="Remove Smart Contract Reference"
        description="Remove this smart contract analysis link from the case? The original contract analysis will not be deleted."
        confirmLabel="Remove Link"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveContract(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
