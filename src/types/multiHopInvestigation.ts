import { BlockchainNetworkId, RiskCategory } from './wallet';

export type TimeRangePreset = 'all' | '24h' | '7d' | '30d' | 'custom';

export interface MultiHopAssetAmount {
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  totalRecordedAmount: number;
  txCount: number;
  minAmount: number;
  maxAmount: number;
  missingAmountCount: number;
}

export interface MultiHopTransactionRef {
  evidenceId: string;
  txHash: string | null;
  blockchain?: BlockchainNetworkId;
  from: string;
  to: string;
  amount: number | null;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  blockNumber: number | null;
  timestamp: string | null;
  timestampUtc: string | null;
  timestampMissing?: boolean;
  status: 'confirmed' | 'failed';
  sourceProvider: string;
  sourceRecordId: string;
  explorerUrl: string | null;
  evidenceComplete: boolean;
  missingFields?: string[];
}

export interface MultiHopEdgeHop {
  hopNumber: number;
  from: string;
  to: string;
  shortFrom: string;
  shortTo: string;
  txCount: number;
  evidenceIds: string[];
  amountsByAsset: MultiHopAssetAmount[];
  earliestTimestamp: string | null;
  latestTimestamp: string | null;
  transactions: MultiHopTransactionRef[];
}

export interface InterHopGap {
  fromHop: number;
  toHop: number;
  gapSeconds: number | null;
  gapFormatted: string | null;
  status: 'ordered' | 'non_chronological' | 'missing_timestamp';
}

export interface PathChronology {
  isChronologicallyOrdered: boolean;
  hasIncompleteTimestamps: boolean;
  firstTransactionTimestamp: string | null;
  lastTransactionTimestamp: string | null;
  totalDurationSeconds: number | null;
  totalDurationFormatted: string | null;
  orderedDurationSeconds: number | null;
  orderedDurationFormatted: string | null;
  interHopGaps: InterHopGap[];
  witnessEvidenceIds: (string | null)[];
  timezone: 'UTC';
}

export interface PathWalletRiskEntry {
  address: string;
  shortAddress: string;
  role: 'source' | 'destination' | 'intermediary';
  riskScore: number | null;
  riskCategory: RiskCategory | 'Unknown';
  analyzedAt: string | null;
  analysisId: string | null;
}

export interface RiskDistribution {
  Critical: number;
  High: number;
  Medium: number;
  Low: number;
  Unknown: number;
}

export interface MultiHopPath {
  pathId: string;
  sourceAddress: string;
  destinationAddress: string;
  wallets: string[];
  intermediateWallets: string[];
  hopCount: number;
  totalHops: number;
  intermediateWalletCount: number;
  uniqueWalletCount: number;
  transactionCount: number;
  totalTransactions: number;
  evidenceIds: string[];
  amountsByAsset: MultiHopAssetAmount[];
  firstTransactionTimestamp: string | null;
  lastTransactionTimestamp: string | null;
  chronology: PathChronology;
  isChronologicallyOrdered: boolean;
  evidenceComplete: boolean;
  dataCoverageStatus: 'complete' | 'incomplete';
  riskOverview: {
    wallets: PathWalletRiskEntry[];
    categoryDistribution: RiskDistribution;
    disclaimer: string;
  };
  sharedIntermediaryAddresses: string[];
  sharedIntermediaryCount?: number;
  hops: MultiHopEdgeHop[];
  disclaimer: string;
}

export interface SharedIntermediary {
  address: string;
  shortAddress: string;
  pathCount: number;
  pathIds: string[];
  transactionCount: number;
  incomingCount: number;
  outgoingCount: number;
  incomingCounterparties: string[];
  outgoingCounterparties: string[];
  supportingEvidenceIds: string[];
  riskCategory: RiskCategory | 'Unknown';
  riskScore: number | null;
  riskAssessment: {
    analysisId: string;
    riskScore: number;
    riskCategory: RiskCategory;
    analyzedAt: string | null;
  } | null;
  explorerUrl: string | null;
  disclaimer: string;
}

export interface MultiHopNode {
  id: string;
  address: string;
  shortAddress: string;
  role: 'source' | 'destination' | 'shared_intermediary' | 'intermediary';
  isSharedIntermediary: boolean;
  hopDistance: number | null;
  pathCount: number;
  relatedPathIds: string[];
  incomingCount: number;
  outgoingCount: number;
  incomingVolumeByAsset: MultiHopAssetAmount[];
  outgoingVolumeByAsset: MultiHopAssetAmount[];
  riskCategory: RiskCategory | 'Unknown';
  riskAssessment: {
    analysisId: string;
    riskScore: number;
    riskCategory: RiskCategory;
    riskLevel?: string;
    analyzedAt: string | null;
  } | null;
  explorerUrl: string | null;
}

export interface MultiHopEdge {
  id: string;
  source: string;
  target: string;
  txCount: number;
  evidenceIds: string[];
  pathIds: string[];
  isSharedEdge: boolean;
  minHopNumber: number;
  amountsByAsset: MultiHopAssetAmount[];
  firstTimestamp?: string | null;
  lastTimestamp?: string | null;
  transactions: MultiHopTransactionRef[];
}

export interface InvestigationSummary {
  totalPathsDiscovered: number;
  chronologicalPathCount: number;
  shortestHopCount: number | null;
  longestHopCount: number | null;
  totalUniqueWallets: number;
  totalIntermediaryWallets: number;
  sharedIntermediaryCount: number;
  totalSupportingTransactions: number;
  searchDepth: number;
  hopDistribution: Record<string, number>;
  riskDistribution: RiskDistribution;
  narrative: string;
  limitations: string[];
}

export interface MultiHopDataCoverage {
  provider: string;
  partialHistory: boolean;
  reasons: string[];
  walletsQueriedCount: number;
  queriedWallets: string[];
  failedWalletFetches: { address: string; reason: string }[];
  frontierWalletsSkipped: number;
  totalRetrievedUniqueTransactions: number;
  duplicatesSkipped: number;
  filteredTransactionsCount: number;
  usableTransactionsCount: number;
  confirmedTransactionsCount: number;
  failedTransactionsCount: number;
  missingTimestampCount: number;
  excludedByDateCount: number;
  excludedByMinValueCount: number;
  excludedMissingTimestampOnDateFilter: number;
  tokenStatus: string;
  hasIncompleteEvidence?: boolean;
}

export interface MultiHopInvestigationResult {
  success: boolean;
  investigationId: string;
  traceId: string;
  mode: 'multi_hop_investigation' | 'trace';
  title: string | null;
  notes: string;
  saved: boolean;
  status: 'completed' | 'timed_out' | 'insufficient_data' | 'cancelled';
  sourceWallet: string;
  destinationWallet: string;
  blockchain: BlockchainNetworkId;
  nativeSymbol: string;
  filters: {
    maxHops: number;
    startDate: string | null;
    endDate: string | null;
    minimumValue: number;
    timeRangePreset?: TimeRangePreset;
    chronologicalOnly?: boolean;
  };
  summary: InvestigationSummary;
  paths: MultiHopPath[];
  sharedIntermediaries: SharedIntermediary[];
  nodes: MultiHopNode[];
  edges: MultiHopEdge[];
  evidenceReferences: MultiHopTransactionRef[];
  dataCoverage: MultiHopDataCoverage;
  graphMetrics: {
    traversalAlgorithm?: string;
    elapsedMs?: number;
    expansions?: number;
    cyclesAvoided?: number;
    duplicatePathsSkipped?: number;
    timedOut?: boolean;
    branchingTruncated?: boolean;
    pathLimitReached?: boolean;
    expansionLimitReached?: boolean;
    nodesTruncated?: boolean;
    edgesTruncated?: boolean;
    totalCandidatePairs?: number;
    totalPathsBeforeCap?: number;
    performanceWarnings?: string[];
  };
  linkedCaseIds: string[];
  performanceWarnings: string[];
  generatedAt: string;
  updatedAt: string | null;
  limitations: string[];
}

export interface MultiHopSearchRequest {
  sourceWallet: string;
  destinationWallet: string;
  network: BlockchainNetworkId;
  maxHops: number;
  maxPaths?: number;
  filters: {
    startDate: string | null;
    endDate: string | null;
    minimumValue?: number;
    timeRangePreset?: TimeRangePreset;
    chronologicalOnly?: boolean;
    includeFailedTransactions?: boolean;
  };
}

export interface MultiHopHistoryItem {
  investigationId: string;
  traceId: string;
  title: string | null;
  notes: string;
  saved: boolean;
  status: string;
  sourceWallet: string;
  destinationWallet: string | null;
  blockchain: BlockchainNetworkId;
  maxHops: number | null;
  timeRangePreset: TimeRangePreset;
  startDate: string | null;
  endDate: string | null;
  totalPaths: number;
  sharedIntermediaryCount: number;
  uniqueWalletCount: number;
  evidenceCount: number;
  linkedCaseIds: string[];
  partialHistory: boolean;
  generatedAt: string | null;
  updatedAt: string | null;
}

export interface ComparedPathItem {
  pathId: string;
  hopCount: number;
  pathLength: number;
  intermediateWalletCount: number;
  uniqueWalletCount: number;
  transactionReferenceCount: number;
  firstTransactionTimestamp: string | null;
  lastTransactionTimestamp: string | null;
  totalDurationSeconds: number | null;
  totalDurationFormatted: string | null;
  isChronologicallyOrdered: boolean;
  interHopGaps: InterHopGap[];
  sharedWalletCount: number;
  sharedWallets: string[];
  amountsByAsset: MultiHopAssetAmount[];
  evidenceComplete: boolean;
  riskCategoryDistribution: RiskDistribution;
  walletRiskIndicators: PathWalletRiskEntry[];
  wallets: string[];
}

export interface PathComparisonResult {
  success: boolean;
  investigationId: string;
  blockchain: BlockchainNetworkId;
  comparedCount: number;
  pathIds: string[];
  assetDenominations: { assetType: 'native' | 'erc20'; assetSymbol: string }[];
  sharedAcrossAllIntermediaries: string[];
  sharedAcrossMultiplePaths: { address: string; shortAddress: string; pathCount: number }[];
  pairwiseOverlap: {
    pathA: string;
    pathB: string;
    sharedIntermediateWallets: string[];
    sharedCount: number;
  }[];
  paths: ComparedPathItem[];
  methodologyNote: string;
}
