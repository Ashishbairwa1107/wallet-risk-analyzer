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
        <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          <tr>
            <th className="px-4 py-3">Case ID</th>
            <th className="px-4 py-3">Case Title & Scope</th>
            <th className="px-4 py-3">Networks</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Priority</th>
            <th className="px-4 py-3">Evidence Scope</th>
            <th className="px-4 py-3">Updated</th>
            <th className="px-4 py-3 text-right">Workspace</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
          {items.map((item) => (
            <tr
              key={item.id}
              className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/60"
            >
              <td className="px-4 py-3.5 align-top font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                <Link to={`/investigations/${item.caseId}`} className="hover:underline">
                  {item.caseId}
                </Link>
              </td>
              <td className="max-w-xs px-4 py-3.5 align-top">
                <Link
                  to={`/investigations/${item.caseId}`}
                  className="font-semibold text-slate-900 hover:text-[#0284C7] dark:text-[#F8FAFC] dark:hover:text-[#38BDF8]"
                >
                  {item.title}
                </Link>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {item.investigationObjective}
                </p>
              </td>
              <td className="px-4 py-3.5 align-top">
                <div className="flex flex-wrap gap-1">
                  {item.blockchainNetworks.map((net) => (
                    <span
                      key={net}
                      className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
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
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600 dark:text-[#94A3B8]">
                  <span className="inline-flex items-center gap-1" title="Linked Wallets">
                    <Wallet className="h-3.5 w-3.5 text-slate-400" />
                    {item.counts.wallets}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Evidence & Tx Links">
                    <Link2 className="h-3.5 w-3.5 text-slate-400" />
                    {item.counts.transactions + item.counts.evidence}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Investigation Notes">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    {item.counts.notes}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3.5 align-top text-[11px] text-slate-500 dark:text-[#94A3B8]">
                <p>{formatDateShort(item.updatedAt)}</p>
                <p className="text-[10px] opacity-80">Created {formatDateShort(item.createdAt)}</p>
              </td>
              <td className="px-4 py-3.5 text-right align-top">
                <Link
                  to={`/investigations/${item.caseId}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:border-[#38BDF8] dark:hover:text-[#38BDF8]"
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
