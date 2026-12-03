import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '@/context/ThemeContext';
import { RiskCategory } from '@/types/wallet';

interface RiskDistributionChartProps {
  data: { name: RiskCategory; value: number; color: string }[];
}

export function RiskDistributionChart({ data }: RiskDistributionChartProps) {
  const { theme } = useTheme();
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="relative h-56 w-full">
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
              paddingAngle={3}
              stroke="none"
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                borderColor: theme === 'dark' ? '#263449' : '#e2e8f0',
                borderRadius: '0.5rem',
                fontSize: '12px',
                color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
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
          <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-[#F8FAFC]">
            {total}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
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
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-[#263449] dark:bg-[#111827]/60"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="text-slate-600 dark:text-slate-300">{item.name}</span>
              </div>
              <span className="font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {item.value}{' '}
                <span className="text-[10px] font-normal text-slate-400">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
