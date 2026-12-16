import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Brain,
  Calendar,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Radio,
  SearchCheck,
  ShieldAlert,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { ErrorState } from '@/components/common/ErrorState';
import {
  Skeleton,
  SkeletonCard,
  SkeletonProfile,
  SkeletonRegion,
  SkeletonTable,
} from '@/components/common/Skeleton';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { EditWatchlistModal } from '@/components/watchlist/EditWatchlistModal';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { isApiConfigured } from '@/services/api';
import { getWatchlistEntryById } from '@/services/watchlistService';
import { AnalysisHistoryItem, WatchlistEntry } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

export function WatchlistDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode } = useSettings();
  const { removeWallet } = useWatchlist();

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession) || !isApiConfigured();

  const [item, setItem] = useState<WatchlistEntry | null>(null);
  const [recentAnalyses, setRecentAnalyses] = useState<AnalysisHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getWatchlistEntryById(id, { useDemoMode: effectiveDemoMode });
      setItem(res.item);
      setRecentAnalyses(res.recentAnalyses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load watchlist wallet details.');
    } finally {
      setLoading(false);
    }
  }, [id, effectiveDemoMode]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleConfirmDelete = async () => {
    if (!item) return;
    try {
      await removeWallet(item.id);
      toast.success('Wallet removed from watchlist');
      navigate('/watchlist');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove wallet from watchlist.');
    } finally {
      setDeleteOpen(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout
        title="Watchlist Wallet Details"
        subtitle="Loading saved address profile and risk assessment history"
      >
        <SkeletonRegion label="Loading watchlist wallet details" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Skeleton height={30} width={140} borderRadius={8} />
              <Skeleton height={26} width={196} borderRadius={9999} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton height={34} width={148} borderRadius={8} />
              <Skeleton height={34} width={132} borderRadius={8} />
              <Skeleton height={34} width={120} borderRadius={8} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <SkeletonProfile variant="watchlist" className="h-full" />
            </div>
            <div className="lg:col-span-5">
              <SkeletonCard hasHeader hasBadge lines={4} hasFooter className="h-full" />
            </div>
          </div>

          <SkeletonTable rows={4} columns={5} showHeader label="Loading previous analysis history" />
        </SkeletonRegion>
      </DashboardLayout>
    );
  }

  if (error || !item) {
    return (
      <DashboardLayout title="Watchlist Wallet Details">
        <div className="space-y-4">
          <Link
            to="/watchlist"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-[#38BDF8] dark:text-[#94A3B8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Wallet Watchlist
          </Link>
          <ErrorState
            title="Watchlist Entry Unavailable"
            message={error ?? 'Could not find the requested watchlist wallet.'}
            onRetry={loadDetail}
          />
        </div>
      </DashboardLayout>
    );
  }

  const net = getNetworkMeta(item.blockchain);

  return (
    <DashboardLayout
      title={item.label || 'Watchlist Wallet Details'}
      subtitle={`Saved ${net.name} address profile and latest manual risk assessment`}
    >
      <div className="space-y-6">
        {/* Top Navigation & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/watchlist"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Watchlist
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
              <Radio className="h-3 w-3" />
              Background Monitoring – Coming Soon
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {item.latestAnalysisId && (
              <>
                <button
                  type="button"
                  onClick={() => navigate(`/results/${item.latestAnalysisId}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Open Latest Analysis
                </button>
                {item.addressType !== 'contract' && (
                  <button
                    type="button"
                    onClick={() => navigate(`/xai/${item.latestAnalysisId}`)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                  >
                    <Brain className="h-3.5 w-3.5" />
                    Open XAI Explanation
                  </button>
                )}
              </>
            )}

            <Link
              to={`/intelligence-profile?address=${encodeURIComponent(item.walletAddress)}&chain=${item.blockchain}&autorun=1`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-xs font-semibold text-[#0F766E] transition hover:bg-[#14B8A6]/20 dark:text-[#14B8A6]"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Intelligence Profile
            </Link>

            <Link
              to={`/analyze?address=${encodeURIComponent(item.walletAddress)}&chain=${item.blockchain}&autorun=1`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <SearchCheck className="h-3.5 w-3.5" />
              {item.latestAnalysis ? 'Analyze Wallet Again' : 'Analyze Wallet'}
            </Link>

            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Label &amp; Notes
            </button>

            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-500/15 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>

        {/* Overview & Latest Risk Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Wallet Metadata */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Saved Wallet Profile
              </h2>
              <span className="rounded-full border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2.5 py-0.5 text-xs font-medium text-[#14B8A6]">
                {net.name}
              </span>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                Full Wallet Address
              </span>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="break-all font-mono text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {item.walletAddress}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                  <CopyButton
                    value={item.walletAddress}
                    label="Copy full wallet address"
                    toastMessage="Wallet address copied"
                  />
                  <a
                    href={`${net.explorerBaseUrl}/address/${item.walletAddress}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in block explorer"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-[#38BDF8] transition hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#172033]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-[#94A3B8]">Custom Label</dt>
                <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {item.label || 'No label set'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-[#94A3B8]">Date Added</dt>
                <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {formatDateTime(item.addedAt)}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-[#94A3B8]">Saved Analyses</dt>
                <dd className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {item.analysisCount}
                </dd>
              </div>
            </dl>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                  Investigation Notes
                </span>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="text-[11px] font-medium text-[#38BDF8] hover:underline"
                >
                  Edit
                </button>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {item.notes || 'No notes recorded for this wallet.'}
              </p>
            </div>
          </div>

          {/* Latest Risk Assessment */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Latest Risk Assessment
            </h2>

            {item.latestAnalysis ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                      Risk Score
                    </span>
                    <p className="mt-1 font-mono text-3xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {item.latestRiskScore}
                      <span className="text-sm font-medium text-slate-400"> / 100</span>
                    </p>
                  </div>
                  {item.latestRiskCategory && (
                    <RiskBadge category={item.latestRiskCategory} size="md" />
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                    <dt className="text-slate-500 dark:text-[#94A3B8]">Latest Analysis Date</dt>
                    <dd className="mt-1 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {formatDateTime(item.latestAnalysis.analyzedAt)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                    <dt className="text-slate-500 dark:text-[#94A3B8]">Observed Transactions</dt>
                    <dd className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {item.latestAnalysis.totalTransactions}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => navigate(`/results/${item.latestAnalysis!.analysisId}`)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  <FileText className="h-4 w-4" />
                  View Full Analysis Report
                </button>
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 dark:border-[#263449] dark:bg-[#111827]">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-amber-500/10 p-2 text-amber-500">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <div>
                    <span className="inline-block rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8]">
                      Not Analyzed
                    </span>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      No analysis available yet. Analyze this wallet to view its risk assessment.
                    </p>
                  </div>
                </div>

                <Link
                  to={`/analyze?address=${encodeURIComponent(item.walletAddress)}&chain=${item.blockchain}&autorun=1`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  <SearchCheck className="h-4 w-4" />
                  Analyze Wallet Now
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Previous Analysis History */}
        <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5 dark:border-[#263449]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Previous Analysis History
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Historical risk evaluations recorded for {shortenAddress(item.walletAddress, 8, 6)}
              </p>
            </div>
            <Link
              to="/history"
              className="text-xs font-medium text-[#38BDF8] hover:underline"
            >
              View All History
            </Link>
          </div>

          {recentAnalyses.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-[#94A3B8]">
              No analysis available yet. Analyze this wallet to view its risk assessment.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3">Analyzed Date</th>
                    <th className="px-4 py-3">Risk Score</th>
                    <th className="px-4 py-3">Risk Category</th>
                    <th className="px-4 py-3">Transactions</th>
                    <th className="px-4 py-3 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                  {recentAnalyses.map((hist) => (
                    <tr
                      key={hist.analysisId}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/60"
                    >
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {formatDateTime(hist.analyzedAt)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {hist.riskScore} / 100
                      </td>
                      <td className="px-4 py-3">
                        <RiskBadge category={hist.riskCategory} />
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-[#94A3B8]">
                        {hist.totalTransactions}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/results/${hist.analysisId}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Open Result
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <EditWatchlistModal
        entry={editOpen ? item : null}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => setItem(updated)}
      />

      <ConfirmationModal
        open={deleteOpen}
        title="Remove Wallet from Watchlist"
        description={`Remove ${
          item.label || shortenAddress(item.walletAddress)
        } from your personal watchlist? Historical analysis records in Analysis History will NOT be deleted.`}
        confirmLabel="Remove Wallet"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </DashboardLayout>
  );
}
