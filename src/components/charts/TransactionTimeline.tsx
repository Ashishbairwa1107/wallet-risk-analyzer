import { useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TimelinePoint } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';

type TimelineMode = 'count' | 'volume' | 'direction';

interface TransactionTimelineProps {
  data: TimelinePoint[];
  symbol?: string;
}

export function TransactionTimeline({ data, symbol = 'ETH' }: TransactionTimelineProps) {
  const [mode, setMode] = useState<TimelineMode>('count');
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const peakVolume = data.reduce((max, pt) => (pt.volumeEth > max ? pt.volumeEth : max), 0);
  const totalTx = data.reduce((sum, pt) => sum + pt.txCount, 0);

  return (
    <div className="wra-card p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Transaction Activity Timeline
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {data.length} active day{data.length === 1 ? '' : 's'} · {totalTx} transfers · Peak day{' '}
            {peakVolume.toFixed(2)} {symbol}
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263654] dark:bg-[#0D1526]">
          <button
            type="button"
            onClick={() => setMode('count')}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              mode === 'count'
                ? 'bg-white text-blue-600 shadow-sm dark:bg-[#131E34] dark:text-sky-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Tx Count
          </button>
          <button
            type="button"
            onClick={() => setMode('volume')}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              mode === 'volume'
                ? 'bg-white text-cyan-600 shadow-sm dark:bg-[#131E34] dark:text-cyan-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Volume ({symbol})
          </button>
          <button
            type="button"
            onClick={() => setMode('direction')}
            className={`rounded-lg px-3 py-1.5 font-semibold transition ${
              mode === 'direction'
                ? 'bg-white text-emerald-600 shadow-sm dark:bg-[#131E34] dark:text-emerald-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Incoming vs Outgoing
          </button>
        </div>
      </div>

      <div className="mt-5 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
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

            {mode === 'count' && (
              <Line
                type="monotone"
                dataKey="txCount"
                name="Transactions"
                stroke="#3B82F6"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#3B82F6' }}
                activeDot={{ r: 6 }}
              />
            )}

            {mode === 'volume' && (
              <Line
                type="monotone"
                dataKey="volumeEth"
                name={`Total Volume (${symbol})`}
                stroke="#06B6D4"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#06B6D4' }}
                activeDot={{ r: 6 }}
              />
            )}

            {mode === 'direction' && (
              <>
                <Line
                  type="monotone"
                  dataKey="incomingEth"
                  name={`Incoming (${symbol})`}
                  stroke="#22C55E"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#22C55E' }}
                />
                <Line
                  type="monotone"
                  dataKey="outgoingEth"
                  name={`Outgoing (${symbol})`}
                  stroke="#F59E0B"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#F59E0B' }}
                />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
