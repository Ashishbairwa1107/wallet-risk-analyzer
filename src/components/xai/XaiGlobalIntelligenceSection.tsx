import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Cpu, Database, Info, Layers } from 'lucide-react';
import { GlobalModelIntelligence } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { Skeleton, SkeletonChart, SkeletonRegion } from '@/components/common/Skeleton';

interface XaiGlobalIntelligenceSectionProps {
  globalData: GlobalModelIntelligence | null;
  loading: boolean;
}

export function XaiGlobalIntelligenceSection({
  globalData,
  loading,
}: XaiGlobalIntelligenceSectionProps) {
  const { theme } = useTheme();

  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  const topFeatures = useMemo(
    () => (globalData?.globalImportance || []).slice(0, 12),
    [globalData]
  );

  const distributionEntries = useMemo(() => {
    if (!globalData?.featureDistributions) return [];
    return Object.entries(globalData.featureDistributions).slice(0, 8);
  }, [globalData]);

  return (
    <section className="wra-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/12 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400">
              <Cpu className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Model Intelligence (Global Model Explainability)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Evaluates overall feature importance across the model evaluation dataset — strictly distinct from single-wallet local explanations
          </p>
        </div>

        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            globalData?.modelAvailable
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          }`}
        >
          {globalData?.modelAvailable ? 'Trained ML Model Active' : 'No Trained ML Model Loaded'}
        </span>
      </div>

      {loading ? (
        <SkeletonRegion label="Loading global model intelligence" className="mt-5 space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
              >
                <Skeleton height={10} width="60%" borderRadius={4} />
                <Skeleton height={16} width="78%" borderRadius={6} className="mt-2" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <SkeletonChart variant="horizontal-bar" heightClass="h-64" />
            </div>
            <div className="lg:col-span-6">
              <SkeletonChart variant="scatter" heightClass="h-64" />
            </div>
          </div>
        </SkeletonRegion>
      ) : !globalData || !globalData.modelAvailable ? (
        <div className="mt-4 space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-800 dark:text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <p className="font-semibold">Global SHAP Importance Unavailable</p>
              <p className="mt-1 opacity-90">
                {globalData?.message ||
                  'No trained Scikit-learn model artifact is currently loaded in the FastAPI ML service. Global importance is never synthesized from single-wallet predictions.'}
              </p>
            </div>
          </div>

          {globalData?.ruleBaselineSpecification && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Active Rule-Based Baseline Specification ({globalData.ruleBaselineSpecification.modelVersion})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Transparent Heuristic Weights (Not ML SHAP)
                </span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {globalData.ruleBaselineSpecification.dimensions.map((dim) => (
                  <div
                    key={dim.name}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-[#263449] dark:bg-[#172033]"
                  >
                    <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{dim.displayName}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#0284C7] dark:text-[#38BDF8]">
                      Floor {dim.floorPoints} · Max {dim.maxPoints} pts
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* Metadata Row */}
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <dt className="text-slate-500 dark:text-[#94A3B8]">Model &amp; Version</dt>
              <dd className="mt-1 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {globalData.modelName} ({globalData.modelVersion})
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <dt className="text-slate-500 dark:text-[#94A3B8]">Dataset</dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-[#F8FAFC]">
                {globalData.datasetName || 'Not recorded'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <dt className="text-slate-500 dark:text-[#94A3B8]">Training Date</dt>
              <dd className="mt-1 font-mono text-slate-900 dark:text-[#F8FAFC]">
                {globalData.trainingDate || 'Not recorded'}
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <dt className="text-slate-500 dark:text-[#94A3B8]">Importance Method</dt>
              <dd className="mt-1 font-medium text-[#0F766E] dark:text-[#14B8A6]">
                {globalData.importanceMethod}
              </dd>
            </div>
          </dl>

          {/* Evaluation Metrics if present */}
          {globalData.evaluationMetrics && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {['precision', 'recall', 'f1_score', 'pr_auc'].map((metricKey) => {
                const raw = globalData.evaluationMetrics?.[metricKey];
                return (
                  <div
                    key={metricKey}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-[#263449]"
                  >
                    <span className="uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                      {metricKey.replace('_', ' ')}
                    </span>
                    <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {typeof raw === 'number' ? `${(raw * 100).toFixed(2)}%` : 'Unavailable'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Global Feature Importance Chart & SHAP Summary Scatter */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827] lg:col-span-6">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#38BDF8]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Global Feature Importance Ranking
                </h3>
              </div>
              <div className="mt-3 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topFeatures}
                    layout="vertical"
                    margin={{ top: 6, right: 20, left: 12, bottom: 6 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                    <XAxis type="number" tick={{ fill: tickColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="displayName" width={160} tick={{ fill: tickColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: theme === 'dark' ? '#0B1120' : '#ffffff',
                        borderColor: gridColor,
                        borderRadius: '0.5rem',
                        fontSize: '11px',
                      }}
                    />
                    <Bar dataKey="importanceValue" name="Global Importance" fill="#14B8A6" radius={[0, 4, 4, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827] lg:col-span-6">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#38BDF8]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {globalData.shapSummarySupported && (globalData.shapSummaryPoints?.length ?? 0) > 0
                    ? 'SHAP Summary Distribution (Evaluation Sample)'
                    : 'Evaluation Feature Distributions'}
                </h3>
              </div>

              {globalData.shapSummarySupported && (globalData.shapSummaryPoints?.length ?? 0) > 0 ? (
                <div className="mt-3 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 10, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                      <XAxis type="number" dataKey="shapValue" name="SHAP Value" tick={{ fill: tickColor, fontSize: 10 }} />
                      <YAxis type="category" dataKey="displayName" allowDuplicatedCategory={false} width={140} tick={{ fill: tickColor, fontSize: 10 }} />
                      <ZAxis type="number" dataKey="featureValue" range={[25, 110]} name="Feature Value" />
                      <Tooltip cursor={{ strokeDasharray: '3 3' }} />
                      <Scatter data={globalData.shapSummaryPoints} fill="#38BDF8" fillOpacity={0.7} />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              ) : distributionEntries.length > 0 ? (
                <div className="mt-3 max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-500 dark:border-[#263449]">
                      <tr>
                        <th className="py-2">Feature</th>
                        <th className="py-2 text-right">Mean</th>
                        <th className="py-2 text-right">Median</th>
                        <th className="py-2 text-right">Max</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                      {distributionEntries.map(([fname, stats]) => (
                        <tr key={fname}>
                          <td className="py-2 font-mono text-[11px]">{fname}</td>
                          <td className="py-2 text-right font-mono">{stats.mean}</td>
                          <td className="py-2 text-right font-mono">{stats.median}</td>
                          <td className="py-2 text-right font-mono">{stats.max}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-6 text-xs text-slate-500 dark:text-[#94A3B8]">
                  No evaluation-sample SHAP summary points were attached to this model artifact.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
