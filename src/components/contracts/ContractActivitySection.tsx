import { Activity, ExternalLink } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ContractAnalysisResult } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface ContractActivitySectionProps {
  result: ContractAnalysisResult;
}

export function ContractActivitySection({ result }: ContractActivitySectionProps) {
  const { theme } = useTheme();
  const network = getNetworkMeta(result.blockchain);
  const summary = result.activitySummary;
  const observations = result.activityFindings || [];
  const timeline = summary?.timeline || [];

  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#38BDF8]" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              5. Suspicious Contract Behavior & Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              On-chain behavioral observations (distinct from static code vulnerabilities; unusual activity does not prove malicious intent)
            </p>
          </div>
        </div>
        {summary?.provider && (
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
            Provider: {summary.provider}
          </span>
        )}
      </div>

      {/* Activity KPIs */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Observed Txs</span>
          <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {summary?.totalObservedTx ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Failed Txs</span>
          <p className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-300">
            {summary?.failedTxCount ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Unique Interactors</span>
          <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {summary?.uniqueInteractors ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">ERC-20 Transfers</span>
          <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {summary?.tokenTransferCount ?? 0}
          </p>
        </div>
      </div>

      {/* Transaction Timeline Chart */}
      {timeline.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
          <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            Contract Interaction Timeline (Total vs Failed)
          </p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="date" tick={{ fill: tickColor, fontSize: 11 }} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                    borderColor: gridColor,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="txCount" name="Total Txs" fill="#38BDF8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="failedCount" name="Failed Txs" fill="#F59E0B" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Behavioral Observations List */}
      <div className="mt-4 space-y-3">
        {observations.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
            {summary?.statusNote || 'No behavioral observations available for this contract.'}
          </p>
        ) : (
          observations.map((obs) => (
            <div
              key={obs.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-[#263449] dark:bg-[#111827]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                    On-Chain Behavioral Observation
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {obs.activityName}
                  </span>
                </div>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200">
                  {obs.severity}
                </span>
              </div>
              <p className="mt-2 text-slate-600 dark:text-[#94A3B8]">{obs.explanation}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {obs.involvedWalletAddress && (
                  <span>
                    Involved Address:{' '}
                    <code className="font-mono text-slate-700 dark:text-slate-200">
                      {shortenAddress(obs.involvedWalletAddress, 6, 4)}
                    </code>
                  </span>
                )}
                {obs.transactionValue !== null && obs.transactionValue !== undefined && (
                  <span>
                    Value: <strong className="text-slate-700 dark:text-slate-200">{obs.transactionValue} {obs.asset}</strong>
                  </span>
                )}
                {obs.timestamp && <span>Timestamp: {formatDateTime(obs.timestamp)}</span>}
                {obs.transactionHash && result.dataSource !== 'demo' && (
                  <a
                    href={`${network.explorerBaseUrl}/tx/${obs.transactionHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                  >
                    Tx: {shortenAddress(obs.transactionHash, 6, 4)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
