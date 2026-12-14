import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Link2, Wallet } from 'lucide-react';
import { InvestigationListItem } from '@/types/investigation';
import { CasePriorityBadge, CaseStatusBadge } from './CaseBadges';
import { formatDateShort } from '@/utils/formatters';

interface InvestigationTableProps {
  items: InvestigationListItem[];
}

export function InvestigationTable({ items }: InvestigationTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] text-left text-xs">
        <thead className="wra-table-head">
          <tr>
            <th className="px-4 py-3.5">Case ID</th>
            <th className="px-4 py-3.5">Case Title &amp; Scope</th>
            <th className="px-4 py-3.5">Networks</th>
            <th className="px-4 py-3.5">Status</th>
            <th className="px-4 py-3.5">Priority</th>
            <th className="px-4 py-3.5">Evidence Scope</th>
            <th className="px-4 py-3.5">Updated</th>
            <th className="px-4 py-3.5 text-right">Workspace</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
          {items.map((item) => (
            <tr key={item.id} className="wra-table-row">
              <td className="px-4 py-3.5 align-top font-mono text-xs font-bold text-pink-600 dark:text-pink-400">
                <Link to={`/investigations/${item.caseId}`} className="hover:underline">
                  {item.caseId}
                </Link>
              </td>
              <td className="max-w-xs px-4 py-3.5 align-top">
                <Link
                  to={`/investigations/${item.caseId}`}
                  className="font-bold text-slate-900 transition hover:text-pink-600 dark:text-white dark:hover:text-pink-400"
                >
                  {item.title}
                </Link>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {item.investigationObjective}
                </p>
              </td>
              <td className="px-4 py-3.5 align-top">
                <div className="flex flex-wrap gap-1">
                  {item.blockchainNetworks.map((net) => (
                    <span
                      key={net}
                      className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
                    >
                      {net}
                    </span>
                  ))}
                </div>
              </td>
              <td className="px-4 py-3.5 align-top">
                <CaseStatusBadge status={item.status} />
              </td>
              <td className="px-4 py-3.5 align-top">
                <CasePriorityBadge priority={item.priority} />
              </td>
              <td className="px-4 py-3.5 align-top">
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1" title="Linked Wallets">
                    <Wallet className="h-3.5 w-3.5 text-blue-500 dark:text-sky-400" />
                    {item.counts.wallets}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Evidence & Tx Links">
                    <Link2 className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-400" />
                    {item.counts.transactions + item.counts.evidence}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Investigation Notes">
                    <FileText className="h-3.5 w-3.5 text-pink-500 dark:text-pink-400" />
                    {item.counts.notes}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3.5 align-top text-[11px] text-slate-500 dark:text-slate-400">
                <p className="font-medium text-slate-700 dark:text-slate-300">
                  {formatDateShort(item.updatedAt)}
                </p>
                <p className="text-[10px] opacity-80">Created {formatDateShort(item.createdAt)}</p>
              </td>
              <td className="px-4 py-3.5 text-right align-top">
                <Link
                  to={`/investigations/${item.caseId}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-pink-200/80 bg-pink-50/70 px-3 py-1.5 text-xs font-semibold text-pink-700 transition hover:border-pink-400 hover:bg-pink-100/80 dark:border-pink-500/30 dark:bg-pink-500/10 dark:text-pink-300 dark:hover:bg-pink-500/20"
                >
                  Open
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
