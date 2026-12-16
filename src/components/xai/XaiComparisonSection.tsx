import { useEffect, useState } from 'react';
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
import { AnalysisHistoryItem, XAIComparisonResult } from '@/types/wallet';
import { compareWalletsXai } from '@/services/xaiService';
import { useTheme } from '@/context/ThemeContext';
import { useSettings } from '@/context/SettingsContext';
import { RiskBadge } from '@/components/common/RiskBadge';
import { WalletComparisonSkeleton } from '@/components/common/Skeleton';
import { formatEth, shortenAddress } from '@/utils/formatters';
import { toast } from 'sonner';

interface XaiComparisonSectionProps {
  historyItems: AnalysisHistoryItem[];
}

export function XaiComparisonSection({ historyItems }: XaiComparisonSectionProps) {
  const { theme } = useTheme();
  const { useDemoMode } = useSettings();

  const [analysisIdA, setAnalysisIdA] = useState<string>('');
  const [analysisIdB, setAnalysisIdB] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<XAIComparisonResult | null>(null);

  useEffect(() => {
    if (historyItems.length >= 2 && !analysisIdA && !analysisIdB) {
      const sorted = [...historyItems].sort((a, b) => b.riskScore - a.riskScore);
      setAnalysisIdA(sorted[0].analysisId);
      setAnalysisIdB(sorted[sorted.length - 1].analysisId);
    }
  }, [historyItems, analysisIdA, analysisIdB]);

  const handleCompare = async () => {
    if (!analysisIdA || !analysisIdB) {
      setError('Select two analyzed wallets to compare.');
      return;
    }
    if (analysisIdA === analysisIdB) {
      setError('Please select two distinct analysis records.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await compareWalletsXai(
        { analysisIdA, analysisIdB },
        { useDemoMode }
      );
      setComparison(res);
      toast.success('High-Risk vs Low-Risk XAI comparison ready');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to compare wallet explanations.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadHighVsLow = () => {
    if (historyItems.length < 2) return;
    const sorted = [...historyItems].sort((a, b) => b.riskScore - a.riskScore);
    setAnalysisIdA(sorted[0].analysisId);
    setAnalysisIdB(sorted[sorted.length - 1].analysisId);
    setError(null);
  };

  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  return (
    <section className="wra-card p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/12 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400">
              <GitCompare className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              High-Risk vs Low-Risk Wallet Comparison
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Compare feature contributions, behavioral metrics, and risk indicators across two analyzed wallets
          </p>
        </div>

        {historyItems.length >= 2 && (
          <button
            type="button"
            onClick={handleLoadHighVsLow}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" />
            Select Highest vs Lowest Risk
          </button>
        )}
      </div>

      {historyItems.length < 2 ? (
        <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          Analyze at least two wallets to compare high-risk and low-risk feature explanations side by side.
        </div>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Wallet A (Analyzed Record)
              </label>
              <select
                value={analysisIdA}
                onChange={(e) => setAnalysisIdA(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="">Select Wallet A...</option>
                {historyItems.map((item) => (
                  <option key={`a-${item.analysisId}`} value={item.analysisId}>
                    {shortenAddress(item.walletAddress, 8, 6)} · {item.riskScore}/100 ({item.riskCategory}) · {item.chain}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-5">
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Wallet B (Analyzed Record)
              </label>
              <select
                value={analysisIdB}
                onChange={(e) => setAnalysisIdB(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="">Select Wallet B...</option>
                {historyItems.map((item) => (
                  <option key={`b-${item.analysisId}`} value={item.analysisId}>
                    {shortenAddress(item.walletAddress, 8, 6)} · {item.riskScore}/100 ({item.riskCategory}) · {item.chain}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end lg:col-span-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleCompare}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
              >
                <GitCompare className="h-3.5 w-3.5" />
                {loading ? 'Comparing...' : 'Compare'}
              </button>
            </div>
          </div>

          {error && (
            <p className="mt-3 text-xs font-medium text-red-500">{error}</p>
          )}

          {loading && (
            <div className="mt-6">
              <WalletComparisonSkeleton />
            </div>
          )}

          {!loading && comparison && (
            <div className="mt-6 space-y-6">
              {!comparison.compatible && comparison.compatibilityWarnings.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div>
                    <p className="font-semibold">Model / Network Compatibility Limitation</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {comparison.compatibilityWarnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Structured Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263449]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-4 py-3">Metric</th>
                      <th className="px-4 py-3">
                        Wallet A ({shortenAddress(comparison.walletA.walletAddress)})
                      </th>
                      <th className="px-4 py-3">
                        Wallet B ({shortenAddress(comparison.walletB.walletAddress)})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Risk Score</td>
                      <td className="px-4 py-2.5 font-mono font-bold">{comparison.walletA.metrics.riskScore} / 100</td>
                      <td className="px-4 py-2.5 font-mono font-bold">{comparison.walletB.metrics.riskScore} / 100</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Risk Category</td>
                      <td className="px-4 py-2.5"><RiskBadge category={comparison.walletA.metrics.riskCategory} /></td>
                      <td className="px-4 py-2.5"><RiskBadge category={comparison.walletB.metrics.riskCategory} /></td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Transaction Frequency</td>
                      <td className="px-4 py-2.5 font-mono">{comparison.walletA.metrics.transactionFrequency} tx/day</td>
                      <td className="px-4 py-2.5 font-mono">{comparison.walletB.metrics.transactionFrequency} tx/day</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Incoming Volume</td>
                      <td className="px-4 py-2.5 font-mono">{formatEth(comparison.walletA.metrics.incomingVolume, 4)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatEth(comparison.walletB.metrics.incomingVolume, 4)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Outgoing Volume</td>
                      <td className="px-4 py-2.5 font-mono">{formatEth(comparison.walletA.metrics.outgoingVolume, 4)}</td>
                      <td className="px-4 py-2.5 font-mono">{formatEth(comparison.walletB.metrics.outgoingVolume, 4)}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Unique Counterparties</td>
                      <td className="px-4 py-2.5 font-mono">{comparison.walletA.metrics.uniqueCounterparties}</td>
                      <td className="px-4 py-2.5 font-mono">{comparison.walletB.metrics.uniqueCounterparties}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Top Risk Factor</td>
                      <td className="px-4 py-2.5">{comparison.walletA.metrics.topRiskFactor}</td>
                      <td className="px-4 py-2.5">{comparison.walletB.metrics.topRiskFactor}</td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">Model Version</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{comparison.walletA.metrics.modelVersion}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">{comparison.walletB.metrics.modelVersion}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Feature Contribution Comparison Chart & Shared/Different Indicators */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827] lg:col-span-7">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                    Feature Contribution Comparison
                  </h3>
                  <div className="mt-3 h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={comparison.featureComparisonChart}
                        layout="vertical"
                        margin={{ top: 6, right: 16, left: 16, bottom: 6 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                        <XAxis type="number" tick={{ fill: tickColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                        <YAxis type="category" dataKey="displayName" width={150} tick={{ fill: tickColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: theme === 'dark' ? '#0B1120' : '#ffffff',
                            borderColor: gridColor,
                            borderRadius: '0.5rem',
                            fontSize: '11px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="walletAContribution" name="Wallet A" fill="#38BDF8" radius={[0, 3, 3, 0]} maxBarSize={14} />
                        <Bar dataKey="walletBContribution" name="Wallet B" fill="#14B8A6" radius={[0, 3, 3, 0]} maxBarSize={14} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                      Shared Risk Indicators
                    </h3>
                    {comparison.sharedRiskIndicators.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                        No shared risk-increasing indicators between Wallet A and Wallet B.
                      </p>
                    ) : (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {comparison.sharedRiskIndicators.map((ind) => (
                          <li
                            key={ind}
                            className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                          >
                            {ind}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                      Differing Risk Indicators
                    </h3>
                    {comparison.differentRiskIndicators.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                        Both wallets share the same risk-increasing feature set.
                      </p>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {comparison.differentRiskIndicators.map((item) => (
                          <li
                            key={`${item.presentIn}-${item.featureName}`}
                            className="flex items-center justify-between rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263449] dark:bg-[#172033]"
                          >
                            <span className="font-medium text-slate-800 dark:text-slate-200">
                              {item.displayName}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                item.presentIn === 'Wallet A'
                                  ? 'bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                                  : 'bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#14B8A6]'
                              }`}
                            >
                              Only {item.presentIn}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
