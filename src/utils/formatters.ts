import { RiskCategory, RiskThresholds, InsightSeverity } from '@/types/wallet';

export const DEFAULT_RISK_THRESHOLDS: RiskThresholds = {
  lowMax: 29,
  mediumMax: 59,
  highMax: 79,
};

export function classifyRiskScore(
  score: number,
  thresholds: RiskThresholds = DEFAULT_RISK_THRESHOLDS
): RiskCategory {
  if (score <= thresholds.lowMax) return 'Low';
  if (score <= thresholds.mediumMax) return 'Medium';
  if (score <= thresholds.highMax) return 'High';
  return 'Critical';
}

export function shortenAddress(address: string, startChars = 6, endChars = 4): string {
  if (!address) return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

export function formatEth(value: number, decimals = 4): string {
  if (Number.isNaN(value)) return '0.0000';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
}

export function formatNumber(value: number): string {
  return value.toLocaleString();
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getRiskColorHex(category: RiskCategory): string {
  switch (category) {
    case 'Low':
      return '#22C55E';
    case 'Medium':
      return '#F59E0B';
    case 'High':
      return '#F97316';
    case 'Critical':
      return '#EF4444';
  }
}

export function getSeverityLabel(severity: InsightSeverity): string {
  switch (severity) {
    case 'low':
      return 'Low Indicator';
    case 'medium':
      return 'Moderate Indicator';
    case 'high':
      return 'Elevated Indicator';
    case 'critical':
      return 'High-Attention Indicator';
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function exportTransactionsCsv(
  walletAddress: string,
  rows: {
    hash: string;
    timestamp: string;
    from: string;
    to: string;
    valueEth: number;
    direction: string;
    blockNumber: number;
    status: string;
  }[]
): void {
  const headers = [
    'Transaction Hash',
    'Timestamp',
    'From Address',
    'To Address',
    'Value (ETH)',
    'Direction',
    'Block Number',
    'Status',
  ];
  const csvRows = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.hash,
        `"${r.timestamp}"`,
        r.from,
        r.to,
        r.valueEth,
        r.direction,
        r.blockNumber,
        r.status,
      ].join(',')
    ),
  ];
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `wallet-transactions-${shortenAddress(walletAddress, 6, 4)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
