import { BlockchainNetworkId, NetworkGraphEdge, NetworkGraphNode } from './wallet';

export type ComparisonPeriodPreset = '24h' | '7d' | '30d' | '90d' | 'custom';
export type DeviationMethodology = 'statistical' | 'rule_based' | 'ml_based';
export type DeviationSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface AssetMeta {
  asset: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  txCount: number;
  validValueCount: number;
  missingValueCount: number;
  isNative: boolean;
}

export interface FrequencyMetrics {
  available: boolean;
  txPerDay: number | null;
  txPerWeek: number | null;
  txPerMonth: number | null;
  avgIntervalHours: number | null;
  medianIntervalHours: number | null;
  minIntervalHours: number | null;
  maxIntervalHours: number | null;
  intervalStdDevHours: number | null;
  maxDailyFrequency: number | null;
  activeDays: number;
  observedSpanDays: number | null;
  activityConsistencyScore: number | null;
  consistencyLabel: string;
  consistencyFormula: string;
  rapidBurstCount: number;
  dailyTrends: Array<{ period: string; count: number }>;
  weeklyTrends: Array<{ period: string; count: number }>;
  monthlyTrends: Array<{ period: string; count: number }>;
  frequencyDistribution: Array<{ label: string; min: number; max: number; count: number; percentage: number }>;
  highActivityPeriods: Array<{ period: string; count: number }>;
  lowActivityPeriods: Array<{ period: string; count: number }>;
}

export interface TimingBucket {
  hour?: number;
  day?: number;
  label: string;
  count: number;
  sharePct: number | null;
}

export interface TimingMetrics {
  available: boolean;
  timezone: string;
  totalTimedTransactions: number;
  hourDistribution: TimingBucket[];
  weekdayDistribution: TimingBucket[];
  heatmapMatrix: number[][];
  mostActiveHours: TimingBucket[];
  mostActiveWeekdays: TimingBucket[];
  leastActiveHours: TimingBucket[];
  leastActiveWeekdays: TimingBucket[];
  hourEntropyNormalized: number | null;
  weekdayEntropyNormalized: number | null;
  timingVariabilityLabel: string;
}

export interface SizeSummaryStats {
  count: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  stdDev: number | null;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  totalVolume: number | null;
}

export interface SingleAssetSizeMetrics extends SizeSummaryStats {
  asset: string;
  available: boolean;
  totalTransactions: number;
  validValueCount: number;
  missingValueCount: number;
  incoming: SizeSummaryStats;
  outgoing: SizeSummaryStats;
  distribution: Array<{ label: string; min: number; max: number; count: number; percentage: number }>;
  incomingDistribution: Array<{ label: string; min: number; max: number; count: number; percentage: number }>;
  outgoingDistribution: Array<{ label: string; min: number; max: number; count: number; percentage: number }>;
  volumeOverTime: Array<{
    period: string;
    incomingVolume: number;
    outgoingVolume: number;
    totalVolume: number;
    txCount: number;
  }>;
}

export interface TransactionSizeMetrics extends SingleAssetSizeMetrics {
  primaryAsset: string;
  byAsset: Record<string, SingleAssetSizeMetrics>;
}

export interface DirectionalMetrics {
  available: boolean;
  totalTransactions: number;
  incomingCount: number;
  outgoingCount: number;
  incomingRatio: number | null;
  outgoingRatio: number | null;
  incomingOutgoingRatio: number | null;
  incomingVolume: number | null;
  outgoingVolume: number | null;
  netVolume: number | null;
  avgIncomingAmount: number | null;
  avgOutgoingAmount: number | null;
  primaryAsset: string;
  volumeByAsset: Record<
    string,
    {
      asset: string;
      assetType: string;
      incomingVolume: number | null;
      outgoingVolume: number | null;
      netVolume: number | null;
      avgIncomingAmount: number | null;
      avgOutgoingAmount: number | null;
    }
  >;
  directionOverTime: Array<{
    period: string;
    incomingCount: number;
    outgoingCount: number;
    incomingRatio: number | null;
    outgoingRatio: number | null;
  }>;
}

export interface CounterpartyRecord {
  walletAddress: string;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  directionType: 'incoming' | 'outgoing' | 'bidirectional';
  isRepeated: boolean;
  volumeByAsset: Array<{
    asset: string;
    assetType: string;
    totalVolume: number;
    incomingVolume: number;
    outgoingVolume: number;
    txCount: number;
  }>;
  firstInteractionDate: string | null;
  lastInteractionDate: string | null;
  flaggedCounterparty: boolean;
  label: string | null;
  relatedTxHashes: string[];
}

export interface InteractionMetrics {
  available: boolean;
  uniqueCounterparties: number;
  incomingCounterparties: number;
  outgoingCounterparties: number;
  bidirectionalCounterparties: number;
  repeatedRelationshipsCount: number;
  repeatedRelationshipRate: number | null;
  newCounterpartyRate: number | null;
  topCounterparties: CounterpartyRecord[];
  interactionDistribution: Array<{ label: string; count: number }>;
  networkGraph: {
    nodes: NetworkGraphNode[];
    edges: NetworkGraphEdge[];
  };
}

export interface NormalizedProfileDimension {
  key: string;
  label: string;
  value: number | null;
  formula: string;
}

export interface DeviationScoreComponent {
  key: string;
  label: string;
  normalizedScore: number;
  baseWeight: number;
  effectiveWeight: number;
  detail: string;
}

export interface DeviationScoreResult {
  score: number | null;
  label: string;
  sampleDampingFactor: number | null;
  formula: string;
  components: DeviationScoreComponent[];
  note: string;
}

export interface DataCoverageInfo {
  status: 'complete' | 'partial' | 'limited' | 'insufficient';
  message: string;
  totalTransactions: number;
  validTimestampCount: number;
  missingTimestampCount: number;
  validValueCount: number;
  missingValueCount: number;
  duplicateTransactionsRemoved: number;
  truncated: boolean;
  availableMetrics: string[];
  missingMetrics: string[];
}

export interface ComparisonPeriodMeta {
  preset: string;
  baselineStrategy: string;
  baselineStartDate: string;
  baselineEndDate: string;
  currentStartDate: string;
  currentEndDate: string;
  baselineSpanDays: number;
  currentSpanDays: number;
  baselineTxCount: number;
  currentTxCount: number;
}

export interface ComparisonMetricRow {
  key: string;
  label: string;
  unit: string;
  baselineValue: number | string | null;
  currentValue: number | string | null;
  absoluteChange: number | null;
  percentageChange: number | null;
  trend: string;
  baselineTxCount: number;
  currentTxCount: number;
  statisticalTest: Record<string, number | null> | null;
}

export interface BehavioralDeviationRecord {
  _id?: string;
  detectionId: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  fingerprintVersion: number;
  category: string;
  title: string;
  asset: string | null;
  historicalValue: unknown;
  currentValue: unknown;
  deviationValue: unknown;
  percentageChange: number | null;
  methodology: DeviationMethodology;
  ruleReference: string;
  statisticalDetails: Record<string, unknown>;
  severity: DeviationSeverity;
  explanation: string;
  comparisonPeriod: {
    preset: string | null;
    baselineStartDate: string | null;
    baselineEndDate: string | null;
    currentStartDate: string | null;
    currentEndDate: string | null;
    baselineTxCount: number;
    currentTxCount: number;
  };
  supportingTransactionIds: string[];
  supportingTxHashes: string[];
  detectedAt: string;
}

export interface WalletBehavioralFingerprintRecord {
  _id: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  fingerprintVersion: number;
  isLatest: boolean;
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  firstObservedTxDate: string | null;
  latestObservedTxDate: string | null;
  totalTransactions: number;
  rawTransactionsScanned: number;
  duplicateTransactionsRemoved: number;
  timezone: string;
  primaryAsset: string;
  availableAssets: AssetMeta[];
  frequencyMetrics: FrequencyMetrics;
  timingMetrics: TimingMetrics;
  transactionSizeMetrics: TransactionSizeMetrics;
  directionalMetrics: DirectionalMetrics;
  interactionMetrics: InteractionMetrics;
  normalizedProfile: {
    scale: string;
    dimensions: NormalizedProfileDimension[];
  };
  deviationScore: DeviationScoreResult | null;
  deviationSummary: {
    totalDeviations: number;
    highOrCritical: number;
    categories: string[];
    status: 'ok' | 'insufficient_data' | 'no_changes_detected';
  };
  comparisonSnapshot: {
    status?: string;
    reason?: string;
    comparisonPeriod?: ComparisonPeriodMeta;
    metricsTable?: ComparisonMetricRow[];
    timingComparison?: {
      timezone: string;
      baselineHours: TimingBucket[];
      currentHours: TimingBucket[];
      baselineWeekdays: TimingBucket[];
      currentWeekdays: TimingBucket[];
      hourJsd: number | null;
      weekdayJsd: number | null;
    };
    sizeComparison?: {
      asset: string;
      baseline: SingleAssetSizeMetrics;
      current: SingleAssetSizeMetrics;
      zScore: number | null;
      psi: number | null;
    };
    directionalComparison?: {
      baseline: { incomingCount: number; outgoingCount: number; incomingRatio: number | null; outgoingRatio: number | null };
      current: { incomingCount: number; outgoingCount: number; incomingRatio: number | null; outgoingRatio: number | null };
      shiftPercentagePoints: number | null;
    };
    counterpartyComparison?: {
      baselineUnique: number;
      currentUnique: number;
      newCounterpartiesCount: number;
      newCounterpartyRate: number | null;
      newCounterpartiesSample: string[];
    };
  } | null;
  dataCoverage: DataCoverageInfo;
  sourceSummary: {
    sources: string[];
    analysisIds: string[];
    analysisSources: string[];
    liveProvider: string | null;
    liveStatus: string;
    liveTruncated: boolean;
  };
  mlAnomalyStatus: string;
  disclaimer: string;
  generatedAt: string;
  lastComparedAt: string | null;
}

export interface FingerprintComparisonResponse {
  success: boolean;
  status: 'ok' | 'insufficient_data';
  reason?: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  asset: string;
  availableAssets: AssetMeta[];
  timezone: string;
  fingerprintVersion: number | null;
  comparisonPeriod: ComparisonPeriodMeta;
  metricsTable: ComparisonMetricRow[];
  timingComparison: NonNullable<WalletBehavioralFingerprintRecord['comparisonSnapshot']>['timingComparison'];
  sizeComparison: NonNullable<WalletBehavioralFingerprintRecord['comparisonSnapshot']>['sizeComparison'];
  directionalComparison: NonNullable<WalletBehavioralFingerprintRecord['comparisonSnapshot']>['directionalComparison'];
  counterpartyComparison: NonNullable<WalletBehavioralFingerprintRecord['comparisonSnapshot']>['counterpartyComparison'];
  deviationScore: DeviationScoreResult;
  deviations: BehavioralDeviationRecord[];
  dataCoverage: DataCoverageInfo;
  comparedAt: string;
  disclaimer: string;
}

export interface FingerprintHistoryItem {
  _id: string;
  fingerprintVersion: number;
  isLatest: boolean;
  baselineStartDate: string | null;
  baselineEndDate: string | null;
  totalTransactions: number;
  primaryAsset: string;
  frequencyMetrics?: { txPerDay: number | null; activityConsistencyScore: number | null };
  directionalMetrics?: { incomingRatio: number | null };
  interactionMetrics?: { uniqueCounterparties: number };
  deviationScore: DeviationScoreResult | null;
  deviationSummary: { totalDeviations: number; highOrCritical: number; status: string };
  dataCoverage: { status: string };
  generatedAt: string;
  lastComparedAt: string | null;
}
