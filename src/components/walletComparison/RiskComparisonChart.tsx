import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import { ComparedWalletRiskSummary } from '@/types/walletComparison';
import { useTheme } from '@/context/ThemeContext';
import { getRiskColorHex } from '@/utils/formatters';

interface RiskComparisonChartProps {
  wallets: ComparedWalletRiskSummary[];
  scoreSpread: number | null;
  disclaimer: string;
}

export function RiskComparisonChart({
  wallets,
  scoreSpread,
  disclaimer,
}: RiskComparisonChartProps) {
  const { theme } = useTheme();
  const gridColor = theme === 'dark' ? '#1E2D47' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';

  const chartData = wallets.map((w, idx) => ({
    name: w.label ? `${w.label} (${w.shortAddress})` : `W${idx + 1} · ${w.shortAddress}`,
    riskScore: typeof w.riskScore === 'number' ? w.riskScore : 0,
    hasScore: typeof w.riskScore === 'number',
    riskCategory: w.riskCategory ?? 'Missing',
    color: w.riskCategory ? getRiskColorHex(w.riskCategory) : '#94A3B8',
    status: w.analysisStatus,
  }));

  return (
    <div className="wra-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Comparative Risk Score Chart
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Stored behavioral risk scores (0–100) across selected wallets
          </p>
        </div>

        {scoreSpread !== null && (
          <span className="rounded-full border border-purple-200 bg-purple-50 px-3 py-1 font-mono text-xs font-semibold text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
            Score Spread: {scoreSpread} pts
          </span>
        )}
      </div>

      <div className="mt-4 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: tickColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fill: tickColor, fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine y={30} stroke="#22C55E" strokeDasharray="4 4" />
            <ReferenceLine y={60} stroke="#F59E0B" strokeDasharray="4 4" />
            <ReferenceLine y={80} stroke="#EF4444" strokeDasharray="4 4" />
            <Tooltip
              formatter={(_val, _name, props) => {
                const payload = props?.payload;
                if (!payload?.hasScore) {
                  return ['Not Analyzed (Missing)', 'Risk Score'];
                }
                return [`${payload.riskScore} / 100 (${payload.riskCategory})`, 'Risk Score'];
              }}
              contentStyle={{
                backgroundColor: theme === 'dark' ? '#0D1526' : '#ffffff',
                borderColor: gridColor,
                borderRadius: '0.75rem',
                fontSize: '12px',
                color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
              }}
            />
            <Bar dataKey="riskScore" radius={[6, 6, 0, 0]} maxBarSize={56}>
              {chartData.map((entry, idx) => (
                <Cell
                  key={`cell-${idx}`}
                  fill={entry.color}
                  fillOpacity={entry.hasScore ? 0.92 : 0.35}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-sky-400" />
        <span>{disclaimer}</span>
      </div>
    </div>
  );
}
