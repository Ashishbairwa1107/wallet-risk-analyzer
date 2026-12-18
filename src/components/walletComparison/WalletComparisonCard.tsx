import { AlertTriangle, Clock, ShieldAlert } from 'lucide-react';
import { ComparedWalletRiskSummary } from '@/types/walletComparison';
import { CopyButton } from '@/components/common/CopyButton';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, getRiskColorHex } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface WalletComparisonCardProps {
  wallet: ComparedWalletRiskSummary;
  index: number;
  onAnalyzeMissing?: (wallet: ComparedWalletRiskSummary) => void;
  analyzingAddress?: string | null;
}

const ACCENT_TOP_BORDERS = [
  'border-t-4 border-t-blue-500',
  'border-t-4 border-t-purple-500',
  'border-t-4 border-t-cyan-500',
  'border-t-4 border-t-amber-500',
];

const STATUS_BADGE: Record<
  ComparedWalletRiskSummary['analysisStatus'],
  { label: string; classes: string }
> = {
  current: {
    label: 'Analysis Current',
    classes:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  outdated: {
    label: 'Outdated (>7d)',
    classes:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  },
  insufficient_data: {
    label: 'Insufficient Data',
    classes:
      'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300',
  },
  missing: {
    label: 'Missing Analysis',
    classes:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  },
};

export function WalletComparisonCard({
  wallet,
  index,
  onAnalyzeMissing,
  analyzingAddress,
}: WalletComparisonCardProps) {
  const netMeta = getNetworkMeta(wallet.network);
  const statusInfo = STATUS_BADGE[wallet.analysisStatus];
  const scoreColor = wallet.riskCategory
    ? getRiskColorHex(wallet.riskCategory)
    : '#94A3B8';

  return (
    <div
      className={`wra-card flex flex-col justify-between p-5 ${
        ACCENT_TOP_BORDERS[index % ACCENT_TOP_BORDERS.length]
      }`}
    >
      <div>
        {/* Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Wallet {index + 1}
              </span>
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-[#0D1526] dark:text-slate-300">
                {netMeta.name}
              </span>
            </div>
            {wallet.label && (
              <p className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-white">
                {wallet.label}
              </p>
            )}
          </div>

          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusInfo.classes}`}
          >
            {statusInfo.label}
          </span>
        </div>

        {/* Address */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
          <span
            className="truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-200"
            title={wallet.address}
          >
            {wallet.shortAddress}
          </span>
          <CopyButton
            value={wallet.address}
            label={`Copy ${wallet.shortAddress}`}
            toastMessage="Wallet address copied"
          />
        </div>

        {/* Risk Score Display */}
        {wallet.hasAnalysis && typeof wallet.riskScore === 'number' && wallet.riskCategory ? (
          <div className="mt-4">
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Risk Score
                </p>
                <p className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {wallet.riskScore}
                  <span className="text-xs font-semibold text-slate-400"> / 100</span>
                </p>
              </div>
              <RiskBadge category={wallet.riskCategory} size="sm" />
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2D47]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.max(4, wallet.riskScore)}%`,
                  backgroundColor: scoreColor,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-amber-300/80 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Not Yet Analyzed</p>
                <p className="mt-0.5 text-[11px] opacity-85">
                  No stored risk score exists for this wallet. Scores are never fabricated.
                </p>
              </div>
            </div>
            {onAnalyzeMissing && (
              <button
                type="button"
                disabled={analyzingAddress === wallet.address}
                onClick={() => onAnalyzeMissing(wallet)}
                className="mt-2.5 w-full rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
              >
                {analyzingAddress === wallet.address
                  ? 'Running Analysis...'
                  : 'Run Analysis Now'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Footer Metadata */}
      <div className="mt-4 space-y-1.5 border-t border-slate-200/80 pt-3 text-[11px] text-slate-500 dark:border-[#1E2D47] dark:text-slate-400">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            Last Analyzed
          </span>
          <span className="font-medium text-slate-700 dark:text-slate-300">
            {wallet.lastAnalysisDate
              ? formatDateTime(wallet.lastAnalysisDate)
              : 'Never'}
          </span>
        </div>

        {(wallet.analysisStatus === 'outdated' ||
          wallet.analysisStatus === 'insufficient_data') && (
          <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[10px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
            <span>{wallet.dataCoverage.note}</span>
          </div>
        )}
      </div>
    </div>
  );
}
