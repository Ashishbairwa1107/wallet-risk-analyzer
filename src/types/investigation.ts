import { BlockchainNetworkId, RiskCategory } from './wallet';

export type CasePriority = 'Low' | 'Medium' | 'High' | 'Critical';

export type CaseStatus =
  | 'Open'
  | 'In Progress'
  | 'Under Review'
  | 'Closed'
  | 'Archived';

export type WalletInvestigationLabel =
  | 'Primary Wallet'
  | 'Suspicious Wallet'
  | 'Connected Wallet'
  | 'Counterparty'
  | 'Recipient'
  | 'Sender'
  | 'Unverified Wallet';

export type NoteCategory =
  | 'General Observation'
  | 'Wallet Behavior'
  | 'Transaction Analysis'
  | 'Relationship Findings'
  | 'Fund Flow Observation'
  | 'Smart Contract Findings'
  | 'Investigation Conclusion';

export type EvidenceType =
  | 'Wallet Analysis'
  | 'Transaction'
  | 'Fund Flow Analysis'
  | 'Wallet Relationship Analysis'
  | 'Smart Contract Analysis'
  | 'XAI Explanation'
  | 'Behavioral Fingerprint'
  | 'Behavioral Deviation'
  | 'Investigation Note';

export interface InvestigationStats {
  totalCases: number;
  openCases: number;
  inProgressCases: number;
  underReviewCases: number;
  closedCases: number;
  archivedCases: number;
  highPriorityCases: number;
}

export interface CaseCounts {
  wallets: number;
  transactions: number;
  fundFlows: number;
  relationships: number;
  contracts: number;
  evidence: number;
  notes: number;
}

export interface InvestigationListItem {
  id: string;
  caseId: string;
  title: string;
  description: string;
  investigationObjective: string;
  blockchainNetworks: BlockchainNetworkId[];
  priority: CasePriority;
  status: CaseStatus;
  createdByName: string;
  counts: CaseCounts;
  walletAddresses: string[];
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface InvestigationListResponse {
  success: boolean;
  stats: InvestigationStats;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  items: InvestigationListItem[];
}

export interface CaseAttachedWallet {
  id: string;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  investigationLabel: WalletInvestigationLabel;
  description: string;
  linkedAnalysisId: string | null;
  analysisStatus: 'Analyzed' | 'Not Analyzed';
  existingRiskScore: number | null;
  existingRiskLevel: string | null;
  existingRiskCategory: RiskCategory | null;
  totalTransactions: number | null;
  lastAnalyzedAt: string | null;
  isWatchlisted: boolean;
  watchlistId: string | null;
  addedAt: string | null;
}

export interface CaseAttachedTransaction {
  id: string;
  transactionHash: string;
  blockchain: BlockchainNetworkId;
  description: string;
  linkedWalletIds: string[];
  linkedWalletAddresses: string[];
  fromAddress: string | null;
  toAddress: string | null;
  value: number | null;
  assetSymbol: string | null;
  timestamp: string | null;
  status: 'confirmed' | 'failed' | 'unavailable';
  blockNumber: number | null;
  detailsAvailable: boolean;
  retrievalStatus: 'retrieved' | 'unavailable_reference_only';
  providerSource: string | null;
  addedAt: string | null;
}

export interface CaseFundFlowReference {
  id: string;
  traceId: string;
  mode?: 'trace' | 'multi_hop_investigation';
  title?: string | null;
  targetRoute?: string;
  sharedIntermediaryCount?: number;
  linkedCaseIds?: string[];
  notes: string;
  addedAt: string | null;
  referenceAvailable: boolean;
  unavailableReason?: string;
  sourceWallet?: string;
  destinationWallet?: string | null;
  blockchain?: BlockchainNetworkId;
  numberOfHops?: number;
  configuredMaxHops?: number | null;
  intermediateWallets?: string[];
  intermediateWalletCount?: number;
  transactionCount?: number;
  nodeCount?: number;
  pathCount?: number;
  linkedWallets?: string[];
  txReferences?: string[];
  partialHistory?: boolean;
  coverageReasons?: string[];
  analysisDate?: string;
  limitationNote: string;
}

export interface CaseRelationshipReference {
  id: string;
  relationshipAnalysisId: string;
  notes: string;
  addedAt: string | null;
  referenceAvailable: boolean;
  unavailableReason?: string;
  rootWalletAddress?: string;
  blockchain?: BlockchainNetworkId;
  analysisDepth?: number;
  overviewMetrics?: Record<string, number>;
  connectedWalletsPreview?: Array<{
    address: string;
    role: string;
    existingRiskScore: number | null;
    existingRiskCategory: string;
    totalTransactions: number;
  }>;
  sharedCounterpartiesPreview?: Array<{
    sharedCounterparty: string;
    walletA: string;
    walletB: string;
    interactionCount: number;
    existingRiskCategory: string;
  }>;
  repeatedRelationshipsPreview?: Array<{
    walletA: string;
    walletB: string;
    transactionCount: number;
    isReciprocal: boolean;
    indicatorFlags: string[];
  }>;
  detectedPatternsPreview?: Array<{
    patternId: string;
    patternName: string;
    patternType: string;
    severity: string;
    detectionReason: string;
  }>;
  narrativeSummary?: string;
  partialHistory?: boolean;
  insufficientData?: boolean;
  analysisDate?: string;
}

export interface CaseContractReference {
  id: string;
  contractAnalysisId: string;
  notes: string;
  addedAt: string | null;
  referenceAvailable: boolean;
  unavailableReason?: string;
  contractAddress?: string;
  contractName?: string | null;
  blockchain?: BlockchainNetworkId;
  contractType?: string;
  verificationStatus?: string;
  riskScore?: number;
  riskLevel?: string;
  riskCategory?: string;
  severityCounts?: Record<string, number>;
  detectedFindingsCount?: number;
  detectedFindingsPreview?: Array<{
    id: string;
    vulnerabilityName: string;
    category: string;
    severity: string;
    affectedFunction: string;
  }>;
  majorFactors?: string[];
  analysisDate?: string;
}

export interface CaseEvidenceItem {
  id: string;
  evidenceId: string;
  evidenceType: EvidenceType;
  referenceId: string;
  title: string;
  description: string;
  sourceModule: string;
  addedBy: string | null;
  addedAt: string | null;
  referenceStatus: 'available' | 'unavailable';
  unavailableReason?: string;
  summary?: Record<string, unknown>;
  targetRoute?: string;
}

export interface NoteAuditEntry {
  id?: string;
  action: 'created' | 'edited' | 'deleted';
  previousContent: string | null;
  newContent: string | null;
  previousCategory: string | null;
  newCategory: string | null;
  editedBy: string | null;
  editedByName: string;
  timestamp: string | null;
}

export interface CaseNote {
  id: string;
  noteId: string;
  content: string;
  category: NoteCategory;
  authorType: 'investigator' | 'system';
  linkedWallets: string[];
  linkedTransactions: string[];
  linkedFundFlowIds: string[];
  createdBy: string | null;
  createdByName: string;
  createdAt: string | null;
  updatedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  history: NoteAuditEntry[];
}

export interface InvestigationCaseDetail {
  id: string;
  caseId: string;
  userId: string;
  createdByName: string;
  title: string;
  description: string;
  investigationObjective: string;
  blockchainNetworks: BlockchainNetworkId[];
  priority: CasePriority;
  status: CaseStatus;
  wallets: CaseAttachedWallet[];
  transactions: CaseAttachedTransaction[];
  fundFlowReferences: CaseFundFlowReference[];
  relationshipAnalysisReferences: CaseRelationshipReference[];
  contractAnalysisReferences: CaseContractReference[];
  evidence: CaseEvidenceItem[];
  notes: CaseNote[];
  deletedNotesAudit: CaseNote[];
  counts: CaseCounts;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface InvestigationActivityItem {
  id: string;
  caseId: string;
  eventType: string;
  description: string;
  user: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  metadata: Record<string, unknown>;
  timestamp: string;
}

export interface InvestigationReportRecord {
  id: string;
  reportId: string;
  caseId: string;
  fileName: string;
  reportVersion: number;
  generatedAt: string;
  generatedBy: string;
  generatedByName: string;
  reportStatus: 'generated' | 'failed';
  summarySnapshot: Partial<CaseCounts>;
}
