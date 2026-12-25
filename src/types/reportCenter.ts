import { BlockchainNetworkId } from './wallet';

export type CenterReportType =
  | 'wallet_analysis'
  | 'transaction_analysis'
  | 'fund_flow'
  | 'complete_investigation';

export type ReportLifecycleStatus = 'pending' | 'generating' | 'completed' | 'failed';

export type ReportSectionKey =
  | 'executive_summary'
  | 'investigation_overview'
  | 'wallet_profile'
  | 'risk_assessment'
  | 'transaction_statistics'
  | 'incoming_outgoing_analysis'
  | 'counterparty_analysis'
  | 'fund_flow_visualization'
  | 'network_relationship_graph'
  | 'suspicious_activity_indicators'
  | 'evidence_references'
  | 'investigator_notes'
  | 'methodology'
  | 'data_sources'
  | 'limitations';

export interface SectionDefinition {
  key: ReportSectionKey;
  label: string;
  category: string;
}

export interface ReportDateRange {
  startDate: string | null;
  endDate: string | null;
}

export interface ReportEvidenceItem {
  evidenceId: string;
  evidenceType: string;
  relatedWallet: string | null;
  transactionHash: string | null;
  blockchain: string;
  sourceRecordId: string;
  originalSource: string;
  verificationCategory:
    | 'blockchain_record'
    | 'analytical_output'
    | 'investigator_note'
    | 'unavailable_reference';
  recordedTimestamp: string | null;
  includedAt: string;
  explorerUrl: string | null;
  summary: string;
}

export interface ReportEvidenceSummary {
  totalEvidenceItems: number;
  verifiedBlockchainRecords: number;
  analyticalItems: number;
  investigatorNotes: number;
  unavailableItems: number;
}

export interface ReportCenterRecord {
  id: string;
  reportId: string;
  reportName: string;
  reportTitle: string;
  reportType: CenterReportType;
  fileFormat: 'pdf';
  status: ReportLifecycleStatus;
  version: number;
  previousReportId: string | null;
  sourceId: string | null;
  sourceType: string | null;
  caseId: string | null;
  walletAddress: string | null;
  transactionHash: string | null;
  blockchain: string | null;
  selectedSections: string[];
  dateRange: ReportDateRange;
  fileName: string;
  fileSizeBytes: number | null;
  sha256Hash: string | null;
  hashAlgorithm: string;
  evidenceId?: string | null;
  generatedAt: string | null;
  generatedByName: string;
  errorMessage: string | null;
  evidenceSummary: ReportEvidenceSummary | null;
  evidenceItems: ReportEvidenceItem[];
  metadataSnapshot: Record<string, unknown>;
  createdAt: string | null;
}

export interface ReportCenterStats {
  total: number;
  completed: number;
  failed: number;
  generating: number;
  walletReports: number;
  txReports: number;
  fundFlowReports: number;
  investigationReports: number;
}

export interface ReportListResponse {
  success: boolean;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: ReportCenterStats;
  items: ReportCenterRecord[];
}

export interface SourceWalletAnalysis {
  id: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  riskScore: number;
  riskCategory: string;
  totalTransactions: number;
  analysisSource: string;
  analyzedAt: string;
}

export interface SourceTransaction {
  id: string;
  transactionHash: string;
  blockchain: BlockchainNetworkId;
  fromAddress: string | null;
  toAddress: string | null;
  value: number | null;
  assetSymbol: string;
  timestamp: string | null;
  blockNumber: number | null;
  status: string;
  source: string;
  sourceRecordId: string;
  caseId?: string;
}

export interface SourceFundFlowTrace {
  id: string;
  sourceWallet: string;
  destinationWallet: string | null;
  blockchain: BlockchainNetworkId;
  maxHops: number | null;
  pathCount: number;
  nodeCount: number;
  edgeCount: number;
  generatedAt: string;
}

export interface SourceInvestigationCase {
  id: string;
  caseId: string;
  title: string;
  status: string;
  priority: string;
  blockchainNetworks: string[];
  walletCount: number;
  transactionCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface ReportSourcesResponse {
  success: boolean;
  walletAnalyses: SourceWalletAnalysis[];
  transactions: SourceTransaction[];
  fundFlowTraces: SourceFundFlowTrace[];
  investigationCases: SourceInvestigationCase[];
  sectionDefinitions: SectionDefinition[];
  defaultSectionsByType: Record<CenterReportType, ReportSectionKey[]>;
}

export interface GenerateReportPayload {
  reportType: CenterReportType;
  sourceId?: string | null;
  transactionHash?: string | null;
  blockchain?: BlockchainNetworkId;
  sections?: string[];
  dateRange?: ReportDateRange;
  customTitle?: string;
  registerIntegrity?: boolean;
}

export interface ReportVerificationResult {
  reportId: string;
  verified: boolean;
  status: 'intact' | 'hash_mismatch' | 'file_missing' | 'no_baseline_hash' | 'unavailable';
  algorithm: string;
  storedHash: string | null;
  computedHash: string | null;
  fileSizeBytes: number | null;
  checkedAt: string;
  note: string;
}

// Generic preview shape covering all 4 report types
export interface ReportPreviewPayload {
  reportType: CenterReportType;
  reportTypeLabel: string;
  title: string;
  sourceId: string;
  sourceType: string;
  caseId?: string | null;
  walletAddress?: string | null;
  transactionHash?: string | null;
  blockchain: string;
  nativeSymbol?: string;
  dateRange: ReportDateRange;
  sectionAvailability: Record<string, boolean>;
  selectedSections: string[];
  generatedAt: string;
  executiveSummary?: {
    headline: string;
    highlights: string[];
  };
  walletOverview?: {
    walletAddress: string;
    blockchain: string;
    firstTransactionDate: string | null;
    lastTransactionDate: string | null;
    analysisTimestamp: string | null;
    analysisId: string;
    analysisSource: string;
    explorerUrl: string | null;
  };
  riskAssessment?: {
    riskScore: number;
    riskLevel: string;
    riskCategory: string;
    method: string;
    modelVersion: string;
    mlStatus: string;
    confidence: number | null;
    summaryNote: string | null;
    indicators: Array<{
      id: string | null;
      title: string;
      severity: string;
      description: string;
      evidence: string;
      observedPeriod: string | null;
    }>;
    modelExplanations?: {
      explanationMethod: string;
      explanationStatus: string;
      modelVersion: string;
      topContributions: Array<{
        feature: string;
        contribution: number;
        value: unknown;
        direction: string;
      }>;
    } | null;
  };
  transactionStats?: {
    totalTransactions: number | null;
    incomingTransactions: number | null;
    outgoingTransactions: number | null;
    incomingVolume: number | null;
    outgoingVolume: number | null;
    averageTransactionValue: number | null;
    transactionFrequencyPerDay: number | null;
    uniqueCounterparties: number | null;
    storedRecordsTotal: number;
    filteredRecordsCount: number;
    dateFilterApplied: boolean;
    nativeSymbol: string;
  };
  behavioralAnalysis?: {
    timeline: Array<{
      date: string;
      txCount: number;
      incomingCount: number;
      outgoingCount: number;
      volume: number;
    }>;
    volumeDistribution: Array<{ label: string; count: number }>;
    observations: string[];
  };
  counterparties?: Array<{
    address: string;
    interactionCount: number;
    incomingCount: number;
    outgoingCount: number;
    totalVolume: number;
    direction: string;
    sampleTxHashes: string[];
    flaggedCounterparty: boolean;
    explorerUrl: string | null;
  }>;
  relationshipGraph?: {
    source: string;
    nodes: Array<{ id: string; label: string; type?: string; riskScore?: number | null }>;
    edges: Array<{ from: string; to: string; txCount?: number | null; volume?: number | null }>;
  } | null;
  transactionDetails?: {
    transactionHash: string;
    blockchain: string;
    fromAddress: string | null;
    toAddress: string | null;
    value: number | null;
    nativeSymbol: string;
    timestamp: string | null;
    blockNumber: number | null;
    status: string;
    gasLimit: number | null;
    gasUsed: number | null;
    gasPriceGwei: number | null;
    transactionFeeEth: number | null;
    explorerUrl: string | null;
    sourceLabel: string;
  };
  associatedWallets?: {
    sender: {
      address: string;
      riskScore: number;
      riskCategory: string;
      modelVersion: string;
      analyzedAt: string;
    } | null;
    receiver: {
      address: string;
      riskScore: number;
      riskCategory: string;
      modelVersion: string;
      analyzedAt: string;
    } | null;
  };
  surroundingTransactions?: Array<{
    transactionHash: string;
    fromAddress: string;
    toAddress: string;
    value: number | null;
    assetSymbol: string;
    timestamp: string | null;
    status: string;
    explorerUrl: string | null;
  }>;
  flowOverview?: {
    traceId: string;
    sourceWallet: string;
    destinationWallet: string | null;
    blockchain: string;
    nativeSymbol: string;
    searchDepth: number | null;
    traceDirection: string;
    analysisTimestamp: string | null;
    discoveredPathsCount: number;
    uniqueNodesCount: number;
    uniqueEdgesCount: number;
    uniqueEdgesTotalVolume: number;
    partialHistory: boolean;
  };
  paths?: Array<{
    pathIndex: number;
    addresses: string[];
    depth: number;
    sourceAddress: string;
    destinationAddress: string | null;
    transactionHashes: string[];
    transfers: Array<{
      from: string | null;
      to: string | null;
      txHash: string | null;
      value: number | null;
      assetSymbol: string;
      timestamp: string | null;
      explorerUrl: string | null;
    }>;
  }>;
  flowGraph?: {
    nodes: Array<{ id: string; label: string; role: string; hop?: number | null }>;
    edges: Array<{ from: string; to: string; txHash: string | null; value: number | null }>;
    highlightedPath: string[];
  };
  observations?:
    | string[]
    | {
        intermediateWalletCount: number;
        repeatedCounterparties: Array<{ address: string; pathAppearances: number }>;
        multiplePathsDetected: boolean;
        unusualFindings: Array<{ title: string; severity: string; description: string }>;
      };
  caseOverview?: {
    caseId: string;
    title: string;
    description: string;
    investigationObjective: string;
    status: string;
    priority: string;
    blockchainNetworks: string[];
    createdByName: string;
    createdAt: string | null;
    updatedAt: string | null;
  };
  wallets?: Array<{
    walletAddress: string;
    blockchain: string;
    investigationLabel: string;
    riskScore: number | null;
    riskCategory: string | null;
    totalTransactions: number | null;
    indicators: Array<{ title: string; severity: string; evidence: string }>;
  }>;
  riskDistribution?: Record<string, number>;
  transactions?: Array<{
    evidenceId?: string;
    transactionHash: string;
    blockchain?: string;
    fromAddress: string | null;
    toAddress: string | null;
    value: number | null;
    assetSymbol: string;
    timestamp: string | null;
    status: string;
    detailsAvailable?: boolean;
    sourceReference?: string;
    explorerUrl: string | null;
  }>;
  fundFlows?: Array<{
    traceId: string;
    sourceWallet: string;
    destinationWallet: string | null;
    maxHops: number | null;
    pathCount: number;
    nodeCount: number;
    edgeCount: number;
    generatedAt: string | null;
  }>;
  relationshipSummary?: Array<{
    relationshipAnalysisId: string;
    rootWalletAddress: string;
    analysisDepth: number;
    connectedWallets: number;
    sharedCounterparties: number;
    repeatedRelationships: number;
    detectedPatterns: number;
  }>;
  riskIndicatorSummary?: Array<{
    indicatorName: string;
    walletAddress: string;
    severity: string;
    evidenceReference: string;
    explanation: string;
  }>;
  notes?: Array<{
    noteId: string;
    category: string;
    authorType: 'investigator' | 'system';
    authorLabel: string;
    createdByName: string;
    content: string;
    createdAt: string | null;
  }>;
  evidenceItems: ReportEvidenceItem[];
  evidenceSummary: ReportEvidenceSummary;
  methodology: string[];
  dataSources: Array<{
    name: string;
    recordId: string;
    sourceType: string;
    recordedAt: string | null;
    details: string;
  }>;
  limitations: string[];
}
