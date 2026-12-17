import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, AlertTriangle, ArrowDownLeft, ArrowUpDown, ArrowUpRight, ExternalLink, Search, SearchCheck, ShieldAlert } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Pagination } from '@/components/common/Pagination';
import { CopyButton } from '@/components/common/CopyButton';
import { TableSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import {
  ExplorerTransactionItem,
  getExplorerTransactions,
} from '@/services/walletService';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

type SortKey = 'timestamp' | 'valueEth' | 'blockNumber';
type DirectionFilter = 'all' | 'incoming' | 'outgoing';
type StatusFilter = 'all' | 'confirmed' | 'failed';

function parseDirectionParam(raw: string | null): { value: DirectionFilter; valid: boolean } {
  if (!raw) return { value: 'all', valid: true };
  const norm = raw.trim().toLowerCase();
  if (norm === 'all' || norm === 'incoming' || norm === 'outgoing') {
    return { value: norm, valid: true };
  }
  return { value: 'all', valid: false };
}

function parseStatusParam(raw: string | null): { value: StatusFilter; valid: boolean } {
  if (!raw) return { value: 'all', valid: true };
  const norm = raw.trim().toLowerCase();
  if (norm === 'all' || norm === 'confirmed' || norm === 'failed') {
    return { value: norm, valid: true };
  }
  return { value: 'all', valid: false };
}

function parseFlaggedParam(
  flaggedRaw: string | null,
  filterRaw: string | null
): { value: boolean; validFlagged: boolean; validFilter: boolean } {
  let value = false;
  let validFlagged = true;
  let validFilter = true;

  if (flaggedRaw !== null) {
    const norm = flaggedRaw.trim().toLowerCase();
    if (norm === 'true' || norm === '1') {
      value = true;
    } else if (norm === 'false' || norm === '0' || norm === '') {
      value = false;
    } else {
      validFlagged = false;
    }
  }

  if (filterRaw !== null) {
    const norm = filterRaw.trim().toLowerCase();
    if (norm === 'flagged' || norm === 'suspicious') {
      value = true;
    } else if (norm === 'all' || norm === '') {
      // keep flaggedRaw
    } else {
      validFilter = false;
    }
  }

  return { value, validFlagged, validFilter };
}

export function TransactionExplorerPage() {
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const [transactions, setTransactions] = useState<ExplorerTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>(
    () => parseDirectionParam(searchParams.get('direction')).value
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => parseStatusParam(searchParams.get('status')).value
  );
  const [flaggedOnly, setFlaggedOnly] = useState<boolean>(
    () => parseFlaggedParam(searchParams.get('flagged'), searchParams.get('filter')).value
  );
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedTx, setSelectedTx] = useState<ExplorerTransactionItem | null>(null);
  const pageSize = 10;

  useEffect(() => {
    const rawDir = searchParams.get('direction');
    const rawStatus = searchParams.get('status');
    const rawFlagged = searchParams.get('flagged');
    const rawFilter = searchParams.get('filter');

    const dirParsed = parseDirectionParam(rawDir);
    const statusParsed = parseStatusParam(rawStatus);
    const flaggedParsed = parseFlaggedParam(rawFlagged, rawFilter);

    setDirectionFilter(dirParsed.value);
    setStatusFilter(statusParsed.value);
    setFlaggedOnly(flaggedParsed.value);
    setSearch(searchParams.get('search') ?? '');
    setPage(1);

    if (
      (rawDir !== null && !dirParsed.valid) ||
      (rawStatus !== null && !statusParsed.valid) ||
      !flaggedParsed.validFlagged ||
      !flaggedParsed.validFilter
    ) {
      const next = new URLSearchParams(searchParams);
      if (rawDir !== null && !dirParsed.valid) next.delete('direction');
      if (rawStatus !== null && !statusParsed.valid) next.delete('status');
      if (!flaggedParsed.validFlagged) next.delete('flagged');
      if (!flaggedParsed.validFilter) next.delete('filter');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const updateDirection = (val: DirectionFilter) => {
    setDirectionFilter(val);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (val === 'all') next.delete('direction');
    else next.set('direction', val);
    setSearchParams(next);
  };

  const updateStatus = (val: StatusFilter) => {
    setStatusFilter(val);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (val === 'all') next.delete('status');
    else next.set('status', val);
    setSearchParams(next);
  };

  const toggleFlaggedOnly = () => {
    const nextVal = !flaggedOnly;
    setFlaggedOnly(nextVal);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    next.delete('filter');
    if (nextVal) next.set('flagged', 'true');
    else next.delete('flagged');
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearch('');
    setDirectionFilter('all');
    setStatusFilter('all');
    setFlaggedOnly(false);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    next.delete('search');
    next.delete('direction');
    next.delete('status');
    next.delete('flagged');
    next.delete('filter');
    setSearchParams(next);
  };

  const loadTransactions = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getExplorerTransactions({
        useDemoMode,
        thresholds: settings.riskThresholds,
      });
      setTransactions(data);
      const targetTxHash = searchParams.get('txHash')?.trim().toLowerCase();
      const matchedTx = targetTxHash
        ? data.find((tx) => tx.hash.toLowerCase() === targetTxHash) ?? null
        : null;
      setSelectedTx((prev) => matchedTx ?? prev ?? data[0] ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load observed transactions.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTransactions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDemoMode, settings.riskThresholds]);

  useEffect(() => {
    const targetTxHash = searchParams.get('txHash')?.trim().toLowerCase();
    if (!targetTxHash || transactions.length === 0) return;
    const matchedTx = transactions.find((tx) => tx.hash.toLowerCase() === targetTxHash);
    if (matchedTx) {
      setSelectedTx(matchedTx);
    }
  }, [searchParams, transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (directionFilter !== 'all' && tx.direction !== directionFilter) return false;
        if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
        if (flaggedOnly && !tx.flaggedCounterparty) return false;
        if (!q) return true;
        return (
          tx.hash.toLowerCase().includes(q) ||
          tx.from.toLowerCase().includes(q) ||
          tx.to.toLowerCase().includes(q) ||
          tx.walletAddress.toLowerCase().includes(q) ||
          (tx.counterpartyLabel ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'timestamp') {
          cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
        } else if (sortKey === 'valueEth') {
          cmp = a.valueEth - b.valueEth;
        } else {
          cmp = a.blockNumber - b.blockNumber;
        }
        return sortAsc ? cmp : -cmp;
      });
  }, [transactions, search, directionFilter, statusFilter, flaggedOnly, sortKey, sortAsc]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const summary = useMemo(() => {
    const totalEth = filtered.reduce((acc, tx) => acc + tx.valueEth, 0);
    const incomingCount = filtered.filter((tx) => tx.direction === 'incoming').length;
    const outgoingCount = filtered.filter((tx) => tx.direction === 'outgoing').length;
    const flaggedCount = filtered.filter((tx) => tx.flaggedCounterparty).length;
    return { totalEth, incomingCount, outgoingCount, flaggedCount };
  }, [filtered]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
    setPage(1);
  };

  return (
    <DashboardLayout
      title="Transaction Explorer"
      subtitle="Search, filter, and inspect observed transfers across evaluated wallets"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={ArrowLeftRight}
          badge="Transaction Explorer"
          title="Observed Blockchain Transfer Explorer"
          description="Search, filter, and inspect confirmed or failed transfers across evaluated wallets and flagged counterparties."
          accent="cyan"
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA — Transactions shown below originate from illustrative demo profiles and local analyses. Explorer links are disabled for demo hashes." />
        )}

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white p-4 shadow-card dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-[#131E34]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              Matching Transfers
            </span>
            <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {filtered.length}
            </p>
          </div>
          <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-white p-4 shadow-card dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-[#131E34]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-300">
              Aggregate Value
            </span>
            <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {formatEth(summary.totalEth, 2)}{' '}
              <span className="text-xs font-medium text-slate-500">ETH</span>
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-white p-4 shadow-card dark:border-emerald-500/25 dark:from-emerald-950/30 dark:via-[#131E34] dark:to-[#131E34]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Direction Split
            </span>
            <p className="mt-1.5 text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
              <span className="text-emerald-600 dark:text-emerald-400">{summary.incomingCount} in</span> /{' '}
              <span className="text-amber-600 dark:text-amber-400">{summary.outgoingCount} out</span>
            </p>
          </div>
          <div className="rounded-2xl border border-red-200/80 bg-gradient-to-br from-red-50/80 via-white to-white p-4 shadow-card dark:border-red-500/25 dark:from-red-950/30 dark:via-[#131E34] dark:to-[#131E34]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
              Flagged Interactions
            </span>
            <p className="mt-1.5 text-2xl font-extrabold text-red-600 tabular-nums dark:text-red-400">
              {summary.flaggedCount}
            </p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="wra-card grid grid-cols-1 gap-3 p-4 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search by transaction hash or address"
              placeholder="Search tx hash (0x...), from/to address, or label..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={directionFilter}
              onChange={(e) => updateDirection(e.target.value as DirectionFilter)}
              aria-label="Filter by transfer direction"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="all">All Directions</option>
              <option value="incoming">Incoming Only</option>
              <option value="outgoing">Outgoing Only</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => updateStatus(e.target.value as StatusFilter)}
              aria-label="Filter by execution status"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="all">All Statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="failed">Failed / Reverted</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 lg:col-span-3">
            <button
              type="button"
              onClick={toggleFlaggedOnly}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                flaggedOnly
                  ? 'border-red-500/40 bg-red-500/10 text-red-500'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {flaggedOnly ? 'Flagged Only' : 'All Counterparties'}
            </button>

            <Link
              to="/analyze"
              className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <SearchCheck className="h-3.5 w-3.5" />
              Scan
            </Link>
          </div>
        </div>

        {/* Main Explorer Grid */}
        {error ? (
          <ErrorState
            message={error}
            onRetry={loadTransactions}
            onUseDemo={() => setUseDemoMode(true)}
          />
        ) : loading ? (
          <TableSkeleton rows={8} />
        ) : paginated.length === 0 ? (
          <EmptyState
            title="No matching transactions found"
            description="Adjust your hash search or direction filters, or analyze a wallet to populate transaction records."
            action={
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
              >
                Reset Filters
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="wra-card overflow-hidden xl:col-span-8">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="wra-table-head">
                    <tr>
                      <th className="px-4 py-3">Tx Hash</th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('timestamp')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC]"
                        >
                          Timestamp
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">From / To</th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('valueEth')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC]"
                        >
                          Value
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleSort('blockNumber')}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC]"
                        >
                          Block
                          <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right">Explorer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                    {paginated.map((tx) => {
                      const net = getNetworkMeta(tx.chain);
                      const isDemo = tx.dataSource === 'demo';
                      const isSelected = selectedTx?.hash === tx.hash;
                      return (
                        <tr
                          key={`${tx.analysisId}-${tx.hash}`}
                          onClick={() => setSelectedTx(tx)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-cyan-50/90 dark:bg-cyan-500/12'
                              : 'wra-table-row'
                          }`}
                        >
                          <td className="px-4 py-3 font-mono text-slate-900 dark:text-[#F8FAFC]">
                            <div className="flex items-center gap-1.5">
                              <span>{shortenAddress(tx.hash, 8, 6)}</span>
                              {tx.flaggedCounterparty && (
                                <AlertTriangle className="h-3.5 w-3.5 text-[#EF4444]" />
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                            {formatDateTime(tx.timestamp)}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            <div>From: {shortenAddress(tx.from, 6, 4)}</div>
                            <div className="text-slate-500 dark:text-[#94A3B8]">
                              To: {shortenAddress(tx.to, 6, 4)}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                              {formatEth(tx.valueEth)} {net.symbol}
                            </div>
                            <div className="mt-0.5">
                              {tx.direction === 'incoming' ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-500">
                                  <ArrowDownLeft className="h-3 w-3" /> Incoming
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-500">
                                  <ArrowUpRight className="h-3 w-3" /> Outgoing
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-[#94A3B8]">
                            #{tx.blockNumber.toLocaleString()}
                          </td>
                          <td
                            className="px-4 py-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isDemo ? (
                              <span
                                title="Illustrative demo hash — external explorer disabled"
                                className="inline-flex cursor-not-allowed items-center text-slate-400 dark:text-slate-600"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              <a
                                href={`${net.explorerBaseUrl}/tx/${tx.hash}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Open on ${net.name}`}
                                className="inline-flex items-center text-[#38BDF8] hover:underline"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={page}
                totalItems={filtered.length}
                pageSize={pageSize}
                onPageChange={setPage}
              />
            </div>

            {/* Transaction Detail Inspector */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] xl:col-span-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Transaction Inspector
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                Click any row to inspect full addresses, block metadata, and linked wallet analysis
              </p>

              {selectedTx ? (
                <div className="mt-4 space-y-3.5 text-xs">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                        Transaction Hash
                      </span>
                      <CopyButton
                        value={selectedTx.hash}
                        label="Copy transaction hash"
                        toastMessage="Transaction hash copied"
                      />
                    </div>
                    <p className="mt-1 break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                      {selectedTx.hash}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Value</span>
                      <p className="mt-1 text-base font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {formatEth(selectedTx.valueEth)}{' '}
                        {getNetworkMeta(selectedTx.chain).symbol}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Block Number</span>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        #{selectedTx.blockNumber.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-[#94A3B8]">From Address</span>
                        <CopyButton
                          value={selectedTx.from}
                          label="Copy sender address"
                          toastMessage="Sender address copied"
                        />
                      </div>
                      <p className="mt-1 break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                        {selectedTx.from}
                      </p>
                    </div>
                    <div className="border-t border-slate-200 pt-2 dark:border-[#263449]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-[#94A3B8]">To Address</span>
                        <CopyButton
                          value={selectedTx.to}
                          label="Copy recipient address"
                          toastMessage="Recipient address copied"
                        />
                      </div>
                      <p className="mt-1 break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                        {selectedTx.to}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3 dark:border-[#263449]">
                    <span className="text-slate-500 dark:text-[#94A3B8]">Timestamp</span>
                    <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                      {formatDateTime(selectedTx.timestamp)}
                    </span>
                  </div>

                  {selectedTx.counterpartyLabel && (
                    <div
                      className={`rounded-lg border p-3 ${
                        selectedTx.flaggedCounterparty
                          ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
                      }`}
                    >
                      <span className="font-semibold">Counterparty Label:</span>{' '}
                      {selectedTx.counterpartyLabel}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 pt-1">
                    <Link
                      to={`/results/${selectedTx.analysisId}`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                    >
                      Open Parent Wallet Analysis
                    </Link>

                    {selectedTx.dataSource !== 'demo' && (
                      <a
                        href={`${getNetworkMeta(selectedTx.chain).explorerBaseUrl}/tx/${selectedTx.hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Inspect on Block Explorer
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-500 dark:text-[#94A3B8]">
                  Select a transaction row to view details.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
