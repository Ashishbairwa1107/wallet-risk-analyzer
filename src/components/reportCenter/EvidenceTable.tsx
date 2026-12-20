import { ExternalLink, ShieldCheck } from 'lucide-react';
import { ReportEvidenceItem } from '@/types/reportCenter';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface EvidenceTableProps {
  items: ReportEvidenceItem[];
  maxRows?: number;
}

const ORIGIN_BADGES: Record<string, { label: string; className: string }> = {
  blockchain_record: {
    label: 'Blockchain Record',
    className: 'bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-sky-300',
  },
  analytical_output: {
    label: 'Analytical Output',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  },
  investigator_note: {
    label: 'Investigator Note',
    className: 'bg-purple-100 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300',
  },
  unavailable_reference: {
    label: 'Unavailable Ref',
    className: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  },
};

export function EvidenceTable({ items, maxRows = 50 }: EvidenceTableProps) {
  if (!items || items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
        No traceable evidence items are attached to this report.
      </div>
    );
  }

  const visible = items.slice(0, maxRows);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#1E2D47]">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="wra-table-head">
            <tr>
              <th className="px-3.5 py-2.5">Evidence ID</th>
              <th className="px-3.5 py-2.5">Type</th>
              <th className="px-3.5 py-2.5">Origin Class</th>
              <th className="px-3.5 py-2.5">Reference (Tx / Wallet)</th>
              <th className="px-3.5 py-2.5">Source Record</th>
              <th className="px-3.5 py-2.5">Recorded Time</th>
              <th className="px-3.5 py-2.5">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
            {visible.map((ev) => {
              const badge =
                ORIGIN_BADGES[ev.verificationCategory] || ORIGIN_BADGES.unavailable_reference;
              const refValue = ev.transactionHash || ev.relatedWallet || ev.sourceRecordId;

              return (
                <tr key={`${ev.evidenceId}-${ev.sourceRecordId}`} className="wra-table-row">
                  <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                    {ev.evidenceId}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-700 dark:text-slate-300">
                    {ev.evidenceType}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                    >
                      {ev.verificationCategory === 'blockchain_record' && (
                        <ShieldCheck className="h-3 w-3" />
                      )}
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <span>{refValue ? shortenAddress(refValue, 8, 6) : 'Unavailable'}</span>
                      {refValue && (
                        <CopyButton
                          value={refValue}
                          label="Copy reference"
                          toastMessage="Reference copied"
                        />
                      )}
                      {ev.explorerUrl && (
                        <a
                          href={ev.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open in block explorer"
                          className="text-blue-600 hover:text-blue-500 dark:text-sky-400"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {ev.originalSource}
                  </td>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {ev.recordedTimestamp ? formatDateTime(ev.recordedTimestamp) : 'Unavailable'}
                  </td>
                  <td className="max-w-[220px] truncate px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300" title={ev.summary}>
                    {ev.summary}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {items.length > maxRows && (
        <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] text-slate-500 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-400">
          Showing {maxRows} of {items.length} evidence items in preview.
        </div>
      )}
    </div>
  );
}
