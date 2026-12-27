import React, { useEffect, useState } from 'react';
import { Briefcase, X } from 'lucide-react';
import { toast } from 'sonner';
import { addCaseEvidence, listInvestigationCases } from '@/services/investigationService';
import { EvidenceType } from '@/types/investigation';

export interface CaseAttachPayload {
  evidenceType: Extract<EvidenceType, 'Behavioral Fingerprint' | 'Behavioral Deviation'>;
  referenceId: string;
  title: string;
  description: string;
}

interface AttachToCaseModalProps {
  payload: CaseAttachPayload | null;
  onClose: () => void;
}

export function AttachToCaseModal({ payload, onClose }: AttachToCaseModalProps) {
  const [cases, setCases] = useState<Array<{ caseId: string; title: string }>>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!payload) return;
    let active = true;
    setLoading(true);
    listInvestigationCases({ limit: 50 })
      .then((res) => {
        if (!active) return;
        const list = (res.items || []).map((c) => ({ caseId: c.caseId, title: c.title }));
        setCases(list);
        if (list.length > 0) setSelectedCaseId(list[0].caseId);
      })
      .catch(() => {
        if (active) setCases([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [payload]);

  if (!payload) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCaseId) return;
    setSubmitting(true);
    try {
      await addCaseEvidence(selectedCaseId, {
        evidenceType: payload.evidenceType,
        referenceId: payload.referenceId,
        title: payload.title,
        description: notes.trim() || payload.description,
        sourceModule: 'Wallet Behavioral Fingerprinting',
      });
      toast.success(`Attached ${payload.evidenceType} to case ${selectedCaseId}`);
      setNotes('');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to attach evidence to case');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#1E2D47] dark:bg-[#131E34]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/20 text-amber-600 dark:text-amber-300">
              <Briefcase className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Attach to Investigation Case
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{payload.evidenceType}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A2640]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <p className="font-semibold text-slate-900 dark:text-white">{payload.title}</p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-500">Ref: {payload.referenceId}</p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Investigation Case
          </label>
          {loading ? (
            <p className="text-xs text-slate-500">Loading cases...</p>
          ) : cases.length === 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              No investigation cases found. Create a case first under Investigation Cases.
            </p>
          ) : (
            <select
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
            >
              {cases.map((c) => (
                <option key={c.caseId} value={c.caseId}>
                  {c.caseId} — {c.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Investigator Note (optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why this behavioral record is relevant to the case..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-amber-400 focus:outline-none dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E2D47] dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedCaseId || submitting}
            className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {submitting ? 'Attaching...' : 'Attach Evidence'}
          </button>
        </div>
      </form>
    </div>
  );
}
