import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowUpDown,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  Search,
} from 'lucide-react';
import { BlockchainNetworkId, TransactionRecord } from '@/types/wallet';
import {
  copyToClipboard,
  formatDateTime,
  formatEth,
  shortenAddress,
} from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/EmptyState';
import { toast } from 'sonner';

interface TransactionTableProps {
  transactions: TransactionRecord[];
  chain: BlockchainNetworkId;
  isDemo?: boolean;
}

type SortKey = 'timestamp' | 'valueEth' | 'blockNumber';

export function TransactionTable({
  transactions,
  chain,
  isDemo = false,
}: TransactionTableProps) {
  const network = getNetworkMeta(chain);
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'failed'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const pageSize = 6;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((tx) => {
        if (directionFilter !== 'all' && tx.direction !== directionFilter) return false;
        if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
        if (!q) return true;
        return (
          tx.hash.toLowerCase().includes(q) ||
          tx.from.toLowerCase().includes(q) ||
          tx.to.toLowerCase().includes(q) ||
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
  }, [transactions, search, directionFilter, statusFilter, sortKey, sortAsc]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
    setPage(1);
  };

  const handleCopy = async (hash: string) => {
    const ok = await copyToClipboard(hash);
    if (ok) {
      setCopiedHash(hash);
      toast.success('Transaction hash copied');
      setTimeout(() => setCopiedHash(null), 1500);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 dark:border-[#263449] lg:flex-row lg:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Transaction History
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            {filtered.length} matching transaction record{filtered.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[210px] flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search hash or address..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <select
            value={directionFilter}
            onChange={(e) => {
              setDirectionFilter(e.target.value as 'all' | 'incoming' | 'outgoing');
              setPage(1);
            }}
            aria-label="Filter by direction"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
          >
            <option value="all">All Directions</option>
            <option value="incoming">Incoming</option>
            <option value="outgoing">Outgoing</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'confirmed' | 'failed');
              setPage(1);
            }}
            aria-label="Filter by status"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      {paginated.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No matching transactions"
            description="Try adjusting your search query or direction/status filters."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3">Tx Hash</th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('timestamp')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-[#F8FAFC]"
                  >
                    Date & Time
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">From</th>
                <th className="px-4 py-3">To</th>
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
                <th className="px-4 py-3">Direction</th>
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
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
              {paginated.map((tx) => (
                <tr
                  key={tx.hash}
                  className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#111827]/50"
                >
                  <td className="px-4 py-3 font-mono text-slate-800 dark:text-slate-200">
                    <div className="flex items-center gap-1.5">
                      <span>{shortenAddress(tx.hash, 8, 6)}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(tx.hash)}
                        title="Copy transaction hash"
                        className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-[#263449] dark:hover:text-slate-200"
                      >
                        {copiedHash === tx.hash ? (
                          <Check className="h-3 w-3 text-[#22C55E]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                    {formatDateTime(tx.timestamp)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                    {shortenAddress(tx.from, 6, 4)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <span>{shortenAddress(tx.to, 6, 4)}</span>
                      {tx.to && (
                        <Link
                          to={`/contracts?address=${encodeURIComponent(tx.to)}&chain=${chain}`}
                          title="Inspect recipient address as Smart Contract"
                          className="rounded p-0.5 text-slate-400 hover:bg-slate-200/60 hover:text-[#38BDF8] dark:hover:bg-[#263449]"
                        >
                          <FileCode2 className="h-3 w-3" />
                        </Link>
                      )}
                      {tx.flaggedCounterparty && (
                        <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-red-500">
                          Flagged
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                    {formatEth(tx.valueEth)} {network.symbol}
                  </td>
                  <td className="px-4 py-3">
                    {tx.direction === 'incoming' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                        <ArrowDownLeft className="h-3 w-3" />
                        Incoming
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                        <ArrowUpRight className="h-3 w-3" />
                        Outgoing
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 tabular-nums dark:text-[#94A3B8]">
                    #{tx.blockNumber.toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        tx.status === 'confirmed'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'bg-red-500/10 text-red-500'
                      }`}
                    >
                      {tx.status === 'confirmed' ? 'Confirmed' : 'Failed'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isDemo ? (
                      <span
                        title="Illustrative demo hash — external explorer disabled in Demo Mode"
                        className="inline-flex cursor-not-allowed items-center gap-1 text-slate-400 dark:text-slate-600"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <a
                        href={`${network.explorerBaseUrl}/tx/${tx.hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`View on ${network.name} Explorer`}
                        className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        currentPage={page}
        totalItems={filtered.length}
        pageSize={pageSize}
        onPageChange={setPage}
      />
    </div>
  );
}
