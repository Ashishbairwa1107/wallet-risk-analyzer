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
  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  const peakVolume = data.reduce((max, pt) => (pt.volumeEth > max ? pt.volumeEth : max), 0);
  const totalTx = data.reduce((sum, pt) => sum + pt.txCount, 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Transaction Activity Timeline
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            {data.length} active day{data.length === 1 ? '' : 's'} · {totalTx} transfers · Peak day{' '}
            {peakVolume.toFixed(2)} {symbol}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <button
            type="button"
            onClick={() => setMode('count')}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              mode === 'count'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Tx Count
          </button>
          <button
            type="button"
            onClick={() => setMode('volume')}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              mode === 'volume'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
            }`}
          >
            Volume ({symbol})
          </button>
          <button
            type="button"
            onClick={() => setMode('direction')}
            className={`rounded-md px-3 py-1.5 font-medium transition ${
              mode === 'direction'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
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
                backgroundColor: theme === 'dark' ? '#111827' : '#ffffff',
                borderColor: gridColor,
                borderRadius: '0.5rem',
                fontSize: '12px',
                color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
              }}
            />
            <Legend wrapperStyle={{ fontSize: '12px' }} />

            {mode === 'count' && (
              <Line
                type="monotone"
                dataKey="txCount"
                name="Transactions"
                stroke="#38BDF8"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#38BDF8' }}
                activeDot={{ r: 6 }}
              />
            )}

            {mode === 'volume' && (
              <Line
                type="monotone"
                dataKey="volumeEth"
                name={`Total Volume (${symbol})`}
                stroke="#14B8A6"
                strokeWidth={2.5}
                dot={{ r: 4, fill: '#14B8A6' }}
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
