export type BlockchainNetworkId = 'ethereum' | 'polygon' | 'arbitrum' | 'bsc';

export interface BlockchainNetwork {
  id: BlockchainNetworkId;
  name: string;
  symbol: string;
  explorerBaseUrl: string;
  active: boolean;
  statusLabel: string;
}

export type RiskCategory = 'Low' | 'Medium' | 'High' | 'Critical';

export type InsightSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface RiskThresholds {
  lowMax: number;      // e.g. 29 (0 - 29 => Low)
  mediumMax: number;   // e.g. 59 (30 - 59 => Medium)
  highMax: number;     // e.g. 79 (60 - 79 => High, >= 80 => Critical)
}

export interface RiskInsight {
  id: string;
  title: string;
  severity: InsightSeverity;
  description: string;
  evidence: string;
  observedPeriod: string;
}

export interface TransactionRecord {
  hash: string;
  timestamp: string;
  from: string;
  to: string;
  valueEth: number;
  direction: 'incoming' | 'outgoing';
  blockNumber: number;
  status: 'confirmed' | 'failed';
  counterpartyLabel?: string;
  flaggedCounterparty?: boolean;
}

export interface TimelinePoint {
  date: string;
  txCount: number;
  volumeEth: number;
  incomingCount: number;
  outgoingCount: number;
  incomingEth: number;
  outgoingEth: number;
}

export interface NetworkGraphNode {
  id: string;
  label: string;
  role: 'analyzed' | 'ordinary' | 'flagged';
  txCount: number;
  totalVolumeEth: number;
  riskTag?: string;
}

export interface NetworkGraphEdge {
  id: string;
  source: string;
  target: string;
  direction: 'incoming' | 'outgoing' | 'bidirectional';
  txCount: number;
  totalVolumeEth: number;
}

export interface RiskFactorItem {
  factor: string;
  category: string;
  observation: string;
  status: 'normal' | 'elevated' | 'high_attention';
  explanation: string;
}

export interface TransactionStatistics {
  totalIncomingTx: number;
  totalOutgoingTx: number;
  totalIncomingValueEth: number;
  totalOutgoingValueEth: number;
  averageTxValueEth: number;
  uniqueCounterparties: number;
}

export interface WalletRiskMethodology {
  type: 'trained_ml_model' | 'rule_based_behavioral_baseline' | string;
  version: string;
  isCalibratedProbability: boolean;
  scoreRange: string;
  dimensions?: { name: string; maxPoints: number; description: string }[];
  note: string;
}

export interface WalletMlAssessment {
  status: string;
  modelAvailable: boolean;
  modelVersion: string | null;
  prediction: string | null;
  riskScore: number | null;
  riskLevel: string | null;
  confidence: number | null;
  calibrated?: boolean;
  explanations?: string[];
  errorCode?: string | null;
  message: string;
}

export interface WalletRuleBasedBaseline {
  version: string;
  riskScore: number;
  riskCategory: RiskCategory;
  riskLevel: string;
  isMachineLearning: boolean;
}

export interface WalletDataCoverage {
  provider: string;
  network: string;
  assetUnit: string;
  sampleSize: number;
  totalRetrieved: number;
  truncated: boolean;
  duplicatesRemoved?: number;
  invalidSkipped?: number;
  validTimestampCount: number;
  missingTimestampCount: number;
  excludedNonNativeCount?: number;
  firstTransactionDate: string | null;
  lastTransactionDate: string | null;
}

export interface WalletAnalysisResult {
  analysisId: string;
  walletAddress: string;
  chain: BlockchainNetworkId;
  dataSource: 'backend' | 'demo';
  analysisSource?: string;
  analyzedAt: string;
  firstTransactionDate: string;
  lastTransactionDate: string;
  totalTransactions: number;
  uniqueCounterparties: number;
  riskScore: number;
  riskCategory: RiskCategory;
  /** Only populated when backend returns a calibrated confidence score */
  modelConfidence?: number | null;
  modelVersion?: string;
  mlStatus?: string;
  disclaimer?: string;
  summaryNote: string;
  insights: RiskInsight[];
  statistics: TransactionStatistics;
  timeline: TimelinePoint[];
  transactions: TransactionRecord[];
  networkGraph: {
    nodes: NetworkGraphNode[];
    edges: NetworkGraphEdge[];
  };
  riskBreakdown: RiskFactorItem[];
  riskMethodology?: WalletRiskMethodology | null;
  mlAssessment?: WalletMlAssessment | null;
  ruleBasedBaseline?: WalletRuleBasedBaseline | null;
  dataCoverage?: WalletDataCoverage | null;
  dataLimitations?: string[];
}

export interface EllipticEvaluationMetrics {
  precision?: number;
  recall?: number;
  f1_score?: number;
  pr_auc?: number;
  confusion_matrix?: number[][];
  train_samples?: number;
  test_samples?: number;
  test_illicit_count?: number;
  test_licit_count?: number;
}

export interface MlServiceModelsStatus {
  ethereum_wallet_model_available?: boolean;
  ethereum_wallet_model_version?: string;
  elliptic_rf_model_available?: boolean;
  elliptic_iforest_available?: boolean;
  elliptic_model_version?: string;
  elliptic_metrics?: EllipticEvaluationMetrics | null;
  training_date?: string | null;
}

export interface SystemHealthResponse {
  success: boolean;
  service: string;
  environment?: string;
  database?: string;
  blockchainProvider?: {
    etherscanConfigured: boolean;
    alchemyConfigured: boolean;
    supportedLiveChains: string[];
  };
  mlService?: {
    enabled: boolean;
    status: string;
    error?: string;
    details?: {
      status?: string;
      service?: string;
      models?: MlServiceModelsStatus;
    };
  };
}

export interface WatchlistLatestAnalysis {
  analysisId: string;
  riskScore: number;
  riskLevel?: string;
  riskCategory: RiskCategory;
  analyzedAt: string;
  totalTransactions: number;
  analysisSource?: string;
}

export interface WatchlistEntry {
  id: string;
  walletAddress: string;
  addressType?: 'wallet' | 'contract';
  contractName?: string;
  blockchain: BlockchainNetworkId;
  chain: BlockchainNetworkId;
  label: string;
  notes?: string;
  monitoringStatus: 'manual';
  createdAt: string;
  updatedAt: string;
  addedAt: string;
  analysisCount: number;
  lastAnalyzedAt: string | null;
  latestRiskScore: number | null;
  latestRiskCategory: RiskCategory | null;
  latestAnalysisId: string | null;
  latestAnalysis: WatchlistLatestAnalysis | null;
  status: 'Analyzed' | 'Not Analyzed';
}

export interface WatchlistSummary {
  totalSaved: number;
  highCriticalRisk: number;
  notAnalyzed: number;
  recentlyAdded: number;
}

export interface WatchlistListResponse {
  success: boolean;
  total: number;
  summary: WatchlistSummary;
  items: WatchlistEntry[];
}

export interface WatchlistDetailResponse {
  success: boolean;
  item: WatchlistEntry;
  recentAnalyses: AnalysisHistoryItem[];
}

export interface CreateWatchlistPayload {
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  addressType?: 'wallet' | 'contract';
  contractName?: string;
  label?: string;
  notes?: string;
}

export interface UpdateWatchlistPayload {
  label?: string;
  notes?: string;
}

export interface AnalysisHistoryItem {
  analysisId: string;
  walletAddress: string;
  chain: BlockchainNetworkId;
  riskScore: number;
  riskCategory: RiskCategory;
  analyzedAt: string;
  totalTransactions: number;
  dataSource: 'backend' | 'demo';
}

export interface WalletComparisonResult {
  walletA: WalletAnalysisResult;
  walletB: WalletAnalysisResult;
  behavioralSummary: string[];
  dataSource: 'backend' | 'demo';
}

export interface ReportRecord {
  reportId: string;
  analysisId: string;
  reportName: string;
  walletAddress: string;
  chain: BlockchainNetworkId;
  analyzedAt: string;
  riskScore: number;
  riskCategory: RiskCategory;
  dataSource: 'backend' | 'demo';
}

export type DashboardDateRange = 'all' | '7d' | '30d' | '90d';

export interface DashboardMetrics {
  totalWalletsAnalyzed: number;
  lowRiskWallets?: number;
  mediumRiskWallets?: number;
  highRiskWallets: number;
  highOnlyRiskWallets?: number;
  criticalRiskWallets?: number;
  totalTransactions?: number;
  suspiciousTransactions: number;
  totalAnalyses: number;
  completedMlAnalyses?: number;
  activeInvestigations?: number;
  unreadNotifications?: number;
  riskDistribution: { name: RiskCategory; value: number; color: string }[];
  activityTrend: { date: string; totalAnalyses: number; flaggedIndicators: number }[];
  volumeByDay: { day: string; volumeEth: number; txCount: number }[];
  incomingVsOutgoing?: {
    date: string;
    incomingTx: number;
    outgoingTx: number;
    incomingEth: number;
    outgoingEth: number;
  }[];
  dateFilter?: {
    range: string;
    startDate: string | null;
    endDate: string | null;
  };
  dataSource: 'backend' | 'demo';
}

export interface AnalyzeWalletRequest {
  wallet_address: string;
  chain: BlockchainNetworkId;
}

export interface CompareWalletsRequest {
  wallet_a: string;
  wallet_b: string;
  chain: BlockchainNetworkId;
}

export interface NotificationPreferences {
  analysisCompleted: boolean;
  highRisk: boolean;
  reportGenerated: boolean;
}

export type NotificationType =
  | 'analysis_completed'
  | 'high_risk'
  | 'report_generated'
  | 'contract_analysis_completed'
  | 'contract_high_risk'
  | 'contract_findings_changed'
  | 'contract_report_generated'
  | 'xai_explanation_generated'
  | 'relationship_alert'
  | 'investigation_updated';

export interface NotificationIndicatorSummary {
  id?: string;
  title: string;
  severity: InsightSeverity;
  evidence?: string;
}

export interface NotificationMetadata {
  walletAddress?: string;
  blockchain?: BlockchainNetworkId;
  riskScore?: number;
  riskCategory?: RiskCategory;
  riskLevel?: string;
  totalTransactions?: number;
  indicators?: NotificationIndicatorSummary[];
  indicatorTitles?: string[];
  reportType?: string;
  reportName?: string;
  generatedAt?: string;
  analysisId?: string;
  contractAddress?: string;
  contractAnalysisId?: string;
  reportId?: string;
  link?: string;
  downloadUrl?: string;
  [key: string]: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  walletAddress?: string;
  blockchain?: BlockchainNetworkId;
  analysisId?: string;
  contractAddress?: string;
  contractAnalysisId?: string;
  reportId?: string;
  relationshipAnalysisId?: string;
  caseId?: string;
  investigationCaseId?: string;
  metadata: NotificationMetadata;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  success: boolean;
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
  notifications: AppNotification[];
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: string;
  organization?: string;
  notificationPreferences?: NotificationPreferences;
}

export interface UserSettings {
  defaultChain: BlockchainNetworkId;
  emailNotifications: boolean;
  highRiskAlerts: boolean;
  weeklyDigest: boolean;
  riskThresholds: RiskThresholds;
}

export type TimelineDateRangePreset = '24h' | '7d' | '30d' | '90d' | 'custom';

export type TimelineTxFilter = 'all' | 'incoming' | 'outgoing' | 'suspicious';

export type TimelineGranularity = 'hourly' | 'daily' | 'weekly';

export type BehavioralAnomalyType =
  | 'volume_spike'
  | 'rapid_transfer'
  | 'frequency_shift'
  | 'large_transaction'
  | 'repeated_interval'
  | 'activity_pattern_change';

export type BehavioralEventClassification = 'anomaly' | 'suspicious';

export type BehavioralSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface BehavioralTimelineEvent {
  id: string;
  type: BehavioralAnomalyType;
  typeLabel: string;
  classification: BehavioralEventClassification;
  severity: BehavioralSeverity;
  title: string;
  timestamp: string;
  bucketKey: string;
  bucketLabel: string;
  amountEth: number;
  relatedTxCount: number;
  intervalMinutes?: number | null;
  primaryTxHash: string;
  senderAddress: string;
  receiverAddress: string;
  relatedTransactions: TransactionRecord[];
  reason: string;
  comparisonMetric?: string;
}

export interface BehavioralTimelineBucket {
  bucketKey: string;
  label: string;
  startIso: string;
  endIso: string;
  txCount: number;
  incomingCount: number;
  outgoingCount: number;
  volumeEth: number;
  incomingEth: number;
  outgoingEth: number;
  activityIntensity: number;
  suspiciousCount: number;
  anomalyCount: number;
  hasAnomaly: boolean;
  hasSuspicious: boolean;
  maxSeverity: BehavioralSeverity | null;
  eventIds: string[];
  transactions: TransactionRecord[];
}

export interface BehavioralInsightItem {
  id: string;
  type: BehavioralAnomalyType | 'insufficient_history' | 'baseline_normal';
  classification: BehavioralEventClassification | 'normal' | 'info';
  message: string;
  detail: string;
  relatedEventId?: string;
}

export interface FrequencyComparisonSummary {
  sufficientHistoricalData: boolean;
  comparisonBasis: 'previous_period' | 'window_halves' | 'insufficient';
  currentPeriodTxCount: number;
  previousPeriodTxCount: number | null;
  frequencyChangePct: number | null;
  currentPeriodVolumeEth: number;
  previousPeriodVolumeEth: number | null;
  volumeChangePct: number | null;
  insufficientReason?: string;
}

export interface BehavioralTimelineFilterState {
  rangePreset: TimelineDateRangePreset;
  customStart?: string;
  customEnd?: string;
  txFilter: TimelineTxFilter;
}

export interface BehavioralTimelineResult {
  granularity: TimelineGranularity;
  rangeStartIso: string;
  rangeEndIso: string;
  totalFilteredTx: number;
  totalBaselineTx: number;
  buckets: BehavioralTimelineBucket[];
  events: BehavioralTimelineEvent[];
  insights: BehavioralInsightItem[];
  frequencyComparison: FrequencyComparisonSummary;
  suspiciousTxHashes: string[];
  dataSource: 'backend' | 'demo';
}

export type ProfileDateRangePreset = 'all' | '7d' | '30d' | '90d' | '1y' | 'custom';

export interface ProfileDateRangeFilter {
  preset: ProfileDateRangePreset;
  startDate?: string | null;
  endDate?: string | null;
}

export interface WalletIntelligenceProfileRequest {
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  dateRange?: ProfileDateRangeFilter;
  analysisId?: string;
  useStoredAnalysis?: boolean;
  dormancyDays?: number;
}

export interface ProfileRiskSummary {
  analysisId: string | null;
  riskScore: number | null;
  riskCategory: string | null;
  riskLevel: string | null;
  modelVersion: string | null;
  mlStatus: string | null;
  totalObservedTransactions: number | null;
  analysisTimestamp: string | null;
  source: string;
}

export interface ProfileActivityDuration {
  days: number | null;
  hours: number | null;
  observedWindowDays: number | null;
  label: string;
}

export interface ProfileActivityFrequency {
  avgTransactionsPerDay: number | null;
  avgTransactionsPerWeek: number | null;
  activeDaysCount: number;
  inactiveDaysCount: number;
  longestGapDays: number;
  longestGapStart?: string | null;
  longestGapEnd?: string | null;
  inactiveGapsCount: number;
  daysSinceLastTransaction: number | null;
  activePeriods: { date: string; txCount: number; volumeEth: number }[];
  inactivePeriods: { start: string; end: string; gapDays: number }[];
  recentWindowComparison: {
    available: boolean;
    currentPeriodCount: number;
    previousPeriodCount: number | null;
    changePct: number | null;
    basis: string;
  };
}

export interface ProfileLargeTransactionItem {
  hash: string;
  timestamp: string | null;
  direction: 'incoming' | 'outgoing';
  valueEth: number;
  counterparty: string;
  ratioToAverage: number;
  ratioToMedian: number | null;
}

export interface ProfileValueStatistics {
  unit: string;
  averageIncomingValue: number | null;
  averageOutgoingValue: number | null;
  overallAverageValue: number | null;
  medianTransactionValue: number | null;
  maxTransactionValue: number | null;
  minTransactionValue: number | null;
  largeTransactions: ProfileLargeTransactionItem[];
}

export interface ProfileFlowAnalysis {
  unit: string;
  incomingTransactions: number;
  outgoingTransactions: number;
  incomingVolume: number;
  outgoingVolume: number;
  totalTransactionVolume: number;
  netFlow: number;
  txRatio: number | null;
  txRatioLabel: string;
  volumeRatio: number | null;
  volumeRatioLabel: string;
  incomingTxSharePct: number | null;
  outgoingTxSharePct: number | null;
  incomingVolumeSharePct: number | null;
  outgoingVolumeSharePct: number | null;
}

export interface ProfileCounterpartyRecord {
  walletAddress: string;
  shortAddress: string;
  transactionCount: number;
  incomingCount: number;
  outgoingCount: number;
  totalInteractionVolume: number;
  incomingVolume: number;
  outgoingVolume: number;
  firstInteractionDate: string | null;
  lastInteractionDate: string | null;
  isContractInteraction?: boolean;
  erc20InteractionCount?: number;
}

export interface ProfileCounterpartySummary {
  totalUniqueCounterparties: number;
  incomingCounterpartiesCount: number;
  outgoingCounterpartiesCount: number;
  mostFrequentCounterparty: ProfileCounterpartyRecord | null;
}

export interface ProfileClassificationRule {
  id: string;
  label: string;
  category: string;
  reason: string;
}

export interface ProfileActivityClassification {
  status: 'classified' | 'insufficient_data';
  primaryLabel: string;
  dormancyThresholdDays: number;
  highVolumeThresholdEth: number;
  classifications: ProfileClassificationRule[];
  reason: string;
}

export interface ProfileBehavioralInsight {
  id: string;
  title: string;
  category: string;
  statement: string;
  explanation: string;
  metricValue?: string;
}

export interface ProfileChartData {
  activityOverTime: {
    date: string;
    txCount: number;
    incomingCount: number;
    outgoingCount: number;
  }[];
  incomingVsOutgoing: {
    counts: { name: string; value: number; color: string }[];
    volume: { name: string; value: number; color: string }[];
  };
  volumeOverTime: {
    date: string;
    totalVolumeEth: number;
    incomingEth: number;
    outgoingEth: number;
  }[];
  topCounterparties: {
    walletAddress: string;
    shortAddress: string;
    transactionCount: number;
    incomingCount: number;
    outgoingCount: number;
    totalInteractionVolume: number;
  }[];
  valueDistribution: {
    range: string;
    count: number;
    volumeEth: number;
  }[];
  activityFrequency: {
    period: string;
    label: string;
    txCount: number;
    avgBaseline: number;
  }[];
}

export interface ProfileTokenSummary {
  tokenSymbol: string;
  tokenAddress: string | null;
  transferCount: number;
  incomingCount: number;
  outgoingCount: number;
  incomingAmount: number;
  outgoingAmount: number;
}

export interface ProfileTokenActivity {
  totalTransfers: number;
  uniqueTokens: number;
  tokens: ProfileTokenSummary[];
  note: string;
}

export interface ProfileDataCoverage {
  provider: string;
  partialHistory: boolean;
  truncated: boolean;
  tokenTruncated: boolean;
  tokenStatus: string;
  reasons: string[];
  totalRetrievedNative: number;
  inRangeNativeCount: number;
  confirmedNativeCount: number;
  failedTransactionsCount: number;
  missingTimestampCount: number;
  erc20TransferCount: number;
  contractInteractionCount: number;
  dateRangeApplied: ProfileDateRangeFilter;
}

export interface WalletIntelligenceProfileResult {
  profileId: string;
  analysisId?: string | null;
  riskSummary?: ProfileRiskSummary | null;
  version?: number;
  isLatest?: boolean;
  duplicatePrevented?: boolean;
  walletAddress: string;
  shortAddress: string;
  blockchain: BlockchainNetworkId;
  unit: string;
  dataSource: 'backend' | 'demo';
  totalTransactions: number;
  failedTransactions: number;
  totalCounterparties: number;
  incomingTransactions: number;
  outgoingTransactions: number;
  incomingVolume: number;
  outgoingVolume: number;
  totalTransactionVolume: number;
  netFlow: number;
  averageTransactionValue: number | null;
  medianTransactionValue: number | null;
  firstTransactionDate: string | null;
  lastTransactionDate: string | null;
  activityDuration: ProfileActivityDuration;
  activityFrequency: ProfileActivityFrequency;
  valueStatistics: ProfileValueStatistics;
  flowAnalysis: ProfileFlowAnalysis;
  counterpartySummary: ProfileCounterpartySummary;
  topCounterparties: ProfileCounterpartyRecord[];
  activityClassification: ProfileActivityClassification;
  behavioralInsights: ProfileBehavioralInsight[];
  chartData: ProfileChartData;
  tokenActivity: ProfileTokenActivity;
  dataCoverage: ProfileDataCoverage;
  dateRange: ProfileDateRangeFilter;
  generatedAt: string;
}

export interface WalletIntelligenceProfileHistoryItem {
  profileId: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  unit: string;
  totalTransactions: number;
  totalCounterparties: number;
  totalTransactionVolume: number;
  primaryClassification: string;
  partialHistory: boolean;
  dateRange: ProfileDateRangeFilter;
  generatedAt: string;
  dataSource?: 'backend' | 'demo';
}

export type FundFlowTraceDirection = 'both' | 'outgoing' | 'incoming';

export interface FundFlowAssetVolume {
  symbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  totalVolume?: number;
  amount?: number;
  txCount: number;
}

export interface FundFlowNodeRiskAssessment {
  analysisId: string;
  riskScore: number;
  riskCategory: RiskCategory;
  riskLevel: string;
  analyzedAt: string | null;
}

export interface FundFlowNode {
  id: string;
  address: string;
  shortAddress: string;
  role: 'source' | 'destination' | 'intermediate' | 'counterparty';
  hopDistance: number | null;
  incomingCount: number;
  outgoingCount: number;
  incomingVolumeByAsset: FundFlowAssetVolume[];
  outgoingVolumeByAsset: FundFlowAssetVolume[];
  nativeIncomingVolume: number;
  nativeOutgoingVolume: number;
  firstObservedAt: string | null;
  lastObservedAt: string | null;
  connectedWallets: {
    address: string;
    shortAddress: string;
    txCount: number;
    direction: 'incoming' | 'outgoing' | 'both';
  }[];
  relatedPathIds: string[];
  riskAssessment: FundFlowNodeRiskAssessment | null;
}

export interface FundFlowEdge {
  id: string;
  source: string;
  target: string;
  txHash: string;
  amount: number;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  timestamp: string | null;
  blockNumber: number;
  status: 'confirmed' | 'failed';
  hopNumber: number;
  direction: 'incoming' | 'outgoing' | 'intermediate';
  isOnPath: boolean;
}

export interface FundFlowPathHop {
  hopNumber: number;
  from: string;
  to: string;
  amount: number;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  txHash: string;
  timestamp: string | null;
  blockNumber: number;
}

export interface FundFlowPathValueSummary {
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  hopCount: number;
  initialHopAmount: number;
  terminalHopAmount: number;
  boundedObservedValue: number;
  note: string;
}

export interface FundFlowPath {
  pathId: string;
  directionMode: 'outgoing' | 'incoming';
  wallets: string[];
  hops: FundFlowPathHop[];
  totalHops: number;
  totalTransactions: number;
  firstTransactionTimestamp: string | null;
  lastTransactionTimestamp: string | null;
  observedValueSummary: FundFlowPathValueSummary[];
  disclaimer: string;
}

export interface FundFlowAssetComparison {
  symbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  incomingVolume: number;
  outgoingVolume: number;
  incomingCount: number;
  outgoingCount: number;
  netFlow: number;
}

export interface FundFlowFlowTransaction {
  txHash: string;
  from: string;
  to: string;
  amount: number;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  timestamp: string | null;
  blockNumber: number;
  status: 'confirmed' | 'failed';
}

export interface FundFlowFlowSummary {
  totalTransactions: number;
  uniqueCounterparties: number;
  volumeByAsset: FundFlowAssetVolume[];
  largestTransactionsByAsset: {
    symbol: string;
    assetType: 'native' | 'erc20';
    tokenAddress: string | null;
    amount: number;
    txHash: string;
    from: string;
    to: string;
    timestamp: string | null;
  }[];
  recentTransactions: FundFlowFlowTransaction[];
  assetComparison: FundFlowAssetComparison[];
}

export interface FundFlowTimelineItem {
  id: string;
  edgeId: string | null;
  timestamp: string | null;
  from: string;
  to: string;
  amount: number;
  assetSymbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  hopNumber: number | null;
  status: 'confirmed' | 'failed';
  txHash: string;
  blockNumber: number;
  direction: 'incoming' | 'outgoing' | 'intermediate';
}

export interface FundFlowUnusualFinding {
  id: string;
  patternType: string;
  patternName: string;
  severity: 'Low' | 'Medium' | 'High';
  relevantWallets: string[];
  relatedTxHashes: string[];
  timestamp: string | null;
  explanation: string;
  disclaimer: string;
}

export interface FundFlowUnusualMovements {
  findings: FundFlowUnusualFinding[];
  insufficientDataNotices: string[];
  disclaimer: string;
}

export interface FundFlowDataCoverage {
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
  confirmedTransactionsCount: number;
  failedTransactionsCount: number;
  missingTimestampCount: number;
  excludedByDateCount: number;
  excludedByMinValueCount: number;
  excludedMissingTimestampOnDateFilter: number;
  tokenStatus: string;
}

export interface FundFlowTraceRequest {
  sourceWallet: string;
  destinationWallet?: string | null;
  blockchain: BlockchainNetworkId;
  maxHops: number;
  startDate?: string | null;
  endDate?: string | null;
  minimumValue?: number | null;
  traceDirection?: FundFlowTraceDirection;
}

export interface FundFlowTraceResult {
  success?: boolean;
  traceId: string;
  sourceWallet: string;
  destinationWallet: string | null;
  blockchain: BlockchainNetworkId;
  nativeSymbol: string;
  filters: {
    maxHops: number;
    startDate: string | null;
    endDate: string | null;
    minimumValue: number;
    traceDirection: FundFlowTraceDirection;
  };
  nodes: FundFlowNode[];
  edges: FundFlowEdge[];
  paths: FundFlowPath[];
  incomingSummary: FundFlowFlowSummary;
  outgoingSummary: FundFlowFlowSummary;
  timeline: FundFlowTimelineItem[];
  unusualMovements: FundFlowUnusualMovements;
  dataCoverage: FundFlowDataCoverage;
  generatedAt: string;
}

export interface FundFlowHistoryItem {
  traceId: string;
  sourceWallet: string;
  destinationWallet: string | null;
  blockchain: BlockchainNetworkId;
  filters: {
    maxHops: number;
    startDate: string | null;
    endDate: string | null;
    minimumValue: number;
    traceDirection: FundFlowTraceDirection;
  };
  nodeCount: number;
  edgeCount: number;
  pathCount: number;
  unusualCount: number;
  partialHistory: boolean;
  generatedAt: string;
}

export type ContractAnalysisType =
  | 'basic'
  | 'vulnerability'
  | 'permissions'
  | 'comprehensive';

export type ContractRiskCategory =
  | 'Low Risk'
  | 'Moderate Risk'
  | 'Medium Risk'
  | 'High Risk'
  | 'Critical Risk';

export type ContractVerificationStatus =
  | 'Verified Source Code'
  | 'Unverified Source Code'
  | 'Partially Available Source Code'
  | 'Source Code Unavailable';

export type ContractFindingSeverity =
  | 'Critical'
  | 'High'
  | 'Medium'
  | 'Low'
  | 'Informational';

export interface ContractVulnerabilityFinding {
  id: string;
  vulnerabilityName: string;
  category: string;
  severity: ContractFindingSeverity;
  confidence?: string;
  findingOrigin?: string;
  affectedFunction: string;
  sourceLocation?: {
    file?: string;
    startLine?: number;
    endLine?: number;
  } | null;
  explanation: string;
  potentialImpact: string;
  evidence: string;
  recommendedMitigation: string;
}

export interface ContractPermissionEntry {
  functionName: string;
  accessModifierOrRole: string;
  permissionHolder: string;
  functionDescription: string;
  potentialRisk: string;
  severity: ContractFindingSeverity;
}

export interface ContractOwnershipDetails {
  ownerAddress: string | null;
  proxyAdminAddress: string | null;
  ownershipRenouncedOnChain: boolean;
  hasOwnershipTransfer: boolean;
  hasRenounceOwnership: boolean;
  hasRoleBasedAccess: boolean;
  isUpgradeable: boolean;
  isPausable: boolean;
  hasMinting: boolean;
  hasBurning: boolean;
  hasBlacklisting: boolean;
  hasEmergencyWithdraw: boolean;
  controlClassifications: string[];
  primaryControlModel: string;
  safetyCaveat?: string;
}

export interface ContractActivityObservation {
  id: string;
  activityName: string;
  findingOrigin?: string;
  transactionHash: string | null;
  timestamp: string | null;
  involvedWalletAddress: string | null;
  transactionValue: number | null;
  asset: string;
  explanation: string;
  severity: ContractFindingSeverity;
}

export interface ContractRiskBreakdownItem {
  category: string;
  findings: number;
  riskContribution: number;
}

export interface ContractRecommendedAction {
  priority: 'Immediate' | 'Recommended' | 'Advisory';
  relatedFinding: string;
  category: string;
  action: string;
}

export interface ContractSourceLimitations {
  sourceAvailable: boolean;
  canRunSourceChecks: boolean;
  canRunAbiChecks: boolean;
  canRunBytecodeChecks: boolean;
  canRunOnChainChecks: boolean;
  performedChecks: string[];
  unavailableChecks: string[];
  note: string;
}

export interface ContractMetadataInfo {
  contractAddress: string;
  normalizedAddress: string;
  contractName: string | null;
  blockchain: BlockchainNetworkId;
  contractCreator: string | null;
  deploymentTxHash: string | null;
  deploymentBlock: number | null;
  deploymentTimestamp: string | null;
  contractBalanceEth: number | null;
  contractBalanceWei: string | null;
  contractType: string;
  verificationStatus: ContractVerificationStatus;
  compilerVersion: string | null;
  optimizationUsed: boolean | null;
  runs: number | null;
  evmVersion: string | null;
  licenseType: string | null;
  abiAvailable: boolean;
  abiFunctionCount: number;
  bytecodeSizeBytes: number;
  isProxy: boolean;
  proxyType: string | null;
  implementationAddress: string | null;
  proxyAdminAddress: string | null;
  isMultiFile: boolean;
  sourceFileCount: number;
  sourceFilePaths: string[];
  sourceBytes: number;
  sourceTruncated: boolean;
  sourceLimitations?: ContractSourceLimitations;
  implementationSummary?: {
    address: string;
    contractName: string | null;
    compilerVersion: string | null;
    verificationStatus: ContractVerificationStatus;
    abiAvailable: boolean;
  } | null;
}

export interface ContractAnalysisResult {
  success?: boolean;
  analysisId: string;
  contractAddress: string;
  normalizedAddress: string;
  blockchain: BlockchainNetworkId;
  analysisType: ContractAnalysisType;
  dataSource?: 'backend' | 'demo';
  contractMetadata: ContractMetadataInfo;
  verificationStatus: ContractVerificationStatus;
  compilerVersion: string | null;
  contractType: string;
  ownershipDetails: ContractOwnershipDetails;
  permissionDetails: ContractPermissionEntry[];
  vulnerabilityFindings: ContractVulnerabilityFinding[];
  activityFindings: ContractActivityObservation[];
  activitySummary: {
    activityAvailable: boolean;
    provider: string | null;
    totalObservedTx: number;
    failedTxCount: number;
    uniqueInteractors: number;
    tokenTransferCount: number;
    timeline: { date: string; txCount: number; failedCount: number; volumeEth: number }[];
    statusNote: string;
  };
  riskScore: number;
  riskLevel: string;
  riskCategory: ContractRiskCategory;
  severityCounts: Record<ContractFindingSeverity, number>;
  riskBreakdown: ContractRiskBreakdownItem[];
  majorFactors: string[];
  recommendedActions: ContractRecommendedAction[];
  analysisCoverage: {
    coveragePercentage: number;
    insufficientData: boolean;
    verificationStatus: ContractVerificationStatus;
    sourceAnalyzed: boolean;
    bytecodeAnalyzed: boolean;
    onChainBehaviorAnalyzed: boolean;
    summary: string;
    opcodeSummary?: {
      analyzed: boolean;
      bytesLength: number;
      opcodeCounts: Record<string, number>;
    };
    scoringConfig?: {
      weights: Record<string, number>;
      method: string;
      disclaimer: string;
    };
  };
  analysisEngine: string;
  analyzerVersion: string;
  slitherStatus: string;
  slitherMessage: string;
  modelVersion: string;
  mlAnalysis: {
    modelStatus: string;
    predictions: Record<string, unknown> | null;
    modelVersion?: string;
    featureCoverage?: Record<string, unknown>;
    explanation?: string;
  };
  analysisStatus: 'completed' | 'partial' | 'failed';
  disclaimer: string;
  generatedAt: string;
  updatedAt: string;
}

export interface ContractHistoryItem {
  analysisId: string;
  contractAddress: string;
  normalizedAddress: string;
  contractName: string | null;
  blockchain: BlockchainNetworkId;
  analysisType: ContractAnalysisType;
  contractType: string;
  verificationStatus: ContractVerificationStatus;
  compilerVersion: string | null;
  riskScore: number;
  riskLevel: string;
  riskCategory: ContractRiskCategory;
  severityCounts: Record<ContractFindingSeverity, number>;
  coveragePercentage: number | null;
  analysisEngine: string;
  analyzerVersion: string;
  generatedAt: string;
  dataSource?: 'backend' | 'demo';
}

export interface ContractComparisonResult {
  success?: boolean;
  directlyComparable: boolean;
  compatibilityWarnings: string[];
  contractA: ContractAnalysisResult;
  contractB: ContractAnalysisResult;
  scoreComparison: {
    riskScoreA: number;
    riskScoreB: number;
    scoreDifference: number;
    riskCategoryA: ContractRiskCategory;
    riskCategoryB: ContractRiskCategory;
  };
  vulnerabilityComparison: {
    countA: number;
    countB: number;
    severityA: Record<ContractFindingSeverity, number>;
    severityB: Record<ContractFindingSeverity, number>;
    commonFindings: {
      vulnerabilityName: string;
      category: string;
      severityA: ContractFindingSeverity;
      severityB: ContractFindingSeverity;
    }[];
    uniqueToA: ContractVulnerabilityFinding[];
    uniqueToB: ContractVulnerabilityFinding[];
  };
  permissionComparison: {
    controlA: string[];
    controlB: string[];
    ownerA: string | null;
    ownerB: string | null;
    upgradeableA: boolean;
    upgradeableB: boolean;
    pausableA: boolean;
    pausableB: boolean;
    onlyInA: string[];
    onlyInB: string[];
  };
  verificationComparison: {
    statusA: ContractVerificationStatus;
    statusB: ContractVerificationStatus;
    coverageA: number | null;
    coverageB: number | null;
  };
}

export type XAIContributionDirection = 'risk_increasing' | 'risk_reducing' | 'neutral';

export interface XAIFeatureContribution {
  rank: number;
  featureName: string;
  displayName: string;
  featureValue: number | string;
  contributionValue: number;
  absContribution: number;
  direction: XAIContributionDirection;
  relativeImportance: number;
  explanation: string;
}

export interface XAIExplanationCoverage {
  expectedFeatures: number;
  providedFeatures: number;
  missingFeatures?: string[];
  coverageRatio: number;
  extraFeaturesIgnored?: string[];
  transformedFeatureCount?: number;
}

export interface XAIExplanationResult {
  explanationId: string;
  analysisId: string;
  walletAnalysisId: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  riskScore: number;
  riskCategory: RiskCategory;
  riskLevel: string;
  modelName: string;
  modelVersion: string;
  modelArchitecture?: string | null;
  featureSchemaVersion: string;
  explanationMethod: string;
  explainerType?: string | null;
  explanationStatus: 'success' | 'rule_based_fallback' | 'model_unavailable' | 'error';
  mlModelAvailable: boolean;
  isRuleBasedFallback: boolean;
  predictedClass?: string | number | null;
  explainedClass?: string | number | null;
  classLabels?: Array<string | number>;
  classProbabilities?: Record<string, number>;
  baseValue: number | null;
  modelOutput: number | null;
  reconstructedOutput?: number | null;
  outputSpace?: string | null;
  additivityVerified?: boolean;
  additivityError?: number | null;
  featureContributions: XAIFeatureContribution[];
  topRiskFactors: XAIFeatureContribution[];
  riskReducingFactors: XAIFeatureContribution[];
  explanationCoverage: XAIExplanationCoverage;
  narrativeSummary: string;
  narrativeDetails: string[];
  limitations: string[];
  analysisTimestamp?: string | null;
  generatedAt: string;
  historicalVersions?: {
    explanationId: string;
    modelVersion: string;
    explanationMethod: string;
    explanationStatus: string;
    generatedAt: string;
  }[];
  dataSource?: 'backend' | 'demo';
}

export interface XAIHistoryItem {
  explanationId: string;
  analysisId: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  riskScore: number;
  riskCategory: RiskCategory;
  modelName: string;
  modelVersion: string;
  explanationMethod: string;
  explanationStatus: string;
  mlModelAvailable: boolean;
  topRiskFactor: string | null;
  generatedAt: string;
  dataSource?: 'backend' | 'demo';
}

export interface XAIComparisonWalletMetrics {
  riskScore: number;
  riskCategory: RiskCategory;
  transactionFrequency: number;
  incomingVolume: number;
  outgoingVolume: number;
  uniqueCounterparties: number;
  topRiskFactor: string;
  modelVersion: string;
}

export interface XAIComparisonResult {
  compatible: boolean;
  compatibilityWarnings: string[];
  walletA: XAIExplanationResult & { metrics: XAIComparisonWalletMetrics };
  walletB: XAIExplanationResult & { metrics: XAIComparisonWalletMetrics };
  sharedRiskIndicators: string[];
  differentRiskIndicators: {
    featureName: string;
    displayName: string;
    presentIn: 'Wallet A' | 'Wallet B';
  }[];
  featureComparisonChart: {
    featureName: string;
    displayName: string;
    walletAContribution: number;
    walletBContribution: number;
    walletAValue: number | string;
    walletBValue: number | string;
    maxAbs: number;
  }[];
  dataSource?: 'backend' | 'demo';
}

export interface GlobalImportanceItem {
  rank: number;
  featureName: string;
  displayName: string;
  importanceValue: number;
  meanAbsShap?: number | null;
  relativeImportance: number;
  directionHint?: string | null;
}

export interface GlobalModelIntelligence {
  modelAvailable: boolean;
  modelScope: string;
  modelName: string;
  modelVersion: string;
  modelArchitecture?: string | null;
  featureSchemaVersion: string;
  datasetName?: string | null;
  trainingDate?: string | null;
  importanceMethod: string;
  shapSummarySupported: boolean;
  evaluationMetrics?: {
    precision?: number;
    recall?: number;
    f1_score?: number;
    pr_auc?: number;
    confusion_matrix?: number[][];
    [key: string]: unknown;
  } | null;
  globalImportance: GlobalImportanceItem[];
  featureDistributions?: Record<
    string,
    { mean: number; std: number; min: number; median: number; max: number }
  >;
  shapSummaryPoints?: {
    featureName: string;
    displayName: string;
    featureValue: number;
    shapValue: number;
  }[];
  limitations: string[];
  message: string;
  ruleBaselineSpecification?: {
    modelVersion: string;
    dimensions: {
      name: string;
      displayName: string;
      maxPoints: number;
      floorPoints: number;
    }[];
    note: string;
  };
}

export type RelationshipRiskDisplayCategory = RiskCategory | 'Not Analyzed';

export interface RelationshipThresholds {
  repeatedMinCount: number;
  shortIntervalMinutes: number;
  highFrequencyDailyMultiplier: number;
  concentrationThresholdRatio: number;
  smallValueEthThreshold: number;
  smallValueTokenThreshold: number;
  minReciprocalCount: number;
  sequentialWindowMinutes: number;
}

export interface RelationshipAssetVolume {
  symbol: string;
  assetType: 'native' | 'erc20';
  tokenAddress: string | null;
  totalVolume: number;
  txCount: number;
}

export interface RelationshipOverviewMetrics {
  totalWalletsAnalyzed: number;
  connectedWallets: number;
  totalNodesInGraph?: number;
  sharedCounterparties: number;
  sharedCounterpartyPairs?: number;
  repeatedRelationships: number;
  highRiskConnectedWallets: number;
  detectedRelationshipPatterns: number;
}

export interface RelationshipNode {
  id: string;
  address: string;
  shortAddress: string;
  role: 'root' | 'direct' | 'multi_hop';
  hopDistance: number | null;
  totalTransactions: number;
  incomingTransactions: number;
  outgoingTransactions: number;
  connectedWalletCount: number;
  sharedCounterpartyCount: number;
  incomingVolumeByAsset: RelationshipAssetVolume[];
  outgoingVolumeByAsset: RelationshipAssetVolume[];
  existingRiskScore: number | null;
  existingRiskCategory: RelationshipRiskDisplayCategory;
  analysisStatus: 'Analyzed' | 'Not Analyzed';
  existingAnalysisId: string | null;
  lastAnalyzedAt: string | null;
  isContract: boolean;
  existingContractAnalysisId: string | null;
  contractRiskCategory: string | null;
  relationshipIndicators: string[];
  firstObservedAt: string | null;
  lastObservedAt: string | null;
}

export interface RelationshipEdge {
  id: string;
  source: string;
  target: string;
  txCount: number;
  failedTxCount: number;
  direction: 'outgoing' | 'incoming' | 'between_connected';
  isReciprocal: boolean;
  hopDistance: number;
  volumeByAsset: RelationshipAssetVolume[];
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
  contractInteractionCount: number;
  sampleTxHashes: string[];
  txTimestamps?: string[];
}

export interface SharedCounterpartyRecord {
  id: string;
  walletA: string;
  walletB: string;
  sharedCounterparty: string;
  interactionCount: number;
  walletAInteractions: {
    total: number;
    outgoingToCounterparty: number;
    incomingFromCounterparty: number;
    volumeByAsset: RelationshipAssetVolume[];
  };
  walletBInteractions: {
    total: number;
    outgoingToCounterparty: number;
    incomingFromCounterparty: number;
    volumeByAsset: RelationshipAssetVolume[];
  };
  incomingInteractions: number;
  outgoingInteractions: number;
  direction: string;
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
  volumeByAsset: RelationshipAssetVolume[];
  existingRiskCategory: RelationshipRiskDisplayCategory;
  existingRiskScore: number | null;
  existingAnalysisId: string | null;
  walletARiskCategory: RelationshipRiskDisplayCategory;
  walletBRiskCategory: RelationshipRiskDisplayCategory;
  txHashes: string[];
}

export interface RepeatedRelationshipRecord {
  pairKey: string;
  walletA: string;
  walletB: string;
  transactionCount: number;
  failedCount: number;
  aToBCount: number;
  bToACount: number;
  isReciprocal: boolean;
  reciprocalCount: number;
  frequencyPerDay: number | null;
  averageIntervalSeconds: number | null;
  minIntervalSeconds: number | null;
  maxIntervalSeconds: number | null;
  frequencySpikeRatio: number | null;
  shortPeriodBurstCount: number;
  smallValueRepeatedCount: number;
  volumeByAsset: RelationshipAssetVolume[];
  indicatorFlags: string[];
  firstInteractionAt: string | null;
  lastInteractionAt: string | null;
  evidenceSummary: string;
  sampleTxHashes: string[];
}

export interface DetectedRelationshipPattern {
  patternId: string;
  patternType: string;
  patternName: string;
  severity: 'Low' | 'Medium' | 'High';
  involvedWallets: string[];
  relatedTxHashes: string[];
  detectionReason: string;
  supportingMetrics: Record<string, unknown>;
  firstObservedAt: string | null;
  lastObservedAt: string | null;
  evidenceCoverage: {
    confirmedTxCount: number;
    timestampedTxCount: number;
    missingTimestampCount: number;
    coverageNote: string;
  };
  disclaimer: string;
}

export interface ConnectedWalletRiskIndicator {
  walletAddress: string;
  shortAddress: string;
  role: 'root' | 'direct' | 'multi_hop';
  hopDistance: number | null;
  existingRiskScore: number | null;
  existingRiskCategory: RelationshipRiskDisplayCategory;
  analysisStatus: 'Analyzed' | 'Not Analyzed';
  existingAnalysisId: string | null;
  totalTransactions: number;
  incomingTransactions: number;
  outgoingTransactions: number;
  connectedWalletCount: number;
  sharedCounterpartyCount: number;
  relationshipIndicators: string[];
  isContract: boolean;
  existingContractAnalysisId: string | null;
  lastAnalyzedAt: string | null;
}

export interface RelationshipEvidenceStatement {
  statement: string;
  category: string;
  involvedWallets: string[];
  supportingMetrics: Record<string, unknown>;
  evidenceRefs: string[];
}

export interface RelationshipNetworkSummary {
  narrativeSummary: string;
  evidenceStatements: RelationshipEvidenceStatement[];
  insufficientDataNotices: string[];
  insufficientData: boolean;
  disclaimer: string;
}

export interface RelationshipDataCoverage {
  provider: string;
  partialHistory: boolean;
  insufficientData: boolean;
  reasons: string[];
  walletsQueriedCount: number;
  queriedWallets: string[];
  failedWalletFetches: { address: string; reason: string }[];
  frontierWalletsSkipped: number;
  totalRetrievedUniqueTransactions: number;
  confirmedTransactionsCount: number;
  failedTransactionsCount: number;
  duplicatesSkipped: number;
  missingTimestampCount: number;
  tokenStatus: string;
}

export interface WalletRelationshipAnalysisRequest {
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  depth: number;
  thresholds?: Partial<RelationshipThresholds>;
  forceRefresh?: boolean;
}

export interface WalletRelationshipAnalysisResult {
  success?: boolean;
  analysisId: string;
  rootWallet: string;
  rootWalletAddress: string;
  blockchain: BlockchainNetworkId;
  nativeSymbol: string;
  analysisDepth: number;
  thresholds: RelationshipThresholds;
  overviewMetrics: RelationshipOverviewMetrics;
  connectedWallets: RelationshipNode[];
  relationshipEdges: RelationshipEdge[];
  sharedCounterparties: SharedCounterpartyRecord[];
  repeatedRelationships: RepeatedRelationshipRecord[];
  detectedPatterns: DetectedRelationshipPattern[];
  riskIndicators: ConnectedWalletRiskIndicator[];
  networkSummary: RelationshipNetworkSummary;
  dataCoverage: RelationshipDataCoverage;
  providerMetadata?: {
    provider?: string;
    rateLimited?: boolean;
    retriesPerformed?: number;
    maxWalletsQueried?: number;
  };
  generatedAt: string;
  updatedAt?: string;
}

export interface RelationshipHistoryItem {
  analysisId: string;
  rootWalletAddress: string;
  blockchain: BlockchainNetworkId;
  analysisDepth: number;
  overviewMetrics: RelationshipOverviewMetrics;
  partialHistory: boolean;
  insufficientData: boolean;
  generatedAt: string;
}
