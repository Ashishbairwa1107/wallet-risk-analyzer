import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BookmarkPlus,
  Brain,
  Clock,
  ExternalLink,
  FileCode2,
  FileText,
  GitBranch,
  Info,
  Repeat,
  Search,
  SearchCheck,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  BlockchainNetworkId,
  ConnectedWalletRiskIndicator,
  DetectedRelationshipPattern,
  RelationshipNetworkSummary,
  RelationshipRiskDisplayCategory,
  RepeatedRelationshipRecord,
  SharedCounterpartyRecord,
} from '@/types/wallet';
import { EmptyState } from '@/components/common/EmptyState';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

function RiskDisplayBadge({
  category,
  score,
}: {
  category: RelationshipRiskDisplayCategory;
  score?: number | null;
}) {
  if (category === 'Not Analyzed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
        Not Analyzed
      </span>
    );
  }
  return <RiskBadge category={category} score={score ?? undefined} />;
}

/* -------------------------------------------------------------------------- */
/* 1. Shared Counterparty Detection                                           */
/* -------------------------------------------------------------------------- */

export function SharedCounterpartiesSection({
  sharedCounterparties,
  onSelectWallet,
}: {
  sharedCounterparties: SharedCounterpartyRecord[];
  onSelectWallet: (addr: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sharedCounterparties.filter((row) => {
      if (riskFilter !== 'All' && row.existingRiskCategory !== riskFilter) return false;
      if (
        q &&
        !row.walletA.includes(q) &&
        !row.walletB.includes(q) &&
        !row.sharedCounterparty.includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sharedCounterparties, search, riskFilter]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449] lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Shared Counterparty Detection
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Identifies pairs of wallets interacting with the same third-party address. Shared counterparties do not imply common ownership or malicious activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter address..."
              aria-label="Filter shared counterparties"
              className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 font-mono text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            aria-label="Filter shared counterparties by risk"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
          >
            <option value="All">All Counterparty Risks</option>
            <option value="Critical">Critical Risk</option>
            <option value="High">High Risk</option>
            <option value="Medium">Medium Risk</option>
            <option value="Low">Low Risk</option>
            <option value="Not Analyzed">Not Analyzed</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No Shared Counterparties Found"
            description={
              sharedCounterparties.length === 0
                ? 'No overlapping third-party counterparties were observed at this depth (try 2 or 3 hops if currently at depth 1).'
                : 'No shared counterparties match your active filter.'
            }
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
                <th className="py-2.5 pr-3">Wallet A</th>
                <th className="py-2.5 pr-3">Wallet B</th>
                <th className="py-2.5 pr-3">Shared Counterparty</th>
                <th className="py-2.5 pr-3">Interaction Count</th>
                <th className="py-2.5 pr-3">Direction &amp; Volume</th>
                <th className="py-2.5 pr-3">Last Interaction</th>
                <th className="py-2.5">Existing Risk Category</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#263449]">
              {filtered.slice(0, 50).map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/60">
                  <td className="py-3 pr-3 font-mono">
                    <button
                      type="button"
                      onClick={() => onSelectWallet(row.walletA)}
                      className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                    >
                      {shortenAddress(row.walletA)}
                    </button>
                  </td>
                  <td className="py-3 pr-3 font-mono">
                    <button
                      type="button"
                      onClick={() => onSelectWallet(row.walletB)}
                      className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                    >
                      {shortenAddress(row.walletB)}
                    </button>
                  </td>
                  <td className="py-3 pr-3 font-mono font-semibold">
                    <button
                      type="button"
                      onClick={() => onSelectWallet(row.sharedCounterparty)}
                      className="text-slate-900 hover:text-[#38BDF8] hover:underline dark:text-[#F8FAFC]"
                    >
                      {shortenAddress(row.sharedCounterparty)}
                    </button>
                  </td>
                  <td className="py-3 pr-3">
                    <span className="font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {row.interactionCount}
                    </span>
                    <span className="ml-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      (A: {row.walletAInteractions.total}, B: {row.walletBInteractions.total})
                    </span>
                  </td>
                  <td className="py-3 pr-3">
                    <p className="font-medium text-slate-800 dark:text-slate-200">{row.direction}</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      In to C: {row.incomingInteractions} · Out from C: {row.outgoingInteractions}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {row.volumeByAsset.slice(0, 3).map((v) => (
                        <span
                          key={`${row.id}-${v.assetType}-${v.symbol}`}
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {formatEth(v.totalVolume, 4)} {v.symbol}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 pr-3 text-slate-600 dark:text-[#94A3B8]">
                    {row.lastInteractionAt ? formatDateTime(row.lastInteractionAt) : 'Unavailable'}
                  </td>
                  <td className="py-3">
                    <RiskDisplayBadge
                      category={row.existingRiskCategory}
                      score={row.existingRiskScore}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Repeated Transaction Relationships                                      */
/* -------------------------------------------------------------------------- */

export function RepeatedRelationshipsSection({
  repeatedRelationships,
  onSelectWallet,
}: {
  repeatedRelationships: RepeatedRelationshipRecord[];
  onSelectWallet: (addr: string) => void;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <Repeat className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Repeated &amp; Reciprocal Transaction Relationships
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
          Tracks repeated transfers, reciprocal activity, timing intervals, and configurable behavioral indicators. Normal repeated transactions without secondary indicators are not labeled suspicious.
        </p>
      </div>

      {repeatedRelationships.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No Repeated Wallet-Pair Relationships"
            description="No wallet pairs met the configured repetition or reciprocal interaction thresholds in the retrieved transactions."
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
                <th className="py-2.5 pr-3">Wallet Pair</th>
                <th className="py-2.5 pr-3">Confirmed Txs</th>
                <th className="py-2.5 pr-3">Timing &amp; Frequency</th>
                <th className="py-2.5 pr-3">Volume (Per Asset)</th>
                <th className="py-2.5 pr-3">Behavioral Indicators</th>
                <th className="py-2.5">Evidence Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#263449]">
              {repeatedRelationships.slice(0, 50).map((rel) => (
                <tr key={rel.pairKey} className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/60">
                  <td className="py-3 pr-3 font-mono">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectWallet(rel.walletA)}
                        className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        {shortenAddress(rel.walletA)}
                      </button>
                      <span className="text-slate-400">{rel.isReciprocal ? '⇄' : '—'}</span>
                      <button
                        type="button"
                        onClick={() => onSelectWallet(rel.walletB)}
                        className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        {shortenAddress(rel.walletB)}
                      </button>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      A→B: {rel.aToBCount} · B→A: {rel.bToACount}
                      {rel.failedCount > 0 ? ` · ${rel.failedCount} failed` : ''}
                    </p>
                  </td>
                  <td className="py-3 pr-3 font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                    {rel.transactionCount}
                  </td>
                  <td className="py-3 pr-3 text-[11px] text-slate-600 dark:text-[#94A3B8]">
                    <p>
                      {rel.frequencyPerDay !== null ? `${rel.frequencyPerDay} tx/day` : 'Insufficient timestamps'}
                    </p>
                    <p>
                      {rel.averageIntervalSeconds !== null
                        ? `Avg: ${rel.averageIntervalSeconds}s · Min: ${rel.minIntervalSeconds}s`
                        : 'Interval unavailable'}
                    </p>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="flex flex-wrap gap-1">
                      {rel.volumeByAsset.slice(0, 3).map((v) => (
                        <span
                          key={`${rel.pairKey}-${v.assetType}-${v.symbol}`}
                          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-[#111827] dark:text-slate-300"
                        >
                          {formatEth(v.totalVolume, 4)} {v.symbol}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    {rel.indicatorFlags.length === 0 ? (
                      <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        No anomaly indicators
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {rel.indicatorFlags.map((flag) => (
                          <span
                            key={flag}
                            className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                          >
                            {flag}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3 max-w-xs text-[11px] text-slate-600 dark:text-[#94A3B8]">
                    {rel.evidenceSummary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Common Interaction Pattern Analysis                                     */
/* -------------------------------------------------------------------------- */

export function InteractionPatternsSection({
  detectedPatterns,
  blockchain,
  onSelectWallet,
}: {
  detectedPatterns: DetectedRelationshipPattern[];
  blockchain: BlockchainNetworkId;
  onSelectWallet: (addr: string) => void;
}) {
  const network = getNetworkMeta(blockchain);

  const severityStyle = (sev: 'Low' | 'Medium' | 'High') => {
    if (sev === 'High') {
      return 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400';
    }
    if (sev === 'Medium') {
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    }
    return 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300';
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Common Interaction Pattern Analysis
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
          Deterministic multi-wallet interaction patterns supported strictly by retrieved transaction references and measured metrics.
        </p>
      </div>

      {detectedPatterns.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No Interaction Patterns Triggered"
            description="No multi-wallet patterns exceeded the configured detection thresholds in the observed transaction dataset."
          />
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {detectedPatterns.map((pattern) => (
            <div
              key={pattern.patternId}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {pattern.patternName}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    {pattern.patternType.replace(/_/g, ' ')}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${severityStyle(pattern.severity)}`}
                >
                  {pattern.severity} Indicator
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {pattern.detectionReason}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {pattern.involvedWallets.map((w) => (
                  <button
                    key={`${pattern.patternId}-${w}`}
                    type="button"
                    onClick={() => onSelectWallet(w)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-[#0284C7] hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-[#38BDF8]"
                  >
                    {shortenAddress(w)}
                  </button>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] dark:border-[#263449] dark:bg-[#172033]">
                <div>
                  <span className="text-slate-500 dark:text-[#94A3B8]">First Observed</span>
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {pattern.firstObservedAt ? formatDateTime(pattern.firstObservedAt) : 'Unavailable'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Last Observed</span>
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {pattern.lastObservedAt ? formatDateTime(pattern.lastObservedAt) : 'Unavailable'}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                <span className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Evidence: {pattern.evidenceCoverage.confirmedTxCount} confirmed tx (
                  {pattern.evidenceCoverage.timestampedTxCount} timestamped)
                </span>

                {pattern.relatedTxHashes.length > 0 && (
                  <div className="flex items-center gap-2">
                    {pattern.relatedTxHashes.slice(0, 2).map((hash) => (
                      <a
                        key={hash}
                        href={`${network.explorerBaseUrl}/tx/${hash}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        {shortenAddress(hash, 6, 4)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Connected-Wallet Risk Indicators Table                                  */
/* -------------------------------------------------------------------------- */

export function ConnectedWalletRiskTableSection({
  riskIndicators,
  rootWalletAddress,
  blockchain,
  onSelectWallet,
  onAddToWatchlist,
}: {
  riskIndicators: ConnectedWalletRiskIndicator[];
  rootWalletAddress: string;
  blockchain: BlockchainNetworkId;
  onSelectWallet: (addr: string) => void;
  onAddToWatchlist: (addr: string, isContract: boolean) => void;
}) {
  const navigate = useNavigate();
  const [riskFilter, setRiskFilter] = useState<string>('All');

  const filtered = useMemo(() => {
    if (riskFilter === 'All') return riskIndicators;
    return riskIndicators.filter((r) => r.existingRiskCategory === riskFilter);
  }, [riskIndicators, riskFilter]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449] sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#38BDF8]" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Connected-Wallet Risk Indicators
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Integrates existing WalletAnalysis records. Unanalyzed wallets are explicitly marked &ldquo;Not Analyzed&rdquo; and never assumed Low Risk.
          </p>
        </div>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          aria-label="Filter connected wallets by existing risk"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        >
          <option value="All">All Wallets ({riskIndicators.length})</option>
          <option value="Critical">Critical Risk</option>
          <option value="High">High Risk</option>
          <option value="Medium">Medium Risk</option>
          <option value="Low">Low Risk</option>
          <option value="Not Analyzed">Not Analyzed</option>
        </select>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
              <th className="py-2.5 pr-3">Wallet Address</th>
              <th className="py-2.5 pr-3">Existing Risk</th>
              <th className="py-2.5 pr-3">Txs (In / Out)</th>
              <th className="py-2.5 pr-3">Connected / Shared</th>
              <th className="py-2.5 pr-3">Relationship Indicators</th>
              <th className="py-2.5 pr-3">Last Analyzed</th>
              <th className="py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#263449]">
            {filtered.map((item) => (
              <tr
                key={item.walletAddress}
                className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/60"
              >
                <td className="py-3 pr-3 font-mono">
                  <button
                    type="button"
                    onClick={() => onSelectWallet(item.walletAddress)}
                    className="font-semibold text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                  >
                    {item.shortAddress}
                  </button>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-[#94A3B8]">
                    <span>{item.role === 'root' ? 'Root' : `Hop ${item.hopDistance ?? 1}`}</span>
                    {item.isContract && (
                      <span className="rounded bg-teal-500/15 px-1.5 py-0.2 text-teal-700 dark:text-teal-300">
                        Contract
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 pr-3">
                  <RiskDisplayBadge
                    category={item.existingRiskCategory}
                    score={item.existingRiskScore}
                  />
                </td>
                <td className="py-3 pr-3 tabular-nums text-slate-800 dark:text-slate-200">
                  <span className="font-semibold">{item.totalTransactions}</span>
                  <span className="ml-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    ({item.incomingTransactions} / {item.outgoingTransactions})
                  </span>
                </td>
                <td className="py-3 pr-3 tabular-nums text-slate-800 dark:text-slate-200">
                  {item.connectedWalletCount}{' '}
                  <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    / {item.sharedCounterpartyCount} shared
                  </span>
                </td>
                <td className="py-3 pr-3">
                  {item.relationshipIndicators.length === 0 ? (
                    <span className="text-[11px] text-slate-400">None</span>
                  ) : (
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {item.relationshipIndicators.slice(0, 3).map((ind) => (
                        <span
                          key={ind}
                          className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                        >
                          {ind}
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="py-3 pr-3 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {item.lastAnalyzedAt ? formatDateTime(item.lastAnalyzedAt) : 'Not Analyzed'}
                </td>
                <td className="py-3">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      title={
                        item.existingAnalysisId
                          ? 'View existing Wallet Risk Analysis'
                          : 'Analyze Wallet Risk'
                      }
                      onClick={() =>
                        navigate(
                          item.existingAnalysisId
                            ? `/results/${item.existingAnalysisId}`
                            : `/analyze?address=${encodeURIComponent(item.walletAddress)}&chain=${blockchain}&autorun=1`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 px-2 py-1 text-[11px] font-medium text-[#0284C7] hover:bg-[#38BDF8]/20 dark:text-[#38BDF8]"
                    >
                      <SearchCheck className="h-3 w-3" />
                      {item.existingAnalysisId ? 'Result' : 'Analyze'}
                    </button>

                    <button
                      type="button"
                      title="Open Intelligence Profile"
                      onClick={() =>
                        navigate(
                          `/intelligence-profile?address=${encodeURIComponent(item.walletAddress)}&chain=${blockchain}&autorun=1`
                        )
                      }
                      className="rounded-md border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Trace in Fund Flow"
                      onClick={() => {
                        const params = new URLSearchParams({
                          source: rootWalletAddress,
                          chain: blockchain,
                          autorun: '1',
                        });
                        if (item.walletAddress !== rootWalletAddress) {
                          params.set('destination', item.walletAddress);
                        }
                        navigate(`/fund-flow?${params.toString()}`);
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                    </button>

                    {item.existingAnalysisId && (
                      <button
                        type="button"
                        title="View XAI Explanation"
                        onClick={() => navigate(`/xai/${item.existingAnalysisId}`)}
                        className="rounded-md border border-violet-500/30 bg-violet-500/10 p-1 text-violet-600 hover:bg-violet-500/20 dark:text-violet-300"
                      >
                        <Brain className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {item.isContract && (
                      <button
                        type="button"
                        title="Analyze Smart Contract"
                        onClick={() =>
                          navigate(
                            item.existingContractAnalysisId
                              ? `/contracts/${item.existingContractAnalysisId}`
                              : `/contracts?address=${encodeURIComponent(item.walletAddress)}&chain=${blockchain}&autorun=1`
                          )
                        }
                        className="rounded-md border border-teal-500/30 bg-teal-500/10 p-1 text-teal-600 hover:bg-teal-500/20 dark:text-teal-300"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      title="Add to Watchlist"
                      onClick={() => onAddToWatchlist(item.walletAddress, item.isContract)}
                      className="rounded-md border border-slate-200 bg-slate-50 p-1 text-slate-600 hover:border-amber-500 hover:text-amber-500 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Evidence-Based Network Investigation Summary                            */
/* -------------------------------------------------------------------------- */

export function InvestigationSummarySection({
  summary,
  onSelectWallet,
}: {
  summary: RelationshipNetworkSummary;
  onSelectWallet: (addr: string) => void;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex items-center gap-2 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <FileText className="h-4 w-4 text-[#38BDF8]" />
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Evidence-Based Network Investigation Summary
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Generated strictly from deterministic metrics and existing saved wallet risk records.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200">
        {summary.narrativeSummary}
      </div>

      {summary.insufficientDataNotices && summary.insufficientDataNotices.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span>Data Coverage &amp; Sufficiency Notices</span>
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px]">
            {summary.insufficientDataNotices.map((notice, idx) => (
              <li key={idx}>{notice}</li>
            ))}
          </ul>
        </div>
      )}

      {summary.evidenceStatements && summary.evidenceStatements.length > 0 && (
        <div className="mt-4 space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            Supporting Evidence Statements
          </h3>
          {summary.evidenceStatements.map((ev, idx) => (
            <div
              key={`${ev.category}-${idx}`}
              className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]"
            >
              <p className="text-slate-800 dark:text-slate-200">{ev.statement}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {ev.involvedWallets.map((w) => (
                  <button
                    key={`${idx}-${w}`}
                    type="button"
                    onClick={() => onSelectWallet(w)}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-[#0284C7] hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-[#38BDF8]"
                  >
                    {shortenAddress(w)}
                  </button>
                ))}
                {ev.evidenceRefs.length > 0 && (
                  <span className="ml-auto font-mono text-[10px] text-slate-400">
                    Refs: {ev.evidenceRefs.slice(0, 2).map((r) => shortenAddress(r, 6, 4)).join(', ')}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
        <span>{summary.disclaimer}</span>
      </div>
    </section>
  );
}
