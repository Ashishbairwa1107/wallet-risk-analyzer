import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  FolderKanban,
  Info,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CaseEvidenceItem,
  EvidenceType,
  InvestigationCaseDetail,
} from '@/types/investigation';
import { getAnalysisHistory } from '@/services/walletService';
import { getFundFlowHistory } from '@/services/fundFlowService';
import { getRelationshipHistory } from '@/services/walletRelationshipService';
import { getSmartContractHistory } from '@/services/contractService';
import { getXaiHistory } from '@/services/xaiService';
import {
  listBehavioralFingerprints,
  listRecentBehavioralDeviations,
} from '@/services/behavioralFingerprintingService';
import { EmptyState } from '@/components/common/EmptyState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface CaseEvidenceProps {
  caseData: InvestigationCaseDetail;
  onAddEvidence: (payload: {
    evidenceType: EvidenceType;
    referenceId: string;
    title: string;
    description?: string;
    sourceModule: string;
  }) => Promise<void>;
  onRemoveEvidence: (evidenceId: string) => Promise<void>;
}

const EVIDENCE_TYPES: EvidenceType[] = [
  'Wallet Analysis',
  'Transaction',
  'Fund Flow Analysis',
  'Wallet Relationship Analysis',
  'Smart Contract Analysis',
  'XAI Explanation',
  'Behavioral Fingerprint',
  'Behavioral Deviation',
  'Investigation Note',
];

interface PickableOption {
  referenceId: string;
  label: string;
  defaultTitle: string;
  sourceModule: string;
}

export function CaseEvidence({
  caseData,
  onAddEvidence,
  onRemoveEvidence,
}: CaseEvidenceProps) {
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('Wallet Analysis');
  const [referenceId, setReferenceId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sourceModule, setSourceModule] = useState('Wallet Risk Analysis');
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | EvidenceType>('All');
  const [deleteTarget, setDeleteTarget] = useState<CaseEvidenceItem | null>(null);

  const [optionsByType, setOptionsByType] = useState<Record<string, PickableOption[]>>({});

  useEffect(() => {
    let active = true;
    (async () => {
      const [walletHist, ffHist, relHist, scHist, xaiHist, fpHist, devHist] = await Promise.allSettled([
        getAnalysisHistory({ useDemoMode: false }),
        getFundFlowHistory({ limit: 40 }),
        getRelationshipHistory({ limit: 40 }),
        getSmartContractHistory({ limit: 40 }),
        getXaiHistory({ useDemoMode: false }),
        listBehavioralFingerprints({ limit: 40 }),
        listRecentBehavioralDeviations(40),
      ]);

      if (!active) return;

      const walletOpts: PickableOption[] =
        walletHist.status === 'fulfilled' && Array.isArray(walletHist.value)
          ? walletHist.value.map((w) => ({
              referenceId: w.analysisId,
              label: `${shortenAddress(w.walletAddress)} (${w.chain.toUpperCase()}) — Score ${w.riskScore} (${w.riskCategory})`,
              defaultTitle: `Wallet Risk Assessment: ${shortenAddress(w.walletAddress)}`,
              sourceModule: 'Wallet Risk Analysis',
            }))
          : [];

      const ffOpts: PickableOption[] =
        ffHist.status === 'fulfilled' && Array.isArray(ffHist.value)
          ? ffHist.value.map((f) => ({
              referenceId: f.traceId,
              label: `${shortenAddress(f.sourceWallet)} (${f.blockchain.toUpperCase()}, ${f.pathCount} paths)`,
              defaultTitle: `Fund Flow Trace: ${shortenAddress(f.sourceWallet)}`,
              sourceModule: 'Fund Flow Tracing',
            }))
          : [];

      const relOpts: PickableOption[] =
        relHist.status === 'fulfilled' && Array.isArray(relHist.value?.items)
          ? relHist.value.items.map((r) => ({
              referenceId: r.analysisId,
              label: `${shortenAddress(r.rootWalletAddress)} (${r.blockchain.toUpperCase()}, depth ${r.analysisDepth})`,
              defaultTitle: `Wallet Relationship Analysis: ${shortenAddress(r.rootWalletAddress)}`,
              sourceModule: 'Suspicious Wallet Relationship Detection',
            }))
          : [];

      const scOpts: PickableOption[] =
        scHist.status === 'fulfilled' && Array.isArray(scHist.value)
          ? scHist.value.map((c) => ({
              referenceId: c.analysisId,
              label: `${c.contractName || shortenAddress(c.normalizedAddress)} (${c.riskScore}/100)`,
              defaultTitle: `Smart Contract Screening: ${c.contractName || shortenAddress(c.normalizedAddress)}`,
              sourceModule: 'Smart Contract Risk Analysis',
            }))
          : [];

      const xaiOpts: PickableOption[] =
        xaiHist.status === 'fulfilled' && Array.isArray(xaiHist.value)
          ? xaiHist.value.map((x) => ({
              referenceId: x.explanationId,
              label: `${shortenAddress(x.walletAddress)} — ${x.explanationMethod} (${x.riskCategory})`,
              defaultTitle: `XAI Explanation: ${shortenAddress(x.walletAddress)}`,
              sourceModule: 'Explainable AI (XAI)',
            }))
          : [];

      const txOpts: PickableOption[] = Array.isArray(caseData.transactions)
        ? caseData.transactions.map((t) => ({
            referenceId: t.id,
            label: `${shortenAddress(t.transactionHash, 10, 8)} (${t.blockchain.toUpperCase()})`,
            defaultTitle: `Transaction Reference: ${shortenAddress(t.transactionHash, 8, 6)}`,
            sourceModule: 'Transaction Evidence',
          }))
        : [];

      const noteOpts: PickableOption[] = Array.isArray(caseData.notes)
        ? caseData.notes.map((n) => ({
            referenceId: n.id,
            label: `${n.noteId} [${n.category}]`,
            defaultTitle: `Investigation Note ${n.noteId}: ${n.category}`,
            sourceModule: 'Investigation Notes',
          }))
        : [];

      const fpOpts: PickableOption[] =
        fpHist.status === 'fulfilled' && Array.isArray(fpHist.value?.items)
          ? fpHist.value.items.map((fp) => ({
              referenceId: fp._id,
              label: `${shortenAddress(fp.walletAddress)} (${fp.blockchain.toUpperCase()}) — v${fp.fingerprintVersion}, ${fp.totalTransactions} txs`,
              defaultTitle: `Behavioral Fingerprint v${fp.fingerprintVersion}: ${shortenAddress(fp.walletAddress)}`,
              sourceModule: 'Wallet Behavioral Fingerprinting',
            }))
          : [];

      const devOpts: PickableOption[] =
        devHist.status === 'fulfilled' && Array.isArray(devHist.value?.items)
          ? devHist.value.items.map((d) => ({
              referenceId: d.detectionId,
              label: `${d.detectionId} — ${d.title} (${d.severity.toUpperCase()})`,
              defaultTitle: `Behavioral Deviation: ${d.title} (${d.detectionId})`,
              sourceModule: 'Wallet Behavioral Fingerprinting',
            }))
          : [];

      setOptionsByType({
        'Wallet Analysis': walletOpts,
        Transaction: txOpts,
        'Fund Flow Analysis': ffOpts,
        'Wallet Relationship Analysis': relOpts,
        'Smart Contract Analysis': scOpts,
        'XAI Explanation': xaiOpts,
        'Behavioral Fingerprint': fpOpts,
        'Behavioral Deviation': devOpts,
        'Investigation Note': noteOpts,
      });
    })();

    return () => {
      active = false;
    };
  }, [caseData.transactions, caseData.notes]);

  const currentOptions = optionsByType[evidenceType] || [];

  const handleTypeChange = (nextType: EvidenceType) => {
    setEvidenceType(nextType);
    setReferenceId('');
    setTitle('');
    setSourceModule(nextType);
  };

  const handleSelectReference = (val: string) => {
    setReferenceId(val);
    const found = currentOptions.find((o) => o.referenceId === val);
    if (found) {
      setTitle(found.defaultTitle);
      setSourceModule(found.sourceModule);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referenceId.trim() || title.trim().length < 2) return;
    setSubmitting(true);
    try {
      await onAddEvidence({
        evidenceType,
        referenceId: referenceId.trim(),
        title: title.trim(),
        description: description.trim() || undefined,
        sourceModule: sourceModule.trim() || evidenceType,
      });
      setReferenceId('');
      setTitle('');
      setDescription('');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredEvidence = useMemo(() => {
    const q = search.trim().toLowerCase();
    return caseData.evidence.filter((ev) => {
      if (typeFilter !== 'All' && ev.evidenceType !== typeFilter) return false;
      if (!q) return true;
      return (
        ev.evidenceId.toLowerCase().includes(q) ||
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.referenceId.toLowerCase().includes(q) ||
        ev.sourceModule.toLowerCase().includes(q)
      );
    });
  }, [caseData.evidence, search, typeFilter]);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
        <p>
          Evidence entries reference existing analysis records directly by ID rather than duplicating documents. Application-generated findings are analytical indicators and are not represented as independently verified forensic proof.
        </p>
      </div>

      {/* Add Evidence Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
          Link Evidence Reference
        </h3>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Evidence Type
            </label>
            <select
              value={evidenceType}
              onChange={(e) => handleTypeChange(e.target.value as EvidenceType)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {EVIDENCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Select Existing Record
            </label>
            <select
              value={referenceId}
              onChange={(e) => handleSelectReference(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              <option value="">
                {currentOptions.length === 0
                  ? `No saved ${evidenceType} records available`
                  : `Choose a ${evidenceType} record...`}
              </option>
              {currentOptions.map((opt) => (
                <option key={opt.referenceId} value={opt.referenceId}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Evidence Title
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Descriptive title for this evidence link..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="md:col-span-4">
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Relevance to investigation..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="flex items-end md:col-span-3">
            <button
              type="submit"
              disabled={!referenceId || title.trim().length < 2 || submitting}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Linking...' : 'Add Evidence'}
            </button>
          </div>
        </div>
      </form>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search evidence by ID, title, or module..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'All' | EvidenceType)}
          aria-label="Filter evidence by type"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        >
          <option value="All">All Evidence Types</option>
          {EVIDENCE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {/* Evidence List */}
      {filteredEvidence.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No Evidence Items Linked"
          description="Link wallet analyses, XAI explanations, transactions, fund-flow traces, relationship analyses, contract screenings, or notes."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3">Evidence ID</th>
                  <th className="px-4 py-3">Type & Source</th>
                  <th className="px-4 py-3">Title & Description</th>
                  <th className="px-4 py-3">Reference Status</th>
                  <th className="px-4 py-3">Added</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                {filteredEvidence.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50 dark:hover:bg-[#111827]/60">
                    <td className="px-4 py-3.5 align-top font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      {ev.evidenceId}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200">
                        {ev.evidenceType}
                      </span>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        {ev.sourceModule}
                      </p>
                    </td>
                    <td className="max-w-sm px-4 py-3.5 align-top">
                      <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{ev.title}</p>
                      {ev.description && (
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {ev.description}
                        </p>
                      )}
                      <p className="mt-1 font-mono text-[10px] text-slate-400">
                        Ref: {ev.referenceId}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      {ev.referenceStatus === 'available' ? (
                        <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Linked Record Available
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                            <AlertTriangle className="h-3 w-3" />
                            Unavailable Reference
                          </span>
                          <p className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                            {ev.unavailableReason}
                          </p>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {ev.addedAt ? formatDateTime(ev.addedAt) : '—'}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {ev.referenceStatus === 'available' && ev.targetRoute && (
                          <Link
                            to={ev.targetRoute}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            View
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ev)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-500/20 dark:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Remove Evidence Link"
        description={
          deleteTarget
            ? `Remove evidence link ${deleteTarget.evidenceId} ("${deleteTarget.title}") from this case? The original analysis record remains untouched.`
            : ''
        }
        confirmLabel="Remove Evidence"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await onRemoveEvidence(id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
