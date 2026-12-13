import React, { useState } from 'react';
import {
  Clock,
  Edit3,
  FileText,
  History,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  CaseAttachedTransaction,
  CaseAttachedWallet,
  CaseFundFlowReference,
  CaseNote,
  NoteCategory,
} from '@/types/investigation';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface CaseNotesProps {
  notes: CaseNote[];
  deletedNotesAudit: CaseNote[];
  wallets: CaseAttachedWallet[];
  transactions: CaseAttachedTransaction[];
  fundFlows: CaseFundFlowReference[];
  currentUserId?: string;
  onAddNote: (payload: {
    content: string;
    category: NoteCategory;
    linkedWallets?: string[];
    linkedTransactions?: string[];
    linkedFundFlowIds?: string[];
  }) => Promise<void>;
  onUpdateNote: (
    noteId: string,
    payload: {
      content: string;
      category: NoteCategory;
      linkedWallets?: string[];
      linkedTransactions?: string[];
      linkedFundFlowIds?: string[];
    }
  ) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
}

const CATEGORIES: NoteCategory[] = [
  'General Observation',
  'Wallet Behavior',
  'Transaction Analysis',
  'Relationship Findings',
  'Fund Flow Observation',
  'Smart Contract Findings',
  'Investigation Conclusion',
];

export function CaseNotes({
  notes,
  deletedNotesAudit,
  wallets,
  transactions,
  fundFlows,
  currentUserId,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
}: CaseNotesProps) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoteCategory>('General Observation');
  const [linkedWallets, setLinkedWallets] = useState<string[]>([]);
  const [linkedTransactions, setLinkedTransactions] = useState<string[]>([]);
  const [linkedFundFlowIds, setLinkedFundFlowIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [editingNote, setEditingNote] = useState<CaseNote | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<NoteCategory>('General Observation');
  const [savingEdit, setSavingEdit] = useState(false);

  const [historyTarget, setHistoryTarget] = useState<CaseNote | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CaseNote | null>(null);

  const toggleItem = (setList: React.Dispatch<React.SetStateAction<string[]>>, val: string) => {
    setList((prev) => (prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitting(true);
    try {
      await onAddNote({
        content: content.trim(),
        category,
        linkedWallets,
        linkedTransactions,
        linkedFundFlowIds,
      });
      setContent('');
      setLinkedWallets([]);
      setLinkedTransactions([]);
      setLinkedFundFlowIds([]);
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (note: CaseNote) => {
    setEditingNote(note);
    setEditContent(note.content);
    setEditCategory(note.category);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNote || !editContent.trim()) return;
    setSavingEdit(true);
    try {
      await onUpdateNote(editingNote.id, {
        content: editContent.trim(),
        category: editCategory,
      });
      setEditingNote(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Add Note Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <div className="border-b border-slate-200 pb-3 dark:border-[#263449]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Add Investigation Note
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Investigator observations are tracked chronologically with a full edit and deletion audit trail.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Note Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as NoteCategory)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Observation Content
            </label>
            <textarea
              rows={3}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Document analytical findings, investigator observations, or conclusions..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
        </div>

        {/* Link Evidence References */}
        {(wallets.length > 0 || transactions.length > 0 || fundFlows.length > 0) && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]">
            <p className="font-semibold text-slate-700 dark:text-slate-300">
              Link Note to Case Evidence (Optional)
            </p>
            {wallets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Wallets:</span>
                {wallets.map((w) => {
                  const active = linkedWallets.includes(w.walletAddress);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => toggleItem(setLinkedWallets, w.walletAddress)}
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300'
                      }`}
                    >
                      {shortenAddress(w.walletAddress)}
                    </button>
                  );
                })}
              </div>
            )}
            {transactions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Transactions:</span>
                {transactions.map((t) => {
                  const active = linkedTransactions.includes(t.transactionHash);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        toggleItem(setLinkedTransactions, t.transactionHash)
                      }
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300'
                      }`}
                    >
                      {shortenAddress(t.transactionHash, 8, 6)}
                    </button>
                  );
                })}
              </div>
            )}
            {fundFlows.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Fund Flows:</span>
                {fundFlows.map((ff) => {
                  const active = linkedFundFlowIds.includes(ff.traceId);
                  return (
                    <button
                      key={ff.id}
                      type="button"
                      onClick={() => toggleItem(setLinkedFundFlowIds, ff.traceId)}
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                          : 'border-slate-200 bg-white text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300'
                      }`}
                    >
                      Trace {ff.traceId.slice(-6)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!content.trim() || submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {submitting ? 'Saving Note...' : 'Add Investigation Note'}
          </button>
        </div>
      </form>

      {/* Active Notes (Chronological) */}
      {notes.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-5 w-5" />}
          title="No Investigation Notes Yet"
          description="Add investigator observations, evidence links, or a final Investigation Conclusion note."
        />
      ) : (
        <div className="space-y-4">
          {notes.map((note) => {
            const isOwner = !currentUserId || note.createdBy === currentUserId;
            return (
              <div
                key={note.id}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
              >
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      {note.noteId}
                    </span>
                    <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200">
                      {note.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        note.authorType === 'system'
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {note.authorType === 'system'
                        ? 'Automated System Finding'
                        : 'Investigator Observation'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHistoryTarget(note)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                    >
                      <History className="h-3 w-3" />
                      History ({note.history.length})
                    </button>
                    {isOwner && (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(note)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(note)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {editingNote?.id === note.id ? (
                  <form onSubmit={handleSaveEdit} className="mt-3 space-y-3">
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as NoteCategory)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={3}
                      required
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingNote(null)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 dark:border-[#263449] dark:text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-slate-950"
                      >
                        {savingEdit ? 'Saving...' : 'Save Revision'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {note.content}
                  </p>
                )}

                {(note.linkedWallets.length > 0 ||
                  note.linkedTransactions.length > 0 ||
                  note.linkedFundFlowIds.length > 0) && (
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {note.linkedWallets.map((w) => (
                      <span
                        key={w}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                      >
                        Wallet: {shortenAddress(w)}
                      </span>
                    ))}
                    {note.linkedTransactions.map((t) => (
                      <span
                        key={t}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                      >
                        Tx: {shortenAddress(t, 8, 6)}
                      </span>
                    ))}
                    {note.linkedFundFlowIds.map((f) => (
                      <span
                        key={f}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                      >
                        Trace: {f.slice(-6)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
                  <span>Author: {note.createdByName}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Created {note.createdAt ? formatDateTime(note.createdAt) : '—'}
                  </span>
                  {note.updatedAt && note.updatedAt !== note.createdAt && (
                    <>
                      <span>•</span>
                      <span>Updated {formatDateTime(note.updatedAt)}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deleted Notes Audit Archive */}
      {deletedNotesAudit.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            Deleted Notes Audit Archive ({deletedNotesAudit.length})
          </h4>
          <div className="mt-2 space-y-2">
            {deletedNotesAudit.map((dn) => (
              <div
                key={dn.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#172033]"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {dn.noteId}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    [{dn.category}] — Deleted {dn.deletedAt ? formatDateTime(dn.deletedAt) : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryTarget(dn)}
                  className="text-[11px] font-medium text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                >
                  View Audit History
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Note History Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Audit History — {historyTarget.noteId}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#111827]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              {historyTarget.history.map((entry, idx) => (
                <div
                  key={entry.id || idx}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase text-[#0284C7] dark:text-[#38BDF8]">
                      {entry.action}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {entry.timestamp ? formatDateTime(entry.timestamp) : '—'} • {entry.editedByName}
                    </span>
                  </div>
                  {entry.previousContent && (
                    <p className="mt-2 text-slate-500 line-through dark:text-slate-400">
                      Previous: {entry.previousContent}
                    </p>
                  )}
                  {entry.newContent && (
                    <p className="mt-1 text-slate-800 dark:text-slate-200">
                      Content: {entry.newContent}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Investigation Note"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.noteId} from active notes? The note and its edit/deletion audit record will remain preserved in the audit log.`
            : ''
        }
        confirmLabel="Delete Note"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onDeleteNote(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
