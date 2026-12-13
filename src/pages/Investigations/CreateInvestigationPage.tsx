import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Briefcase, CheckCircle2 } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useSettings } from '@/context/SettingsContext';
import { createInvestigationCase } from '@/services/investigationService';
import { CasePriority, CaseStatus } from '@/types/investigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { SUPPORTED_NETWORKS } from '@/utils/validators';
import { toast } from 'sonner';

const PRIORITIES: CasePriority[] = ['Low', 'Medium', 'High', 'Critical'];
const INITIAL_STATUSES: CaseStatus[] = ['Open', 'In Progress', 'Under Review'];

export function CreateInvestigationPage() {
  const navigate = useNavigate();
  const { useDemoMode, settings } = useSettings();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [investigationObjective, setInvestigationObjective] = useState('');
  const [selectedNetworks, setSelectedNetworks] = useState<BlockchainNetworkId[]>([
    settings.defaultChain || 'ethereum',
  ]);
  const [priority, setPriority] = useState<CasePriority>('Medium');
  const [status, setStatus] = useState<CaseStatus>('Open');
  const [initialNotes, setInitialNotes] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const toggleNetwork = (chainId: BlockchainNetworkId) => {
    setSelectedNetworks((prev) =>
      prev.includes(chainId) ? prev.filter((c) => c !== chainId) : [...prev, chainId]
    );
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (title.trim().length < 3) {
      errors.title = 'Case title must be at least 3 characters.';
    } else if (title.trim().length > 160) {
      errors.title = 'Case title cannot exceed 160 characters.';
    }
    if (description.trim().length < 5) {
      errors.description = 'Case description must be at least 5 characters.';
    }
    if (investigationObjective.trim().length < 3) {
      errors.investigationObjective = 'Investigation objective must be at least 3 characters.';
    }
    if (selectedNetworks.length === 0) {
      errors.blockchainNetworks = 'Select at least one blockchain network.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const created = await createInvestigationCase(
        {
          title: title.trim(),
          description: description.trim(),
          investigationObjective: investigationObjective.trim(),
          blockchainNetworks: selectedNetworks,
          priority,
          status,
          initialNotes: initialNotes.trim() || undefined,
        },
        { useDemoMode }
      );
      toast.success(`Investigation case ${created.caseId} created`);
      navigate(`/investigations/${created.caseId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create investigation case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Create Investigation Case"
      subtitle="Initialize a structured blockchain investigation workspace in MongoDB"
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/investigations"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Investigation Cases
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4 dark:border-[#263449]">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#38BDF8]/10 text-[#38BDF8]">
              <Briefcase className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Case Definition & Scope
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                A unique Case ID (e.g. WRA-2026-0001) and audit timeline entry will be generated automatically.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="case-title"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Case Title <span className="text-red-500">*</span>
            </label>
            <input
              id="case-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., High-Velocity Pass-Through Relay Investigation"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
            {fieldErrors.title && (
              <p className="mt-1 text-[11px] text-red-500">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="case-description"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Case Description <span className="text-red-500">*</span>
            </label>
            <textarea
              id="case-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the context, triggering alert, or observed activity prompting this investigation..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
            {fieldErrors.description && (
              <p className="mt-1 text-[11px] text-red-500">{fieldErrors.description}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="case-objective"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Investigation Objective <span className="text-red-500">*</span>
            </label>
            <textarea
              id="case-objective"
              rows={2}
              value={investigationObjective}
              onChange={(e) => setInvestigationObjective(e.target.value)}
              placeholder="Specify what this investigation seeks to evaluate or verify..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
            {fieldErrors.investigationObjective && (
              <p className="mt-1 text-[11px] text-red-500">{fieldErrors.investigationObjective}</p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Blockchain Networks <span className="text-red-500">*</span>
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SUPPORTED_NETWORKS.map((net) => {
                const selected = selectedNetworks.includes(net.id);
                return (
                  <button
                    key={net.id}
                    type="button"
                    onClick={() => toggleNetwork(net.id)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      selected
                        ? 'border-[#38BDF8] bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
                    }`}
                  >
                    <span>{net.name}</span>
                    {selected && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {fieldErrors.blockchainNetworks && (
              <p className="mt-1 text-[11px] text-red-500">{fieldErrors.blockchainNetworks}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="case-priority"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Priority <span className="text-red-500">*</span>
              </label>
              <select
                id="case-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as CasePriority)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="case-status"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Initial Status
              </label>
              <select
                id="case-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as CaseStatus)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                {INITIAL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="case-initial-notes"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Initial Investigation Notes
            </label>
            <textarea
              id="case-initial-notes"
              rows={3}
              value={initialNotes}
              onChange={(e) => setInitialNotes(e.target.value)}
              placeholder="Optional initial investigator observations (saved as NOTE-001)..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-[#263449]">
            <Link
              to="/investigations"
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#263449] dark:text-slate-300 dark:hover:bg-[#111827]"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#38BDF8] px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              {submitting ? 'Creating Case...' : 'Create Investigation Case'}
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
