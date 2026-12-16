import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, GitCompare, Sparkles } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { RiskBadge } from '@/components/common/RiskBadge';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { CopyButton } from '@/components/common/CopyButton';
import { WalletComparisonSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { useTheme } from '@/context/ThemeContext';
import { BlockchainNetworkId, WalletComparisonResult } from '@/types/wallet';
import { validateWalletAddress } from '@/utils/validators';
import { compareWallets } from '@/services/walletService';
import { formatEth, getRiskColorHex, shortenAddress } from '@/utils/formatters';
import { LOW_RISK_DEMO_WALLET, PRIMARY_DEMO_WALLET } from '@/data/demoData';
import { toast } from 'sonner';

export function ComparePage() {
  const { settings, useDemoMode, setUseDemoMode } = useSettings();
  const { theme } = useTheme();

  const [walletA, setWalletA] = useState(PRIMARY_DEMO_WALLET);
  const [walletB, setWalletB] = useState(LOW_RISK_DEMO_WALLET);
  const [chain, setChain] = useState<BlockchainNetworkId>(settings.defaultChain);
  const [chartTab, setChartTab] = useState<'activity' | 'volume'>('activity');
  const [errors, setErrors] = useState<{ a?: string; b?: string }>({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<WalletComparisonResult | null>(null);

  const runCompare = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const resA = validateWalletAddress(walletA, chain);
    const resB = validateWalletAddress(walletB, chain);

    if (!resA.valid || !resB.valid) {
      setErrors({ a: resA.error, b: resB.error });
      return;
    }
    if (walletA.trim().toLowerCase() === walletB.trim().toLowerCase()) {
      setErrors({ b: 'Please enter two distinct wallet addresses to compare.' });
      return;
    }

    setErrors({});
    setApiError(null);
    setLoading(true);
    try {
      const data = await compareWallets(walletA.trim(), walletB.trim(), chain, {
        useDemoMode,
        thresholds: settings.riskThresholds,
      });
      setComparison(data);
      toast.success('Wallet comparison completed');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to compare wallets.');
    } finally {
      setLoading(false);
    }
  };

  const activityChartData = comparison
    ? [
        {
          metric: 'Risk Score',
          walletA: comparison.walletA.riskScore,
          walletB: comparison.walletB.riskScore,
        },
        {
          metric: 'Total Tx',
          walletA: comparison.walletA.totalTransactions,
          walletB: comparison.walletB.totalTransactions,
        },
        {
          metric: 'Incoming Tx',
          walletA: comparison.walletA.statistics.totalIncomingTx,
          walletB: comparison.walletB.statistics.totalIncomingTx,
        },
        {
          metric: 'Outgoing Tx',
          walletA: comparison.walletA.statistics.totalOutgoingTx,
          walletB: comparison.walletB.statistics.totalOutgoingTx,
        },
        {
          metric: 'Counterparties',
          walletA: comparison.walletA.uniqueCounterparties,
          walletB: comparison.walletB.uniqueCounterparties,
        },
      ]
    : [];

  const volumeChartData = comparison
    ? [
        {
          metric: 'Incoming ETH',
          walletA: comparison.walletA.statistics.totalIncomingValueEth,
          walletB: comparison.walletB.statistics.totalIncomingValueEth,
        },
        {
          metric: 'Outgoing ETH',
          walletA: comparison.walletA.statistics.totalOutgoingValueEth,
          walletB: comparison.walletB.statistics.totalOutgoingValueEth,
        },
        {
          metric: 'Avg Tx ETH',
          walletA: comparison.walletA.statistics.averageTxValueEth,
          walletB: comparison.walletB.statistics.averageTxValueEth,
        },
      ]
    : [];

  const gridColor = theme === 'dark' ? '#1E2D47' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const scoreDiff = comparison
    ? Math.abs(comparison.walletA.riskScore - comparison.walletB.riskScore)
    : 0;

  return (
    <DashboardLayout
      title="Compare Wallets"
      subtitle="Side-by-side behavioral, volume, risk score, and evidence comparison between two addresses"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={GitCompare}
          badge="Wallet Comparison"
          title="Side-by-Side Behavioral & Risk Comparison"
          description="Contrast two blockchain wallet addresses across risk score, transfer volume, counterparty breadth, and evidence."
          accent="purple"
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA — Wallet comparison metrics are illustrative sample outputs when no backend API is connected." />
        )}

        {/* Comparison Form */}
        <form onSubmit={runCompare} className="wra-card p-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <WalletInput
                id="compare-wallet-a"
                label="Wallet A Address"
                value={walletA}
                onChange={setWalletA}
                error={errors.a}
              />
            </div>

            <div className="lg:col-span-5">
              <WalletInput
                id="compare-wallet-b"
                label="Wallet B Address"
                value={walletB}
                onChange={setWalletB}
                error={errors.b}
              />
            </div>

            <div className="lg:col-span-2">
              <BlockchainSelector
                id="compare-chain"
                label="Network"
                value={chain}
                onChange={setChain}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
            >
              <GitCompare className="h-4 w-4" />
              {loading ? 'Comparing...' : 'Compare Wallets'}
            </button>

            <button
              type="button"
              onClick={() => {
                setWalletA(PRIMARY_DEMO_WALLET);
                setWalletB(LOW_RISK_DEMO_WALLET);
                setErrors({});
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" />
              Load Sample Pair
            </button>
          </div>
        </form>

        {loading && <WalletComparisonSkeleton />}

        {!loading && apiError && (
          <ErrorState
            message={apiError}
            onRetry={() => runCompare()}
            onUseDemo={() => setUseDemoMode(true)}
          />
        )}

        {!loading && !apiError && comparison && (
          <>
            {/* Risk Score Comparison Strip */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Risk Score Delta
                </h2>
                <span className="rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-0.5 font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                  Score Spread: {scoreDiff} pts
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  { label: 'Wallet A', data: comparison.walletA },
                  { label: 'Wallet B', data: comparison.walletB },
                ].map(({ label, data }) => (
                  <div
                    key={label}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {label} ({shortenAddress(data.walletAddress)})
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                        {data.riskScore} / 100
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#263449]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(3, data.riskScore)}%`,
                          backgroundColor: getRiskColorHex(data.riskCategory),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Side-by-Side Profile Cards */}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[
                { label: 'Wallet A', data: comparison.walletA, accent: '#3B82F6' },
                { label: 'Wallet B', data: comparison.walletB, accent: '#8B5CF6' },
              ].map(({ label, data, accent }) => (
                <div key={label} className="wra-card p-6">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-lg px-2.5 py-1 text-xs font-bold text-white shadow-sm"
                      style={{ backgroundColor: accent }}
                    >
                      {label}
                    </span>
                    <RiskBadge category={data.riskCategory} score={data.riskScore} size="md" />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="break-all font-mono text-xs text-slate-600 dark:text-[#94A3B8]">
                      {data.walletAddress}
                    </p>
                    <CopyButton
                      value={data.walletAddress}
                      label={`Copy ${label} address`}
                      toastMessage={`${label} address copied`}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Transactions</span>
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {data.totalTransactions}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Counterparties</span>
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {data.uniqueCounterparties}
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Incoming / Outgoing</span>
                      <p className="mt-1 font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {data.statistics.totalIncomingTx} in / {data.statistics.totalOutgoingTx} out
                      </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">Flagged Links</span>
                      <p className="mt-1 font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {data.networkGraph.nodes.filter((n) => n.role === 'flagged').length}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                      <span className="text-slate-500 dark:text-[#94A3B8]">
                        Volume Flow (In / Out / Avg)
                      </span>
                      <p className="mt-1 font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                        {formatEth(data.statistics.totalIncomingValueEth, 2)} ETH in ·{' '}
                        {formatEth(data.statistics.totalOutgoingValueEth, 2)} ETH out · Avg{' '}
                        {formatEth(data.statistics.averageTxValueEth, 2)} ETH
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Charts + Behavioral Evidence */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="wra-card p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Behavioral Comparison Chart
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                      {shortenAddress(comparison.walletA.walletAddress)} vs{' '}
                      {shortenAddress(comparison.walletB.walletAddress)}
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263449] dark:bg-[#111827]">
                    <button
                      type="button"
                      onClick={() => setChartTab('activity')}
                      className={`rounded-md px-3 py-1 font-medium transition ${
                        chartTab === 'activity'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                          : 'text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      Scores &amp; Counts
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartTab('volume')}
                      className={`rounded-md px-3 py-1 font-medium transition ${
                        chartTab === 'volume'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                          : 'text-slate-600 dark:text-[#94A3B8]'
                      }`}
                    >
                      ETH Volume
                    </button>
                  </div>
                </div>

                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartTab === 'activity' ? activityChartData : volumeChartData}
                      margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                      <XAxis
                        dataKey="metric"
                        tick={{ fill: tickColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: tickColor, fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                          borderColor: gridColor,
                          borderRadius: '0.5rem',
                          fontSize: '12px',
                          color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="walletA"
                        name="Wallet A"
                        fill="#38BDF8"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={34}
                      />
                      <Bar
                        dataKey="walletB"
                        name="Wallet B"
                        fill="#14B8A6"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={34}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Key Differences &amp; Evidence
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                  Observed structural and behavioral contrasts
                </p>

                <ul className="mt-4 space-y-3">
                  {comparison.behavioralSummary.map((line, i) => (
                    <li
                      key={i}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                    >
                      {line}
                    </li>
                  ))}
                </ul>

                <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-[#263449]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                    Top Risk Indicators Observed
                  </p>
                  <div className="grid grid-cols-1 gap-2 text-xs">
                    <div className="rounded-lg border border-slate-200 p-2.5 dark:border-[#263449]">
                      <span className="font-semibold text-[#38BDF8]">Wallet A:</span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">
                        {comparison.walletA.insights[0]?.title ?? 'No elevated indicators'}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-2.5 dark:border-[#263449]">
                      <span className="font-semibold text-[#14B8A6]">Wallet B:</span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">
                        {comparison.walletB.insights[0]?.title ?? 'No elevated indicators'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Structured Comparison Table */}
            <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
              <div className="border-b border-slate-200 px-5 py-4 dark:border-[#263449]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Side-by-Side Metric Breakdown
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-4 py-3">Behavioral / Statistical Metric</th>
                      <th className="px-4 py-3">Wallet A ({shortenAddress(comparison.walletA.walletAddress)})</th>
                      <th className="px-4 py-3">Wallet B ({shortenAddress(comparison.walletB.walletAddress)})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                    {[
                      ['Risk Score', `${comparison.walletA.riskScore} / 100`, `${comparison.walletB.riskScore} / 100`],
                      ['Risk Tier', comparison.walletA.riskCategory, comparison.walletB.riskCategory],
                      ['Total Transactions', comparison.walletA.totalTransactions, comparison.walletB.totalTransactions],
                      ['Incoming / Outgoing Tx', `${comparison.walletA.statistics.totalIncomingTx} / ${comparison.walletA.statistics.totalOutgoingTx}`, `${comparison.walletB.statistics.totalIncomingTx} / ${comparison.walletB.statistics.totalOutgoingTx}`],
                      ['Incoming ETH Volume', `${formatEth(comparison.walletA.statistics.totalIncomingValueEth, 4)} ETH`, `${formatEth(comparison.walletB.statistics.totalIncomingValueEth, 4)} ETH`],
                      ['Outgoing ETH Volume', `${formatEth(comparison.walletA.statistics.totalOutgoingValueEth, 4)} ETH`, `${formatEth(comparison.walletB.statistics.totalOutgoingValueEth, 4)} ETH`],
                      ['Unique Counterparties', comparison.walletA.uniqueCounterparties, comparison.walletB.uniqueCounterparties],
                      ['Model / Source', comparison.walletA.modelVersion ?? comparison.walletA.dataSource, comparison.walletB.modelVersion ?? comparison.walletB.dataSource],
                    ].map(([label, valA, valB]) => (
                      <tr key={String(label)}>
                        <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300">
                          {label}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-900 dark:text-[#F8FAFC]">
                          {valA}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-900 dark:text-[#F8FAFC]">
                          {valB}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-[11px] text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  Comparisons are valid only across compatible networks and model versions.
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
