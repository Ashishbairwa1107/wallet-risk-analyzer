import { BlockchainNetworkId } from './wallet';

export type QuestionCategory =
  | 'wallet_risk'
  | 'transaction'
  | 'fund_flow'
  | 'network_relationship'
  | 'investigation'
  | 'smart_contract'
  | 'comparison'
  | 'general';

export type EvidenceReferenceType =
  | 'wallet_analysis'
  | 'transaction'
  | 'xai_explanation'
  | 'anomaly_record'
  | 'fund_flow_trace'
  | 'fund_flow_path'
  | 'relationship_analysis'
  | 'contract_analysis'
  | 'intelligence_profile'
  | 'investigation_case'
  | 'investigation_note'
  | 'case_evidence'
  | 'report';

export interface EvidenceReference {
  refId: string;
  evidenceType: EvidenceReferenceType;
  label: string;
  summary: string;
  targetId: string;
  route: string | null;
  walletAddress: string | null;
  transactionHash: string | null;
  analysisId: string | null;
  caseId: string | null;
  sourceModule: string;
  timestamp: string | null;
  verified: boolean;
  citedByAssistant: boolean;
}

export interface TransactionEvidenceCardItem {
  transactionHash: string;
  fromAddress: string;
  toAddress: string;
  value: number;
  assetSymbol: string;
  timestamp: string | null;
  direction: 'incoming' | 'outgoing' | 'unknown';
  status: string;
  riskIndicator: string | null;
  evidenceRefId: string | null;
  analysisId: string | null;
  route: string | null;
}

export interface AiGroundingMetadata {
  evidenceCount?: number;
  citedCount?: number;
  hasWalletAnalysis?: boolean;
  hasPreviousAnalysis?: boolean;
  hasTransactions?: boolean;
  hasXai?: boolean;
  hasFundFlow?: boolean;
  hasRelationships?: boolean;
  hasContractAnalysis?: boolean;
  hasCase?: boolean;
  hasProfile?: boolean;
  limitations?: string[];
  strippedUnverifiedRefs?: string[];
  unverifiedHashesDetected?: number;
  analysisTimestamp?: string | null;
  providerConfigured?: boolean;
  provider?: string | null;
  model?: string | null;
  llmLatencyMs?: number;
  contextChars?: number;
}

export interface InvestigationMessageItem {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  questionCategory: QuestionCategory;
  status: 'completed' | 'insufficient_evidence' | 'provider_unavailable' | 'error';
  isAiGenerated: boolean;
  evidenceReferences: EvidenceReference[];
  transactionCards: TransactionEvidenceCardItem[];
  observedFacts: string[];
  interpretations: string[];
  missingDataNotices: string[];
  suggestedFollowUps: string[];
  groundingMetadata: AiGroundingMetadata;
  errorCode: string | null;
  createdAt: string | null;
}

export interface InvestigationConversationItem {
  id: string;
  conversationId: string;
  title: string;
  selectedWallet: string | null;
  blockchain: BlockchainNetworkId;
  investigationCaseId: string | null;
  selectedAnalysisId: string | null;
  selectedTransactionHash: string | null;
  sourceModule: string;
  messageCount: number;
  lastMessagePreview: string;
  lastMessageAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AiContextSnapshot {
  selectedWallet: string | null;
  blockchain: BlockchainNetworkId;
  riskScore: number | null;
  riskCategory: 'Low' | 'Medium' | 'High' | 'Critical' | null;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null;
  analysisId: string | null;
  modelVersion: string | null;
  investigationCaseId: string | null;
  investigationCaseTitle: string | null;
  availableEvidenceCount: number;
  latestAnalysisTimestamp: string | null;
}

export interface AiInvestigationContextInput {
  walletAddress?: string;
  blockchain?: BlockchainNetworkId;
  caseId?: string;
  analysisId?: string;
  transactionHash?: string;
  sourceModule?: string;
}

export interface LlmProviderStatus {
  configured: boolean;
  provider: string | null;
  model: string | null;
  supportedProviders: string[];
  timeoutMs: number;
  maxContextChars: number;
  externalDataNotice: string;
  reason: string | null;
}

export interface ChatResponsePayload {
  conversation: InvestigationConversationItem;
  userMessage: InvestigationMessageItem;
  assistantMessage: InvestigationMessageItem;
  contextSnapshot: AiContextSnapshot;
  llmStatus: LlmProviderStatus;
}

export interface EvidenceDetailPayload {
  refId: string;
  evidenceType: EvidenceReferenceType;
  route: string | null;
  record: Record<string, unknown>;
}
