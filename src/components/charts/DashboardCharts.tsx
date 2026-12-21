import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '@/context/ThemeContext';

interface ActivityTrendChartProps {
  data: { date: string; totalAnalyses: number; flaggedIndicators: number }[];
}

export function ActivityTrendChart({ data }: ActivityTrendChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="dashAnalysesGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="dashFlagsGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#F59E0B" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isDark ? '#0D1526' : '#FFFFFF',
              borderColor: gridColor,
              borderRadius: '0.75rem',
              fontSize: '12px',
              boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.18)',
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
          <Area
            type="monotone"
            dataKey="totalAnalyses"
            name="Total Analyses"
            stroke="#3B82F6"
            strokeWidth={2.5}
            fill="url(#dashAnalysesGrad)"
            dot={{ r: 3, fill: '#3B82F6', strokeWidth: 0 }}
            activeDot={{ r: 5, stroke: '#FFFFFF', strokeWidth: 2 }}
          />
          <Area
            type="monotone"
            dataKey="flaggedIndicators"
            name="Elevated Risk Flags"
            stroke="#F59E0B"
            strokeWidth={2.5}
            fill="url(#dashFlagsGrad)"
            dot={{ r: 3, fill: '#F59E0B', strokeWidth: 0 }}
            activeDot={{ r: 5, stroke: '#FFFFFF', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface VolumeBarChartProps {
  data: { day: string; volumeEth: number; txCount: number }[];
}

export function VolumeBarChart({ data }: VolumeBarChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="dashVolBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#0891B2" stopOpacity={0.75} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(59, 130, 246, 0.06)' }}
            contentStyle={{
              backgroundColor: isDark ? '#0D1526' : '#FFFFFF',
              borderColor: gridColor,
              borderRadius: '0.75rem',
              fontSize: '12px',
              boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.18)',
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
          <Bar
            dataKey="volumeEth"
            name="Volume (ETH)"
            fill="url(#dashVolBarGrad)"
            radius={[6, 6, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface IncomingOutgoingChartProps {
  data: {
    date: string;
    incomingTx: number;
    outgoingTx: number;
    incomingEth: number;
    outgoingEth: number;
  }[];
}

export function IncomingOutgoingChart({ data }: IncomingOutgoingChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500 dark:border-[#1E2D47] dark:text-slate-400">
        No incoming or outgoing flow data recorded yet.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(59, 130, 246, 0.06)' }}
            contentStyle={{
              backgroundColor: isDark ? '#0D1526' : '#FFFFFF',
              borderColor: gridColor,
              borderRadius: '0.75rem',
              fontSize: '12px',
              boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.18)',
              color: isDark ? '#F8FAFC' : '#0F172A',
            }}
            formatter={(value: number, name: string) => [`${value} ETH`, name]}
          />
          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
          <Bar
            dataKey="incomingEth"
            name="Incoming (ETH)"
            fill="#22C55E"
            radius={[6, 6, 0, 0]}
            maxBarSize={28}
          />
          <Bar
            dataKey="outgoingEth"
            name="Outgoing (ETH)"
            fill="#F97316"
            radius={[6, 6, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
