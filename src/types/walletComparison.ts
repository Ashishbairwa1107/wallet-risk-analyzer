import { BlockchainNetworkId, InsightSeverity, RiskCategory } from './wallet';

export type WalletAnalysisStatus =
  | 'current'
  | 'outdated'
  | 'missing'
  | 'insufficient_data';

export type DataCoverageStatus =
  | 'complete'
  | 'partial'
  | 'insufficient_data'
  | 'missing_analysis';

export interface ComparisonWalletInput {
  address: string;
  network: BlockchainNetworkId;
  analysisId?: string | null;
  label?: string;
  source?: 'history' | 'watchlist' | 'manual' | 'saved';
}

export interface ComparisonFilters {
  startDate: string | null;
  endDate: string | null;
  txLimit?: number;
}

export interface WalletDataCoverage {
  hasAnalysis: boolean;
  hasTransactions: boolean;
  storedTxCount: number;
  filteredTxCount: number;
  reportedTotalTx: number;
  isTruncated: boolean;
  isOutdated: boolean;
  dateFilterApplied: boolean;
  status: DataCoverageStatus;
  note: string;
}

export interface ComparedWalletRiskSummary {
  address: string;
  shortAddress: string;
  network: BlockchainNetworkId;
  nativeSymbol: string;
  label: string;
  isWatched: boolean;
  analysisId: string | null;
  analysisStatus: WalletAnalysisStatus;
  hasAnalysis: boolean;
  riskScore: number | null;
  riskCategory: RiskCategory | null;
  riskLevel: string | null;
  lastAnalysisDate: string | null;
  modelVersion: string | null;
  analysisSource: string | null;
  dataCoverage: WalletDataCoverage;
}

export interface TokenUnitBreakdown {
  symbol: string;
  tokenAddress?: string;
  incomingCount: number;
  outgoingCount: number;
  incomingVolume: number;
  outgoingVolume: number;
}

export interface WalletActivityMetrics {
  address: string;
  shortAddress: string;
  analysisStatus: WalletAnalysisStatus;
  hasAnalysis: boolean;
  dataCoverage: WalletDataCoverage;
  totalTransactions: number | null;
  incomingTransactions: number | null;
  outgoingTransactions: number | null;
  totalIncomingVolume: number | null;
  totalOutgoingVolume: number | null;
  totalVolume: number | null;
  averageTransactionValue: number | null;
  maxTransactionValue?: number | null;
  uniqueCounterparties?: number;
  failedTransactions?: number;
  firstTransactionDate: string | null;
  lastTransactionDate: string | null;
  transactionFrequency: {
    txPerDay: number | null;
    activeDays: number;
    spanDays: number;
  };
  tokenDataAvailable: boolean;
  tokenBreakdown: TokenUnitBreakdown[];
}

export interface ComparisonTimelineWalletBucket {
  address: string;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  nativeVolume: number;
  incomingVolume: number;
  outgoingVolume: number;
}

export interface ComparisonTimelinePoint {
  date: string;
  wallets: ComparisonTimelineWalletBucket[];
}

export interface CounterpartyTxRef {
  hash: string;
  timestamp: string;
  value: number;
  direction: 'incoming' | 'outgoing';
  status: 'confirmed' | 'failed';
}

export interface CommonCounterpartyWalletLink {
  walletAddress: string;
  shortWalletAddress: string;
  interactionCount: number;
  incomingCount: number;
  outgoingCount: number;
  directions: Array<'incoming' | 'outgoing'>;
  directionLabel: 'incoming' | 'outgoing' | 'bidirectional';
  nativeVolumeIn: number;
  nativeVolumeOut: number;
  txRefs: CounterpartyTxRef[];
}

export interface CommonCounterpartyItem {
  address: string;
  shortAddress: string;
  label: string | null;
  flagged: boolean;
  connectedWalletsCount: number;
  totalInteractions: number;
  totalNativeVolume: number;
  nativeSymbol: string;
  connectedWallets: CommonCounterpartyWalletLink[];
}

export interface DirectWalletInteraction {
  walletA: string;
  walletB: string;
  txCount: number;
  totalNativeVolume: number;
  txRefs: Array<{
    hash: string;
    from: string;
    to: string;
    value: number;
    timestamp: string;
  }>;
}

export interface CounterpartyGraphNode {
  id: string;
  address: string;
  label: string;
  shortAddress: string;
  nodeType: 'selected_wallet' | 'common_counterparty';
  walletIndex?: number;
  riskScore?: number | null;
  riskCategory?: RiskCategory | null;
  analysisStatus?: WalletAnalysisStatus;
  connectedWalletsCount?: number;
  flagged?: boolean;
  txCount: number;
  totalNativeVolume: number;
  nativeSymbol: string;
}

export interface CounterpartyGraphEdge {
  id: string;
  source: string;
  target: string;
  walletAddress: string;
  counterpartyAddress: string;
  direction: 'incoming' | 'outgoing' | 'bidirectional' | 'direct';
  incomingCount: number;
  outgoingCount: number;
  txCount: number;
  nativeVolumeIn: number;
  nativeVolumeOut: number;
  totalNativeVolume: number;
  nativeSymbol: string;
  sampleTxRefs: Array<{
    hash: string;
    timestamp: string;
    value: number;
    direction?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}

export interface FlowLargestTx {
  hash: string;
  value: number;
  timestamp: string;
  counterparty: string;
}

export interface WalletFlowMetrics {
  address: string;
  shortAddress: string;
  analysisStatus: WalletAnalysisStatus;
  hasAnalysis: boolean;
  incomingCount: number | null;
  outgoingCount: number | null;
  incomingVolume: number | null;
  outgoingVolume: number | null;
  incomingToOutgoingTxRatio: number | null;
  ratioNote: string;
  averageIncomingValue: number | null;
  averageOutgoingValue: number | null;
  largestIncomingTx: FlowLargestTx | null;
  largestOutgoingTx: FlowLargestTx | null;
}

export type RiskIndicatorState = 'detected' | 'not_detected' | 'insufficient_data';

export interface WalletIndicatorEvaluation {
  walletAddress: string;
  shortAddress: string;
  status: RiskIndicatorState;
  severity: InsightSeverity | null;
  explanation: string;
  transactionRefs: string[];
}

export interface RiskIndicatorComparisonRow {
  id: string;
  name: string;
  description: string;
  overallStatus: RiskIndicatorState;
  detectedCount: number;
  walletStatuses: WalletIndicatorEvaluation[];
}

export interface ComparisonSummaryData {
  highestRiskScore: {
    walletAddress: string;
    shortAddress: string;
    riskScore: number;
    riskCategory: RiskCategory;
    tiedWallets: string[];
    note: string;
  } | null;
  highestTransactionActivity: {
    walletAddress: string;
    shortAddress: string;
    totalTransactions: number;
    note: string;
  } | null;
  mostCommonCounterparties: {
    totalCommonCounterparties: number;
    topPair: {
      walletA: string;
      walletB: string;
      shortWalletA: string;
      shortWalletB: string;
      sharedCount: number;
    } | null;
    topCounterparty: {
      address: string;
      shortAddress: string;
      connectedWalletsCount: number;
      totalInteractions: number;
    } | null;
    note: string;
  };
  behavioralDifferences: string[];
  sharedRiskIndicators: Array<{
    id: string;
    name: string;
    count: number;
    walletAddresses: string[];
  }>;
  disclaimer: string;
}

export interface WalletComparisonResponse {
  success: boolean;
  wallets: ComparedWalletRiskSummary[];
  riskComparison: {
    wallets: ComparedWalletRiskSummary[];
    scoreSpread: number | null;
    disclaimer: string;
  };
  activityComparison: {
    nativeSymbol: string;
    wallets: WalletActivityMetrics[];
    timeline: ComparisonTimelinePoint[];
    coverageDifferences: string[];
    unitSeparationNote: string;
  };
  commonCounterparties: CommonCounterpartyItem[];
  directInteractions: DirectWalletInteraction[];
  counterpartyGraph: {
    nodes: CounterpartyGraphNode[];
    edges: CounterpartyGraphEdge[];
    truncated: boolean;
  };
  counterpartyDisclaimer: string;
  flowComparison: {
    nativeSymbol: string;
    wallets: WalletFlowMetrics[];
  };
  riskIndicators: RiskIndicatorComparisonRow[];
  summary: ComparisonSummaryData;
  metadata: {
    comparedWallets: number;
    analyzedWallets: number;
    missingAnalysisCount: number;
    network: BlockchainNetworkId;
    nativeSymbol: string;
    filters: ComparisonFilters;
    totalCommonCounterparties: number;
    dataCoverage: Record<string, WalletDataCoverage>;
  };
}

export interface SavedComparisonRecord {
  id: string;
  title: string;
  notes: string;
  network: BlockchainNetworkId;
  wallets: Array<{
    address: string;
    shortAddress: string;
    network: BlockchainNetworkId;
    analysisId: string | null;
    label: string;
  }>;
  filters: {
    startDate: string | null;
    endDate: string | null;
  };
  summarySnapshot: {
    comparedWallets?: number;
    analyzedWallets?: number;
    highestRiskAddress?: string | null;
    highestRiskScore?: number | null;
    commonCounterpartyCount?: number;
    sharedIndicatorCount?: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SavedComparisonListResponse {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: SavedComparisonRecord[];
}
