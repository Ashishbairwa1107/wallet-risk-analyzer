const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const RAPID_CLUSTER_WINDOW_MS = 15 * 60 * 1000;
const REPEATED_TRANSFER_WINDOW_MS = 60 * 60 * 1000;
const MIN_BASELINE_TX_FOR_STATS = 4;
const MIN_BASELINE_TX_FOR_FREQUENCY = 5;
const MAX_EMPTY_FILL_BUCKETS = 96;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const SEVERITY_RANK = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function higherSeverity(a, b) {
  if (!a) return b;
  return SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a;
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function shortenAddress(address, startChars = 6, endChars = 4) {
  if (!address) return '';
  if (address.length <= startChars + endChars + 3) return address;
  return `${address.slice(0, startChars)}...${address.slice(-endChars)}`;
}

function formatEth(value, decimals = 4) {
  if (Number.isNaN(Number(value))) return '0.00';
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
}

function formatDurationMinutes(minutes) {
  if (minutes < 1) {
    const secs = Math.max(1, Math.round(minutes * 60));
    return `${secs}s`;
  }
  if (minutes < 60) {
    const wholeMins = Math.floor(minutes);
    const secs = Math.round((minutes - wholeMins) * 60);
    return secs > 0 ? `${wholeMins}m ${secs}s` : `${wholeMins}m`;
  }
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

function startOfUtcHour(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), 0, 0, 0);
}

function startOfUtcDay(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0);
}

function startOfUtcWeek(ms) {
  const dayStart = startOfUtcDay(ms);
  const dayOfWeek = new Date(dayStart).getUTCDay();
  const offset = (dayOfWeek + 6) % 7;
  return dayStart - offset * DAY_MS;
}

function getBucketStepMs(granularity) {
  if (granularity === 'hourly') return HOUR_MS;
  if (granularity === 'weekly') return 7 * DAY_MS;
  return DAY_MS;
}

function getBucketStartMs(ms, granularity) {
  if (granularity === 'hourly') return startOfUtcHour(ms);
  if (granularity === 'weekly') return startOfUtcWeek(ms);
  return startOfUtcDay(ms);
}

function getBucketKey(bucketStartMs, granularity) {
  const iso = new Date(bucketStartMs).toISOString();
  if (granularity === 'hourly') return iso.slice(0, 13);
  return iso.slice(0, 10);
}

function formatBucketLabel(bucketStartMs, granularity) {
  const d = new Date(bucketStartMs);
  if (granularity === 'hourly') {
    const monthDay = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    const hh = String(d.getUTCHours()).padStart(2, '0');
    return `${monthDay} ${hh}:00`;
  }
  if (granularity === 'weekly') {
    const label = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    return `Wk ${label}`;
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function resolveDateWindow(rangePreset, customStart, customEnd, nowMs = Date.now()) {
  if (rangePreset === 'custom' && customStart && customEnd) {
    const startParsed = Date.parse(`${customStart}T00:00:00.000Z`);
    const endParsed = Date.parse(`${customEnd}T23:59:59.999Z`);
    if (!Number.isNaN(startParsed) && !Number.isNaN(endParsed)) {
      return {
        rangeStartMs: Math.min(startParsed, endParsed),
        rangeEndMs: Math.max(startParsed, endParsed),
      };
    }
  }

  const endMs = nowMs;
  switch (rangePreset) {
    case '24h':
      return { rangeStartMs: endMs - 24 * HOUR_MS, rangeEndMs: endMs };
    case '7d':
      return { rangeStartMs: endMs - 7 * DAY_MS, rangeEndMs: endMs };
    case '90d':
      return { rangeStartMs: endMs - 90 * DAY_MS, rangeEndMs: endMs };
    case '30d':
    default:
      return { rangeStartMs: endMs - 30 * DAY_MS, rangeEndMs: endMs };
  }
}

function resolveGranularity(rangePreset, rangeStartMs, rangeEndMs) {
  if (rangePreset === '24h') return 'hourly';
  if (rangePreset === '7d' || rangePreset === '30d') return 'daily';
  if (rangePreset === '90d') return 'weekly';
  const spanMs = Math.max(0, rangeEndMs - rangeStartMs);
  if (spanMs <= 2 * DAY_MS) return 'hourly';
  if (spanMs <= 45 * DAY_MS) return 'daily';
  return 'weekly';
}

function normalizeTransaction(tx) {
  return {
    hash: tx.transactionHash || tx.hash,
    timestamp: tx.timestamp instanceof Date ? tx.timestamp.toISOString() : String(tx.timestamp),
    from: tx.fromAddress || tx.from || '',
    to: tx.toAddress || tx.to || '',
    valueEth: typeof tx.value === 'number' ? tx.value : Number(tx.valueEth) || 0,
    direction: tx.direction === 'incoming' ? 'incoming' : 'outgoing',
    blockNumber: Number(tx.blockNumber) || 0,
    status: tx.status === 'failed' ? 'failed' : 'confirmed',
    counterpartyLabel: tx.counterpartyLabel,
    flaggedCounterparty: Boolean(tx.flaggedCounterparty),
  };
}

function computeFrequencyComparison(sortedAll, windowTxs, rangeStartMs, rangeEndMs) {
  const currentPeriodVolumeEth = Number(
    windowTxs.reduce((acc, tx) => acc + tx.valueEth, 0).toFixed(4)
  );

  if (sortedAll.length < MIN_BASELINE_TX_FOR_FREQUENCY || windowTxs.length === 0) {
    return {
      sufficientHistoricalData: false,
      comparisonBasis: 'insufficient',
      currentPeriodTxCount: windowTxs.length,
      previousPeriodTxCount: null,
      frequencyChangePct: null,
      currentPeriodVolumeEth,
      previousPeriodVolumeEth: null,
      volumeChangePct: null,
      insufficientReason: 'Insufficient historical data for behavioral comparison.',
    };
  }

  const durationMs = Math.max(HOUR_MS, rangeEndMs - rangeStartMs);
  const prevStartMs = rangeStartMs - durationMs;
  const firstBaselineMs = Date.parse(sortedAll[0].timestamp);

  const prevPeriodTxs = sortedAll.filter((tx) => {
    const ts = Date.parse(tx.timestamp);
    return ts >= prevStartMs && ts < rangeStartMs;
  });

  if (firstBaselineMs < rangeStartMs && prevPeriodTxs.length >= 2) {
    const prevVol = Number(
      prevPeriodTxs.reduce((acc, tx) => acc + tx.valueEth, 0).toFixed(4)
    );
    const freqPct = Math.round(
      ((windowTxs.length - prevPeriodTxs.length) / prevPeriodTxs.length) * 100
    );
    const volPct =
      prevVol > 0
        ? Math.round(((currentPeriodVolumeEth - prevVol) / prevVol) * 100)
        : null;

    return {
      sufficientHistoricalData: true,
      comparisonBasis: 'previous_period',
      currentPeriodTxCount: windowTxs.length,
      previousPeriodTxCount: prevPeriodTxs.length,
      frequencyChangePct: freqPct,
      currentPeriodVolumeEth,
      previousPeriodVolumeEth: prevVol,
      volumeChangePct: volPct,
    };
  }

  const firstWinMs = Date.parse(windowTxs[0].timestamp);
  const lastWinMs = Date.parse(windowTxs[windowTxs.length - 1].timestamp);
  if (lastWinMs - firstWinMs >= 2 * DAY_MS && windowTxs.length >= MIN_BASELINE_TX_FOR_FREQUENCY) {
    const midMs = (firstWinMs + lastWinMs) / 2;
    const firstHalf = windowTxs.filter((tx) => Date.parse(tx.timestamp) < midMs);
    const secondHalf = windowTxs.filter((tx) => Date.parse(tx.timestamp) >= midMs);
    if (firstHalf.length >= 2 && secondHalf.length >= 1) {
      const firstVol = Number(firstHalf.reduce((s, t) => s + t.valueEth, 0).toFixed(4));
      const secondVol = Number(secondHalf.reduce((s, t) => s + t.valueEth, 0).toFixed(4));
      const freqPct = Math.round(
        ((secondHalf.length - firstHalf.length) / firstHalf.length) * 100
      );
      const volPct =
        firstVol > 0 ? Math.round(((secondVol - firstVol) / firstVol) * 100) : null;

      return {
        sufficientHistoricalData: true,
        comparisonBasis: 'window_halves',
        currentPeriodTxCount: secondHalf.length,
        previousPeriodTxCount: firstHalf.length,
        frequencyChangePct: freqPct,
        currentPeriodVolumeEth: secondVol,
        previousPeriodVolumeEth: firstVol,
        volumeChangePct: volPct,
      };
    }
  }

  return {
    sufficientHistoricalData: false,
    comparisonBasis: 'insufficient',
    currentPeriodTxCount: windowTxs.length,
    previousPeriodTxCount: null,
    frequencyChangePct: null,
    currentPeriodVolumeEth,
    previousPeriodVolumeEth: null,
    volumeChangePct: null,
    insufficientReason: 'Insufficient historical data for behavioral comparison.',
  };
}

function detectBehavioralAnomalies({
  sortedAll,
  windowTxs,
  granularity,
  symbol,
  rangeStartMs,
  rangeEndMs,
}) {
  const events = [];
  const suspiciousTxHashes = new Set();

  for (const tx of windowTxs) {
    if (tx.flaggedCounterparty) {
      suspiciousTxHashes.add(tx.hash);
      const tsMs = Date.parse(tx.timestamp);
      const bStart = getBucketStartMs(tsMs, granularity);
      events.push({
        id: `evt-flagged-${tx.hash.slice(0, 12)}`,
        type: 'activity_pattern_change',
        typeLabel: 'Flagged Counterparty',
        classification: 'suspicious',
        severity: 'critical',
        title: `Interaction with flagged entity${tx.counterpartyLabel ? ` (${tx.counterpartyLabel})` : ''}`,
        timestamp: tx.timestamp,
        bucketKey: getBucketKey(bStart, granularity),
        bucketLabel: formatBucketLabel(bStart, granularity),
        amountEth: tx.valueEth,
        relatedTxCount: 1,
        intervalMinutes: null,
        primaryTxHash: tx.hash,
        senderAddress: tx.from,
        receiverAddress: tx.to,
        relatedTransactions: [tx],
        reason: `Transfer of ${formatEth(tx.valueEth)} ${symbol} interacted with a counterparty carrying a flagged risk label${tx.counterpartyLabel ? ` ("${tx.counterpartyLabel}")` : ''}. Highlighted for review — counterparty flags indicate elevated exposure, not confirmed fraud.`,
        comparisonMetric: tx.counterpartyLabel || 'Flagged address',
      });
    }
  }

  const baselinePositiveValues = sortedAll.map((tx) => tx.valueEth).filter((v) => v > 0);
  const baselineMedian = median(baselinePositiveValues);
  const baselineMean = mean(baselinePositiveValues);

  if (baselinePositiveValues.length >= MIN_BASELINE_TX_FOR_STATS && baselineMedian > 0) {
    const largeThreshold = Math.max(baselineMedian * 2.5, baselineMean * 2.1);
    for (const tx of windowTxs) {
      if (tx.valueEth > 0 && tx.valueEth >= largeThreshold) {
        const multiple = tx.valueEth / baselineMedian;
        const tsMs = Date.parse(tx.timestamp);
        const bStart = getBucketStartMs(tsMs, granularity);
        suspiciousTxHashes.add(tx.hash);
        events.push({
          id: `evt-large-${tx.hash.slice(0, 12)}`,
          type: 'large_transaction',
          typeLabel: 'Large Transaction',
          classification: 'anomaly',
          severity: multiple >= 4 ? 'high' : 'medium',
          title: `Unusually large ${tx.direction} transfer (${formatEth(tx.valueEth, 2)} ${symbol})`,
          timestamp: tx.timestamp,
          bucketKey: getBucketKey(bStart, granularity),
          bucketLabel: formatBucketLabel(bStart, granularity),
          amountEth: tx.valueEth,
          relatedTxCount: 1,
          intervalMinutes: null,
          primaryTxHash: tx.hash,
          senderAddress: tx.from,
          receiverAddress: tx.to,
          relatedTransactions: [tx],
          reason: `Transaction value (${formatEth(tx.valueEth)} ${symbol}) is ${multiple.toFixed(2)}x the wallet's historical median transfer size (${formatEth(baselineMedian, 2)} ${symbol}). Statistical size outliers are anomalies and do not by themselves indicate wrongdoing.`,
          comparisonMetric: `${multiple.toFixed(1)}x historical median`,
        });
      }
    }
  }

  if (windowTxs.length >= 2) {
    let cluster = [windowTxs[0]];

    const flushCluster = (items) => {
      if (items.length < 2) return;
      const firstMs = Date.parse(items[0].timestamp);
      const lastMs = Date.parse(items[items.length - 1].timestamp);
      const spanMinutes = Math.max(0.1, (lastMs - firstMs) / (60 * 1000));
      const hasIncoming = items.some((t) => t.direction === 'incoming');
      const hasOutgoing = items.some((t) => t.direction === 'outgoing');
      const totalClusterVal = items.reduce((s, t) => s + t.valueEth, 0);
      const primary = items[items.length - 1];
      const bStart = getBucketStartMs(firstMs, granularity);
      const hasFlagged = items.some((t) => Boolean(t.flaggedCounterparty));
      const hasFailedRetry = items.some((t) => t.status === 'failed') && items.length >= 2;

      items.forEach((t) => suspiciousTxHashes.add(t.hash));

      const isPassThrough = hasIncoming && hasOutgoing;
      const severity =
        hasFlagged || (isPassThrough && items.length >= 3)
          ? 'high'
          : items.length >= 3 || isPassThrough
            ? 'medium'
            : 'low';

      const classification = hasFlagged ? 'suspicious' : 'anomaly';
      const durationLabel = formatDurationMinutes(spanMinutes);

      events.push({
        id: `evt-rapid-${firstMs}`,
        type: 'rapid_transfer',
        typeLabel: isPassThrough ? 'Rapid Transfer' : 'Repeated Interval',
        classification,
        severity,
        title: isPassThrough
          ? `${items.length} rapid transfers within ${durationLabel} (pass-through pattern)`
          : `${items.length} transfers clustered within ${durationLabel}`,
        timestamp: items[0].timestamp,
        bucketKey: getBucketKey(bStart, granularity),
        bucketLabel: formatBucketLabel(bStart, granularity),
        amountEth: Number(totalClusterVal.toFixed(4)),
        relatedTxCount: items.length,
        intervalMinutes: Number(spanMinutes.toFixed(2)),
        primaryTxHash: primary.hash,
        senderAddress: primary.from,
        receiverAddress: primary.to,
        relatedTransactions: items,
        reason: isPassThrough
          ? `${items.length} incoming and outgoing transfers occurred within ${durationLabel}, moving ${formatEth(totalClusterVal, 2)} ${symbol}. Rapid forwarding after receipt can reflect automated routing or pass-through behavior.${hasFailedRetry ? ' Includes a failed transfer followed by a quick retry.' : ''}`
          : `${items.length} transfers occurred within ${durationLabel} totaling ${formatEth(totalClusterVal, 2)} ${symbol}.${hasFailedRetry ? ' Includes a reverted attempt followed by an immediate retry.' : ''}`,
        comparisonMetric: `${items.length} txs in ${durationLabel}`,
      });
    };

    for (let i = 1; i < windowTxs.length; i += 1) {
      const prevMs = Date.parse(windowTxs[i - 1].timestamp);
      const currMs = Date.parse(windowTxs[i].timestamp);
      if (currMs - prevMs <= RAPID_CLUSTER_WINDOW_MS) {
        cluster.push(windowTxs[i]);
      } else {
        flushCluster(cluster);
        cluster = [windowTxs[i]];
      }
    }
    flushCluster(cluster);
  }

  const existingClusterKeys = new Set(
    events
      .filter((e) => e.type === 'rapid_transfer')
      .flatMap((e) => e.relatedTransactions.map((t) => t.hash))
  );
  for (let i = 1; i < windowTxs.length; i += 1) {
    const prev = windowTxs[i - 1];
    const curr = windowTxs[i];
    if (existingClusterKeys.has(prev.hash) && existingClusterKeys.has(curr.hash)) continue;
    const diffMs = Date.parse(curr.timestamp) - Date.parse(prev.timestamp);
    const samePair =
      prev.from.toLowerCase() === curr.from.toLowerCase() &&
      prev.to.toLowerCase() === curr.to.toLowerCase();
    if (samePair && diffMs <= REPEATED_TRANSFER_WINDOW_MS) {
      const mins = Math.max(0.1, diffMs / (60 * 1000));
      const bStart = getBucketStartMs(Date.parse(curr.timestamp), granularity);
      suspiciousTxHashes.add(prev.hash);
      suspiciousTxHashes.add(curr.hash);
      events.push({
        id: `evt-repeat-${curr.hash.slice(0, 12)}`,
        type: 'repeated_interval',
        typeLabel: 'Repeated Transfers',
        classification: 'anomaly',
        severity: 'medium',
        title: `Repeated transfer to ${shortenAddress(curr.to)} within ${formatDurationMinutes(mins)}`,
        timestamp: curr.timestamp,
        bucketKey: getBucketKey(bStart, granularity),
        bucketLabel: formatBucketLabel(bStart, granularity),
        amountEth: Number((prev.valueEth + curr.valueEth).toFixed(4)),
        relatedTxCount: 2,
        intervalMinutes: Number(mins.toFixed(2)),
        primaryTxHash: curr.hash,
        senderAddress: curr.from,
        receiverAddress: curr.to,
        relatedTransactions: [prev, curr],
        reason: `Two transfers between identical addresses occurred ${formatDurationMinutes(mins)} apart (${formatEth(prev.valueEth, 2)} and ${formatEth(curr.valueEth, 2)} ${symbol}).`,
        comparisonMetric: `2 txs in ${formatDurationMinutes(mins)}`,
      });
    }
  }

  const bucketVolumeMap = new Map();
  for (const tx of windowTxs) {
    const bStart = getBucketStartMs(Date.parse(tx.timestamp), granularity);
    const key = getBucketKey(bStart, granularity);
    const entry = bucketVolumeMap.get(key) || {
      bucketStartMs: bStart,
      volumeEth: 0,
      txs: [],
    };
    entry.volumeEth += tx.valueEth;
    entry.txs.push(tx);
    bucketVolumeMap.set(key, entry);
  }

  const baselineBucketVolMap = new Map();
  for (const tx of sortedAll) {
    const bStart = getBucketStartMs(Date.parse(tx.timestamp), granularity);
    const key = getBucketKey(bStart, granularity);
    baselineBucketVolMap.set(key, (baselineBucketVolMap.get(key) || 0) + tx.valueEth);
  }

  const activeBucketVols = Array.from(baselineBucketVolMap.values()).filter((v) => v > 0);
  if (activeBucketVols.length >= 3 && sortedAll.length >= MIN_BASELINE_TX_FOR_STATS) {
    const volMedian = median(activeBucketVols);
    const volMean = mean(activeBucketVols);
    const spikeThreshold = Math.max(volMedian * 2.0, volMean * 1.65);

    for (const [key, entry] of bucketVolumeMap.entries()) {
      if (entry.volumeEth > 0 && entry.volumeEth >= spikeThreshold) {
        const multiple = volMedian > 0 ? entry.volumeEth / volMedian : 0;
        const primary = [...entry.txs].sort((a, b) => b.valueEth - a.valueEth)[0];
        entry.txs.forEach((t) => suspiciousTxHashes.add(t.hash));
        const hasFlagged = entry.txs.some((t) => Boolean(t.flaggedCounterparty));

        events.push({
          id: `evt-spike-${key}`,
          type: 'volume_spike',
          typeLabel: 'Volume Spike',
          classification: hasFlagged ? 'suspicious' : 'anomaly',
          severity: multiple >= 3 ? 'high' : 'medium',
          title: `Transaction volume spike (${formatEth(entry.volumeEth, 2)} ${symbol})`,
          timestamp: primary.timestamp,
          bucketKey: key,
          bucketLabel: formatBucketLabel(entry.bucketStartMs, granularity),
          amountEth: Number(entry.volumeEth.toFixed(4)),
          relatedTxCount: entry.txs.length,
          intervalMinutes: null,
          primaryTxHash: primary.hash,
          senderAddress: primary.from,
          receiverAddress: primary.to,
          relatedTransactions: entry.txs,
          reason: `Interval volume of ${formatEth(entry.volumeEth, 2)} ${symbol} across ${entry.txs.length} transfer(s) is ${multiple.toFixed(2)}x the active-interval median (${formatEth(volMedian, 2)} ${symbol}).`,
          comparisonMetric: `${multiple.toFixed(1)}x interval median`,
        });
      }
    }
  }

  const frequencyComparison = computeFrequencyComparison(
    sortedAll,
    windowTxs,
    rangeStartMs,
    rangeEndMs
  );

  if (
    frequencyComparison.sufficientHistoricalData &&
    frequencyComparison.frequencyChangePct !== null &&
    Math.abs(frequencyComparison.frequencyChangePct) >= 50 &&
    windowTxs.length > 0
  ) {
    const pct = frequencyComparison.frequencyChangePct;
    const directionWord = pct > 0 ? 'increase' : 'decrease';
    const latestTx = windowTxs[windowTxs.length - 1];
    const bStart = getBucketStartMs(Date.parse(latestTx.timestamp), granularity);

    events.push({
      id: `evt-freq-${bStart}`,
      type: 'frequency_shift',
      typeLabel: 'Frequency Shift',
      classification: 'anomaly',
      severity: Math.abs(pct) >= 100 ? 'high' : 'medium',
      title: `Unusual ${directionWord} in transaction frequency (${pct > 0 ? '+' : ''}${pct}%)`,
      timestamp: latestTx.timestamp,
      bucketKey: getBucketKey(bStart, granularity),
      bucketLabel: formatBucketLabel(bStart, granularity),
      amountEth: Number(frequencyComparison.currentPeriodVolumeEth.toFixed(4)),
      relatedTxCount: frequencyComparison.currentPeriodTxCount,
      intervalMinutes: null,
      primaryTxHash: latestTx.hash,
      senderAddress: latestTx.from,
      receiverAddress: latestTx.to,
      relatedTransactions: windowTxs.slice(-5),
      reason: `Observed ${frequencyComparison.currentPeriodTxCount} transactions in the current period compared with ${frequencyComparison.previousPeriodTxCount} in the baseline comparison period (${pct > 0 ? '+' : ''}${pct}% change).`,
      comparisonMetric: `${pct > 0 ? '+' : ''}${pct}% frequency change`,
    });
  }

  events.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  return { events, suspiciousTxHashes, frequencyComparison };
}

function generateBehavioralInsights(events, frequencyComparison, windowTxs, symbol) {
  const insights = [];

  if (windowTxs.length === 0) {
    insights.push({
      id: 'ins-empty',
      type: 'insufficient_history',
      classification: 'info',
      message: 'No transactions observed in the selected date and transaction filter.',
      detail: 'Expand the date range or switch the transaction filter to inspect wallet behavior.',
    });
    return insights;
  }

  const volumeSpikes = events.filter((e) => e.type === 'volume_spike');
  if (volumeSpikes.length > 0) {
    const peak = [...volumeSpikes].sort((a, b) => b.amountEth - a.amountEth)[0];
    insights.push({
      id: 'ins-volume-spike',
      type: 'volume_spike',
      classification: peak.classification,
      message: `Transaction volume spiked significantly during ${peak.bucketLabel} (${formatEth(peak.amountEth, 2)} ${symbol}).`,
      detail: peak.reason,
      relatedEventId: peak.id,
    });
  }

  const rapidEvents = events.filter(
    (e) => e.type === 'rapid_transfer' || e.type === 'repeated_interval'
  );
  if (rapidEvents.length > 0) {
    const multiOut = rapidEvents.find(
      (e) => e.relatedTransactions.filter((t) => t.direction === 'outgoing').length >= 2
    );
    const featured = multiOut || rapidEvents[0];
    insights.push({
      id: 'ins-rapid-transfers',
      type: featured.type,
      classification: featured.classification,
      message: multiOut
        ? `Multiple outgoing transfers occurred within a short interval (${featured.comparisonMetric}).`
        : `Rapid transfer activity detected (${featured.relatedTxCount} transfers in ${featured.comparisonMetric}).`,
      detail: featured.reason,
      relatedEventId: featured.id,
    });
  }

  const largeTxs = events.filter((e) => e.type === 'large_transaction');
  if (largeTxs.length > 0) {
    const largest = [...largeTxs].sort((a, b) => b.amountEth - a.amountEth)[0];
    insights.push({
      id: 'ins-large-tx',
      type: 'large_transaction',
      classification: 'anomaly',
      message: `A large transaction of ${formatEth(largest.amountEth, 2)} ${symbol} was detected compared with historical activity.`,
      detail: largest.reason,
      relatedEventId: largest.id,
    });
  }

  const flaggedEvents = events.filter(
    (e) => e.classification === 'suspicious' && e.type === 'activity_pattern_change'
  );
  if (flaggedEvents.length > 0) {
    const totalFlaggedEth = flaggedEvents.reduce((s, e) => s + e.amountEth, 0);
    insights.push({
      id: 'ins-flagged-cp',
      type: 'activity_pattern_change',
      classification: 'suspicious',
      message: `${flaggedEvents.length} transfer(s) totaling ${formatEth(totalFlaggedEth, 2)} ${symbol} interacted with flagged counterparties.`,
      detail: flaggedEvents[0].reason,
      relatedEventId: flaggedEvents[0].id,
    });
  }

  if (!frequencyComparison.sufficientHistoricalData) {
    insights.push({
      id: 'ins-insufficient-history',
      type: 'insufficient_history',
      classification: 'info',
      message: 'Insufficient historical data for behavioral comparison.',
      detail:
        'Additional historical transactions across multiple time periods are required before computing reliable period-over-period frequency percentage changes.',
    });
  } else if (frequencyComparison.frequencyChangePct !== null) {
    const pct = frequencyComparison.frequencyChangePct;
    const basisNote =
      frequencyComparison.comparisonBasis === 'previous_period'
        ? 'compared with the previous period'
        : 'comparing the later half against the earlier half of the observed window';

    if (pct >= 50) {
      insights.push({
        id: 'ins-freq-increase',
        type: 'frequency_shift',
        classification: 'anomaly',
        message: `Wallet activity was unusually high during this period (+${pct}% ${basisNote}).`,
        detail: `${frequencyComparison.currentPeriodTxCount} transactions observed vs ${frequencyComparison.previousPeriodTxCount} in the baseline comparison period.`,
        relatedEventId: events.find((e) => e.type === 'frequency_shift')?.id,
      });
    } else if (pct <= -50) {
      insights.push({
        id: 'ins-freq-decrease',
        type: 'frequency_shift',
        classification: 'anomaly',
        message: `Transaction frequency decreased markedly (${pct}% ${basisNote}).`,
        detail: `${frequencyComparison.currentPeriodTxCount} transactions observed vs ${frequencyComparison.previousPeriodTxCount} in the baseline comparison period.`,
        relatedEventId: events.find((e) => e.type === 'frequency_shift')?.id,
      });
    } else if (
      frequencyComparison.volumeChangePct !== null &&
      frequencyComparison.volumeChangePct >= 50
    ) {
      insights.push({
        id: 'ins-vol-increase',
        type: 'volume_spike',
        classification: 'anomaly',
        message: `Transaction volume increased significantly compared with the previous period (+${frequencyComparison.volumeChangePct}%).`,
        detail: `${formatEth(frequencyComparison.currentPeriodVolumeEth, 2)} ${symbol} moved vs ${formatEth(frequencyComparison.previousPeriodVolumeEth ?? 0, 2)} ${symbol} in the comparison period.`,
      });
    }
  }

  if (insights.length === 0) {
    insights.push({
      id: 'ins-baseline-normal',
      type: 'baseline_normal',
      classification: 'normal',
      message: 'Transaction cadence and transfer values align with the wallet baseline.',
      detail: `${windowTxs.length} transfer(s) analyzed in this window with no sharp volume spikes, rapid pass-through bursts, or flagged counterparty interactions.`,
    });
  }

  return insights;
}

function buildBehavioralTimeline({
  transactions = [],
  chain = 'ethereum',
  range = '30d',
  startDate,
  endDate,
  txFilter = 'all',
  nowMs = Date.now(),
}) {
  const symbol = CHAIN_SYMBOLS[chain] || 'ETH';
  const sortedAll = transactions
    .map(normalizeTransaction)
    .filter((tx) => !Number.isNaN(Date.parse(tx.timestamp)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const { rangeStartMs, rangeEndMs } = resolveDateWindow(range, startDate, endDate, nowMs);
  const granularity = resolveGranularity(range, rangeStartMs, rangeEndMs);

  const dateWindowTxs = sortedAll.filter((tx) => {
    const ts = Date.parse(tx.timestamp);
    return ts >= rangeStartMs && ts <= rangeEndMs;
  });

  const { events: rawEvents, suspiciousTxHashes, frequencyComparison } =
    detectBehavioralAnomalies({
      sortedAll,
      windowTxs: dateWindowTxs,
      granularity,
      symbol,
      rangeStartMs,
      rangeEndMs,
    });

  const filteredTxs = dateWindowTxs.filter((tx) => {
    if (txFilter === 'incoming') return tx.direction === 'incoming';
    if (txFilter === 'outgoing') return tx.direction === 'outgoing';
    if (txFilter === 'suspicious') return suspiciousTxHashes.has(tx.hash);
    return true;
  });

  const filteredTxHashes = new Set(filteredTxs.map((t) => t.hash));
  const filteredEvents = rawEvents.filter((evt) =>
    evt.relatedTransactions.some((t) => filteredTxHashes.has(t.hash))
  );

  const stepMs = getBucketStepMs(granularity);
  const startBucketMs = getBucketStartMs(rangeStartMs, granularity);
  const endBucketMs = getBucketStartMs(rangeEndMs, granularity);
  const estimatedBuckets = Math.floor((endBucketMs - startBucketMs) / stepMs) + 1;

  const bucketMap = new Map();
  const ensureBucket = (bucketStartMs) => {
    const key = getBucketKey(bucketStartMs, granularity);
    if (bucketMap.has(key)) return bucketMap.get(key);
    const created = {
      bucketKey: key,
      label: formatBucketLabel(bucketStartMs, granularity),
      startIso: new Date(bucketStartMs).toISOString(),
      endIso: new Date(bucketStartMs + stepMs - 1).toISOString(),
      txCount: 0,
      incomingCount: 0,
      outgoingCount: 0,
      volumeEth: 0,
      incomingEth: 0,
      outgoingEth: 0,
      activityIntensity: 0,
      suspiciousCount: 0,
      anomalyCount: 0,
      hasAnomaly: false,
      hasSuspicious: false,
      maxSeverity: null,
      eventIds: [],
      transactions: [],
    };
    bucketMap.set(key, created);
    return created;
  };

  if (estimatedBuckets > 0 && estimatedBuckets <= MAX_EMPTY_FILL_BUCKETS) {
    for (let cursor = startBucketMs; cursor <= endBucketMs; cursor += stepMs) {
      ensureBucket(cursor);
    }
  }

  for (const tx of filteredTxs) {
    const bStart = getBucketStartMs(Date.parse(tx.timestamp), granularity);
    const bucket = ensureBucket(bStart);
    bucket.txCount += 1;
    bucket.volumeEth = Number((bucket.volumeEth + tx.valueEth).toFixed(6));
    if (tx.direction === 'incoming') {
      bucket.incomingCount += 1;
      bucket.incomingEth = Number((bucket.incomingEth + tx.valueEth).toFixed(6));
    } else {
      bucket.outgoingCount += 1;
      bucket.outgoingEth = Number((bucket.outgoingEth + tx.valueEth).toFixed(6));
    }
    bucket.transactions.push(tx);
  }

  for (const evt of filteredEvents) {
    const bucket = bucketMap.get(evt.bucketKey);
    if (!bucket) continue;
    bucket.eventIds.push(evt.id);
    if (evt.classification === 'suspicious') {
      bucket.hasSuspicious = true;
      bucket.suspiciousCount += 1;
    } else {
      bucket.hasAnomaly = true;
      bucket.anomalyCount += 1;
    }
    bucket.maxSeverity = higherSeverity(bucket.maxSeverity, evt.severity);
  }

  const buckets = Array.from(bucketMap.values()).sort((a, b) =>
    a.startIso.localeCompare(b.startIso)
  );

  const maxCount = buckets.reduce((m, b) => Math.max(m, b.txCount), 0);
  const maxVol = buckets.reduce((m, b) => Math.max(m, b.volumeEth), 0);
  for (const b of buckets) {
    if (b.txCount === 0 && b.volumeEth === 0) {
      b.activityIntensity = 0;
    } else {
      const countRatio = maxCount > 0 ? b.txCount / maxCount : 0;
      const volRatio = maxVol > 0 ? b.volumeEth / maxVol : 0;
      b.activityIntensity = Math.min(100, Math.round((countRatio * 0.55 + volRatio * 0.45) * 100));
    }
  }

  const insights = generateBehavioralInsights(
    filteredEvents,
    frequencyComparison,
    filteredTxs,
    symbol
  );

  return {
    granularity,
    rangeStartIso: new Date(rangeStartMs).toISOString(),
    rangeEndIso: new Date(rangeEndMs).toISOString(),
    totalFilteredTx: filteredTxs.length,
    totalBaselineTx: sortedAll.length,
    buckets,
    events: filteredEvents,
    insights,
    frequencyComparison,
    suspiciousTxHashes: Array.from(suspiciousTxHashes),
    dataSource: 'backend',
  };
}

module.exports = {
  buildBehavioralTimeline,
};
