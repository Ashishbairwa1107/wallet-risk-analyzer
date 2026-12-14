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
    <div className="wra-card overflow-hidden">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 p-5 dark:border-[#1E2D47] lg:flex-row lg:items-center">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Transaction History
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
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
              className="wra-input py-1.5 pl-8 pr-3"
            />
          </div>

          <select
            value={directionFilter}
            onChange={(e) => {
              setDirectionFilter(e.target.value as 'all' | 'incoming' | 'outgoing');
              setPage(1);
            }}
            aria-label="Filter by direction"
            className="wra-select py-1.5"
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
            className="wra-select py-1.5"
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
            <thead className="wra-table-head">
              <tr>
                <th className="px-4 py-3.5">Tx Hash</th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('timestamp')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Date &amp; Time
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">From</th>
                <th className="px-4 py-3.5">To</th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('valueEth')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Value
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">Direction</th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('blockNumber')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Block
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
              {paginated.map((tx) => (
                <tr key={tx.hash} className="wra-table-row">
                  <td className="px-4 py-3.5 font-mono text-slate-800 dark:text-slate-200">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] dark:bg-[#0D1526]">
                        {shortenAddress(tx.hash, 8, 6)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(tx.hash)}
                        title="Copy transaction hash"
                        className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-[#1E2D47] dark:hover:text-slate-200"
                      >
                        {copiedHash === tx.hash ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-slate-600 dark:text-slate-400">
                    {formatDateTime(tx.timestamp)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                    {shortenAddress(tx.from, 6, 4)}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <span>{shortenAddress(tx.to, 6, 4)}</span>
                      {tx.to && (
                        <Link
                          to={`/contracts?address=${encodeURIComponent(tx.to)}&chain=${chain}`}
                          title="Inspect recipient address as Smart Contract"
                          className="rounded p-0.5 text-slate-400 transition hover:bg-slate-200/60 hover:text-blue-600 dark:hover:bg-[#1E2D47] dark:hover:text-sky-400"
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                        </Link>
                      )}
                      {tx.flaggedCounterparty && (
                        <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 font-sans text-[10px] font-semibold text-red-600 dark:text-red-400">
                          Flagged
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 font-bold text-slate-900 tabular-nums dark:text-white">
                    {formatEth(tx.valueEth)} <span className="text-[11px] font-medium text-slate-500">{network.symbol}</span>
                  </td>
                  <td className="px-4 py-3.5">
                    {tx.direction === 'incoming' ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        <ArrowDownLeft className="h-3 w-3" />
                        Incoming
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        <ArrowUpRight className="h-3 w-3" />
                        Outgoing
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-slate-600 tabular-nums dark:text-slate-400">
                    #{tx.blockNumber.toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        tx.status === 'confirmed'
                          ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400'
                      }`}
                    >
                      {tx.status === 'confirmed' ? 'Confirmed' : 'Failed'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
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
                        className="inline-flex items-center gap-1 text-blue-600 transition hover:text-blue-500 dark:text-sky-400"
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
