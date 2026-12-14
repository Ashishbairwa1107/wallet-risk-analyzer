import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { ContractAnalysisResult } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';

interface ContractRiskChartsSectionProps {
  result: ContractAnalysisResult;
}

const SEVERITY_COLORS: Record<string, string> = {
  Critical: '#EF4444',
  High: '#F97316',
  Medium: '#F59E0B',
  Low: '#38BDF8',
  Informational: '#94A3B8',
};

export function ContractRiskChartsSection({ result }: ContractRiskChartsSectionProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const severityChartData = [
    { name: 'Critical', count: result.severityCounts.Critical || 0 },
    { name: 'High', count: result.severityCounts.High || 0 },
    { name: 'Medium', count: result.severityCounts.Medium || 0 },
    { name: 'Low', count: result.severityCounts.Low || 0 },
    { name: 'Informational', count: result.severityCounts.Informational || 0 },
  ];

  const breakdown = result.riskBreakdown || [];
  const coveragePct = result.analysisCoverage?.coveragePercentage ?? 0;
  const coverageData = [
    { name: 'Covered', value: coveragePct, color: '#14B8A6' },
    { name: 'Uncovered / Limited', value: Math.max(0, 100 - coveragePct), color: theme === 'dark' ? '#263449' : '#e2e8f0' },
  ];

  return (
    <section className="wra-card p-6">
      <div className="flex items-center gap-2.5 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
          <BarChart3 className="h-4 w-4" />
        </span>
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            6. Risk Breakdown &amp; Security Coverage
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Category counts, severity distribution, heuristic risk contribution, and inspection coverage
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Findings by Severity */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
          <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            Findings by Severity
          </p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={severityChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 10 }} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                    borderColor: gridColor,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Findings" radius={[4, 4, 0, 0]}>
                  {severityChartData.map((entry) => (
                    <Cell key={entry.name} fill={SEVERITY_COLORS[entry.name] || '#38BDF8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Risk Contribution by Category */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
          <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            Risk Contribution & Findings by Category
          </p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={breakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="category" tick={{ fill: tickColor, fontSize: 9 }} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                    borderColor: gridColor,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="riskContribution" name="Risk Points" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="findings" name="Findings Count" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Security Analysis Coverage */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
          <p className="mb-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            Security Analysis Coverage ({coveragePct}%)
          </p>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={coverageData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {coverageData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                    borderColor: gridColor,
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Exact Risk Breakdown Table */}
      <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263449]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
            <tr>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5 text-right">Findings</th>
              <th className="px-4 py-2.5 text-right">Risk Contribution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
            {breakdown.map((row) => (
              <tr key={row.category}>
                <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                  {row.category}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                  {row.findings}
                </td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-[#0284C7] dark:text-[#38BDF8]">
                  {row.riskContribution} pts
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
