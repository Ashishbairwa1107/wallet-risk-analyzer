import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
} from 'recharts';
import { Coins, Info, TrendingUp } from 'lucide-react';
import { DrillDownTarget, VolumeHeatmapResponse } from '@/types/riskHeatmap';
import { EmptyState } from '@/components/common/EmptyState';
import { HeatmapLegend } from './HeatmapLegend';
import { INTENSITY_STYLES } from './heatmapStyles';

interface TransactionVolumeHeatmapProps {
  data: VolumeHeatmapResponse;
  onSelectCell: (target: DrillDownTarget) => void;
}

export function TransactionVolumeHeatmap({ data, onSelectCell }: TransactionVolumeHeatmapProps) {
  const [selectedAsset, setSelectedAsset] = useState<string>(data.assets[0]?.assetSymbol || '');
  const [flowMode, setFlowMode] = useState<'total' | 'incoming' | 'outgoing'>('total');

  useEffect(() => {
    if (
      data.assets.length > 0 &&
      !data.assets.some((a) => a.assetSymbol === selectedAsset)
    ) {
      setSelectedAsset(data.assets[0].assetSymbol);
    }
  }, [data.assets, selectedAsset]);

  if (!data.dataCoverage.hasData || data.assets.length === 0) {
    return (
      <EmptyState
        icon={<Coins className="h-5 w-5" />}
        title="No confirmed transfer volumes for selected filters"
        description="Different assets and tokens are always tracked separately. Analyze wallets or widen the date/amount filters."
      />
    );
  }

  const activeAsset = data.assets.find((a) => a.assetSymbol === selectedAsset) || data.assets[0];

  const chartData = activeAsset.periods.slice(-24).map((p) => ({
    label: p.label,
    incoming: p.incomingVolume,
    outgoing: p.outgoingVolume,
    total: p.totalVolume,
  }));

  return (
    <div className="space-y-4">
      <div className="wra-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transaction Volume Heatmap
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data.assetSeparationNote}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Asset selector */}
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#1E2D47] dark:bg-[#0D1526]">
              {data.assets.map((asset) => (
                <button
                  key={asset.assetSymbol}
                  type="button"
                  onClick={() => setSelectedAsset(asset.assetSymbol)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-bold transition ${
                    asset.assetSymbol === activeAsset.assetSymbol
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {asset.assetSymbol}
                </button>
              ))}
            </div>

            {/* Flow mode */}
            <select
              aria-label="Volume flow display mode"
              value={flowMode}
              onChange={(e) => setFlowMode(e.target.value as 'total' | 'incoming' | 'outgoing')}
              className="wra-select py-1.5 text-[11px]"
            >
              <option value="total">Total Volume</option>
              <option value="incoming">Incoming Volume</option>
              <option value="outgoing">Outgoing Volume</option>
            </select>
          </div>
        </div>

        {/* Asset Summary Pills */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Total {activeAsset.assetSymbol}</p>
            <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
              {activeAsset.totalVolume.toLocaleString('en-US', { maximumFractionDigits: 4 })}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3 dark:border-emerald-500/20 dark:bg-emerald-950/20">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Incoming {activeAsset.assetSymbol}</p>
            <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-emerald-900 dark:text-emerald-100">
              {activeAsset.totalIncomingVolume.toLocaleString('en-US', { maximumFractionDigits: 4 })}
            </p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-3 dark:border-amber-500/20 dark:bg-amber-950/20">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">Outgoing {activeAsset.assetSymbol}</p>
            <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-amber-900 dark:text-amber-100">
              {activeAsset.totalOutgoingVolume.toLocaleString('en-US', { maximumFractionDigits: 4 })}
            </p>
          </div>
          <div className="rounded-xl border border-orange-200/80 bg-orange-50/60 p-3 dark:border-orange-500/20 dark:bg-orange-950/20">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">Baseline Spikes</p>
            <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-orange-900 dark:text-orange-100">
              {activeAsset.spikeCount} <span className="text-[11px] font-medium">({activeAsset.largeTxPeriodCount} large tx)</span>
            </p>
          </div>
        </div>

        <HeatmapLegend
          showUnavailable={false}
          scaleNote="Relative intensity scaled strictly within the selected asset. Baseline spikes require >= 3 active buckets and >= 4 positive transfers."
        />

        {/* Volume Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7">
          {activeAsset.periods.map((p) => {
            const val =
              flowMode === 'incoming'
                ? p.incomingVolume
                : flowMode === 'outgoing'
                  ? p.outgoingVolume
                  : p.totalVolume;
            const s = p.hasData ? INTENSITY_STYLES[p.intensityLevel] : INTENSITY_STYLES.unavailable;
            return (
              <button
                key={p.periodKey}
                type="button"
                disabled={!p.hasData}
                onClick={() =>
                  onSelectCell({
                    dimension: 'volume',
                    periodKey: p.periodKey,
                    cellAsset: activeAsset.assetSymbol,
                    title: `${activeAsset.assetSymbol} Volume — ${p.label}`,
                    subtitle: `${p.totalVolume} ${activeAsset.assetSymbol} across ${p.txCount} tx`,
                  })
                }
                title={
                  p.hasData
                    ? `${p.label}: ${p.totalVolume} ${activeAsset.assetSymbol} (In: ${p.incomingVolume}, Out: ${p.outgoingVolume})${p.baselineRatio ? ` · ${p.baselineRatio}× median` : ''}`
                    : `${p.label}: No ${activeAsset.assetSymbol} transfers`
                }
                className={`flex flex-col justify-between rounded-xl border p-2.5 text-left transition ${s.bg} ${s.border} ${s.text} ${
                  p.hasData ? 'hover:-translate-y-0.5 hover:shadow-md' : 'cursor-default opacity-65'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="truncate text-[10px] font-bold">{p.label}</span>
                  {p.isVolumeSpike && (
                    <span className="rounded bg-red-600 px-1 py-0.5 text-[8px] font-bold uppercase text-white">
                      Spike
                    </span>
                  )}
                  {!p.isVolumeSpike && p.hasLargeTransaction && (
                    <span className="rounded bg-orange-500 px-1 py-0.5 text-[8px] font-bold uppercase text-white">
                      Large
                    </span>
                  )}
                </div>

                <div className="mt-2">
                  <p className="truncate font-mono text-xs font-extrabold tabular-nums">
                    {p.hasData ? `${val.toLocaleString('en-US', { maximumFractionDigits: 4 })} ${activeAsset.assetSymbol}` : '—'}
                  </p>
                  <p className="mt-0.5 text-[9px] opacity-80">
                    {p.hasData ? `${p.txCount} tx${p.volumeChangePct !== null ? ` · ${p.volumeChangePct > 0 ? '+' : ''}${p.volumeChangePct}%` : ''}` : 'No activity'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Baseline Disclosure */}
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div>
            <strong>Baseline Rule ({activeAsset.assetSymbol}):</strong>{' '}
            {activeAsset.baseline.available ? (
              <span>
                Median {activeAsset.baseline.bucketMedian} {activeAsset.assetSymbol} · Mean{' '}
                {activeAsset.baseline.bucketMean} {activeAsset.assetSymbol} · Spike Threshold{' '}
                <strong>{activeAsset.baseline.spikeThreshold} {activeAsset.assetSymbol}</strong> · Large Tx Threshold{' '}
                <strong>{activeAsset.baseline.largeTxThreshold} {activeAsset.assetSymbol}</strong>.
              </span>
            ) : (
              <span>
                Insufficient baseline history ({activeAsset.baseline.activeBucketCount} active bucket(s),{' '}
                {activeAsset.baseline.positiveTxCount} positive tx). Spike flags are disabled to avoid misleading alerts.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Supporting Area Chart */}
      <div className="wra-card p-5">
        <div className="mb-3 flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-amber-500" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {activeAsset.assetSymbol} Incoming vs Outgoing Volume Trend
          </h4>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <YAxis tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <RechartsTooltip
                contentStyle={{
                  backgroundColor: '#0F172A',
                  borderColor: '#1E2D47',
                  borderRadius: '10px',
                  fontSize: '11px',
                  color: '#F8FAFC',
                }}
              />
              <Area type="monotone" dataKey="incoming" name={`Incoming ${activeAsset.assetSymbol}`} stroke="#10B981" fill="#10B981" fillOpacity={0.2} />
              <Area type="monotone" dataKey="outgoing" name={`Outgoing ${activeAsset.assetSymbol}`} stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
