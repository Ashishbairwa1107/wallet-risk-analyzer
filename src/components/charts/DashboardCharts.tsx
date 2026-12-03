import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="date" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
              borderColor: gridColor,
              borderRadius: '0.5rem',
              fontSize: '12px',
              color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line
            type="monotone"
            dataKey="totalAnalyses"
            name="Total Analyses"
            stroke="#38BDF8"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#38BDF8' }}
            activeDot={{ r: 5 }}
          />
          <Line
            type="monotone"
            dataKey="flaggedIndicators"
            name="Elevated Risk Flags"
            stroke="#F59E0B"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#F59E0B' }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface VolumeBarChartProps {
  data: { day: string; volumeEth: number; txCount: number }[];
}

export function VolumeBarChart({ data }: VolumeBarChartProps) {
  const { theme } = useTheme();
  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="day" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
              borderColor: gridColor,
              borderRadius: '0.5rem',
              fontSize: '12px',
              color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="volumeEth"
            name="Volume (ETH)"
            fill="#14B8A6"
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
