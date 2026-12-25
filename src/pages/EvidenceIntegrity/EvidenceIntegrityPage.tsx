import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Eye,
  FileStack,
  Hash,
  History,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ErrorState } from '@/components/common/ErrorState';
import { DemoBanner } from '@/components/common/DemoBanner';
import { CopyButton } from '@/components/common/CopyButton';
import { Pagination } from '@/components/common/Pagination';
import { TableSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import {
  EvidenceIntegrityRecord,
  EvidenceIntegrityStats,
  EvidenceVerificationEntry,
} from '@/types/evidenceIntegrity';
import {
  ALLOWED_EVIDENCE_EXTENSIONS,
  DEFAULT_MAX_FILE_BYTES,
  EVIDENCE_CATEGORIES,
  fetchAllVerificationHistory,
  formatEvidenceSize,
  listEvidenceRecords,
  shortenHash,
} from '@/services/evidenceIntegrityService';
import { IntegrityStatusBadge } from '@/components/evidenceIntegrity/IntegrityStatusBadge';
import { RegisterEvidencePanel } from '@/components/evidenceIntegrity/RegisterEvidencePanel';
import { VerifyEvidencePanel } from '@/components/evidenceIntegrity/VerifyEvidencePanel';
import { formatDateTime } from '@/utils/formatters';

type ActiveTab = 'records' | 'register' | 'verify' | 'history';

const EMPTY_STATS: EvidenceIntegrityStats = {
  totalRegistered: 0,
  totalVerified: 0,
  totalMismatches: 0,
  totalPending: 0,
  totalArchived: 0,
  totalVerificationAttempts: 0,
  totalHashesGenerated: 0,
};

export function EvidenceIntegrityPage() {
  const { useDemoMode, setUseDemoMode } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as ActiveTab) || 'records';
  const preselectId = searchParams.get('verifyId') || '';

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    ['records', 'register', 'verify', 'history'].includes(initialTab) ? initialTab : 'records'
  );

  // Evidence records state
  const [records, setRecords] = useState<EvidenceIntegrityRecord[]>([]);
  const [allRecordsForSelect, setAllRecordsForSelect] = useState<EvidenceIntegrityRecord[]>([]);
  const [stats, setStats] = useState<EvidenceIntegrityStats>(EMPTY_STATS);
  const [allowedExtensions, setAllowedExtensions] = useState<string[]>(ALLOWED_EVIDENCE_EXTENSIONS);
  const [maxFileBytes, setMaxFileBytes] = useState<number>(DEFAULT_MAX_FILE_BYTES);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortBy, setSortBy] = useState('registeredAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // History state
  const [history, setHistory] = useState<EvidenceVerificationEntry[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyStatusFilter, setHistoryStatusFilter] = useState('');
  const [historyLoading, setHistoryLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verifyTargetId, setVerifyTargetId] = useState(preselectId);

  const switchTab = (tab: ActiveTab, verifyId?: string) => {
    setActiveTab(tab);
    const next = new URLSearchParams();
    if (tab !== 'records') next.set('tab', tab);
    if (verifyId) {
      next.set('verifyId', verifyId);
      setVerifyTargetId(verifyId);
    }
    setSearchParams(next, { replace: true });
  };

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listEvidenceRecords(
        {
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          category: categoryFilter || undefined,
          fileType: fileTypeFilter || undefined,
          includeArchived,
          sortBy,
          order: sortOrder,
          page,
          limit: pageSize,
        },
        { useDemoMode }
      );
      setRecords(res.items || []);
      setTotal(res.total || 0);
      setStats(res.stats || EMPTY_STATS);
      if (res.allowedExtensions?.length) setAllowedExtensions(res.allowedExtensions);
      if (res.maxFileBytes) setMaxFileBytes(res.maxFileBytes);

      // Keep selector dropdown populated with latest records
      if (!search.trim() && !statusFilter && !categoryFilter && !fileTypeFilter && page === 1) {
        setAllRecordsForSelect(res.items || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evidence integrity records.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter, fileTypeFilter, includeArchived, sortBy, sortOrder, page, useDemoMode]);

  const loadSelectorRecords = useCallback(async () => {
    if (useDemoMode) return;
    try {
      const res = await listEvidenceRecords({ limit: 100, includeArchived: true }, { useDemoMode });
      setAllRecordsForSelect(res.items || []);
    } catch {
      // handled by main loader
    }
  }, [useDemoMode]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await fetchAllVerificationHistory(
        {
          status: historyStatusFilter || undefined,
          page: historyPage,
          limit: 15,
        },
        { useDemoMode }
      );
      setHistory(res.items || []);
      setHistoryTotal(res.total || 0);
    } catch {
      // Error state handled at page level if backend unreachable
    } finally {
      setHistoryLoading(false);
    }
  }, [historyStatusFilter, historyPage, useDemoMode]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    if (activeTab === 'verify') {
      loadSelectorRecords();
    }
    if (activeTab === 'history') {
      loadHistory();
    }
  }, [activeTab, loadSelectorRecords, loadHistory]);

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
    setPage(1);
  };

  return (
    <DashboardLayout
      title="Evidence Integrity Verification"
      subtitle="Cryptographic SHA-256 registration, verification, and audit logging for investigation reports & evidence files"
    >
      <div className="min-h-full space-y-6 rounded-2xl bg-[#F5F6F8] p-1 dark:bg-transparent sm:p-2">
        {/* Yellow Hero Banner */}
        <div className="relative overflow-hidden rounded-2xl border border-amber-300/80 bg-gradient-to-r from-[#FFC400] via-[#FFCB1A] to-amber-300 p-6 text-slate-950 shadow-sm dark:border-amber-500/40 dark:from-amber-950/60 dark:via-[#131E34] dark:to-[#131E34] dark:text-white">
          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-[#FFC400] shadow-md dark:bg-[#FFC400] dark:text-slate-950">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-950/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900 dark:bg-[#FFC400]/20 dark:text-amber-300">
                  SHA-256 Digital Evidence Module
                </span>
                <h1 className="mt-1.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                  Evidence Integrity Verification
                </h1>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-800 dark:text-slate-300">
                  Generate cryptographic SHA-256 digests from actual file bytes, preserve immutable
                  baseline hashes in MongoDB, and verify whether investigation reports or evidence
                  files have changed since registration.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => switchTab('verify')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-950/20 bg-white/90 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-white dark:border-amber-400/30 dark:bg-[#0D1526] dark:text-amber-300"
              >
                <ShieldCheck className="h-4 w-4" />
                Verify Evidence
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-[#FFC400] shadow-md transition hover:bg-slate-800 dark:bg-[#FFC400] dark:text-slate-950 dark:hover:bg-[#FFBF00]"
              >
                <ShieldPlus className="h-4 w-4" />
                Register New Evidence
              </button>
            </div>
          </div>
        </div>

        {useDemoMode && (
          <DemoBanner text="DEMO MODE ACTIVE — Evidence Integrity Verification performs real server-side SHA-256 hashing and persists records in MongoDB. Switch to API Mode to register or verify files." />
        )}

        {/* 5 Overview Statistic Cards (Real DB counts) */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatTile
            label="Registered Files"
            value={stats.totalRegistered}
            gradient="from-blue-600 to-cyan-500"
            icon={FileStack}
          />
          <StatTile
            label="Verified Intact"
            value={stats.totalVerified}
            gradient="from-emerald-600 to-green-500"
            icon={CheckCircle2}
          />
          <StatTile
            label="Mismatches"
            value={stats.totalMismatches}
            gradient="from-red-600 to-rose-500"
            icon={ShieldAlert}
          />
          <StatTile
            label="Pending Checks"
            value={stats.totalPending}
            gradient="from-amber-400 to-yellow-500"
            icon={Clock}
            darkText
          />
          <StatTile
            label="SHA-256 Hashes"
            value={stats.totalHashesGenerated}
            gradient="from-purple-600 to-indigo-500"
            icon={Hash}
          />
        </div>

        {/* Action Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
          {(
            [
              { id: 'records', label: 'Browse Evidence Records', icon: FileStack, count: stats.totalRegistered },
              { id: 'register', label: 'Register New Evidence', icon: ShieldPlus },
              { id: 'verify', label: 'Verify Existing Evidence', icon: ShieldCheck },
              { id: 'history', label: 'Verification History', icon: History, count: stats.totalVerificationAttempts },
            ] as Array<{ id: ActiveTab; label: string; icon: typeof FileStack; count?: number }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-[#FFC400] text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1A2640] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
                {typeof tab.count === 'number' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-slate-100 text-slate-600 dark:bg-[#0D1526] dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {error && (
          <ErrorState
            message={error}
            onRetry={loadRecords}
            onUseDemo={useDemoMode ? () => setUseDemoMode(false) : undefined}
          />
        )}

        {/* TAB 1: Evidence Records Table */}
        {!error && activeTab === 'records' && (
          <div className="space-y-4">
            {/* Search & Filters */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, file name, hash, case, or report..."
                  className="wra-input pl-9"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by verification status"
                  className="wra-select"
                >
                  <option value="">All Statuses</option>
                  <option value="verified">Integrity Verified</option>
                  <option value="mismatch">Integrity Mismatch</option>
                  <option value="pending">Pending Verification</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by evidence category"
                  className="wra-select"
                >
                  <option value="">All Categories</option>
                  {EVIDENCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={fileTypeFilter}
                  onChange={(e) => {
                    setFileTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by file type"
                  className="wra-select"
                >
                  <option value="">All Types</option>
                  {allowedExtensions.map((ext) => (
                    <option key={ext} value={ext}>
                      {ext.replace('.', '').toUpperCase()}
                    </option>
                  ))}
                </select>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeArchived}
                    onChange={(e) => {
                      setIncludeArchived(e.target.checked);
                      setPage(1);
                    }}
                    className="rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                  />
                  Show Archived
                </label>

                <button
                  type="button"
                  onClick={loadRecords}
                  className="wra-btn-secondary"
                  title="Refresh evidence records"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
            </div>

            {loading ? (
              <TableSkeleton rows={6} />
            ) : records.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-[#263654] dark:bg-[#131E34]">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFC400]/20 text-amber-700 dark:text-amber-300">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  No evidence integrity records found
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Register an evidence file or generate a report from the Advanced Report Center to
                  automatically record its SHA-256 digest.
                </p>
                <button
                  type="button"
                  onClick={() => switchTab('register')}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-[#FFBF00]"
                >
                  <ShieldPlus className="h-4 w-4" />
                  Register First Evidence File
                </button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="wra-table-head">
                      <tr>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('evidenceId')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            Evidence ID
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('fileName')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            File Name
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('fileSize')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            Size
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3">SHA-256 Hash</th>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('registeredAt')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            Registered
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3">Case</th>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('latestVerificationStatus')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            Status
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleSort('lastVerifiedAt')}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                          >
                            Last Verified
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        </th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                      {records.map((rec) => (
                        <tr key={rec.id} className="wra-table-row">
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                            <Link
                              to={`/evidence-integrity/${encodeURIComponent(rec.evidenceId)}`}
                              className="hover:text-amber-600 hover:underline dark:hover:text-amber-300"
                            >
                              {rec.evidenceId}
                            </Link>
                            {rec.isArchived && (
                              <div className="mt-0.5">
                                <IntegrityStatusBadge status="archived" compact />
                              </div>
                            )}
                          </td>
                          <td className="max-w-[200px] px-4 py-3">
                            <p className="truncate font-semibold text-slate-900 dark:text-white" title={rec.fileName}>
                              {rec.fileName}
                            </p>
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {rec.category}
                              {rec.reportId ? ` · ${rec.reportId}` : ''}
                              {rec.version > 1 ? ` · v${rec.version}` : ''}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                              {rec.fileExtension.replace('.', '')}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                            {formatEvidenceSize(rec.fileSize)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                className="font-mono text-[11px] text-slate-700 dark:text-slate-200"
                                title={rec.originalHash}
                              >
                                {shortenHash(rec.originalHash, 8, 6)}
                              </span>
                              <CopyButton
                                value={rec.originalHash}
                                label="Copy SHA-256 hash"
                                toastMessage="SHA-256 hash copied"
                              />
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-400">
                            {rec.registeredAt ? formatDateTime(rec.registeredAt) : '—'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            {rec.caseId ? (
                              <Link
                                to={`/investigations/${encodeURIComponent(rec.caseId)}`}
                                className="font-semibold text-blue-600 hover:underline dark:text-sky-400"
                              >
                                {rec.caseId}
                              </Link>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <IntegrityStatusBadge status={rec.latestVerificationStatus} compact />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-400">
                            {rec.lastVerifiedAt ? formatDateTime(rec.lastVerifiedAt) : 'Never'}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={`/evidence-integrity/${encodeURIComponent(rec.evidenceId)}`}
                                title="View evidence details & audit log"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-amber-400 hover:text-amber-700 dark:border-[#263654] dark:text-slate-300"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Link>
                              <button
                                type="button"
                                onClick={() => switchTab('verify', rec.evidenceId)}
                                title="Verify uploaded copy against this record"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 dark:border-[#263654] dark:text-slate-300"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={page}
                  totalItems={total}
                  pageSize={pageSize}
                  onPageChange={setPage}
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Register New Evidence */}
        {!error && activeTab === 'register' && (
          <RegisterEvidencePanel
            useDemoMode={useDemoMode}
            allowedExtensions={allowedExtensions}
            maxFileBytes={maxFileBytes}
            onRegistered={() => {
              loadRecords();
              loadSelectorRecords();
            }}
          />
        )}

        {/* TAB 3: Verify Existing Evidence */}
        {!error && activeTab === 'verify' && (
          <VerifyEvidencePanel
            records={allRecordsForSelect}
            useDemoMode={useDemoMode}
            preselectedEvidenceId={verifyTargetId}
            maxFileBytes={maxFileBytes}
            onVerified={() => {
              loadRecords();
              loadHistory();
            }}
          />
        )}

        {/* TAB 4: Verification History */}
        {!error && activeTab === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Global Verification History (Append-Only)
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Every verification attempt creates an immutable record without modifying original
                  evidence hashes.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={historyStatusFilter}
                  onChange={(e) => {
                    setHistoryStatusFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  aria-label="Filter history by status"
                  className="wra-select"
                >
                  <option value="">All Results</option>
                  <option value="verified">Integrity Verified</option>
                  <option value="mismatch">Integrity Mismatch</option>
                  <option value="not_found">Evidence Not Found</option>
                </select>
                <button type="button" onClick={loadHistory} className="wra-btn-secondary">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
            </div>

            {historyLoading ? (
              <TableSkeleton rows={5} />
            ) : history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-[#263654] dark:bg-[#131E34]">
                <History className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                  No verification history yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Upload a file in the Verify Existing Evidence tab to record your first SHA-256
                  integrity check.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="wra-table-head">
                      <tr>
                        <th className="px-4 py-3">Verification ID</th>
                        <th className="px-4 py-3">Evidence ID</th>
                        <th className="px-4 py-3">Compared File</th>
                        <th className="px-4 py-3">Calculated Hash</th>
                        <th className="px-4 py-3">Result</th>
                        <th className="px-4 py-3">Verified By</th>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                      {history.map((h) => (
                        <tr key={h.id} className="wra-table-row">
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                            {h.verificationId}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            {h.evidenceId ? (
                              <Link
                                to={`/evidence-integrity/${encodeURIComponent(h.evidenceId)}`}
                                className="font-semibold text-blue-600 hover:underline dark:text-sky-400"
                              >
                                {h.evidenceId}
                              </Link>
                            ) : (
                              <span className="text-slate-400">Unregistered</span>
                            )}
                          </td>
                          <td className="max-w-[180px] truncate px-4 py-3 font-medium text-slate-700 dark:text-slate-200" title={h.comparedFileName}>
                            {h.comparedFileName}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300" title={h.calculatedHash}>
                                {shortenHash(h.calculatedHash, 8, 6)}
                              </span>
                              <CopyButton
                                value={h.calculatedHash}
                                label="Copy calculated hash"
                                toastMessage="Calculated hash copied"
                              />
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <IntegrityStatusBadge status={h.verificationStatus} compact />
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                            {h.performedByName}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-400">
                            {h.verifiedAt ? formatDateTime(h.verifiedAt) : '—'}
                          </td>
                          <td className="max-w-[200px] truncate px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400" title={h.notes}>
                            {h.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  currentPage={historyPage}
                  totalItems={historyTotal}
                  pageSize={15}
                  onPageChange={setHistoryPage}
                />
              </div>
            )}
          </div>
        )}

        {/* Honest Cryptographic Limitations Disclaimer */}
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200/90 bg-white p-4 text-xs text-slate-600 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-400">
          <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-white">
              Important Cryptographic Scope &amp; Limitations:
            </strong>{' '}
            A matching SHA-256 hash confirms only that the compared file bytes match the digest
            recorded at registration time. It does <strong>not</strong> independently prove who
            created the file, when it was originally created, or whether the original content was
            trustworthy. Application-layer audit logs stored in MongoDB are not independently
            notarized and should not be claimed as tamper-proof or legally admissible chain of
            custody.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}

function StatTile({
  label,
  value,
  gradient,
  icon: Icon,
  darkText = false,
}: {
  label: string;
  value: number;
  gradient: string;
  icon: typeof FileStack;
  darkText?: boolean;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 shadow-sm ${gradient} ${
        darkText ? 'text-slate-950' : 'text-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p
            className={`text-[10px] font-bold uppercase tracking-wider ${
              darkText ? 'text-slate-900/75' : 'text-white/80'
            }`}
          >
            {label}
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
        </div>
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
            darkText ? 'bg-slate-950/10' : 'bg-white/20'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}
