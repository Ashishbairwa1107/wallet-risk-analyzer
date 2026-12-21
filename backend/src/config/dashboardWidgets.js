/**
 * Canonical server-side registry of customizable dashboard widgets.
 * Any layout item submitted by a client is validated against this registry.
 */

const VALID_SIZES = ['small', 'medium', 'large'];

const DASHBOARD_WIDGET_REGISTRY = [
  // Statistic Cards (fixed small size inside consistent KPI card grid)
  {
    widgetId: 'total-wallets',
    category: 'stat',
    name: 'Total Wallets Analyzed',
    description: 'Count of unique public wallet addresses evaluated.',
    defaultVisible: true,
    defaultOrder: 1,
    defaultSize: 'small',
    allowedSizes: ['small'],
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
  },
  {
    widgetId: 'high-risk-wallets',
    category: 'stat',
    name: 'High-Risk Wallets',
    description: 'Wallets classified as High or Critical risk requiring review.',
    defaultVisible: true,
    defaultOrder: 4,
    defaultSize: 'small',
    allowedSizes: ['small'],
  },
  {
    widgetId: 'total-transactions',
    category: 'stat',
    name: 'Total Transactions',
    description: 'Total observed blockchain transfers across analyzed wallets.',
    defaultVisible: true,
    defaultOrder: 5,
    defaultSize: 'small',
    allowedSizes: ['small'],
  },
  {
    widgetId: 'suspicious-transactions',
    category: 'stat',
    name: 'Suspicious Transactions',
    description: 'Count of non-low severity suspicious indicators flagged.',
    defaultVisible: true,
    defaultOrder: 6,
    defaultSize: 'small',
    allowedSizes: ['small'],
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
  },
  {
    widgetId: 'active-investigations',
    category: 'stat',
    name: 'Active Investigations',
    description: 'Open and In Progress investigation case count.',
    defaultVisible: true,
    defaultOrder: 8,
    defaultSize: 'small',
    allowedSizes: ['small'],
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
  },

  // Charts (resizable: small / medium / large)
  {
    widgetId: 'risk-distribution',
    category: 'chart',
    name: 'Wallet Risk Distribution',
    description: 'Donut breakdown of evaluated wallets by risk tier.',
    defaultVisible: true,
    defaultOrder: 10,
    defaultSize: 'small',
    allowedSizes: ['small', 'medium', 'large'],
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
  },
  {
    widgetId: 'incoming-vs-outgoing',
    category: 'chart',
    name: 'Incoming vs Outgoing Flow',
    description: 'Comparison of incoming and outgoing transaction counts and ETH volume.',
    defaultVisible: false,
    defaultOrder: 13,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
  },

  // Activity & Investigation Panels
  {
    widgetId: 'recent-investigations',
    category: 'panel',
    name: 'Recent Investigations',
    description: 'Latest investigation cases with status and priority indicators.',
    defaultVisible: true,
    defaultOrder: 14,
    defaultSize: 'medium',
    allowedSizes: ['small', 'medium', 'large'],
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
  },
];

const WIDGET_MAP = new Map(DASHBOARD_WIDGET_REGISTRY.map((w) => [w.widgetId, w]));

function getDefaultLayout() {
  return DASHBOARD_WIDGET_REGISTRY.map((w) => ({
    widgetId: w.widgetId,
    visible: w.defaultVisible,
    order: w.defaultOrder,
    size: w.defaultSize,
  }));
}

/**
 * Merges a persisted (potentially outdated or partial) layout with the canonical widget registry.
 * - Drops unknown/removed widget IDs
 * - Deduplicates repeated widget IDs
 * - Clamps unsupported sizes back to widget defaultSize
 * - Appends any newly introduced widgets using their defaults
 * - Re-indexes order sequentially starting from 1
 */
function mergeWithDefaults(rawLayout) {
  if (!Array.isArray(rawLayout) || rawLayout.length === 0) {
    return getDefaultLayout();
  }

  const seen = new Set();
  const validEntries = [];

  const sortedRaw = [...rawLayout].sort((a, b) => {
    const orderA = typeof a?.order === 'number' && Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b?.order === 'number' && Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
    return orderA - orderB;
  });

  for (const entry of sortedRaw) {
    if (!entry || typeof entry.widgetId !== 'string') continue;
    const meta = WIDGET_MAP.get(entry.widgetId);
    if (!meta || seen.has(entry.widgetId)) continue;

    seen.add(entry.widgetId);
    const size =
      typeof entry.size === 'string' && meta.allowedSizes.includes(entry.size)
        ? entry.size
        : meta.defaultSize;

    validEntries.push({
      widgetId: meta.widgetId,
      visible: typeof entry.visible === 'boolean' ? entry.visible : meta.defaultVisible,
      order: validEntries.length + 1,
      size,
    });
  }

  // Append newly added widgets missing from saved user preferences
  for (const meta of DASHBOARD_WIDGET_REGISTRY) {
    if (!seen.has(meta.widgetId)) {
      validEntries.push({
        widgetId: meta.widgetId,
        visible: meta.defaultVisible,
        order: validEntries.length + 1,
        size: meta.defaultSize,
      });
    }
  }

  return validEntries;
}

/**
 * Strictly validates a client-submitted layout array for PUT /api/dashboard/preferences.
 * Returns { valid: true, layout } or { valid: false, error }.
 */
function validateSubmittedLayout(rawLayout) {
  if (!Array.isArray(rawLayout) || rawLayout.length === 0) {
    return { valid: false, error: 'layout must be a non-empty array of widget configurations.' };
  }

  if (rawLayout.length > DASHBOARD_WIDGET_REGISTRY.length) {
    return {
      valid: false,
      error: `layout cannot contain more than ${DASHBOARD_WIDGET_REGISTRY.length} widgets.`,
    };
  }

  const seen = new Set();
  const normalized = [];

  for (let i = 0; i < rawLayout.length; i += 1) {
    const item = rawLayout[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { valid: false, error: `layout[${i}] must be an object.` };
    }

    const { widgetId, visible, order, size } = item;

    if (typeof widgetId !== 'string' || !WIDGET_MAP.has(widgetId)) {
      return {
        valid: false,
        error: `Unknown or unsupported widgetId "${String(widgetId)}".`,
      };
    }

    if (seen.has(widgetId)) {
      return {
        valid: false,
        error: `Duplicate widgetId "${widgetId}" is not allowed.`,
      };
    }
    seen.add(widgetId);

    if (typeof visible !== 'boolean') {
      return {
        valid: false,
        error: `visible for widget "${widgetId}" must be a boolean.`,
      };
    }

    if (order !== undefined && (typeof order !== 'number' || !Number.isInteger(order) || order < 0)) {
      return {
        valid: false,
        error: `order for widget "${widgetId}" must be a non-negative integer.`,
      };
    }

    const meta = WIDGET_MAP.get(widgetId);
    if (typeof size !== 'string' || !VALID_SIZES.includes(size)) {
      return {
        valid: false,
        error: `size for widget "${widgetId}" must be one of: ${VALID_SIZES.join(', ')}.`,
      };
    }

    if (!meta.allowedSizes.includes(size)) {
      return {
        valid: false,
        error: `size "${size}" is not supported for widget "${widgetId}". Allowed: ${meta.allowedSizes.join(', ')}.`,
      };
    }

    normalized.push({
      widgetId,
      visible,
      order: order !== undefined ? order : i + 1,
      size,
    });
  }

  // Sort by submitted order and append any missing registered widgets with defaults
  normalized.sort((a, b) => a.order - b.order);

  const merged = mergeWithDefaults(normalized);
  return { valid: true, layout: merged };
}

module.exports = {
  VALID_SIZES,
  DASHBOARD_WIDGET_REGISTRY,
  WIDGET_MAP,
  getDefaultLayout,
  mergeWithDefaults,
  validateSubmittedLayout,
};
