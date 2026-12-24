import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Briefcase,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  GitBranch,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { AiContextSnapshot, LlmProviderStatus } from '@/types/aiInvestigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { copyToClipboard, formatDateTime, shortenAddress } from '@/utils/formatters';
import { toast } from 'sonner';

interface ContextPanelProps {
  snapshot: AiContextSnapshot;
  llmStatus: LlmProviderStatus | null;
  availableCases: Array<{ caseId: string; title: string }>;
  onUpdateContext: (payload: {
    walletAddress: string | null;
    blockchain: BlockchainNetworkId;
    caseId: string | null;
  }) => Promise<void>;
}

const RISK_STYLE: Record<string, string> = {
  Low: 'from-emerald-500 to-teal-500',
  Medium: 'from-amber-400 to-yellow-500',
  High: 'from-orange-500 to-amber-500',
  Critical: 'from-red-600 to-rose-500',
};

export function ContextPanel({
  snapshot,
  llmStatus,
  availableCases,
  onUpdateContext,
}: ContextPanelProps) {
  const [editing, setEditing] = useState(false);
  const [walletDraft, setWalletDraft] = useState(snapshot.selectedWallet || '');
  const [chainDraft, setChainDraft] = useState<BlockchainNetworkId>(snapshot.blockchain || 'ethereum');
  const [caseDraft, setCaseDraft] = useState(snapshot.investigationCaseId || '');
  const [saving, setSaving] = useState(false);
  const [copiedWallet, setCopiedWallet] = useState(false);

  const openEditor = () => {
    setWalletDraft(snapshot.selectedWallet || '');
    setChainDraft(snapshot.blockchain || 'ethereum');
    setCaseDraft(snapshot.investigationCaseId || '');
    setEditing(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onUpdateContext({
        walletAddress: walletDraft.trim() || null,
        blockchain: chainDraft,
        caseId: caseDraft.trim() || null,
      });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyWallet = async () => {
    if (!snapshot.selectedWallet) return;
    const ok = await copyToClipboard(snapshot.selectedWallet);
    if (ok) {
      setCopiedWallet(true);
      toast.success('Wallet address copied');
      setTimeout(() => setCopiedWallet(false), 1600);
    }
  };

  const riskBarClass = snapshot.riskCategory
    ? RISK_STYLE[snapshot.riskCategory] || RISK_STYLE.Medium
    : 'from-slate-300 to-slate-400';

  return (
    <aside className="space-y-4">
      <div className="wra-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
            Investigation Context
          </h3>
          {!editing ? (
            <button
              type="button"
              onClick={openEditor}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
            >
              <Edit3 className="h-3 w-3" />
              Set Context
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2D47]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {editing ? (
          <div className="mt-3 space-y-2.5">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                Wallet Address
              </label>
              <input
                type="text"
                value={walletDraft}
                onChange={(e) => setWalletDraft(e.target.value)}
                placeholder="0x..."
                className="wra-input font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                Blockchain
              </label>
              <select
                value={chainDraft}
                onChange={(e) => setChainDraft(e.target.value as BlockchainNetworkId)}
                className="wra-select w-full text-[11px]"
              >
                <option value="ethereum">Ethereum</option>
                <option value="polygon">Polygon</option>
                <option value="arbitrum">Arbitrum</option>
                <option value="bsc">BNB Smart Chain</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                Investigation Case
              </label>
              <select
                value={caseDraft}
                onChange={(e) => setCaseDraft(e.target.value)}
                className="wra-select w-full text-[11px]"
              >
                <option value="">None selected</option>
                {availableCases.map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.caseId} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
              >
                {saving ? 'Updating...' : 'Apply Context'}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="wra-btn-secondary py-1.5"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {/* Wallet Card */}
            <div className="rounded-xl border border-amber-200/90 bg-gradient-to-br from-amber-50 to-yellow-50/60 p-3 dark:border-amber-500/30 dark:from-amber-950/30 dark:to-[#0D1526]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                  <Wallet className="h-3 w-3" />
                  Selected Wallet
                </span>
                <span className="rounded bg-white/80 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-[#131E34] dark:text-slate-300">
                  {snapshot.blockchain}
                </span>
              </div>
              {snapshot.selectedWallet ? (
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {shortenAddress(snapshot.selectedWallet, 8, 6)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyWallet}
                    className="rounded p-1 text-slate-600 hover:bg-amber-200/60 dark:text-slate-300"
                    title="Copy wallet address"
                  >
                    {copiedWallet ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  No wallet selected yet. Ask about a 0x address or set context above.
                </p>
              )}
            </div>

            {/* Risk Score Colorful Stat Card */}
            <div className="rounded-xl border border-slate-200/90 bg-white p-3 dark:border-[#263654] dark:bg-[#0D1526]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <ShieldAlert className="h-3 w-3 text-orange-500" />
                  Risk Classification
                </span>
                {snapshot.riskCategory && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-900 dark:bg-[#1E2D47] dark:text-white">
                    {snapshot.riskCategory}
                  </span>
                )}
              </div>
              {snapshot.riskScore !== null ? (
                <>
                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {snapshot.riskScore}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">/ 100</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1E2D47]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${riskBarClass}`}
                      style={{ width: `${Math.min(100, Math.max(0, snapshot.riskScore))}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                    Indicator score only — not a calibrated probability of fraud.
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  No saved analysis loaded.
                </p>
              )}
            </div>

            {/* Colorful 2-col Mini Stat Cards */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-2.5 dark:border-blue-500/25 dark:bg-blue-950/25">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-blue-800 dark:text-sky-300">
                  <Database className="h-3 w-3" />
                  Evidence
                </p>
                <p className="mt-1 text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {snapshot.availableEvidenceCount}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Verified records</p>
              </div>

              <div className="rounded-xl border border-purple-200/80 bg-purple-50/70 p-2.5 dark:border-purple-500/25 dark:bg-purple-950/25">
                <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-purple-800 dark:text-purple-300">
                  <Activity className="h-3 w-3" />
                  Model
                </p>
                <p className="mt-1 truncate font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                  {snapshot.modelVersion || 'N/A'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Active scorer</p>
              </div>
            </div>

            {/* Associated Case */}
            <div className="rounded-xl border border-pink-200/80 bg-pink-50/60 p-3 dark:border-pink-500/25 dark:bg-pink-950/20">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-pink-800 dark:text-pink-300">
                <Briefcase className="h-3 w-3" />
                Associated Case
              </span>
              {snapshot.investigationCaseId ? (
                <div className="mt-1">
                  <Link
                    to={`/investigations/${encodeURIComponent(snapshot.investigationCaseId)}`}
                    className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-900 hover:text-amber-700 dark:text-white dark:hover:text-amber-300"
                  >
                    {snapshot.investigationCaseId}
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                  {snapshot.investigationCaseTitle && (
                    <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                      {snapshot.investigationCaseTitle}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  No case linked.
                </p>
              )}
            </div>

            {/* Analysis Timestamp */}
            <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] dark:border-[#263654] dark:bg-[#0D1526]">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Clock className="h-3 w-3" />
                Latest Analysis
              </span>
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {snapshot.latestAnalysisTimestamp
                  ? formatDateTime(snapshot.latestAnalysisTimestamp)
                  : 'None'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Quick Module Links */}
      {snapshot.selectedWallet && (
        <div className="wra-card p-4">
          <h4 className="mb-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Open Evidence Modules
          </h4>
          <div className="grid grid-cols-1 gap-1.5">
            {snapshot.analysisId && (
              <Link
                to={`/results/${snapshot.analysisId}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
              >
                <span>Wallet Analysis Result</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </Link>
            )}
            <Link
              to={`/transaction-timeline/${encodeURIComponent(snapshot.selectedWallet)}?chain=${snapshot.blockchain}`}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-amber-500" />
                Transaction Timeline
              </span>
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </Link>
            <Link
              to={`/fund-flow?source=${encodeURIComponent(snapshot.selectedWallet)}&chain=${snapshot.blockchain}`}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-orange-500" />
                Fund Flow Tracing
              </span>
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </Link>
          </div>
        </div>
      )}

      {/* Privacy & LLM Status Card */}
      {llmStatus && (
        <div className="wra-card p-3.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-700 dark:text-slate-200">AI Provider</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                llmStatus.configured
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/20 text-amber-900 dark:text-amber-300'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  llmStatus.configured ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {llmStatus.configured ? `${llmStatus.provider} (${llmStatus.model})` : 'Not Configured'}
            </span>
          </div>
          <p className="mt-1.5 leading-relaxed text-slate-500 dark:text-slate-400">
            {llmStatus.externalDataNotice}
          </p>
        </div>
      )}
    </aside>
  );
}
