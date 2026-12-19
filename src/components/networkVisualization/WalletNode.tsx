import { NetworkRiskCategory, NetworkVizNode } from '@/types/networkVisualization';
import { ShieldAlert, ShieldCheck, ShieldQuestion, AlertTriangle } from 'lucide-react';

export const NODE_RISK_PALETTE: Record<
  NetworkRiskCategory,
  {
    bg: string;
    border: string;
    text: string;
    badge: string;
    label: string;
  }
> = {
  Low: {
    bg: '#22C55E',
    border: '#86EFAC',
    text: 'text-emerald-700 dark:text-emerald-300',
    badge:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    label: 'Low Risk',
  },
  Medium: {
    bg: '#F59E0B',
    border: '#FCD34D',
    text: 'text-amber-700 dark:text-amber-300',
    badge:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
    label: 'Medium Risk',
  },
  High: {
    bg: '#EF4444',
    border: '#FCA5A5',
    text: 'text-red-700 dark:text-red-300',
    badge:
      'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
    label: 'High Risk',
  },
  Critical: {
    bg: '#DC2626',
    border: '#FECACA',
    text: 'text-rose-700 dark:text-rose-300',
    badge:
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-500/20 dark:text-rose-300',
    label: 'Critical Risk',
  },
  Unknown: {
    bg: '#64748B',
    border: '#CBD5E1',
    text: 'text-slate-600 dark:text-slate-300',
    badge:
      'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-600/40 dark:bg-slate-700/30 dark:text-slate-300',
    label: 'Unknown',
  },
};

export function getRiskIcon(category: NetworkRiskCategory, className = 'h-3.5 w-3.5') {
  switch (category) {
    case 'Low':
      return <ShieldCheck className={className} />;
    case 'Medium':
      return <AlertTriangle className={className} />;
    case 'High':
    case 'Critical':
      return <ShieldAlert className={className} />;
    default:
      return <ShieldQuestion className={className} />;
  }
}

interface WalletNodeBadgeProps {
  category: NetworkRiskCategory;
  score?: number | null;
  compact?: boolean;
}

export function WalletNodeBadge({ category, score, compact = false }: WalletNodeBadgeProps) {
  const palette = NODE_RISK_PALETTE[category] || NODE_RISK_PALETTE.Unknown;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${palette.badge}`}
    >
      {getRiskIcon(category, compact ? 'h-3 w-3' : 'h-3.5 w-3.5')}
      <span>{category}</span>
      {typeof score === 'number' && !Number.isNaN(score) && (
        <span className="font-mono opacity-80">· {Math.round(score)}</span>
      )}
    </span>
  );
}

interface WalletNodeLegendProps {
  compact?: boolean;
}

export function WalletNodeLegend({ compact = false }: WalletNodeLegendProps) {
  const items: Array<{ category: NetworkRiskCategory; label: string }> = [
    { category: 'Low', label: 'Low' },
    { category: 'Medium', label: 'Medium' },
    { category: 'High', label: 'High / Critical' },
    { category: 'Unknown', label: 'Unknown' },
  ];

  return (
    <div className={`flex flex-wrap items-center ${compact ? 'gap-2.5' : 'gap-3'}`}>
      {items.map((item) => (
        <span
          key={item.category}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300"
        >
          <span
            className="h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#131E34]"
            style={{ backgroundColor: NODE_RISK_PALETTE[item.category].bg }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

interface WalletNodeTooltipProps {
  node: NetworkVizNode;
  x: number;
  y: number;
}

export function WalletNodeTooltip({ node, x, y }: WalletNodeTooltipProps) {
  const palette = NODE_RISK_PALETTE[node.riskCategory] || NODE_RISK_PALETTE.Unknown;
  return (
    <div
      className="pointer-events-none absolute z-30 w-60 rounded-xl border border-slate-200/90 bg-white/95 p-3 shadow-xl backdrop-blur-md dark:border-[#263654] dark:bg-[#0F192E]/95"
      style={{
        left: Math.min(Math.max(x + 14, 12), 580),
        top: Math.max(y - 12, 12),
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
            {node.shortAddress}
          </p>
          <p className="truncate font-mono text-[10px] text-slate-400">{node.address}</p>
        </div>
        {node.isRoot && (
          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            Root
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-[#1E2D47]">
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${palette.badge}`}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: palette.bg }}
          />
          {node.riskCategory}
          {node.riskScore !== null ? ` (${Math.round(node.riskScore)})` : ''}
        </span>
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          {node.connectionCount} conn.
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
        <span className="capitalize">{node.network}</span>
        <span>Double-click to expand</span>
      </div>
    </div>
  );
}
