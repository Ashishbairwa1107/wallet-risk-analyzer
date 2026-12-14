import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '@/context/ThemeContext';
import { RiskCategory } from '@/types/wallet';

interface RiskDistributionChartProps {
  data: { name: RiskCategory; value: number; color: string }[];
}

const TIER_PILL_STYLE: Record<RiskCategory, string> = {
  Low: 'border-emerald-200/80 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-950/25',
  Medium: 'border-amber-200/80 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/25',
  High: 'border-orange-200/80 bg-orange-50/70 dark:border-orange-500/25 dark:bg-orange-950/25',
  Critical: 'border-red-200/80 bg-red-50/70 dark:border-red-500/25 dark:bg-red-950/25',
};

export function RiskDistributionChart({ data }: RiskDistributionChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="relative h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={84}
              paddingAngle={3.5}
              stroke="none"
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: isDark ? '#0D1526' : '#FFFFFF',
                borderColor: isDark ? '#1E2D47' : '#E2E8F0',
                borderRadius: '0.75rem',
                fontSize: '12px',
                boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.18)',
                color: isDark ? '#F8FAFC' : '#0F172A',
              }}
              formatter={(value: number, name: string) => [
                `${value} wallets (${total > 0 ? ((value / total) * 100).toFixed(1) : 0}%)`,
                `${name} Risk`,
              ]}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Center Donut Summary */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">
            {total}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Classified
          </span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {data.map((item) => {
          const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
          return (
            <div
              key={item.name}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${TIER_PILL_STYLE[item.name]}`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shadow-sm"
                  style={{ backgroundColor: item.color }}
                />
                <span className="font-medium text-slate-700 dark:text-slate-200">{item.name}</span>
              </div>
              <span className="font-bold text-slate-900 tabular-nums dark:text-white">
                {item.value}{' '}
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  ({pct}%)
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
