import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Server,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Skeleton } from '@/components/common/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { isApiConfigured } from '@/services/api';
import { getSystemHealth } from '@/services/walletService';
import { SystemHealthResponse } from '@/types/wallet';

function formatMetric(value: number | undefined | null): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable';
  return `${(value * 100).toFixed(2)}%`;
}

function MetricCard({
  label,
  value,
  sub,
  accent = 'purple',
}: {
  label: string;
  value: string;
  sub: string;
  accent?: 'purple' | 'blue' | 'cyan' | 'green';
}) {
  const unavailable = value === 'Unavailable';
  const accentCls = {
    purple:
      'border-purple-200/80 bg-gradient-to-br from-purple-50/80 via-white to-white dark:border-purple-500/25 dark:from-purple-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    blue: 'border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-white dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    cyan: 'border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-[#131E34]',
    green:
      'border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-white dark:border-emerald-500/25 dark:from-emerald-950/30 dark:via-[#131E34] dark:to-[#131E34]',
  }[accent];

  return (
    <div className={`rounded-2xl border p-5 shadow-card dark:shadow-card-dark ${accentCls}`}>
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
      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{sub}</p>
    </div>
  );
}

export function ModelEvaluationPage() {
  const { canAccessWorkspace } = useAuth();
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const apiReady = isApiConfigured();

  const loadHealth = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const data = await getSystemHealth();
      setHealth(data);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : 'Failed to query backend /api/health endpoint.'
      );
      setHealth(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const models = health?.mlService?.details?.models;
  const metrics = models?.elliptic_metrics ?? null;
  const cm =
    metrics?.confusion_matrix &&
    metrics.confusion_matrix.length === 2 &&
    metrics.confusion_matrix[0].length === 2
      ? metrics.confusion_matrix
      : null;

  const content = (
    <div className="space-y-6">
      <ModuleHeader
        icon={Cpu}
        badge="ML Performance"
        title="Model Evaluation Telemetry & Confusion Matrix"
        description="Inspect live Precision, Recall, F1-Score, PR-AUC, and holdout confusion matrix reported directly by the FastAPI ML backend."
        accent="purple"
        actions={
          <button
            type="button"
            onClick={loadHealth}
            disabled={loading}
            className="wra-btn-secondary"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Backend Metrics
          </button>
        }
      />

      {/* Top Backend & ML Service Connection Status */}
      <div className="wra-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-purple-500/12 p-2.5 text-purple-600 dark:bg-purple-500/15 dark:text-purple-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Live ML Backend Telemetry
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {!apiReady
                ? 'VITE_API_BASE_URL is not configured. Evaluation metrics are strictly hidden rather than invented.'
                : fetchError
                  ? fetchError
                  : `Connected to ${health?.service ?? 'backend'} · ML status: ${health?.mlService?.status ?? 'unknown'}`}
            </p>
          </div>
        </div>
      </div>

      {/* Warning when metrics are unavailable */}
      {!loading && (!apiReady || fetchError || !metrics) && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="leading-relaxed">
            <p className="font-semibold">
              {!apiReady
                ? 'Backend API Not Configured — Metrics Unavailable'
                : fetchError
                  ? 'Backend Unreachable — Metrics Unavailable'
                  : 'No Trained Model Evaluation File Loaded in ML Service'}
            </p>
            <p className="mt-0.5 opacity-90">
              In accordance with academic integrity standards, Precision, Recall, F1-score, PR-AUC,
              and the Confusion Matrix are only displayed when returned directly by the ML backend
              (<code>GET /api/health</code> → <code>mlService.details.models.elliptic_metrics</code>
              ). Run <code>python training/train_elliptic.py --data-dir ...</code> and connect the
              backend to populate real evaluation numbers.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <>
          {/* Primary Evaluation Metrics */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Precision (Illicit Class)"
              value={formatMetric(metrics?.precision)}
              accent="blue"
              sub={
                metrics?.precision !== undefined
                  ? 'TP / (TP + FP) on temporal test split'
                  : 'Unavailable — not supplied by ML backend'
              }
            />
            <MetricCard
              label="Recall (Illicit Class)"
              value={formatMetric(metrics?.recall)}
              accent="purple"
              sub={
                metrics?.recall !== undefined
                  ? 'TP / (TP + FN) on temporal test split'
                  : 'Unavailable — not supplied by ML backend'
              }
            />
            <MetricCard
              label="F1-Score"
              value={formatMetric(metrics?.f1_score)}
              accent="green"
              sub={
                metrics?.f1_score !== undefined
                  ? 'Harmonic mean of Precision & Recall'
                  : 'Unavailable — not supplied by ML backend'
              }
            />
            <MetricCard
              label="PR-AUC"
              value={formatMetric(metrics?.pr_auc)}
              accent="cyan"
              sub={
                metrics?.pr_auc !== undefined
                  ? 'Area under Precision-Recall curve'
                  : 'Unavailable — not supplied by ML backend'
              }
            />
          </div>

          {/* Confusion Matrix & Model Metadata */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Confusion Matrix */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-6">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Confusion Matrix
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Temporal holdout evaluation (Licit = 0, Illicit = 1)
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    cm
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-100 text-slate-500 dark:bg-[#111827] dark:text-[#94A3B8]'
                  }`}
                >
                  {cm ? 'Backend Reported' : 'Unavailable'}
                </span>
              </div>

              {cm ? (
                <div className="mt-5">
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div />
                    <div className="py-1 font-semibold text-slate-500 dark:text-[#94A3B8]">
                      Predicted Licit (0)
                    </div>
                    <div className="py-1 font-semibold text-slate-500 dark:text-[#94A3B8]">
                      Predicted Illicit (1)
                    </div>

                    <div className="flex items-center justify-end pr-2 font-semibold text-slate-500 dark:text-[#94A3B8]">
                      Actual Licit (0)
                    </div>
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
                      <span className="block text-[10px] uppercase text-emerald-600 dark:text-emerald-400">
                        True Negative
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {cm[0][0].toLocaleString()}
                      </span>
                    </div>
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
                      <span className="block text-[10px] uppercase text-amber-600 dark:text-amber-400">
                        False Positive
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {cm[0][1].toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center justify-end pr-2 font-semibold text-slate-500 dark:text-[#94A3B8]">
                      Actual Illicit (1)
                    </div>
                    <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-4">
                      <span className="block text-[10px] uppercase text-orange-600 dark:text-orange-400">
                        False Negative
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {cm[1][0].toLocaleString()}
                      </span>
                    </div>
                    <div className="rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 p-4">
                      <span className="block text-[10px] uppercase text-[#0284C7] dark:text-[#38BDF8]">
                        True Positive
                      </span>
                      <span className="mt-1 block font-mono text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                        {cm[1][1].toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-5 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center dark:border-[#263449] dark:bg-[#111827]">
                  <XCircle className="h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-[#F8FAFC]">
                    Confusion Matrix Unavailable
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-[#94A3B8]">
                    The ML backend did not return a confusion matrix. Train and load the Elliptic
                    model artifact to inspect exact TP / FP / TN / FN counts.
                  </p>
                </div>
              )}
            </div>

            {/* Model Registry & Dataset Information */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033] lg:col-span-6">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <Database className="h-4 w-4 text-[#14B8A6]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Model Version &amp; Dataset Metadata
                </h3>
              </div>

              <dl className="mt-4 divide-y divide-slate-200 text-xs dark:divide-[#263449]">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">
                    Elliptic Transaction Model
                  </dt>
                  <dd className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {models?.elliptic_rf_model_available ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                        {models.elliptic_model_version}
                      </>
                    ) : (
                      <span className="text-slate-400">Unavailable</span>
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">
                    Ethereum Wallet Behavioral Model
                  </dt>
                  <dd className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {models?.ethereum_wallet_model_available ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                        {models.ethereum_wallet_model_version}
                      </>
                    ) : (
                      <span className="text-slate-400">Unavailable (Rule-based baseline active)</span>
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Training Date</dt>
                  <dd className="font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {models?.training_date ? (
                      models.training_date
                    ) : (
                      <span className="text-slate-400">Unavailable (not reported by backend)</span>
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Benchmark Dataset</dt>
                  <dd className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                    {metrics
                      ? 'Elliptic Bitcoin Transaction Dataset'
                      : 'Elliptic Bitcoin Dataset (not loaded)'}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Train / Test Sample Split</dt>
                  <dd className="font-mono text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                    {metrics?.train_samples !== undefined && metrics?.test_samples !== undefined
                      ? `${metrics.train_samples.toLocaleString()} train / ${metrics.test_samples.toLocaleString()} test`
                      : 'Unavailable'}
                  </dd>
                </div>

                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">
                    Test Class Distribution (Illicit / Licit)
                  </dt>
                  <dd className="font-mono text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                    {metrics?.test_illicit_count !== undefined &&
                    metrics?.test_licit_count !== undefined
                      ? `${metrics.test_illicit_count.toLocaleString()} illicit / ${metrics.test_licit_count.toLocaleString()} licit`
                      : 'Unavailable'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Evaluation Methodology & Scope Isolation */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
              <BookOpen className="h-4 w-4 text-[#38BDF8]" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Academic Evaluation Methodology &amp; Scope Isolation
              </h3>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8] md:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  <Server className="h-4 w-4 text-[#38BDF8]" />
                  <span>Temporal Split Validation</span>
                </div>
                <p className="mt-2">
                  The Elliptic training pipeline partitions transaction graphs strictly by time step
                  (steps 1–34 for training, steps 35–49 for out-of-time evaluation) to prevent
                  temporal leakage across Bitcoin transaction clusters.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  <Cpu className="h-4 w-4 text-[#14B8A6]" />
                  <span>Imbalance-Aware Classifiers</span>
                </div>
                <p className="mt-2">
                  Because illicit transactions form a minority class, evaluation prioritizes
                  Precision, Recall, F1-score, and Precision-Recall AUC (PR-AUC) using{' '}
                  <code>RandomForestClassifier(class_weight=&quot;balanced&quot;)</code> paired with
                  Isolation Forest anomaly scoring.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                  <span>Cross-Domain Scope Guard</span>
                </div>
                <p className="mt-2">
                  The ML microservice intentionally isolates Bitcoin Elliptic transaction-level
                  models from Ethereum wallet behavioral summaries. When no compatible Ethereum
                  wallet artifact is loaded, the backend uses a transparent rule-based baseline.
                </p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );

  if (canAccessWorkspace) {
    return (
      <DashboardLayout
        title="ML Model Performance & Evaluation"
        subtitle="Verified evaluation metrics, confusion matrix, and academic methodology reported by the ML backend"
      >
        {content}
      </DashboardLayout>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            ML Model Performance &amp; Evaluation
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-[#94A3B8]">
            Verified evaluation metrics, confusion matrix, and academic methodology reported by the
            ML backend
          </p>
        </div>
        {content}
      </main>
      <Footer />
    </div>
  );
}
