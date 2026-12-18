import { apiClient, ApiError, isApiConfigured } from './api';
import {
  CommonCounterpartyItem,
  ComparedWalletRiskSummary,
  ComparisonFilters,
  ComparisonTimelinePoint,
  ComparisonWalletInput,
  CounterpartyGraphEdge,
  CounterpartyGraphNode,
  RiskIndicatorComparisonRow,
  SavedComparisonListResponse,
  SavedComparisonRecord,
  WalletActivityMetrics,
  WalletComparisonResponse,
  WalletFlowMetrics,
  WalletIndicatorEvaluation,
} from '@/types/walletComparison';
import { DEMO_ANALYSES } from '@/data/demoData';
import { TransactionRecord, WalletAnalysisResult } from '@/types/wallet';
import { shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

export interface WalletComparisonServiceOptions {
  useDemoMode?: boolean;
}

const DEMO_SAVED_COMPARISONS_KEY = 'wra_demo_saved_comparisons';

function shouldUseBackend(options: WalletComparisonServiceOptions): boolean {
  if (!options.useDemoMode && isApiConfigured()) {
    return true;
  }
  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode or connect your backend API.',
      { isNotConfigured: true }
    );
  }
  return false;
}

function roundNum(val: number, decimals = 6): number {
  return Number(val.toFixed(decimals));
}

function computeDemoComparison(
  wallets: ComparisonWalletInput[],
  filters: Partial<ComparisonFilters> = {}
): WalletComparisonResponse {
  if (wallets.length < 2 || wallets.length > 4) {
    throw new ApiError('Please select between 2 and 4 wallets to compare.', { status: 400 });
  }
  const networks = new Set(wallets.map((w) => w.network));
  if (networks.size > 1) {
    throw new ApiError('Incompatible blockchain networks selected.', { status: 400 });
  }
  const network = wallets[0].network;
  const nativeSymbol = getNetworkMeta(network).symbol;

  const startMs = filters.startDate ? Date.parse(filters.startDate) : null;
  const endMs = filters.endDate
    ? /^\d{4}-\d{2}-\d{2}$/.test(filters.endDate)
      ? Date.parse(filters.endDate) + 24 * 60 * 60 * 1000 - 1
      : Date.parse(filters.endDate)
    : null;
  const dateFilterApplied = startMs !== null || endMs !== null;

  const resolved: Array<{
    input: ComparisonWalletInput;
    analysis: WalletAnalysisResult | null;
    filteredTxs: TransactionRecord[];
  }> = wallets.map((w) => {
    const addrLower = w.address.trim().toLowerCase();
    const analysis = DEMO_ANALYSES[addrLower] ?? null;
    if (!analysis) {
      return { input: { ...w, address: addrLower }, analysis: null, filteredTxs: [] };
    }
    const filteredTxs = analysis.transactions
      .filter((tx) => {
        const ts = Date.parse(tx.timestamp);
        if (Number.isNaN(ts)) return false;
        if (startMs !== null && ts < startMs) return false;
        if (endMs !== null && ts > endMs) return false;
        return true;
      })
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    return { input: { ...w, address: addrLower }, analysis, filteredTxs };
  });

  const walletSummaries: ComparedWalletRiskSummary[] = [];
  const activityWallets: WalletActivityMetrics[] = [];
  const flowWallets: WalletFlowMetrics[] = [];

  for (const item of resolved) {
    const addr = item.input.address;
    const shortAddr = shortenAddress(addr);
    if (!item.analysis) {
      const cov = {
        hasAnalysis: false,
        hasTransactions: false,
        storedTxCount: 0,
        filteredTxCount: 0,
        reportedTotalTx: 0,
        isTruncated: false,
        isOutdated: false,
        dateFilterApplied,
        status: 'missing_analysis' as const,
        note: 'No illustrative or stored analysis found for this address in Demo Mode.',
      };
      walletSummaries.push({
        address: addr,
        shortAddress: shortAddr,
        network,
        nativeSymbol,
        label: item.input.label || '',
        isWatched: false,
        analysisId: null,
        analysisStatus: 'missing',
        hasAnalysis: false,
        riskScore: null,
        riskCategory: null,
        riskLevel: null,
        lastAnalysisDate: null,
        modelVersion: null,
        analysisSource: null,
        dataCoverage: cov,
      });
      activityWallets.push({
        address: addr,
        shortAddress: shortAddr,
        analysisStatus: 'missing',
        hasAnalysis: false,
        dataCoverage: cov,
        totalTransactions: null,
        incomingTransactions: null,
        outgoingTransactions: null,
        totalIncomingVolume: null,
        totalOutgoingVolume: null,
        totalVolume: null,
        averageTransactionValue: null,
        firstTransactionDate: null,
        lastTransactionDate: null,
        transactionFrequency: { txPerDay: null, activeDays: 0, spanDays: 0 },
        tokenDataAvailable: false,
        tokenBreakdown: [],
      });
      flowWallets.push({
        address: addr,
        shortAddress: shortAddr,
        analysisStatus: 'missing',
        hasAnalysis: false,
        incomingCount: null,
        outgoingCount: null,
        incomingVolume: null,
        outgoingVolume: null,
        incomingToOutgoingTxRatio: null,
        ratioNote: 'Analysis missing',
        averageIncomingValue: null,
        averageOutgoingValue: null,
        largestIncomingTx: null,
        largestOutgoingTx: null,
      });
      continue;
    }

    const txs = item.filteredTxs;
    const inTxs = txs.filter((t) => t.direction === 'incoming');
    const outTxs = txs.filter((t) => t.direction === 'outgoing');
    const inVol = roundNum(inTxs.reduce((s, t) => s + t.valueEth, 0));
    const outVol = roundNum(outTxs.reduce((s, t) => s + t.valueEth, 0));
    const totVol = roundNum(inVol + outVol);
    const activeDays = new Set(txs.map((t) => t.timestamp.slice(0, 10))).size;
    let spanDays = 0;
    let txPerDay: number | null = null;
    if (txs.length >= 2) {
      spanDays = Math.max(
        1,
        Number(
          ((Date.parse(txs[txs.length - 1].timestamp) - Date.parse(txs[0].timestamp)) /
            86400000).toFixed(2)
        )
      );
      txPerDay = Number((txs.length / spanDays).toFixed(2));
    } else if (txs.length === 1) {
      spanDays = 1;
      txPerDay = 1;
    }

    const cov = {
      hasAnalysis: true,
      hasTransactions: txs.length > 0,
      storedTxCount: item.analysis.transactions.length,
      filteredTxCount: txs.length,
      reportedTotalTx: item.analysis.totalTransactions,
      isTruncated: false,
      isOutdated: false,
      dateFilterApplied,
      status: txs.length === 0 ? ('insufficient_data' as const) : ('complete' as const),
      note: `${txs.length} illustrative demo ${nativeSymbol} transactions available.`,
    };
    const status = txs.length === 0 ? ('insufficient_data' as const) : ('current' as const);

    walletSummaries.push({
      address: addr,
      shortAddress: shortAddr,
      network,
      nativeSymbol,
      label: item.input.label || '',
      isWatched: false,
      analysisId: item.analysis.analysisId,
      analysisStatus: status,
      hasAnalysis: true,
      riskScore: item.analysis.riskScore,
      riskCategory: item.analysis.riskCategory,
      riskLevel: item.analysis.riskCategory.toUpperCase(),
      lastAnalysisDate: item.analysis.analyzedAt,
      modelVersion: item.analysis.modelVersion || 'demo',
      analysisSource: 'demo',
      dataCoverage: cov,
    });

    const cpSet = new Set(
      txs.map((t) => (t.direction === 'incoming' ? t.from : t.to).toLowerCase())
    );
    activityWallets.push({
      address: addr,
      shortAddress: shortAddr,
      analysisStatus: status,
      hasAnalysis: true,
      dataCoverage: cov,
      totalTransactions: txs.length,
      incomingTransactions: inTxs.length,
      outgoingTransactions: outTxs.length,
      totalIncomingVolume: inVol,
      totalOutgoingVolume: outVol,
      totalVolume: totVol,
      averageTransactionValue: txs.length > 0 ? roundNum(totVol / txs.length) : null,
      maxTransactionValue: txs.length > 0 ? Math.max(...txs.map((t) => t.valueEth)) : null,
      uniqueCounterparties: cpSet.size,
      failedTransactions: txs.filter((t) => t.status === 'failed').length,
      firstTransactionDate: txs[0]?.timestamp ?? null,
      lastTransactionDate: txs[txs.length - 1]?.timestamp ?? null,
      transactionFrequency: { txPerDay, activeDays, spanDays },
      tokenDataAvailable: false,
      tokenBreakdown: [],
    });

    const largestIn = inTxs.length
      ? inTxs.reduce((a, b) => (b.valueEth > a.valueEth ? b : a), inTxs[0])
      : null;
    const largestOut = outTxs.length
      ? outTxs.reduce((a, b) => (b.valueEth > a.valueEth ? b : a), outTxs[0])
      : null;

    flowWallets.push({
      address: addr,
      shortAddress: shortAddr,
      analysisStatus: status,
      hasAnalysis: true,
      incomingCount: inTxs.length,
      outgoingCount: outTxs.length,
      incomingVolume: inVol,
      outgoingVolume: outVol,
      incomingToOutgoingTxRatio:
        outTxs.length > 0 ? Number((inTxs.length / outTxs.length).toFixed(3)) : null,
      ratioNote:
        txs.length === 0
          ? 'No transactions in selected window'
          : outTxs.length === 0
            ? 'No outgoing transactions observed'
            : 'Computed from observed incoming and outgoing transfers',
      averageIncomingValue: inTxs.length > 0 ? roundNum(inVol / inTxs.length) : null,
      averageOutgoingValue: outTxs.length > 0 ? roundNum(outVol / outTxs.length) : null,
      largestIncomingTx: largestIn
        ? {
            hash: largestIn.hash,
            value: largestIn.valueEth,
            timestamp: largestIn.timestamp,
            counterparty: largestIn.from,
          }
        : null,
      largestOutgoingTx: largestOut
        ? {
            hash: largestOut.hash,
            value: largestOut.valueEth,
            timestamp: largestOut.timestamp,
            counterparty: largestOut.to,
          }
        : null,
    });
  }

  // Timeline
  const dayMap = new Map<string, Map<string, { txCount: number; inCount: number; outCount: number; vol: number; inVol: number; outVol: number }>>();
  for (const r of resolved) {
    for (const tx of r.filteredTxs) {
      const day = tx.timestamp.slice(0, 10);
      if (!dayMap.has(day)) dayMap.set(day, new Map());
      const perWallet = dayMap.get(day)!;
      const cur = perWallet.get(r.input.address) ?? {
        txCount: 0,
        inCount: 0,
        outCount: 0,
        vol: 0,
        inVol: 0,
        outVol: 0,
      };
      cur.txCount += 1;
      cur.vol = roundNum(cur.vol + tx.valueEth);
      if (tx.direction === 'incoming') {
        cur.inCount += 1;
        cur.inVol = roundNum(cur.inVol + tx.valueEth);
      } else {
        cur.outCount += 1;
        cur.outVol = roundNum(cur.outVol + tx.valueEth);
      }
      perWallet.set(r.input.address, cur);
    }
  }
  const timeline: ComparisonTimelinePoint[] = Array.from(dayMap.keys())
    .sort()
    .map((date) => ({
      date,
      wallets: resolved.map((r) => {
        const b = dayMap.get(date)?.get(r.input.address);
        return {
          address: r.input.address,
          txCount: b?.txCount ?? 0,
          incomingCount: b?.inCount ?? 0,
          outgoingCount: b?.outCount ?? 0,
          nativeVolume: b?.vol ?? 0,
          incomingVolume: b?.inVol ?? 0,
          outgoingVolume: b?.outVol ?? 0,
        };
      }),
    }));

  // Common counterparties
  const selectedSet = new Set(resolved.map((r) => r.input.address));
  const cpMap = new Map<
    string,
    {
      address: string;
      label: string | null;
      flagged: boolean;
      byWallet: Map<
        string,
        {
          inCount: number;
          outCount: number;
          inVol: number;
          outVol: number;
          txRefs: TransactionRecord[];
        }
      >;
    }
  >();

  for (const r of resolved) {
    for (const tx of r.filteredTxs) {
      const cp = (tx.direction === 'incoming' ? tx.from : tx.to).toLowerCase();
      if (!cp || selectedSet.has(cp)) continue;
      if (!cpMap.has(cp)) {
        cpMap.set(cp, {
          address: cp,
          label: tx.counterpartyLabel || null,
          flagged: Boolean(tx.flaggedCounterparty),
          byWallet: new Map(),
        });
      }
      const entry = cpMap.get(cp)!;
      if (tx.flaggedCounterparty) entry.flagged = true;
      if (tx.counterpartyLabel && !entry.label) entry.label = tx.counterpartyLabel;
      if (!entry.byWallet.has(r.input.address)) {
        entry.byWallet.set(r.input.address, {
          inCount: 0,
          outCount: 0,
          inVol: 0,
          outVol: 0,
          txRefs: [],
        });
      }
      const cell = entry.byWallet.get(r.input.address)!;
      if (tx.direction === 'incoming') {
        cell.inCount += 1;
        cell.inVol = roundNum(cell.inVol + tx.valueEth);
      } else {
        cell.outCount += 1;
        cell.outVol = roundNum(cell.outVol + tx.valueEth);
      }
      cell.txRefs.push(tx);
    }
  }

  const commonCounterparties: CommonCounterpartyItem[] = [];
  for (const entry of cpMap.values()) {
    if (entry.byWallet.size < 2) continue;
    const connectedWallets = Array.from(entry.byWallet.entries()).map(([wAddr, cell]) => {
      const dirs: Array<'incoming' | 'outgoing'> = [];
      if (cell.inCount > 0) dirs.push('incoming');
      if (cell.outCount > 0) dirs.push('outgoing');
      return {
        walletAddress: wAddr,
        shortWalletAddress: shortenAddress(wAddr),
        interactionCount: cell.inCount + cell.outCount,
        incomingCount: cell.inCount,
        outgoingCount: cell.outCount,
        directions: dirs,
        directionLabel:
          cell.inCount > 0 && cell.outCount > 0
            ? ('bidirectional' as const)
            : cell.inCount > 0
              ? ('incoming' as const)
              : ('outgoing' as const),
        nativeVolumeIn: cell.inVol,
        nativeVolumeOut: cell.outVol,
        txRefs: cell.txRefs.slice(0, 10).map((t) => ({
          hash: t.hash,
          timestamp: t.timestamp,
          value: t.valueEth,
          direction: t.direction,
          status: t.status,
        })),
      };
    });
    commonCounterparties.push({
      address: entry.address,
      shortAddress: shortenAddress(entry.address),
      label: entry.label,
      flagged: entry.flagged,
      connectedWalletsCount: connectedWallets.length,
      totalInteractions: connectedWallets.reduce((s, c) => s + c.interactionCount, 0),
      totalNativeVolume: roundNum(
        connectedWallets.reduce((s, c) => s + c.nativeVolumeIn + c.nativeVolumeOut, 0)
      ),
      nativeSymbol,
      connectedWallets,
    });
  }

  const nodes: CounterpartyGraphNode[] = walletSummaries.map((w, idx) => ({
    id: w.address,
    address: w.address,
    label: w.label ? `${w.label} (${w.shortAddress})` : `Wallet ${idx + 1} (${w.shortAddress})`,
    shortAddress: w.shortAddress,
    nodeType: 'selected_wallet',
    walletIndex: idx,
    riskScore: w.riskScore,
    riskCategory: w.riskCategory,
    analysisStatus: w.analysisStatus,
    txCount: activityWallets[idx].totalTransactions ?? 0,
    totalNativeVolume: activityWallets[idx].totalVolume ?? 0,
    nativeSymbol,
  }));

  const edges: CounterpartyGraphEdge[] = [];
  for (const cp of commonCounterparties) {
    nodes.push({
      id: cp.address,
      address: cp.address,
      label: cp.label ? `${cp.label} (${cp.shortAddress})` : cp.shortAddress,
      shortAddress: cp.shortAddress,
      nodeType: 'common_counterparty',
      connectedWalletsCount: cp.connectedWalletsCount,
      flagged: cp.flagged,
      txCount: cp.totalInteractions,
      totalNativeVolume: cp.totalNativeVolume,
      nativeSymbol,
    });
    for (const cw of cp.connectedWallets) {
      const outOnly = cw.outgoingCount > 0 && cw.incomingCount === 0;
      edges.push({
        id: `${cw.walletAddress}::${cp.address}`,
        source: outOnly ? cw.walletAddress : cp.address,
        target: outOnly ? cp.address : cw.walletAddress,
        walletAddress: cw.walletAddress,
        counterpartyAddress: cp.address,
        direction: cw.directionLabel,
        incomingCount: cw.incomingCount,
        outgoingCount: cw.outgoingCount,
        txCount: cw.interactionCount,
        nativeVolumeIn: cw.nativeVolumeIn,
        nativeVolumeOut: cw.nativeVolumeOut,
        totalNativeVolume: roundNum(cw.nativeVolumeIn + cw.nativeVolumeOut),
        nativeSymbol,
        sampleTxRefs: cw.txRefs,
      });
    }
  }

  const rawIndicators: RiskIndicatorComparisonRow[] = [
    {
      id: 'large_transfers',
      name: 'Large Incoming or Outgoing Transactions',
      description: `Individual transfers at or above 10 ${nativeSymbol}.`,
      overallStatus: 'not_detected',
      detectedCount: 0,
      walletStatuses: resolved.map((r): WalletIndicatorEvaluation => {
        if (!r.analysis || r.filteredTxs.length === 0) {
          return {
            walletAddress: r.input.address,
            shortAddress: shortenAddress(r.input.address),
            status: 'insufficient_data',
            severity: null,
            explanation: 'No illustrative transactions available in selected window.',
            transactionRefs: [],
          };
        }
        const large = r.filteredTxs.filter((t) => t.valueEth >= 10);
        return large.length > 0
          ? {
              walletAddress: r.input.address,
              shortAddress: shortenAddress(r.input.address),
              status: 'detected',
              severity: 'medium',
              explanation: `${large.length} transfer(s) >= 10 ${nativeSymbol} observed.`,
              transactionRefs: large.slice(0, 5).map((t) => t.hash),
            }
          : {
              walletAddress: r.input.address,
              shortAddress: shortenAddress(r.input.address),
              status: 'not_detected',
              severity: null,
              explanation: `All observed transfers are below 10 ${nativeSymbol}.`,
              transactionRefs: [],
            };
      }),
    },
    {
      id: 'flagged_counterparties',
      name: 'Known Flagged Counterparties',
      description: 'Direct transfers involving counterparties flagged in stored transaction records.',
      overallStatus: 'not_detected',
      detectedCount: 0,
      walletStatuses: resolved.map((r): WalletIndicatorEvaluation => {
        if (!r.analysis || r.filteredTxs.length === 0) {
          return {
            walletAddress: r.input.address,
            shortAddress: shortenAddress(r.input.address),
            status: 'insufficient_data',
            severity: null,
            explanation: 'No illustrative transactions available.',
            transactionRefs: [],
          };
        }
        const flagged = r.filteredTxs.filter((t) => t.flaggedCounterparty);
        return flagged.length > 0
          ? {
              walletAddress: r.input.address,
              shortAddress: shortenAddress(r.input.address),
              status: 'detected',
              severity: 'high',
              explanation: `${flagged.length} transfer(s) involving flagged counterparties.`,
              transactionRefs: flagged.slice(0, 5).map((t) => t.hash),
            }
          : {
              walletAddress: r.input.address,
              shortAddress: shortenAddress(r.input.address),
              status: 'not_detected',
              severity: null,
              explanation: 'No flagged counterparties observed.',
              transactionRefs: [],
            };
      }),
    },
  ];

  const riskIndicators: RiskIndicatorComparisonRow[] = rawIndicators.map((row) => {
    const detectedCount = row.walletStatuses.filter((w) => w.status === 'detected').length;
    const hasInsuff = row.walletStatuses.some((w) => w.status === 'insufficient_data');
    return {
      ...row,
      detectedCount,
      overallStatus: detectedCount > 0 ? 'detected' : hasInsuff ? 'insufficient_data' : 'not_detected',
    };
  });

  const analyzed = walletSummaries.filter((w) => w.hasAnalysis && typeof w.riskScore === 'number');
  const maxRisk = analyzed.length
    ? analyzed.reduce((a, b) => ((b.riskScore ?? 0) > (a.riskScore ?? 0) ? b : a), analyzed[0])
    : null;
  const maxAct = activityWallets.filter((w) => w.hasAnalysis).length
    ? activityWallets
        .filter((w) => w.hasAnalysis)
        .reduce(
          (a, b) => ((b.totalTransactions ?? 0) > (a.totalTransactions ?? 0) ? b : a),
          activityWallets.filter((w) => w.hasAnalysis)[0]
        )
    : null;

  const scores = analyzed.map((w) => w.riskScore as number);

  return {
    success: true,
    wallets: walletSummaries,
    riskComparison: {
      wallets: walletSummaries,
      scoreSpread: scores.length >= 2 ? Math.max(...scores) - Math.min(...scores) : null,
      disclaimer:
        'Demo Mode illustrative behavioral indicators only. Risk scores are not calibrated fraud probabilities.',
    },
    activityComparison: {
      nativeSymbol,
      wallets: activityWallets,
      timeline,
      coverageDifferences: [],
      unitSeparationNote: `All volume metrics reflect native ${nativeSymbol} transfers only.`,
    },
    commonCounterparties,
    directInteractions: [],
    counterpartyGraph: {
      nodes,
      edges,
      truncated: false,
    },
    counterpartyDisclaimer:
      'A shared counterparty is an observable on-chain interaction relationship, not proof of common ownership or suspicious activity.',
    flowComparison: {
      nativeSymbol,
      wallets: flowWallets,
    },
    riskIndicators,
    summary: {
      highestRiskScore: maxRisk
        ? {
            walletAddress: maxRisk.address,
            shortAddress: maxRisk.shortAddress,
            riskScore: maxRisk.riskScore ?? 0,
            riskCategory: maxRisk.riskCategory ?? 'Low',
            tiedWallets: [maxRisk.address],
            note: `${maxRisk.shortAddress} has the highest illustrative risk score at ${maxRisk.riskScore}/100.`,
          }
        : null,
      highestTransactionActivity: maxAct
        ? {
            walletAddress: maxAct.address,
            shortAddress: maxAct.shortAddress,
            totalTransactions: maxAct.totalTransactions ?? 0,
            note: `${maxAct.shortAddress} has ${maxAct.totalTransactions ?? 0} observed transactions.`,
          }
        : null,
      mostCommonCounterparties: {
        totalCommonCounterparties: commonCounterparties.length,
        topPair: null,
        topCounterparty: commonCounterparties[0]
          ? {
              address: commonCounterparties[0].address,
              shortAddress: commonCounterparties[0].shortAddress,
              connectedWalletsCount: commonCounterparties[0].connectedWalletsCount,
              totalInteractions: commonCounterparties[0].totalInteractions,
            }
          : null,
        note:
          commonCounterparties.length > 0
            ? `${commonCounterparties.length} shared counterparty address(es) found in Demo Mode.`
            : 'No shared counterparties found across selected demo wallets.',
      },
      behavioralDifferences: [],
      sharedRiskIndicators: riskIndicators
        .filter((i) => i.detectedCount >= 2)
        .map((i) => ({
          id: i.id,
          name: i.name,
          count: i.detectedCount,
          walletAddresses: i.walletStatuses
            .filter((s) => s.status === 'detected')
            .map((s) => s.walletAddress),
        })),
      disclaimer:
        'Demo Mode summary over illustrative sample records. Connect backend API for live blockchain data.',
    },
    metadata: {
      comparedWallets: wallets.length,
      analyzedWallets: analyzed.length,
      missingAnalysisCount: wallets.length - analyzed.length,
      network,
      nativeSymbol,
      filters: {
        startDate: filters.startDate ?? null,
        endDate: filters.endDate ?? null,
      },
      totalCommonCounterparties: commonCounterparties.length,
      dataCoverage: Object.fromEntries(walletSummaries.map((w) => [w.address, w.dataCoverage])),
    },
  };
}

export async function compareWalletsMulti(
  payload: {
    wallets: ComparisonWalletInput[];
    filters?: Partial<ComparisonFilters>;
    analyzeMissing?: boolean;
  },
  options: WalletComparisonServiceOptions = {}
): Promise<WalletComparisonResponse> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.post<WalletComparisonResponse>(
      '/api/wallet-comparison/compare',
      payload
    );
    return data;
  }

  return computeDemoComparison(payload.wallets, payload.filters);
}

function loadDemoSavedComparisons(): SavedComparisonRecord[] {
  try {
    const raw = localStorage.getItem(DEMO_SAVED_COMPARISONS_KEY);
    return raw ? (JSON.parse(raw) as SavedComparisonRecord[]) : [];
  } catch {
    return [];
  }
}

function saveDemoSavedComparisons(items: SavedComparisonRecord[]): void {
  try {
    localStorage.setItem(DEMO_SAVED_COMPARISONS_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export async function saveComparisonHistory(
  payload: {
    title: string;
    notes?: string;
    wallets: ComparisonWalletInput[];
    filters?: Partial<ComparisonFilters>;
  },
  options: WalletComparisonServiceOptions = {}
): Promise<SavedComparisonRecord> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.post<{ success: boolean; comparison: SavedComparisonRecord }>(
      '/api/wallet-comparison/history',
      payload
    );
    return data.comparison;
  }

  const preview = computeDemoComparison(payload.wallets, payload.filters);
  const now = new Date().toISOString();
  const record: SavedComparisonRecord = {
    id: `demo-cmp-${Date.now()}`,
    title: payload.title.trim(),
    notes: payload.notes?.trim() ?? '',
    network: preview.metadata.network,
    wallets: preview.wallets.map((w) => ({
      address: w.address,
      shortAddress: w.shortAddress,
      network: w.network,
      analysisId: w.analysisId,
      label: w.label,
    })),
    filters: {
      startDate: preview.metadata.filters.startDate,
      endDate: preview.metadata.filters.endDate,
    },
    summarySnapshot: {
      comparedWallets: preview.metadata.comparedWallets,
      analyzedWallets: preview.metadata.analyzedWallets,
      highestRiskAddress: preview.summary.highestRiskScore?.walletAddress ?? null,
      highestRiskScore: preview.summary.highestRiskScore?.riskScore ?? null,
      commonCounterpartyCount: preview.metadata.totalCommonCounterparties,
      sharedIndicatorCount: preview.summary.sharedRiskIndicators.length,
    },
    createdAt: now,
    updatedAt: now,
  };
  const current = loadDemoSavedComparisons();
  saveDemoSavedComparisons([record, ...current]);
  return record;
}

export async function listComparisonHistory(
  page = 1,
  limit = 20,
  options: WalletComparisonServiceOptions = {}
): Promise<SavedComparisonListResponse> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.get<SavedComparisonListResponse>(
      '/api/wallet-comparison/history',
      { params: { page, limit } }
    );
    return data;
  }

  const items = loadDemoSavedComparisons();
  return {
    success: true,
    total: items.length,
    page: 1,
    limit,
    totalPages: 1,
    items,
  };
}

export async function getComparisonHistoryById(
  id: string,
  options: WalletComparisonServiceOptions = {}
): Promise<{ savedComparison: SavedComparisonRecord; comparison: WalletComparisonResponse }> {
  if (shouldUseBackend(options)) {
    const { data } = await apiClient.get<{
      success: boolean;
      savedComparison: SavedComparisonRecord;
      comparison: WalletComparisonResponse;
    }>(`/api/wallet-comparison/history/${id}`);
    return { savedComparison: data.savedComparison, comparison: data.comparison };
  }

  const found = loadDemoSavedComparisons().find((c) => c.id === id);
  if (!found) {
    throw new ApiError('Saved comparison not found.', { status: 404 });
  }
  const comparison = computeDemoComparison(
    found.wallets.map((w) => ({
      address: w.address,
      network: w.network,
      analysisId: w.analysisId,
      label: w.label,
    })),
    found.filters
  );
  return { savedComparison: found, comparison };
}

export async function deleteComparisonHistory(
  id: string,
  options: WalletComparisonServiceOptions = {}
): Promise<void> {
  if (shouldUseBackend(options)) {
    await apiClient.delete(`/api/wallet-comparison/history/${id}`);
    return;
  }

  const current = loadDemoSavedComparisons();
  saveDemoSavedComparisons(current.filter((c) => c.id !== id));
}
