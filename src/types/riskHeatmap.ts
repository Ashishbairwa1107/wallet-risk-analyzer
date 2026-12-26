export type HeatmapTabId = 'time' | 'volume' | 'wallets' | 'clusters' | 'anomalies';

export type HeatmapDatePreset = 'all' | '24h' | '7d' | '30d' | '90d' | 'custom';
export type HeatmapInterval = 'hour' | 'day' | 'week' | 'month';
export type HeatmapDirection = 'all' | 'incoming' | 'outgoing';
export type HeatmapRiskFilter = 'all' | 'Low' | 'Medium' | 'High' | 'Critical' | 'Unavailable';
export type HeatmapIntensityLevel = 'low' | 'moderate' | 'elevated' | 'high' | 'unavailable';
export type WalletHeatmapMetric =
  | 'avgRiskScore'
  | 'maxRiskScore'
  | 'highRiskCount'
  | 'anomalyCount'
  | 'txCount';
export type WalletHeatmapSortBy = 'riskScore' | 'activity' | 'anomalies' | 'recent';

export interface HeatmapFilterState {
  datePreset: HeatmapDatePreset;
  startDate: string;
  endDate: string;
  blockchain: string;
  riskCategory: HeatmapRiskFilter;
  direction: HeatmapDirection;
  unusualOnly: boolean;
  activityType: string;
  asset: string;
  minAmount: string;
  maxAmount: string;
  interval: HeatmapInterval;
  timezone: string;
  wallets: string[];
  clusterIds: string[];
  search: string;
}

export interface IntensityMethodology {
  indexName: string;
  scale: string;
  weights: {
    riskScore: number;
    anomalyCount: number;
    txFrequency: number;
    volumeBaseline: number;
  };
  formula: string;
  normalization: Record<string, string>;
  missingDataPolicy: string;
  assetSeparationPolicy: string;
  duplicatePreventionPolicy: string;
  baselineRules: {
    minActiveBuckets: number;
    minPositiveTransfers: number;
    volumeSpikeMultiplierMedian: number;
    volumeSpikeMultiplierMean: number;
    largeTxMultiplierMedian: number;
    largeTxMultiplierMean: number;
    directionShiftPercentagePoints: number;
    directionShiftMinTxs: number;
    rapidTransferWindowMinutes: number;
    repeatedCounterpartyMinTxs: number;
  };
  disclaimer: string;
}

export interface HeatmapDataCoverage {
  hasData: boolean;
  hasTransactions?: boolean;
  rawTransactionRecordsScanned?: number;
  duplicateTransactionsRemoved?: number;
  truncated?: boolean;
  earliestTransactionAt?: string | null;
  latestTransactionAt?: string | null;
  timezone?: string;
  relationshipAnalysesCount?: number;
  hasMlModelOutputs?: boolean;
  totalPeriods?: number;
  totalTransactions?: number;
  totalWallets?: number;
  totalClusters?: number;
  assetCount?: number;
  periodCount?: number;
  warnings: string[];
}

export interface HeatmapOverviewResponse {
  success: boolean;
  stats: {
    totalWalletsAnalyzed: number;
    totalTransactionsAnalyzed: number;
    highRiskWallets: number;
    criticalRiskWallets: number;
    unusualActivityEvents: number;
    activeRelationshipClusters: number;
    highestObservedRiskScore: number | null;
    scoredWalletsCount: number;
    unscoredWalletsCount: number;
    mlModelAssessments: number;
  };
  volumeByAsset: Record<
    string,
    { incoming: number; outgoing: number; total: number; txCount: number }
  >;
  availableBlockchains: string[];
  availableAssets: string[];
  clustersSummary: {
    id: string;
    label: string;
    blockchain: string;
    walletCount: number;
  }[];
  walletsSummary: {
    walletAddress: string;
    blockchain: string;
    riskScore: number | null;
    riskCategory: string;
  }[];
  appliedFilters: Record<string, unknown>;
  dataCoverage: HeatmapDataCoverage;
  methodology: IntensityMethodology;
}

export interface TimePeriodCell {
  periodKey: string;
  label: string;
  interval: HeatmapInterval;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  failedCount: number;
  volumeByAsset: Record<string, number>;
  avgRiskScore: number | null;
  maxRiskScore: number | null;
  uniqueWalletCount: number;
  anomalyCount: number;
  maxAnomalySeverity: string | null;
  volumeRatio: number | null;
  intensityIndex: number;
  intensityLevel: HeatmapIntensityLevel;
  intensityLabel: string;
  intensityComponents: Record<string, number | null>;
  hasData: boolean;
  dataCoverage: {
    scoredTxRatio: number | null;
    riskScoreAvailable: boolean;
  };
}

export interface HourDayCell {
  weekday: number;
  weekdayLabel: string;
  hour: number;
  hourLabel: string;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  volumeByAsset: Record<string, number>;
  avgRiskScore: number | null;
  maxRiskScore: number | null;
  uniqueWalletCount: number;
  anomalyCount: number;
  intensityIndex: number;
  intensityLevel: HeatmapIntensityLevel;
  hasData: boolean;
}

export interface TimeHeatmapResponse {
  success: boolean;
  interval: HeatmapInterval;
  timezone: string;
  periods: TimePeriodCell[];
  hourDayMatrix: HourDayCell[];
  primaryAssetForBaseline: string;
  availableAssets: string[];
  methodologyNote: string;
  dataCoverage: HeatmapDataCoverage;
  methodology: IntensityMethodology;
}

export interface VolumePeriodCell {
  periodKey: string;
  label: string;
  incomingVolume: number;
  outgoingVolume: number;
  totalVolume: number;
  incomingCount: number;
  outgoingCount: number;
  txCount: number;
  maxTxValue: number;
  volumeChangePct: number | null;
  baselineRatio: number | null;
  isVolumeSpike: boolean;
  hasLargeTransaction: boolean;
  intensityScore: number;
  intensityLevel: HeatmapIntensityLevel;
  hasData: boolean;
}

export interface VolumeAssetSeries {
  assetSymbol: string;
  totalIncomingVolume: number;
  totalOutgoingVolume: number;
  totalVolume: number;
  totalTxCount: number;
  baseline: {
    available: boolean;
    activeBucketCount: number;
    positiveTxCount: number;
    bucketMedian: number | null;
    bucketMean: number | null;
    spikeThreshold: number | null;
    largeTxThreshold: number | null;
    rule: string;
  };
  spikeCount: number;
  largeTxPeriodCount: number;
  periods: VolumePeriodCell[];
}

export interface VolumeHeatmapResponse {
  success: boolean;
  interval: HeatmapInterval;
  timezone: string;
  assets: VolumeAssetSeries[];
  availableAssets: string[];
  assetSeparationNote: string;
  dataCoverage: HeatmapDataCoverage;
  methodology: IntensityMethodology;
}

export interface WalletHeatmapCell {
  periodKey: string;
  avgRiskScore: number | null;
  maxRiskScore: number | null;
  highRiskCount: number;
  anomalyCount: number;
  txCount: number;
  value: number | null;
  hasData: boolean;
  analysisIds: string[];
  intensityLevel: HeatmapIntensityLevel;
}

export interface WalletHeatmapRow {
  walletAddress: string;
  shortAddress: string;
  blockchain: string;
  latestRiskScore: number | null;
  riskCategory: string;
  mlStatus: string;
  latestAnalysisId: string;
  lastAnalyzedAt: string | null;
  totalTxCount: number;
  totalAnomalyCount: number;
  highRiskAssessmentCount: number;
  clusterIds: string[];
  cells: WalletHeatmapCell[];
}

export interface WalletHeatmapResponse {
  success: boolean;
  metric: WalletHeatmapMetric;
  interval: HeatmapInterval;
  timezone: string;
  periods: { periodKey: string; label: string }[];
  wallets: WalletHeatmapRow[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  missingDataNote: string;
  dataCoverage: HeatmapDataCoverage;
}

export interface ClusterMemberWallet {
  address: string;
  shortAddress: string;
  blockchain: string;
  riskScore: number | null;
  riskCategory: string;
  hasOwnAssessment: boolean;
  latestAnalysisId: string | null;
  isSharedCounterparty: boolean;
}

export interface ClusterHeatmapItem {
  clusterId: string;
  rawClusterId: string;
  label: string;
  blockchain: string;
  walletCount: number;
  relationshipCount: number;
  density: number;
  uniqueTransactionCount: number;
  volumeByAsset: Record<string, number>;
  avgRiskScore: number | null;
  maxRiskScore: number | null;
  scoredWalletCount: number;
  unscoredWalletCount: number;
  riskDistribution: Record<string, number>;
  sharedCounterpartyCount: number;
  observedAnomalyCount: number;
  activityByPeriod: { periodKey: string; label: string; txCount: number }[];
  reasons: string[];
  rootWalletForGraph: string | null;
  memberWallets: ClusterMemberWallet[];
  clusterIntensityIndex: number;
  intensityLevel: HeatmapIntensityLevel;
  intensityLabel: string;
  intensityComponents: Record<string, number | null>;
}

export interface ClusterHeatmapResponse {
  success: boolean;
  clusters: ClusterHeatmapItem[];
  availableClusters: {
    clusterId: string;
    label: string;
    blockchain: string;
    walletCount: number;
  }[];
  periods: { periodKey: string; label: string }[];
  calculationNote: string;
  disclaimer: string;
  dataCoverage: HeatmapDataCoverage;
  methodology: IntensityMethodology;
}

export interface AnomalyHeatmapCell {
  periodKey: string;
  eventCount: number;
  affectedTxCount: number;
  affectedWalletCount: number;
  maxSeverity: string | null;
  intensityLevel: HeatmapIntensityLevel;
  evidenceReferences: string[];
  events: {
    id: string;
    title: string;
    severity: string;
    walletAddress: string;
    comparisonBaseline: string | null;
    detectionMethod: string;
  }[];
  hasData: boolean;
}

export interface AnomalyCategoryRow {
  id: string;
  label: string;
  detectionMethod: 'ml_based' | 'rule_based' | 'persisted_risk_label' | 'descriptive_stat';
  description: string;
  supported: boolean;
  unsupportedReason: string | null;
  totalEvents: number;
  affectedWalletCount: number;
  maxSeverity: string | null;
  cells: AnomalyHeatmapCell[];
}

export interface AnomalyHeatmapResponse {
  success: boolean;
  interval: HeatmapInterval;
  timezone: string;
  periods: { periodKey: string; label: string }[];
  categories: AnomalyCategoryRow[];
  summaryByMethod: {
    ml_based: number;
    rule_based: number;
    persisted_risk_label: number;
    descriptive_stat: number;
  };
  totalEvents: number;
  methodologyNote: string;
  dataCoverage: HeatmapDataCoverage;
}

export interface DrillDownTarget {
  dimension: 'time' | 'hour_day' | 'volume' | 'wallet' | 'cluster' | 'anomaly';
  title: string;
  subtitle?: string;
  periodKey?: string;
  weekday?: number;
  hour?: number;
  cellAsset?: string;
  cellWallet?: string;
  cellClusterId?: string;
  category?: string;
}

export interface DrillDownTransaction {
  transactionHash: string;
  blockchain: string;
  fromAddress: string;
  toAddress: string;
  value: number;
  assetSymbol: string;
  direction: 'incoming' | 'outgoing';
  timestamp: string;
  blockNumber: number;
  status: string;
  counterpartyLabel: string | null;
  flaggedCounterparty: boolean;
  primaryWallet: string;
  relatedWallets: string[];
  analysisId: string;
  walletRiskScore: number | null;
  walletRiskCategory: string;
  anomalies: {
    id: string;
    category: string;
    categoryLabel: string;
    severity: string;
    detectionMethod: string;
    title: string;
  }[];
  clusterIds: string[];
  linkedCases: { caseId: string; title: string; status: string }[];
  explorerUrl: string | null;
  links: {
    walletProfile: string;
    transactionTimeline: string;
    analysisResult: string;
    relationshipDetection: string;
    networkVisualization: string;
    fundFlow: string;
    investigations: string;
  };
}

export interface CellDetailsResponse {
  success: boolean;
  cell: {
    dimension: string;
    periodKey: string | null;
    periodLabel: string | null;
    weekday: number | null;
    weekdayLabel: string | null;
    hour: number | null;
    hourLabel: string | null;
    asset: string | null;
    walletAddress: string | null;
    clusterId: string | null;
    category: string | null;
    timezone: string;
  };
  summary: {
    totalTransactions: number;
    incomingCount: number;
    outgoingCount: number;
    uniqueWallets: number;
    volumeByAsset: Record<string, number>;
    anomalyCount: number;
  };
  transactions: DrillDownTransaction[];
  anomalies: {
    id: string;
    category: string;
    categoryLabel: string;
    detectionMethod: string;
    severity: string;
    title: string;
    description: string;
    timestamp: string;
    walletAddress: string;
    comparisonBaseline: string | null;
    evidenceReference: string;
  }[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ExportPdfResponse {
  success: boolean;
  report: {
    id: string;
    reportId: string;
    reportTitle: string;
    fileName: string;
    fileSizeBytes: number;
    sha256Hash: string;
    evidenceId: string | null;
    generatedAt: string;
  };
  evidenceId: string | null;
  sha256Hash: string;
  fileName: string;
  fileSizeBytes: number;
  downloadUrl: string;
}
