import { BlockchainNetworkId } from './wallet';

export type TimelineRangePreset = 'all' | '24h' | '7d' | '30d' | '90d' | 'custom';
export type TimelineDirectionFilter = 'all' | 'incoming' | 'outgoing';
export type TimelineStatusFilter = 'all' | 'confirmed' | 'failed' | 'unavailable';
export type TimelineSortOrder = 'asc' | 'desc';
export type TimelineSeverity = 'low' | 'medium' | 'high' | 'critical';
export type TimelineDetectionMethod = 'rule_based' | 'persisted_risk_label' | 'ml_based';

export interface TimelineRiskIndicator {
  type: string;
  label: string;
  severity: TimelineSeverity;
  method: TimelineDetectionMethod;
}

export interface TimelineTransaction {
  id: string;
  transactionHash: string;
  fromAddress: string | null;
  toAddress: string | null;
  counterpartyAddress: string | null;
  direction: 'incoming' | 'outgoing';
  amount: number;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenName: string | null;
  tokenAddress: string | null;
  timestamp: string | null;
  timestampMs: number | null;
  timestampMissing: boolean;
  blockNumber: number | null;
  status: 'confirmed' | 'failed' | 'unavailable';
  isContractInteraction: boolean;
  isContractDeployment: boolean;
  counterpartyLabel: string | null;
  flaggedCounterparty: boolean;
  analysisId: string | null;
  explorerUrl: string | null;
  anomalyIds: string[];
  riskIndicators: TimelineRiskIndicator[];
}

export interface TimelineTokenVolume {
  symbol: string;
  tokenAddress: string | null;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  incomingVolume: number;
  outgoingVolume: number;
  totalVolume: number;
  averageValue: number | null;
}

export interface TimelineSummary {
  totalTransactions: number;
  totalAvailableTransactions: number;
  incomingCount: number;
  outgoingCount: number;
  nativeSymbol: string;
  nativeTxCount: number;
  nativeIncomingVolume: number | null;
  nativeOutgoingVolume: number | null;
  nativeTotalVolume: number | null;
  nativeAverageValue: number | null;
  tokenVolumes: TimelineTokenVolume[];
  firstTransactionDate: string | null;
  lastTransactionDate: string | null;
  statusBreakdown: {
    confirmed: number;
    failed: number;
    unavailable: number;
  };
}

export interface TimelineAvailableAsset {
  symbol: string;
  assetType: 'native' | 'erc20';
  count: number;
}

export interface TimelineChartBucket {
  bucketKey: string;
  label: string;
  startIso: string;
  endIso: string;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  nativeVolume: number;
  nativeIncomingVolume: number;
  nativeOutgoingVolume: number;
  tokenTxCount: number;
  hasAnomaly: boolean;
  anomalyCount: number;
  maxSeverity: TimelineSeverity | null;
  anomalyCategories: string[];
}

export interface TimelineAnomaly {
  id: string;
  category: string;
  categoryLabel: string;
  detectionMethod: TimelineDetectionMethod;
  classification: 'anomaly' | 'suspicious';
  severity: TimelineSeverity;
  title: string;
  detectedAt: string | null;
  periodLabel: string;
  bucketKey: string | null;
  reason: string;
  comparisonBaseline: string | null;
  metrics: Record<string, string | number | null | undefined>;
  relatedTxHashes: string[];
  relatedTxCount: number;
  disclaimer: string;
}

export interface TimelineDetectionRule {
  id: string;
  name: string;
  method: TimelineDetectionMethod;
  threshold: string;
  minimumBaseline: string;
  description: string;
}

export interface TimelineMlContext {
  available: boolean;
  analysisId: string | null;
  riskScore: number | null;
  riskLevel: string | null;
  riskCategory: string | null;
  mlStatus: string;
  modelVersion: string | null;
  confidence: number | null;
  analyzedAt: string | null;
  suspiciousIndicatorsCount: number;
}

export interface TimelineDataCoverage {
  source: 'live' | 'stored_analysis';
  provider: string | null;
  partialData: boolean;
  nativeTruncated: boolean;
  tokenStatus: string;
  tokenTruncated: boolean;
  missingTimestampCount: number;
  totalRetrieved: number;
  warnings: string[];
}

export interface TimelinePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface TimelineFiltersApplied {
  range: TimelineRangePreset;
  startDate: string | null;
  endDate: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  direction: TimelineDirectionFilter;
  status: TimelineStatusFilter;
  asset: string;
  search: string | null;
  suspiciousOnly: boolean;
  sortOrder: TimelineSortOrder;
}

export interface TransactionTimelineResponse {
  success: boolean;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  networkName: string;
  nativeSymbol: string;
  explorerBaseUrl: string | null;
  filtersApplied: TimelineFiltersApplied;
  pagination: TimelinePagination;
  summary: TimelineSummary;
  availableAssets: TimelineAvailableAsset[];
  granularity: 'hourly' | 'daily' | 'weekly';
  chartBuckets: TimelineChartBucket[];
  anomalies: TimelineAnomaly[];
  anomalyCount: number;
  detectionMethodology: TimelineDetectionRule[];
  anomalyDisclaimer: string;
  mlContext: TimelineMlContext;
  dataCoverage: TimelineDataCoverage;
  transactions: TimelineTransaction[];
}

export interface TransactionTimelineQuery {
  blockchain: BlockchainNetworkId;
  range?: TimelineRangePreset;
  startDate?: string;
  endDate?: string;
  minAmount?: string;
  maxAmount?: string;
  direction?: TimelineDirectionFilter;
  status?: TimelineStatusFilter;
  asset?: string;
  search?: string;
  suspiciousOnly?: boolean;
  sortOrder?: TimelineSortOrder;
  page?: number;
  limit?: number;
  refresh?: boolean;
}

export interface OnChainTxDetailResponse {
  success: boolean;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  txHash: string;
  explorerUrl: string | null;
  available: boolean;
  provider?: string;
  reason?: string;
  transaction?: {
    transactionHash: string;
    fromAddress: string | null;
    toAddress: string | null;
    value: number | null;
    assetSymbol: string;
    timestamp: string | null;
    status: string;
    blockNumber: number | null;
    gasLimit: number | null;
    gasUsed: number | null;
    gasPriceGwei: number | null;
    transactionFeeEth: number | null;
  };
}
