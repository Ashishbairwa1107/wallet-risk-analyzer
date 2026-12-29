import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  GitBranch,
  Layers,
  RefreshCw,
  Scale,
  Server,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModelEvaluationSkeleton } from '@/components/common/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { isApiConfigured } from '@/services/api';
import {
  fetchMlEvaluationBundle,
  MlEvaluationBundle,
} from '@/services/mlEvaluationService';
import { getSystemHealth } from '@/services/walletService';
import { SystemHealthResponse } from '@/types/wallet';
import { ModelLimitationItem } from '@/types/mlEvaluation';

function fmtPct(value: number | undefined | null): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return `${(value * 100).toFixed(2)}%`;
}

function fmtNum(value: number | undefined | null, digits = 4): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return value.toFixed(digits);
}

function fmtStepRange(range?: { min: number; max: number; num_steps: number } | null): string {
  if (!range) return 'N/A';
  return `Steps ${range.min}–${range.max} (${range.num_steps})`;
}

const DEFAULT_LIMITATION_CONCEPTS: ModelLimitationItem[] = [
  {
    id: 'dataset_coverage',
    title: 'Dataset Coverage Limitations',
    category: 'data',
    description:
      'The Elliptic Bitcoin Transaction Dataset covers 49 discrete time steps from a fixed historical period and does not represent modern DeFi, mixers, bridges, or post-dataset fraud patterns.',
  },
  {
    id: 'unknown_labels',
    title: 'Unknown Transaction Labels',
    category: 'data',
    description:
      'Unknown-labelled Elliptic records (~77%) are NOT treated as licit; they are strictly excluded from supervised training and evaluation.',
  },
  {
    id: 'class_imbalance',
    title: 'Class Imbalance',
    category: 'modeling',
    description:
      'Illicit transactions are a small minority class. Accuracy alone is misleading; Precision, Recall, F1-score, and PR-AUC on the illicit class govern evaluation.',
  },
  {
    id: 'temporal_shift',
    title: 'Temporal Distribution Shift',
    category: 'evaluation',
    description:
      'Real-world illicit behavior evolves over time (concept drift), causing performance drops on later out-of-time periods.',
  },
  {
    id: 'btc_eth_incompatibility',
    title: 'Bitcoin vs. Ethereum Incompatibility',
    category: 'architecture',
    description:
      'Pipeline A evaluates Bitcoin transaction-level vectors (165 features). Pipeline B analyzes live Ethereum wallet aggregates (21 features). Benchmark metrics do NOT prove live Ethereum accuracy.',
  },
  {
    id: 'uncalibrated_scores',
    title: 'Uncalibrated Risk Scores',
    category: 'interpretation',
    description:
      'Classifier scores are not calibrated real-world probabilities unless explicit probability calibration has been performed and validated.',
  },
];

function MetricCard({
  label,
  value,
  sub,
  accent = 'purple',
}: {
  label: string;
  value: string;
  sub: string;
  accent?: 'purple' | 'blue' | 'cyan' | 'green' | 'amber';
}) {
  const unavailable = value === 'Unavailable';
  const accentCls = {
    purple:
      'border-purple-200/80 bg-gradient-to-br from-purple-50/80 via-white to-white dark:border-purple-500/25 dark:from-purple-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    blue: 'border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-white dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    cyan: 'border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    green:
      'border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-white dark:border-emerald-500/25 dark:from-emerald-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    amber:
      'border-amber-200/80 bg-gradient-to-br from-amber-50/80 via-white to-white dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-[#131E34]',
  }[accent];

  return (
    <div className={`rounded-2xl border p-4 shadow-card dark:shadow-card-dark ${accentCls}`}>
      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <p
        className={`mt-2 text-2xl font-extrabold tabular-nums ${
          unavailable ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-white'
        }`}
      >
        {value}
      </p>
      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}

export function ModelEvaluationPage() {
  const { canAccessWorkspace } = useAuth();
  const [bundle, setBundle] = useState<MlEvaluationBundle | null>(null);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [showAllFeatures, setShowAllFeatures] = useState(false);

  const apiReady = isApiConfigured();

  const loadData = useCallback(async (versionOverride?: string | null) => {
    setLoading(true);
    setFetchError(null);
    if (!apiReady) {
      setBundle(null);
      setHealth(null);
      setLoading(false);
      return;
    }

    try {
      const [evalBundle, healthData] = await Promise.all([
        fetchMlEvaluationBundle(versionOverride || null),
        getSystemHealth().catch(() => null),
      ]);
      setBundle(evalBundle);
      setHealth(healthData);
      if (!versionOverride && evalBundle?.summary?.model_version) {
        setSelectedVersion(evalBundle.summary.model_version);
      }
    } catch (err) {
      setFetchError(
        err instanceof Error
          ? err.message
          : 'Failed to load ML evaluation data from backend API.'
      );
      setBundle(null);
    } finally {
      setLoading(false);
    }
  }, [apiReady]);

  useEffect(() => {
    loadData(null);
  }, [loadData]);

  const handleVersionChange = (nextVersion: string) => {
    setSelectedVersion(nextVersion);
    loadData(nextVersion || null);
  };

  const summary = bundle?.summary ?? null;
  const cmPayload = bundle?.confusionMatrix ?? null;
  const comparison = bundle?.comparison ?? null;
  const modelInfo = bundle?.modelInfo ?? null;
  const registry = bundle?.registry ?? null;

  const testMetrics = summary?.held_out_test_metrics ?? null;
  const valMetrics = summary?.validation_metrics ?? null;
  const trainMetrics = summary?.training_metrics ?? null;
  const splitInfo = summary?.split_info ?? null;
  const inspection = summary?.dataset_inspection ?? null;
  const cm = cmPayload?.confusion_matrix ?? null;

  const limitations =
    modelInfo?.limitations && modelInfo.limitations.length > 0
      ? modelInfo.limitations
      : DEFAULT_LIMITATION_CONCEPTS;

  const modelComparisonChartData = (comparison?.models ?? []).map((m) => ({
    name: m.model_name.replace(' Classifier', ''),
    'Val PR-AUC': m.validation_metrics.pr_auc ?? 0,
    'Test PR-AUC': m.test_metrics.pr_auc ?? 0,
    'Test F1': m.test_metrics.f1_score ?? 0,
    'Test Recall': m.test_metrics.recall ?? 0,
    'Test Precision': m.test_metrics.precision ?? 0,
  }));

  const splitChartData = splitInfo
    ? [
        {
          split: 'Train',
          Licit: splitInfo.class_distribution.train.licit,
          Illicit: splitInfo.class_distribution.train.illicit,
          Unknown: splitInfo.unknown_excluded_by_period?.train_period ?? 0,
        },
        {
          split: 'Validation',
          Licit: splitInfo.class_distribution.validation.licit,
          Illicit: splitInfo.class_distribution.validation.illicit,
          Unknown: splitInfo.unknown_excluded_by_period?.validation_period ?? 0,
        },
        {
          split: 'Test (Holdout)',
          Licit: splitInfo.class_distribution.test.licit,
          Illicit: splitInfo.class_distribution.test.illicit,
          Unknown: splitInfo.unknown_excluded_by_period?.test_period ?? 0,
        },
      ]
    : [];

  const rawClassChartData = inspection
    ? [
        {
          label: 'Licit (2)',
          Count: inspection.raw_class_distribution.licit_2,
        },
        {
          label: 'Illicit (1)',
          Count: inspection.raw_class_distribution.illicit_1,
        },
        {
          label: 'Unknown (Excluded)',
          Count: inspection.raw_class_distribution.unknown,
        },
      ]
    : [];

  const content = (
    <div className="space-y-6">
      <ModuleHeader
        icon={Cpu}
        badge="ML Evaluation & Versioning"
        title="Model Performance, Validation & Registry"
        description="Genuine held-out evaluation metrics, chronological split audit, Precision-Recall/ROC curves, model comparison, and strict Bitcoin vs. Ethereum pipeline separation."
        accent="purple"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {registry && registry.models.length > 0 && (
              <select
                value={selectedVersion}
                onChange={(e) => handleVersionChange(e.target.value)}
                aria-label="Select model version"
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-100"
              >
                {registry.models.map((m) => (
                  <option key={m.model_version} value={m.model_version}>
                    {m.model_version} {m.is_active ? '(active)' : ''}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => loadData(selectedVersion || null)}
              disabled={loading}
              className="wra-btn-secondary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Metrics
            </button>
          </div>
        }
      />

      {/* Pipeline A vs Pipeline B Separation Banner */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-purple-200/80 bg-white p-5 shadow-card dark:border-purple-500/25 dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-100/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
              <Database className="h-3 w-3" />
              Pipeline A · Bitcoin Dataset ML
            </span>
            <span className="font-mono text-[10px] text-slate-400">elliptic-features-v2</span>
          </div>
          <h3 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
            Elliptic Bitcoin Transaction-Level Classification
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            All metrics on this page come strictly from supervised classification on the labelled{' '}
            <strong>Elliptic Bitcoin Transaction Dataset</strong> (165 node features + optional
            causal graph degrees, positive class = illicit). Never applied to Ethereum wallets.
          </p>
        </div>

        <div className="rounded-2xl border border-cyan-200/80 bg-white p-5 shadow-card dark:border-cyan-500/25 dark:bg-[#172033]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-100/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300">
              <GitBranch className="h-3 w-3" />
              Pipeline B · Ethereum Live Analysis
            </span>
            <span className="font-mono text-[10px] text-slate-400">wallet-features-v1</span>
          </div>
          <h3 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
            Ethereum / EVM Wallet-Level Behavioral Engine
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Live wallet analysis uses 21 Ethereum behavioral features fetched from configured API
            providers. Status:{' '}
            <strong className="text-slate-900 dark:text-white">
              {health?.mlService?.details?.models?.ethereum_wallet_model_available
                ? `Trained ML Model (${health.mlService.details.models.ethereum_wallet_model_version})`
                : 'Rule-based behavioral baseline (no compatible Ethereum ML artifact loaded)'}
            </strong>
            .
          </p>
        </div>
      </div>

      {/* States: Loading / Error / Unconfigured / Empty */}
      {loading ? (
        <ModelEvaluationSkeleton />
      ) : fetchError ? (
        <ErrorState
          title="Unable to Load ML Evaluation Metrics"
          message={fetchError}
          onRetry={() => loadData(selectedVersion || null)}
        />
      ) : !apiReady ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="leading-relaxed">
            <p className="font-bold">Backend API Not Configured — Evaluation Metrics Unavailable</p>
            <p className="mt-1 opacity-90">
              <code>VITE_API_BASE_URL</code> is not set. In strict academic integrity mode, no
              hardcoded or demonstration accuracy metrics are ever displayed. Configure the backend
              API and run <code>python training/train_elliptic.py --data-dir &lt;path&gt;</code>.
            </p>
          </div>
        </div>
      ) : !summary?.available || !testMetrics ? (
        <EmptyState
          icon={<Cpu className="h-6 w-6" />}
          title="No Trained Elliptic Model Evaluation Available"
          description={
            summary?.message ||
            'No trained Pipeline A model artifact is currently registered in the ML microservice. Run training against the real Elliptic Bitcoin Transaction Dataset to populate genuine held-out metrics, curves, and confusion matrix counts.'
          }
          action={
            <code className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
              python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset
            </code>
          }
        />
      ) : (
        <>
          {/* Held-Out Test Metrics Notice */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Showing <strong>Held-Out Test Metrics</strong> for{' '}
                <code className="font-mono font-bold">{summary.model_version}</code> (
                {summary.model_name}) · Positive class: <strong>illicit (1)</strong> · Uncalibrated
                scores.
              </span>
            </div>
            {splitInfo?.test_time_steps && (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold">
                Test {fmtStepRange(splitInfo.test_time_steps)}
              </span>
            )}
          </div>

          {/* Primary Held-Out Test Metric Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <MetricCard
              label="Accuracy"
              value={fmtPct(testMetrics.accuracy)}
              accent="amber"
              sub="Overall (can mislead on imbalance)"
            />
            <MetricCard
              label="Precision (Illicit)"
              value={fmtPct(testMetrics.precision)}
              accent="blue"
              sub="TP / (TP + FP)"
            />
            <MetricCard
              label="Recall (Illicit)"
              value={fmtPct(testMetrics.recall)}
              accent="purple"
              sub="TP / (TP + FN)"
            />
            <MetricCard
              label="F1-Score (Illicit)"
              value={fmtPct(testMetrics.f1_score)}
              accent="green"
              sub="Harmonic mean of P & R"
            />
            <MetricCard
              label="PR-AUC"
              value={fmtNum(testMetrics.pr_auc)}
              accent="cyan"
              sub="Continuous score Avg. Precision"
            />
            <MetricCard
              label="ROC-AUC"
              value={fmtNum(testMetrics.roc_auc)}
              accent="blue"
              sub={
                testMetrics.brier_score !== null
                  ? `Brier: ${fmtNum(testMetrics.brier_score)}`
                  : 'Continuous score ROC area'
              }
            />
          </div>

          {/* Train vs Validation vs Held-Out Test Separation Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
              <Layers className="h-4 w-4 text-purple-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Split Metric Separation (Training vs. Validation vs. Held-Out Test)
              </h3>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-4">Evaluation Split</th>
                    <th className="py-2 px-3">Samples</th>
                    <th className="py-2 px-3">Accuracy</th>
                    <th className="py-2 px-3">Precision</th>
                    <th className="py-2 px-3">Recall</th>
                    <th className="py-2 px-3">F1-Score</th>
                    <th className="py-2 px-3">PR-AUC</th>
                    <th className="py-2 pl-3">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono dark:divide-[#263449]">
                  {[
                    { label: 'Training (Fit)', data: trainMetrics },
                    { label: 'Validation (Selection)', data: valMetrics },
                    { label: 'Test (Final Holdout)', data: testMetrics },
                  ].map((row) =>
                    row.data ? (
                      <tr
                        key={row.label}
                        className={
                          row.label.includes('Test')
                            ? 'bg-emerald-50/50 font-semibold dark:bg-emerald-500/5'
                            : ''
                        }
                      >
                        <td className="py-2.5 pr-4 font-sans font-semibold text-slate-800 dark:text-slate-200">
                          {row.label}
                        </td>
                        <td className="py-2.5 px-3">{row.data.sample_count.toLocaleString()}</td>
                        <td className="py-2.5 px-3">{fmtPct(row.data.accuracy)}</td>
                        <td className="py-2.5 px-3">{fmtPct(row.data.precision)}</td>
                        <td className="py-2.5 px-3">{fmtPct(row.data.recall)}</td>
                        <td className="py-2.5 px-3">{fmtPct(row.data.f1_score)}</td>
                        <td className="py-2.5 px-3">{fmtNum(row.data.pr_auc)}</td>
                        <td className="py-2.5 pl-3">{fmtNum(row.data.roc_auc)}</td>
                      </tr>
                    ) : null
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Confusion Matrix & Per-Class Breakdown */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033] lg:col-span-6">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Held-Out Confusion Matrix
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Licit = 0 (negative), Illicit = 1 (positive)
                  </p>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {cmPayload?.sample_count?.toLocaleString() ?? 0} samples
                </span>
              </div>

              {cm && (
                <>
                  <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
                    <div />
                    <div className="py-1 font-semibold text-slate-500 dark:text-slate-400">
                      Pred Licit (0)
                    </div>
                    <div className="py-1 font-semibold text-slate-500 dark:text-slate-400">
                      Pred Illicit (1)
                    </div>

                    <div className="flex items-center justify-end pr-2 font-semibold text-slate-500 dark:text-slate-400">
                      Actual Licit (0)
                    </div>
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                      <span className="block text-[10px] uppercase text-emerald-700 dark:text-emerald-400">
                        True Negative (TN)
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-white">
                        {cm[0][0].toLocaleString()}
                      </span>
                    </div>
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                      <span className="block text-[10px] uppercase text-amber-700 dark:text-amber-400">
                        False Positive (FP)
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-white">
                        {cm[0][1].toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-end pr-2 font-semibold text-slate-500 dark:text-slate-400">
                      Actual Illicit (1)
                    </div>
                    <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">
                      <span className="block text-[10px] uppercase text-orange-700 dark:text-orange-400">
                        False Negative (FN)
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-white">
                        {cm[1][0].toLocaleString()}
                      </span>
                    </div>
                    <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4">
                      <span className="block text-[10px] uppercase text-sky-700 dark:text-sky-400">
                        True Positive (TP)
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-white">
                        {cm[1][1].toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {cmPayload?.error_impact && (
                    <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600 dark:bg-[#111827] dark:text-slate-300">
                      <p>
                        <strong>FP Impact:</strong> {cmPayload.error_impact.false_positives_impact}
                      </p>
                      <p>
                        <strong>FN Impact:</strong> {cmPayload.error_impact.false_negatives_impact}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Per-Class Metrics & Model Metadata */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033] lg:col-span-6">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <Scale className="h-4 w-4 text-cyan-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Per-Class Metrics &amp; Support (Test Set)
                </h3>
              </div>

              {cmPayload?.per_class && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-[#263449] dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Class</th>
                        <th className="py-2 px-3">Precision</th>
                        <th className="py-2 px-3">Recall</th>
                        <th className="py-2 px-3">F1-Score</th>
                        <th className="py-2 pl-3">Support</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono dark:divide-[#263449]">
                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                          Licit (0)
                        </td>
                        <td className="py-2.5 px-3">{fmtPct(cmPayload.per_class.licit.precision)}</td>
                        <td className="py-2.5 px-3">{fmtPct(cmPayload.per_class.licit.recall)}</td>
                        <td className="py-2.5 px-3">{fmtPct(cmPayload.per_class.licit.f1_score)}</td>
                        <td className="py-2.5 pl-3">
                          {cmPayload.per_class.licit.support.toLocaleString()}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 font-sans font-semibold text-purple-700 dark:text-purple-400">
                          Illicit (1) ★
                        </td>
                        <td className="py-2.5 px-3">
                          {fmtPct(cmPayload.per_class.illicit.precision)}
                        </td>
                        <td className="py-2.5 px-3">{fmtPct(cmPayload.per_class.illicit.recall)}</td>
                        <td className="py-2.5 px-3">
                          {fmtPct(cmPayload.per_class.illicit.f1_score)}
                        </td>
                        <td className="py-2.5 pl-3">
                          {cmPayload.per_class.illicit.support.toLocaleString()}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              <dl className="mt-5 divide-y divide-slate-100 border-t border-slate-200 text-xs dark:divide-[#263449] dark:border-[#263449]">
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Selected Algorithm</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {summary.algorithm}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Imbalance Strategy</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                    {summary.imbalance_strategy}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-slate-500 dark:text-slate-400">Probability Calibration</dt>
                  <dd className="font-semibold text-amber-600 dark:text-amber-400">
                    {summary.calibrated ? 'Calibrated' : 'Not Calibrated (Relative Score)'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* PR Curve & ROC Curve */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-purple-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Precision-Recall Curve (Held-Out Test)
                  </h3>
                </div>
                <span className="font-mono text-xs font-semibold text-purple-600 dark:text-purple-400">
                  PR-AUC: {fmtNum(testMetrics.pr_auc)}
                </span>
              </div>
              <div className="mt-4 h-64">
                {testMetrics.pr_curve && testMetrics.pr_curve.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={testMetrics.pr_curve}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis
                        dataKey="recall"
                        type="number"
                        domain={[0, 1]}
                        tickFormatter={(v) => Number(v).toFixed(1)}
                        label={{ value: 'Recall', position: 'insideBottom', offset: -4, fontSize: 11 }}
                      />
                      <YAxis
                        domain={[0, 1]}
                        tickFormatter={(v) => Number(v).toFixed(1)}
                        label={{ value: 'Precision', angle: -90, position: 'insideLeft', fontSize: 11 }}
                      />
                      <Tooltip formatter={(val) => fmtNum(Number(val), 4)} />
                      <ReferenceLine
                        y={testMetrics.illicit_prevalence}
                        stroke="#94a3b8"
                        strokeDasharray="4 4"
                      />
                      <Line
                        type="monotone"
                        dataKey="precision"
                        stroke="#a855f7"
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="pt-20 text-center text-xs text-slate-400">
                    PR curve data unavailable.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-sky-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    ROC Curve (Held-Out Test)
                  </h3>
                </div>
                <span className="font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">
                  ROC-AUC: {fmtNum(testMetrics.roc_auc)}
                </span>
              </div>
              <div className="mt-4 h-64">
                {testMetrics.roc_curve && testMetrics.roc_curve.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={testMetrics.roc_curve}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis
                        dataKey="fpr"
                        type="number"
                        domain={[0, 1]}
                        tickFormatter={(v) => Number(v).toFixed(1)}
                        label={{ value: 'False Positive Rate', position: 'insideBottom', offset: -4, fontSize: 11 }}
                      />
                      <YAxis
                        domain={[0, 1]}
                        tickFormatter={(v) => Number(v).toFixed(1)}
                        label={{ value: 'True Positive Rate', angle: -90, position: 'insideLeft', fontSize: 11 }}
                      />
                      <Tooltip formatter={(val) => fmtNum(Number(val), 4)} />
                      <Line
                        type="monotone"
                        dataKey="tpr"
                        stroke="#0ea5e9"
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="pt-20 text-center text-xs text-slate-400">
                    ROC curve data unavailable.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Model Comparison & Class/Split Distribution Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033] lg:col-span-6">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <BarChart3 className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Model Comparison (Selected via Validation PR-AUC)
                </h3>
              </div>
              <div className="mt-4 h-64">
                {modelComparisonChartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={modelComparisonChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val) => fmtNum(Number(val), 4)} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="Val PR-AUC" fill="#a855f7" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Test PR-AUC" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Test F1" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="pt-20 text-center text-xs text-slate-400">
                    No comparison data available.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033] lg:col-span-3">
              <h3 className="border-b border-slate-200 pb-3 text-sm font-bold text-slate-900 dark:border-[#263449] dark:text-white">
                Raw Class Distribution
              </h3>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rawClassChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="Count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033] lg:col-span-3">
              <h3 className="border-b border-slate-200 pb-3 text-sm font-bold text-slate-900 dark:border-[#263449] dark:text-white">
                Train / Val / Test Split
              </h3>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={splitChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="split" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar dataKey="Licit" stackId="a" fill="#10b981" />
                    <Bar dataKey="Illicit" stackId="a" fill="#a855f7" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Imbalance Strategy Comparison Table */}
          {comparison && comparison.imbalance_comparison.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <Scale className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Class Imbalance Handling Comparison (Training-Only Resampling, Validation Metrics)
                </h3>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-[#263449] dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Model</th>
                      <th className="py-2 px-3">Strategy</th>
                      <th className="py-2 px-3">Train Rows After</th>
                      <th className="py-2 px-3">Val Precision</th>
                      <th className="py-2 px-3">Val Recall</th>
                      <th className="py-2 px-3">Val F1</th>
                      <th className="py-2 pl-3">Val PR-AUC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono dark:divide-[#263449]">
                    {comparison.imbalance_comparison.map((row, idx) => (
                      <tr key={`${row.model_key}-${row.imbalance_strategy}-${idx}`}>
                        <td className="py-2 pr-3 font-sans font-medium text-slate-800 dark:text-slate-200">
                          {row.model_name}
                        </td>
                        <td className="py-2 px-3">{row.imbalance_strategy}</td>
                        <td className="py-2 px-3">
                          {row.train_samples_after.toLocaleString()} ({row.train_illicit_after} illicit)
                        </td>
                        <td className="py-2 px-3">{fmtPct(row.validation_precision)}</td>
                        <td className="py-2 px-3">{fmtPct(row.validation_recall)}</td>
                        <td className="py-2 px-3">{fmtPct(row.validation_f1_score)}</td>
                        <td className="py-2 pl-3">{fmtNum(row.validation_pr_auc)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Model Reproducibility & Metadata */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
              <Server className="h-4 w-4 text-sky-500" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Model Information &amp; Reproducibility Metadata
              </h3>
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 text-xs md:grid-cols-2">
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Model Version</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {summary.model_version}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Training Date</dt>
                <dd className="font-mono text-slate-900 dark:text-white">
                  {summary.training_date}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Dataset Name</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{summary.dataset}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Dataset SHA-256</dt>
                <dd className="truncate font-mono text-[11px] text-slate-900 dark:text-white">
                  {summary.dataset_checksum_sha256?.slice(0, 20)}…
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Feature Schema / Prep</dt>
                <dd className="font-mono text-slate-900 dark:text-white">
                  {summary.feature_schema_version} / {summary.preprocessing_version}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Split Strategy</dt>
                <dd className="font-mono text-slate-900 dark:text-white">{splitInfo?.strategy}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Train / Val / Test Rows</dt>
                <dd className="font-mono text-slate-900 dark:text-white">
                  {splitInfo?.train_samples.toLocaleString()} /{' '}
                  {splitInfo?.validation_samples.toLocaleString()} /{' '}
                  {splitInfo?.test_samples.toLocaleString()}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#263449]">
                <dt className="text-slate-500 dark:text-slate-400">Selected Features Count</dt>
                <dd className="font-mono text-slate-900 dark:text-white">
                  {modelInfo?.n_features ?? modelInfo?.feature_columns?.length ?? 'N/A'}
                </dd>
              </div>
            </dl>

            {modelInfo?.feature_columns && modelInfo.feature_columns.length > 0 && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setShowAllFeatures((v) => !v)}
                  className="text-xs font-semibold text-purple-600 hover:underline dark:text-purple-400"
                >
                  {showAllFeatures
                    ? 'Hide selected features'
                    : `Show selected features (${modelInfo.feature_columns.length})`}
                </button>
                {showAllFeatures && (
                  <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl bg-slate-50 p-3 font-mono text-[10px] text-slate-700 dark:bg-[#111827] dark:text-slate-300">
                    {modelInfo.feature_columns.map((f) => (
                      <span
                        key={f}
                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-[#263449] dark:bg-[#172033]"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Dedicated Model Limitations Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card dark:border-[#263449] dark:bg-[#172033]">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Model Limitations &amp; Responsible Academic Interpretation
          </h3>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 md:grid-cols-2 lg:grid-cols-3">
          {limitations.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]"
            >
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>{item.title}</span>
              </div>
              <p className="mt-1.5 text-[11px]">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  if (canAccessWorkspace) {
    return (
      <DashboardLayout
        title="ML Model Performance & Evaluation"
        subtitle="Verified held-out evaluation metrics, model versioning, and Bitcoin vs. Ethereum pipeline isolation"
      >
        {content}
      </DashboardLayout>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">{content}</main>
      <Footer />
    </div>
  );
}
