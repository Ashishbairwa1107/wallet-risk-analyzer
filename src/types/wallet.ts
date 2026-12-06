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

export interface DashboardMetrics {
  totalWalletsAnalyzed: number;
  highRiskWallets: number;
  suspiciousTransactions: number;
  totalAnalyses: number;
  riskDistribution: { name: RiskCategory; value: number; color: string }[];
  activityTrend: { date: string; totalAnalyses: number; flaggedIndicators: number }[];
  volumeByDay: { day: string; volumeEth: number; txCount: number }[];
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

export type NotificationType = 'analysis_completed' | 'high_risk' | 'report_generated';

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
  reportId?: string;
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
