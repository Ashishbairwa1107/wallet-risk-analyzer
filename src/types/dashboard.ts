export type DashboardWidgetCategory = 'stat' | 'chart' | 'panel';

export type DashboardWidgetSize = 'small' | 'medium' | 'large';

export type DashboardWidgetId =
  | 'total-wallets'
  | 'low-risk-wallets'
  | 'medium-risk-wallets'
  | 'high-risk-wallets'
  | 'total-transactions'
  | 'suspicious-transactions'
  | 'ai-analyses'
  | 'active-investigations'
  | 'unread-notifications'
  | 'risk-distribution'
  | 'activity-trend'
  | 'transaction-volume'
  | 'incoming-vs-outgoing'
  | 'recent-investigations'
  | 'recent-notifications'
  | 'high-risk-alerts'
  | 'recent-analyses'
  | 'watchlist-overview';

export type DashboardDataSourceKey =
  | 'metrics'
  | 'analyses'
  | 'cases'
  | 'notifications'
  | 'watchlist';

export interface DashboardWidgetConfig {
  widgetId: DashboardWidgetId;
  visible: boolean;
  order: number;
  size: DashboardWidgetSize;
}

export interface DashboardWidgetMeta {
  widgetId: DashboardWidgetId;
  category: DashboardWidgetCategory;
  name: string;
  description: string;
  defaultVisible: boolean;
  defaultOrder: number;
  defaultSize: DashboardWidgetSize;
  allowedSizes: DashboardWidgetSize[];
  dataDependencies: DashboardDataSourceKey[];
}

export interface DashboardPreferencesResponse {
  success: boolean;
  layout: DashboardWidgetConfig[];
  isDefault: boolean;
  updatedAt: string | null;
  message?: string;
}

export const DASHBOARD_WIDGET_SIZE_LABELS: Record<DashboardWidgetSize, { label: string; hint: string }> = {
  small: { label: 'Small', hint: '1 column' },
  medium: { label: 'Medium', hint: '2 columns' },
  large: { label: 'Large', hint: 'Full width' },
};

export const DASHBOARD_WIDGET_CATEGORY_LABELS: Record<DashboardWidgetCategory, string> = {
  stat: 'KPI Card',
  chart: 'Chart',
  panel: 'Widget Panel',
};

export const DASHBOARD_WIDGET_REGISTRY: DashboardWidgetMeta[] = [
  // Statistic Cards
  {
    widgetId: 'total-wallets',
    category: 'stat',
    name: 'Total Wallets Analyzed',
    description: 'Unique public wallet addresses evaluated.',
    defaultVisible: true,
    defaultOrder: 1,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'low-risk-wallets',
    category: 'stat',
    name: 'Low Risk Wallets',
    description: 'Evaluated wallets matching normal behavioral baselines.',
    defaultVisible: true,
    defaultOrder: 2,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'medium-risk-wallets',
    category: 'stat',
    name: 'Medium Risk Wallets',
    description: 'Wallets showing moderate anomaly indicators.',
    defaultVisible: true,
    defaultOrder: 3,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'high-risk-wallets',
    category: 'stat',
    name: 'High-Risk Wallets',
    description: 'High or Critical risk wallets requiring review.',
    defaultVisible: true,
    defaultOrder: 4,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'total-transactions',
    category: 'stat',
    name: 'Total Transactions',
    description: 'Observed blockchain transfers across evaluated wallets.',
    defaultVisible: true,
    defaultOrder: 5,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'suspicious-transactions',
    category: 'stat',
    name: 'Suspicious Transactions',
    description: 'Non-low severity suspicious indicators flagged.',
    defaultVisible: true,
    defaultOrder: 6,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'ai-analyses',
    category: 'stat',
    name: 'AI Analyses',
    description: 'Completed machine learning risk evaluations.',
    defaultVisible: true,
    defaultOrder: 7,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'active-investigations',
    category: 'stat',
    name: 'Active Investigations',
    description: 'Open and In Progress investigation cases count.',
    defaultVisible: true,
    defaultOrder: 8,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['cases'],
  },
  {
    widgetId: 'unread-notifications',
    category: 'stat',
    name: 'Unread Notifications',
    description: 'Unread alerts, high-risk detections, and report notices.',
    defaultVisible: true,
    defaultOrder: 9,
    defaultSize: 'small',
    allowedSizes: ['small'],
    dataDependencies: ['notifications'],
  },

  // Charts
  {
    widgetId: 'risk-distribution',
    category: 'chart',
    name: 'Wallet Risk Distribution',
    description: 'Donut breakdown of evaluated wallets by risk tier.',
    defaultVisible: true,
    defaultOrder: 10,
    defaultSize: 'small',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'activity-trend',
    category: 'chart',
    name: 'Suspicious Activity Trend',
    description: 'Timeline comparing completed analyses against elevated risk flags.',
    defaultVisible: true,
    defaultOrder: 11,
    defaultSize: 'small',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'transaction-volume',
    category: 'chart',
    name: 'Transaction Volume',
    description: 'Daily observed blockchain transfer volume in ETH.',
    defaultVisible: true,
    defaultOrder: 12,
    defaultSize: 'small',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['metrics'],
  },
  {
    widgetId: 'incoming-vs-outgoing',
    category: 'chart',
    name: 'Incoming vs Outgoing Flow',
    description: 'Comparison of incoming and outgoing transaction flow in ETH.',
    defaultVisible: false,
    defaultOrder: 13,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['metrics'],
  },

  // Panels
  {
    widgetId: 'recent-investigations',
    category: 'panel',
    name: 'Recent Investigations',
    description: 'Latest investigation cases with status and priority indicators.',
    defaultVisible: true,
    defaultOrder: 14,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['cases'],
  },
  {
    widgetId: 'recent-notifications',
    category: 'panel',
    name: 'Recent Notifications',
    description: 'Latest alerts for completed analyses, risk detections, and reports.',
    defaultVisible: true,
    defaultOrder: 15,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['notifications'],
  },
  {
    widgetId: 'high-risk-alerts',
    category: 'panel',
    name: 'High-Risk Wallet Alerts',
    description: 'High and Critical risk wallets surfaced for priority triage.',
    defaultVisible: true,
    defaultOrder: 16,
    defaultSize: 'large',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['analyses'],
  },
  {
    widgetId: 'recent-analyses',
    category: 'panel',
    name: 'Recent Wallet Analyses',
    description: 'Searchable, paginated table of recent wallet risk evaluations.',
    defaultVisible: true,
    defaultOrder: 17,
    defaultSize: 'large',
    allowedSizes: ['medium', 'large'],
    dataDependencies: ['analyses'],
  },
  {
    widgetId: 'watchlist-overview',
    category: 'panel',
    name: 'Watchlist Overview',
    description: 'Summary of saved watchlist addresses and latest risk statuses.',
    defaultVisible: false,
    defaultOrder: 18,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
    dataDependencies: ['watchlist'],
  },
];

export const DASHBOARD_WIDGET_MAP = new Map<DashboardWidgetId, DashboardWidgetMeta>(
  DASHBOARD_WIDGET_REGISTRY.map((w) => [w.widgetId, w])
);

export function getDefaultDashboardLayout(): DashboardWidgetConfig[] {
  return DASHBOARD_WIDGET_REGISTRY.map((w) => ({
    widgetId: w.widgetId,
    visible: w.defaultVisible,
    order: w.defaultOrder,
    size: w.defaultSize,
  }));
}

/**
 * Safely merges a raw/potentially outdated layout with canonical registry defaults.
 */
export function normalizeDashboardLayout(rawLayout: unknown): DashboardWidgetConfig[] {
  if (!Array.isArray(rawLayout) || rawLayout.length === 0) {
    return getDefaultDashboardLayout();
  }

  const seen = new Set<DashboardWidgetId>();
  const valid: DashboardWidgetConfig[] = [];

  const sorted = [...rawLayout].sort((a, b) => {
    const orderA =
      a && typeof a === 'object' && typeof (a as DashboardWidgetConfig).order === 'number'
        ? (a as DashboardWidgetConfig).order
        : Number.MAX_SAFE_INTEGER;
    const orderB =
      b && typeof b === 'object' && typeof (b as DashboardWidgetConfig).order === 'number'
        ? (b as DashboardWidgetConfig).order
        : Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });

  for (const item of sorted) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<DashboardWidgetConfig>;
    if (typeof candidate.widgetId !== 'string') continue;
    const meta = DASHBOARD_WIDGET_MAP.get(candidate.widgetId as DashboardWidgetId);
    if (!meta || seen.has(meta.widgetId)) continue;

    seen.add(meta.widgetId);
    const size: DashboardWidgetSize =
      candidate.size && meta.allowedSizes.includes(candidate.size)
        ? candidate.size
        : meta.defaultSize;

    valid.push({
      widgetId: meta.widgetId,
      visible: typeof candidate.visible === 'boolean' ? candidate.visible : meta.defaultVisible,
      order: valid.length + 1,
      size,
    });
  }

  for (const meta of DASHBOARD_WIDGET_REGISTRY) {
    if (!seen.has(meta.widgetId)) {
      valid.push({
        widgetId: meta.widgetId,
        visible: meta.defaultVisible,
        order: valid.length + 1,
        size: meta.defaultSize,
      });
    }
  }

  return valid;
}

export function getWidgetDataDependencies(layout: DashboardWidgetConfig[]): Set<DashboardDataSourceKey> {
  const deps = new Set<DashboardDataSourceKey>();
  for (const item of layout) {
    if (!item.visible) continue;
    const meta = DASHBOARD_WIDGET_MAP.get(item.widgetId);
    if (!meta) continue;
    for (const d of meta.dataDependencies) {
      deps.add(d);
    }
  }
  return deps;
}
