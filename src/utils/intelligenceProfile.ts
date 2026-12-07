import {
  BlockchainNetworkId,
  ProfileClassificationRule,
  ProfileCounterpartyRecord,
  ProfileDateRangeFilter,
  TransactionRecord,
  WalletIntelligenceProfileResult,
} from '@/types/wallet';
import { shortenAddress } from './formatters';
import { getNetworkMeta } from './validators';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DORMANCY_DAYS = 90;
const HIGH_VOLUME_THRESHOLD_ETH = 100;

function roundEth(val: number, decimals = 6): number {
  return Number(val.toFixed(decimals));
}

function calculateMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return roundEth(med);
}

function formatDurationLabel(spanMs: number, validCount: number): string {
  if (validCount === 0) return 'Unavailable';
  if (validCount === 1 || spanMs <= 0) return 'Single observed transaction';
  const totalHours = spanMs / (60 * 60 * 1000);
  if (totalHours < 24) {
    const hrs = Math.max(1, Math.round(totalHours));
    return `${hrs} hour${hrs === 1 ? '' : 's'}`;
  }
  const totalDays = Math.floor(spanMs / DAY_MS);
  if (totalDays < 30) {
    return `${totalDays} day${totalDays === 1 ? '' : 's'}`;
  }
  const years = Math.floor(totalDays / 365);
  const rem = totalDays % 365;
  const months = Math.floor(rem / 30);
  const days = rem % 30;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} yr${years > 1 ? 's' : ''}`);
  if (months > 0) parts.push(`${months} mo${months > 1 ? 's' : ''}`);
  if (years === 0 && days > 0) parts.push(`${days} day${days > 1 ? 's' : ''}`);
  return `${parts.join(', ')} (${totalDays} days)`;
}

function resolveRangeBounds(dateRange?: ProfileDateRangeFilter): {
  preset: ProfileDateRangeFilter['preset'];
  startDate: string | null;
  endDate: string | null;
  startMs: number | null;
  endMs: number | null;
} {
  if (!dateRange || dateRange.preset === 'all') {
    return { preset: 'all', startDate: null, endDate: null, startMs: null, endMs: null };
  }
  const now = Date.now();
  const presetDays: Record<string, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '1y': 365,
  };
  if (dateRange.preset in presetDays) {
    const startMs = now - presetDays[dateRange.preset] * DAY_MS;
    return {
      preset: dateRange.preset,
      startDate: new Date(startMs).toISOString(),
      endDate: new Date(now).toISOString(),
      startMs,
      endMs: now,
    };
  }
  const startMs = dateRange.startDate ? Date.parse(dateRange.startDate) : null;
  const endMsRaw = dateRange.endDate ? Date.parse(dateRange.endDate) : null;
  const endMs =
    endMsRaw !== null && !Number.isNaN(endMsRaw) && dateRange.endDate && /^\d{4}-\d{2}-\d{2}$/.test(dateRange.endDate)
      ? endMsRaw + DAY_MS - 1
      : endMsRaw;
  return {
    preset: 'custom',
    startDate: startMs !== null && !Number.isNaN(startMs) ? new Date(startMs).toISOString() : null,
    endDate: endMs !== null && !Number.isNaN(endMs) ? new Date(endMs).toISOString() : null,
    startMs: startMs !== null && !Number.isNaN(startMs) ? startMs : null,
    endMs: endMs !== null && !Number.isNaN(endMs) ? endMs : null,
  };
}

/**
 * Computes a complete WalletIntelligenceProfileResult dynamically from observed TransactionRecords
 * for explicit Demo Mode preview without fabricated or hardcoded metrics.
 */
export function buildDemoIntelligenceProfile(
  walletAddress: string,
  blockchain: BlockchainNetworkId,
  rawTransactions: TransactionRecord[],
  dateRange?: ProfileDateRangeFilter,
  dormancyDays = DEFAULT_DORMANCY_DAYS
): WalletIntelligenceProfileResult {
  const walletLower = walletAddress.trim().toLowerCase();
  const unit = getNetworkMeta(blockchain).symbol;
  const range = resolveRangeBounds(dateRange);

  const dedupMap = new Map<string, TransactionRecord>();
  for (const tx of rawTransactions) {
    if (!dedupMap.has(tx.hash)) dedupMap.set(tx.hash, tx);
  }
  const allUnique = Array.from(dedupMap.values());

  const filteredByRange =
    range.startMs !== null || range.endMs !== null
      ? allUnique.filter((tx) => {
          const ms = Date.parse(tx.timestamp);
          if (Number.isNaN(ms)) return false;
          if (range.startMs !== null && ms < range.startMs) return false;
          if (range.endMs !== null && ms > range.endMs) return false;
          return true;
        })
      : allUnique;

  const failedTxs = filteredByRange.filter((tx) => tx.status === 'failed');
  const confirmed = filteredByRange.filter((tx) => tx.status !== 'failed');

  let incomingTransactions = 0;
  let outgoingTransactions = 0;
  let incomingVolume = 0;
  let outgoingVolume = 0;
  const values: number[] = [];
  const cpMap = new Map<string, ProfileCounterpartyRecord & { _firstMs: number | null; _lastMs: number | null }>();
  const incomingCpSet = new Set<string>();
  const outgoingCpSet = new Set<string>();

  for (const tx of confirmed) {
    const val = Number(tx.valueEth) || 0;
    values.push(val);
    const isIncoming = tx.direction === 'incoming';
    const cp = (isIncoming ? tx.from : tx.to).toLowerCase();

    if (isIncoming) {
      incomingTransactions += 1;
      incomingVolume += val;
      if (cp && cp !== walletLower) incomingCpSet.add(cp);
    } else {
      outgoingTransactions += 1;
      outgoingVolume += val;
      if (cp && cp !== walletLower) outgoingCpSet.add(cp);
    }

    if (cp && cp !== walletLower) {
      const ms = Date.parse(tx.timestamp);
      const cur = cpMap.get(cp) ?? {
        walletAddress: cp,
        shortAddress: shortenAddress(cp),
        transactionCount: 0,
        incomingCount: 0,
        outgoingCount: 0,
        totalInteractionVolume: 0,
        incomingVolume: 0,
        outgoingVolume: 0,
        firstInteractionDate: null,
        lastInteractionDate: null,
        _firstMs: null,
        _lastMs: null,
      };
      cur.transactionCount += 1;
      cur.totalInteractionVolume = roundEth(cur.totalInteractionVolume + val);
      if (isIncoming) {
        cur.incomingCount += 1;
        cur.incomingVolume = roundEth(cur.incomingVolume + val);
      } else {
        cur.outgoingCount += 1;
        cur.outgoingVolume = roundEth(cur.outgoingVolume + val);
      }
      if (!Number.isNaN(ms)) {
        if (cur._firstMs === null || ms < cur._firstMs) {
          cur._firstMs = ms;
          cur.firstInteractionDate = new Date(ms).toISOString();
        }
        if (cur._lastMs === null || ms > cur._lastMs) {
          cur._lastMs = ms;
          cur.lastInteractionDate = new Date(ms).toISOString();
        }
      }
      cpMap.set(cp, cur);
    }
  }

  const totalTransactions = confirmed.length;
  const totalCounterparties = cpMap.size;
  const incomingVolRounded = roundEth(incomingVolume);
  const outgoingVolRounded = roundEth(outgoingVolume);
  const totalTransactionVolume = roundEth(incomingVolume + outgoingVolume);
  const netFlow = roundEth(incomingVolume - outgoingVolume);
  const averageTransactionValue = totalTransactions > 0 ? roundEth(totalTransactionVolume / totalTransactions) : null;
  const averageIncomingValue = incomingTransactions > 0 ? roundEth(incomingVolume / incomingTransactions) : null;
  const averageOutgoingValue = outgoingTransactions > 0 ? roundEth(outgoingVolume / outgoingTransactions) : null;
  const medianTransactionValue = calculateMedian(values);
  const maxTransactionValue = values.length > 0 ? roundEth(Math.max(...values)) : null;
  const minTransactionValue = values.length > 0 ? roundEth(Math.min(...values)) : null;

  const validSorted = confirmed
    .filter((tx) => !Number.isNaN(Date.parse(tx.timestamp)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const firstTransactionDate = validSorted.length > 0 ? validSorted[0].timestamp : null;
  const lastTransactionDate = validSorted.length > 0 ? validSorted[validSorted.length - 1].timestamp : null;
  const firstMs = firstTransactionDate ? Date.parse(firstTransactionDate) : 0;
  const lastMs = lastTransactionDate ? Date.parse(lastTransactionDate) : 0;
  const spanMs = validSorted.length >= 2 ? lastMs - firstMs : 0;
  const observedDays = validSorted.length > 0 ? Math.max(1, Number((spanMs / DAY_MS).toFixed(2))) : null;
  const observedWeeks = validSorted.length > 0 ? Math.max(1, Number((spanMs / (7 * DAY_MS)).toFixed(2))) : null;
  const avgTransactionsPerDay = observedDays !== null ? Number((validSorted.length / observedDays).toFixed(2)) : null;
  const avgTransactionsPerWeek = observedWeeks !== null ? Number((validSorted.length / observedWeeks).toFixed(2)) : null;
  const daysSinceLastTransaction = lastTransactionDate
    ? Math.max(0, Math.floor((Date.now() - lastMs) / DAY_MS))
    : null;

  const byDay = new Map<
    string,
    { date: string; txCount: number; incomingCount: number; outgoingCount: number; totalVolumeEth: number; incomingEth: number; outgoingEth: number }
  >();
  for (const tx of validSorted) {
    const day = tx.timestamp.slice(0, 10);
    const pt = byDay.get(day) ?? {
      date: day,
      txCount: 0,
      incomingCount: 0,
      outgoingCount: 0,
      totalVolumeEth: 0,
      incomingEth: 0,
      outgoingEth: 0,
    };
    const val = Number(tx.valueEth) || 0;
    pt.txCount += 1;
    pt.totalVolumeEth = roundEth(pt.totalVolumeEth + val);
    if (tx.direction === 'incoming') {
      pt.incomingCount += 1;
      pt.incomingEth = roundEth(pt.incomingEth + val);
    } else {
      pt.outgoingCount += 1;
      pt.outgoingEth = roundEth(pt.outgoingEth + val);
    }
    byDay.set(day, pt);
  }
  const dailySeries = Array.from(byDay.values());
  const activeDaysCount = dailySeries.length;
  const totalCalDays =
    dailySeries.length > 0
      ? Math.max(
          1,
          Math.floor(
            (Date.parse(`${dailySeries[dailySeries.length - 1].date}T00:00:00Z`) -
              Date.parse(`${dailySeries[0].date}T00:00:00Z`)) /
              DAY_MS
          ) + 1
        )
      : 0;

  let longestGapDays = 0;
  const inactivePeriods: { start: string; end: string; gapDays: number }[] = [];
  for (let i = 1; i < validSorted.length; i += 1) {
    const gap = (Date.parse(validSorted[i].timestamp) - Date.parse(validSorted[i - 1].timestamp)) / DAY_MS;
    if (gap > longestGapDays) longestGapDays = Number(gap.toFixed(1));
    if (gap >= 7) {
      inactivePeriods.push({
        start: validSorted[i - 1].timestamp,
        end: validSorted[i].timestamp,
        gapDays: Number(gap.toFixed(1)),
      });
    }
  }

  const topCounterparties: ProfileCounterpartyRecord[] = Array.from(cpMap.values())
    .sort((a, b) => b.transactionCount - a.transactionCount || b.totalInteractionVolume - a.totalInteractionVolume)
    .slice(0, 50)
    .map(({ _firstMs, _lastMs, ...rest }) => rest);

  const buckets = [
    { range: `0 ${unit}`, count: 0, volumeEth: 0, min: 0, max: 0 },
    { range: `>0 – 0.01 ${unit}`, count: 0, volumeEth: 0, min: 0, max: 0.01 },
    { range: `0.01 – 0.1 ${unit}`, count: 0, volumeEth: 0, min: 0.01, max: 0.1 },
    { range: `0.1 – 1 ${unit}`, count: 0, volumeEth: 0, min: 0.1, max: 1 },
    { range: `1 – 10 ${unit}`, count: 0, volumeEth: 0, min: 1, max: 10 },
    { range: `10 – 100 ${unit}`, count: 0, volumeEth: 0, min: 10, max: 100 },
    { range: `> 100 ${unit}`, count: 0, volumeEth: 0, min: 100, max: Number.POSITIVE_INFINITY },
  ];
  for (const val of values) {
    if (val === 0) {
      buckets[0].count += 1;
    } else {
      for (let i = 1; i < buckets.length; i += 1) {
        if (val > buckets[i].min && val <= buckets[i].max) {
          buckets[i].count += 1;
          buckets[i].volumeEth = roundEth(buckets[i].volumeEth + val);
          break;
        }
      }
    }
  }

  const classifications: ProfileClassificationRule[] = [];
  const txPerDay = avgTransactionsPerDay ?? 0;
  if (totalTransactions >= 3) {
    const isHighlyActive = txPerDay >= 5 || (totalTransactions >= 50 && (observedDays ?? 999) <= 30);
    if (isHighlyActive) {
      classifications.push({
        id: 'highly_active',
        label: 'Highly Active Wallet',
        category: 'Activity Cadence',
        reason: `Recorded ${txPerDay} tx/day across ${totalTransactions} confirmed transactions (threshold: >= 5 tx/day).`,
      });
    }
    const isDormant = daysSinceLastTransaction !== null && daysSinceLastTransaction >= dormancyDays;
    if (isDormant && lastTransactionDate) {
      classifications.push({
        id: 'dormant',
        label: 'Dormant Wallet',
        category: 'Recency',
        reason: `Latest observed transaction was ${daysSinceLastTransaction} days ago (${lastTransactionDate.slice(0, 10)}), exceeding ${dormancyDays} days.`,
      });
    }
    const isRegular = !isHighlyActive && !isDormant && (txPerDay >= 0.2 || (activeDaysCount >= 5 && totalTransactions >= 10));
    if (isRegular) {
      classifications.push({
        id: 'regular',
        label: 'Regular Wallet',
        category: 'Activity Cadence',
        reason: `Consistent activity averaging ${txPerDay} tx/day across ${activeDaysCount} active day(s).`,
      });
    }
    if (!isHighlyActive && !isRegular) {
      classifications.push({
        id: 'occasional',
        label: 'Occasional Wallet',
        category: 'Activity Cadence',
        reason: `Infrequent transfer cadence averaging ${txPerDay} tx/day over ${observedDays ?? 0} observed day(s).`,
      });
    }
    if (totalTransactionVolume >= HIGH_VOLUME_THRESHOLD_ETH) {
      classifications.push({
        id: 'high_volume',
        label: 'High-Volume Wallet',
        category: 'Volume Profile',
        reason: `Cumulative native transfer volume (${totalTransactionVolume.toFixed(4)} ${unit}) exceeds ${HIGH_VOLUME_THRESHOLD_ETH} ${unit}.`,
      });
    }
    if (totalCounterparties >= 25 && totalTransactions >= 50 && txPerDay >= 3 && incomingTransactions >= 5 && outgoingTransactions >= 5) {
      classifications.push({
        id: 'exchange_like',
        label: 'Exchange-Like Activity',
        category: 'Structural Pattern',
        reason: `High counterparty breadth (${totalCounterparties} addresses) with bidirectional throughput (${txPerDay} tx/day). Structural indicator only; does not identify ownership.`,
      });
    }
  }

  const largeTransactions =
    totalTransactions >= 4 && averageTransactionValue && averageTransactionValue > 0
      ? confirmed
          .filter((tx) => tx.valueEth >= Math.max(averageTransactionValue * 3, (medianTransactionValue ?? 0) * 5))
          .sort((a, b) => b.valueEth - a.valueEth)
          .slice(0, 10)
          .map((tx) => ({
            hash: tx.hash,
            timestamp: tx.timestamp,
            direction: tx.direction,
            valueEth: tx.valueEth,
            counterparty: tx.direction === 'incoming' ? tx.from : tx.to,
            ratioToAverage: Number((tx.valueEth / averageTransactionValue).toFixed(2)),
            ratioToMedian: medianTransactionValue && medianTransactionValue > 0 ? Number((tx.valueEth / medianTransactionValue).toFixed(2)) : null,
          }))
      : [];

  const insights = [];
  if (totalTransactions === 0) {
    insights.push({
      id: 'demo-empty',
      title: 'No Confirmed Transfers in Selected Window',
      category: 'Coverage',
      statement: 'No confirmed transactions matched the selected wallet and date filter in demo dataset.',
      explanation: 'Calculated from illustrative demo transaction records.',
      metricValue: '0 txs',
    });
  } else {
    const outPct = Number(((outgoingTransactions / totalTransactions) * 100).toFixed(1));
    insights.push({
      id: 'demo-cp',
      title: 'Counterparty Network Breadth',
      category: 'Counterparties',
      statement: `This wallet has interacted with ${totalCounterparties} unique address${totalCounterparties === 1 ? '' : 'es'} across ${totalTransactions} illustrative transactions.`,
      explanation: 'Unique counterparties normalized from demo transaction records.',
      metricValue: `${totalCounterparties} addresses`,
    });
    insights.push({
      id: 'demo-dir',
      title: 'Directional Transfer Distribution',
      category: 'Flow Direction',
      statement: `Outgoing transactions account for ${outPct}% of total transaction count (${outgoingTransactions} outgoing vs ${incomingTransactions} incoming).`,
      explanation: 'Calculated as (outgoing count / total confirmed transactions) * 100.',
      metricValue: `${outPct}% outgoing`,
    });
    if (largeTransactions.length > 0 && averageTransactionValue) {
      insights.push({
        id: 'demo-large',
        title: 'Historically Large Transfer Observed',
        category: 'Transaction Values',
        statement: `A large transfer of ${largeTransactions[0].valueEth.toFixed(4)} ${unit} was observed compared with the wallet average (${averageTransactionValue.toFixed(4)} ${unit}).`,
        explanation: 'Statistical comparison against this wallet’s own historical mean/median; not a fraud verdict.',
        metricValue: `${largeTransactions[0].valueEth.toFixed(4)} ${unit}`,
      });
    }
  }

  return {
    profileId: `demo-prof-${walletLower.slice(2, 10)}`,
    walletAddress: walletLower,
    shortAddress: shortenAddress(walletLower),
    blockchain,
    unit,
    dataSource: 'demo',
    totalTransactions,
    failedTransactions: failedTxs.length,
    totalCounterparties,
    incomingTransactions,
    outgoingTransactions,
    incomingVolume: incomingVolRounded,
    outgoingVolume: outgoingVolRounded,
    totalTransactionVolume,
    netFlow,
    averageTransactionValue,
    medianTransactionValue,
    firstTransactionDate,
    lastTransactionDate,
    activityDuration: {
      days: observedDays !== null ? Math.floor(spanMs / DAY_MS) : null,
      hours: validSorted.length > 0 ? Math.floor(spanMs / (60 * 60 * 1000)) : null,
      observedWindowDays: observedDays,
      label: formatDurationLabel(spanMs, validSorted.length),
    },
    activityFrequency: {
      avgTransactionsPerDay,
      avgTransactionsPerWeek,
      activeDaysCount,
      inactiveDaysCount: Math.max(0, totalCalDays - activeDaysCount),
      longestGapDays,
      inactiveGapsCount: inactivePeriods.length,
      daysSinceLastTransaction,
      activePeriods: [...dailySeries]
        .sort((a, b) => b.txCount - a.txCount)
        .slice(0, 5)
        .map((d) => ({ date: d.date, txCount: d.txCount, volumeEth: d.totalVolumeEth })),
      inactivePeriods: inactivePeriods.slice(0, 5),
      recentWindowComparison: {
        available: false,
        currentPeriodCount: validSorted.length,
        previousPeriodCount: null,
        changePct: null,
        basis: 'demo_dataset',
      },
    },
    valueStatistics: {
      unit,
      averageIncomingValue,
      averageOutgoingValue,
      overallAverageValue: averageTransactionValue,
      medianTransactionValue,
      maxTransactionValue,
      minTransactionValue,
      largeTransactions,
    },
    flowAnalysis: {
      unit,
      incomingTransactions,
      outgoingTransactions,
      incomingVolume: incomingVolRounded,
      outgoingVolume: outgoingVolRounded,
      totalTransactionVolume,
      netFlow,
      txRatio: outgoingTransactions > 0 ? Number((incomingTransactions / outgoingTransactions).toFixed(2)) : null,
      txRatioLabel:
        outgoingTransactions > 0
          ? `${Number((incomingTransactions / outgoingTransactions).toFixed(2))}:1`
          : incomingTransactions > 0
            ? 'All Incoming (0 outgoing)'
            : 'N/A',
      volumeRatio: outgoingVolume > 0 ? Number((incomingVolume / outgoingVolume).toFixed(2)) : null,
      volumeRatioLabel:
        outgoingVolume > 0
          ? `${Number((incomingVolume / outgoingVolume).toFixed(2))}:1`
          : incomingVolume > 0
            ? 'All Incoming (0 outgoing)'
            : 'N/A',
      incomingTxSharePct: totalTransactions > 0 ? Number(((incomingTransactions / totalTransactions) * 100).toFixed(1)) : null,
      outgoingTxSharePct: totalTransactions > 0 ? Number(((outgoingTransactions / totalTransactions) * 100).toFixed(1)) : null,
      incomingVolumeSharePct: totalTransactionVolume > 0 ? Number(((incomingVolume / totalTransactionVolume) * 100).toFixed(1)) : null,
      outgoingVolumeSharePct: totalTransactionVolume > 0 ? Number(((outgoingVolume / totalTransactionVolume) * 100).toFixed(1)) : null,
    },
    counterpartySummary: {
      totalUniqueCounterparties: totalCounterparties,
      incomingCounterpartiesCount: incomingCpSet.size,
      outgoingCounterpartiesCount: outgoingCpSet.size,
      mostFrequentCounterparty: topCounterparties[0] ?? null,
    },
    topCounterparties,
    activityClassification: {
      status: totalTransactions >= 3 ? 'classified' : 'insufficient_data',
      primaryLabel:
        totalTransactions >= 3
          ? classifications[0]?.label || 'Occasional Wallet'
          : 'Insufficient Data for Classification',
      dormancyThresholdDays: dormancyDays,
      highVolumeThresholdEth: HIGH_VOLUME_THRESHOLD_ETH,
      classifications,
      reason:
        totalTransactions >= 3
          ? `Evaluated ${classifications.length} classification rule(s) on illustrative demo transactions.`
          : 'Fewer than 3 confirmed transactions available for classification.',
    },
    behavioralInsights: insights,
    chartData: {
      activityOverTime: dailySeries.map((d) => ({
        date: d.date,
        txCount: d.txCount,
        incomingCount: d.incomingCount,
        outgoingCount: d.outgoingCount,
      })),
      incomingVsOutgoing: {
        counts: [
          { name: 'Incoming', value: incomingTransactions, color: '#14B8A6' },
          { name: 'Outgoing', value: outgoingTransactions, color: '#38BDF8' },
        ],
        volume: [
          { name: 'Incoming', value: incomingVolRounded, color: '#14B8A6' },
          { name: 'Outgoing', value: outgoingVolRounded, color: '#38BDF8' },
        ],
      },
      volumeOverTime: dailySeries.map((d) => ({
        date: d.date,
        totalVolumeEth: d.totalVolumeEth,
        incomingEth: d.incomingEth,
        outgoingEth: d.outgoingEth,
      })),
      topCounterparties: topCounterparties.slice(0, 10).map((cp) => ({
        walletAddress: cp.walletAddress,
        shortAddress: cp.shortAddress,
        transactionCount: cp.transactionCount,
        incomingCount: cp.incomingCount,
        outgoingCount: cp.outgoingCount,
        totalInteractionVolume: cp.totalInteractionVolume,
      })),
      valueDistribution: buckets.map(({ range: r, count, volumeEth }) => ({ range: r, count, volumeEth })),
      activityFrequency: dailySeries.map((d) => ({
        period: d.date,
        label: d.date.slice(5),
        txCount: d.txCount,
        avgBaseline: avgTransactionsPerDay ?? 0,
      })),
    },
    tokenActivity: {
      totalTransfers: 0,
      uniqueTokens: 0,
      tokens: [],
      note: `Illustrative demo dataset includes native ${unit} transfers only.`,
    },
    dataCoverage: {
      provider: 'demo',
      partialHistory: false,
      truncated: false,
      tokenTruncated: false,
      tokenStatus: 'unavailable',
      reasons: range.preset !== 'all' ? [`Filtered to ${range.preset} window.`] : [],
      totalRetrievedNative: allUnique.length,
      inRangeNativeCount: filteredByRange.length,
      confirmedNativeCount: totalTransactions,
      failedTransactionsCount: failedTxs.length,
      missingTimestampCount: 0,
      erc20TransferCount: 0,
      contractInteractionCount: 0,
      dateRangeApplied: {
        preset: range.preset,
        startDate: range.startDate,
        endDate: range.endDate,
      },
    },
    dateRange: {
      preset: range.preset,
      startDate: range.startDate,
      endDate: range.endDate,
    },
    generatedAt: new Date().toISOString(),
  };
}
