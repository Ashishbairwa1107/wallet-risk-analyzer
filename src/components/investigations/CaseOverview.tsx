import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  FileText,
  FolderKanban,
  Link2,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CasePriority,
  CaseStatus,
  InvestigationCaseDetail,
} from '@/types/investigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { CasePriorityBadge, CaseStatusBadge } from './CaseBadges';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { SUPPORTED_NETWORKS } from '@/utils/validators';
import { formatDateTime } from '@/utils/formatters';

interface CaseOverviewProps {
  caseData: InvestigationCaseDetail;
  onUpdateDetails: (payload: {
    title: string;
    description: string;
    investigationObjective: string;
    blockchainNetworks: BlockchainNetworkId[];
  }) => Promise<void>;
  onChangeStatus: (status: CaseStatus) => Promise<void>;
  onChangePriority: (priority: CasePriority) => Promise<void>;
  onGenerateReport: () => Promise<void>;
  onDeleteCase: () => Promise<void>;
  generatingReport?: boolean;
}

const STATUSES: CaseStatus[] = ['Open', 'In Progress', 'Under Review', 'Closed', 'Archived'];
const PRIORITIES: CasePriority[] = ['Low', 'Medium', 'High', 'Critical'];

export function CaseOverview({
  caseData,
  onUpdateDetails,
  onChangeStatus,
  onChangePriority,
  onGenerateReport,
  onDeleteCase,
  generatingReport = false,
}: CaseOverviewProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(caseData.title);
  const [description, setDescription] = useState(caseData.description);
  const [objective, setObjective] = useState(caseData.investigationObjective);
  const [networks, setNetworks] = useState<BlockchainNetworkId[]>(caseData.blockchainNetworks);
  const [saving, setSaving] = useState(false);

  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const startEditing = () => {
    setTitle(caseData.title);
    setDescription(caseData.description);
    setObjective(caseData.investigationObjective);
    setNetworks(caseData.blockchainNetworks);
    setEditing(true);
  };

  const toggleNetwork = (id: BlockchainNetworkId) => {
    setNetworks((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || description.trim().length < 5 || objective.trim().length < 3 || networks.length === 0) {
      return;
    }
    setSaving(true);
    try {
      await onUpdateDetails({
        title: title.trim(),
        description: description.trim(),
        investigationObjective: objective.trim(),
        blockchainNetworks: networks,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Actions & Status Controls */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="overview-status-select"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]"
            >
              Case Status
            </label>
            <select
              id="overview-status-select"
              value={caseData.status}
              onChange={(e) => void onChangeStatus(e.target.value as CaseStatus)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="overview-priority-select"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]"
            >
              Priority
            </label>
            <select
              id="overview-priority-select"
              value={caseData.priority}
              onChange={(e) => void onChangePriority(e.target.value as CasePriority)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startEditing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1e293b]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit Case
          </button>

          <button
            type="button"
            onClick={() => void onGenerateReport()}
            disabled={generatingReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5" />
            {generatingReport ? 'Generating PDF...' : 'Generate Report'}
          </button>

          {caseData.status !== 'Archived' && (
            <button
              type="button"
              onClick={() => setConfirmArchive(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <Archive className="h-3.5 w-3.5" />
              Archive Case
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-500/20 dark:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Case
          </button>
        </div>
      </div>

      {/* Edit Form */}
      {editing && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-[#38BDF8]/40 bg-white p-5 dark:bg-[#172033]"
        >
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Edit Investigation Details
          </h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Case Title
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Investigation Objective
            </label>
            <textarea
              rows={2}
              required
              minLength={3}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Blockchain Networks
            </span>
            <div className="flex flex-wrap gap-2">
              {SUPPORTED_NETWORKS.map((net) => {
                const selected = networks.includes(net.id);
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => toggleNetwork(net.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                      selected
                        ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <span>{net.name}</span>
                    {selected && <CheckCircle2 className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263449] dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || networks.length === 0}
              className="rounded-lg bg-[#38BDF8] px-4 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Case Summary Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
            <span>Linked Wallets</span>
            <Wallet className="h-4 w-4 text-[#38BDF8]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {caseData.counts.wallets}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
            <span>Attached Transactions</span>
            <Link2 className="h-4 w-4 text-[#14B8A6]" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {caseData.counts.transactions}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
            <span>Evidence Items</span>
            <FolderKanban className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {caseData.counts.evidence}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
            <span>Investigation Notes</span>
            <FileText className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {caseData.counts.notes}
          </p>
        </div>
      </div>

      {/* Case Metadata Details */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Case Description
            </h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {caseData.description}
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-[#263449]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Investigation Objective
            </h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {caseData.investigationObjective}
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-[#263449] dark:bg-[#172033]">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            Case Record Metadata
          </h3>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Case ID</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {caseData.caseId}
            </span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Status</span>
            <CaseStatusBadge status={caseData.status} />
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Priority</span>
            <CasePriorityBadge priority={caseData.priority} />
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Created By</span>
            <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">
              {caseData.createdByName}
            </span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Created Date</span>
            <span className="text-slate-700 dark:text-slate-300">
              {formatDateTime(caseData.createdAt)}
            </span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Last Updated</span>
            <span className="text-slate-700 dark:text-slate-300">
              {formatDateTime(caseData.updatedAt)}
            </span>
          </div>
          <div className="pt-1">
            <span className="text-slate-500 dark:text-[#94A3B8]">Networks</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {caseData.blockchainNetworks.map((net) => (
                <span
                  key={net}
                  className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                >
                  {net}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ConfirmationModal
        open={confirmArchive}
        title="Archive Investigation Case"
        description={`Archive ${caseData.caseId}? The case and all evidence, notes, and activity logs will remain preserved in MongoDB.`}
        confirmLabel="Archive Case"
        variant="primary"
        onConfirm={async () => {
          setConfirmArchive(false);
          await onChangeStatus('Archived');
        }}
        onCancel={() => setConfirmArchive(false)}
      />

      <ConfirmationModal
        open={confirmDelete}
        title="Delete Investigation Case"
        description={`Delete ${caseData.caseId} ("${caseData.title}")? It will be removed from your active case workspace while preserving audit history.`}
        confirmLabel="Delete Case"
        variant="danger"
        onConfirm={async () => {
          setConfirmDelete(false);
          await onDeleteCase();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
