import { apiClient, ApiError, isApiConfigured } from './api';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  CaseEvidenceItem,
  CasePriority,
  CaseStatus,
  EvidenceType,
  InvestigationActivityItem,
  InvestigationCaseDetail,
  InvestigationListResponse,
  InvestigationReportRecord,
  NoteCategory,
  WalletInvestigationLabel,
} from '@/types/investigation';

function ensureInvestigationApiReady(useDemoMode?: boolean): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Investigation Case Management requires the live backend and MongoDB.',
      { isNotConfigured: true }
    );
  }
  if (useDemoMode) {
    throw new ApiError(
      'Demo Mode is enabled. Investigation Case Management operates on persisted MongoDB records — switch to API Mode to manage cases.',
      { isNotConfigured: true }
    );
  }
  const hasToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('wra_auth_token'));
  if (!hasToken) {
    throw new ApiError('Authentication required. Please sign in to access Investigation Cases.', {
      status: 401,
    });
  }
}

export interface InvestigationListQuery {
  search?: string;
  status?: string;
  priority?: string;
  sortBy?: 'createdAt' | 'updatedAt';
  order?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface CreateCasePayload {
  title: string;
  description: string;
  investigationObjective: string;
  blockchainNetworks: BlockchainNetworkId[];
  priority: CasePriority;
  status?: CaseStatus;
  initialNotes?: string;
}

export interface UpdateCasePayload {
  title?: string;
  description?: string;
  investigationObjective?: string;
  blockchainNetworks?: BlockchainNetworkId[];
  priority?: CasePriority;
  status?: CaseStatus;
}

export async function listInvestigationCases(
  params: InvestigationListQuery = {},
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationListResponse> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.get<InvestigationListResponse>('/api/investigations', {
    params,
  });
  return data;
}

export async function createInvestigationCase(
  payload: CreateCasePayload,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    '/api/investigations',
    payload
  );
  return data.case;
}

export async function getInvestigationCaseById(
  caseId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}`
  );
  return data.case;
}

export async function updateInvestigationCase(
  caseId: string,
  payload: UpdateCasePayload,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.put<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}`,
    payload
  );
  return data.case;
}

export async function updateInvestigationCaseStatus(
  caseId: string,
  status: CaseStatus,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.patch<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/status`,
    { status }
  );
  return data.case;
}

export async function updateInvestigationCasePriority(
  caseId: string,
  priority: CasePriority,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.patch<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/priority`,
    { priority }
  );
  return data.case;
}

export async function deleteInvestigationCase(
  caseId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<void> {
  ensureInvestigationApiReady(options.useDemoMode);
  await apiClient.delete(`/api/investigations/${encodeURIComponent(caseId)}`);
}

export async function addWalletToCase(
  caseId: string,
  payload: {
    walletAddress: string;
    blockchain: BlockchainNetworkId;
    investigationLabel: WalletInvestigationLabel;
    description?: string;
    linkedAnalysisId?: string;
  },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/wallets`,
    payload
  );
  return data.case;
}

export async function removeWalletFromCase(
  caseId: string,
  walletId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/wallets/${walletId}`
  );
  return data.case;
}

export async function addTransactionToCase(
  caseId: string,
  payload: {
    transactionHash: string;
    blockchain: BlockchainNetworkId;
    description?: string;
    linkedWalletIds?: string[];
  },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/transactions`,
    payload
  );
  return data.case;
}

export async function removeTransactionFromCase(
  caseId: string,
  transactionId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/transactions/${transactionId}`
  );
  return data.case;
}

export async function addCaseNote(
  caseId: string,
  payload: {
    content: string;
    category: NoteCategory;
    linkedWallets?: string[];
    linkedTransactions?: string[];
    linkedFundFlowIds?: string[];
  },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/notes`,
    payload
  );
  return data.case;
}

export async function updateCaseNote(
  caseId: string,
  noteId: string,
  payload: {
    content: string;
    category: NoteCategory;
    linkedWallets?: string[];
    linkedTransactions?: string[];
    linkedFundFlowIds?: string[];
  },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.put<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/notes/${noteId}`,
    payload
  );
  return data.case;
}

export async function deleteCaseNote(
  caseId: string,
  noteId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/notes/${noteId}`
  );
  return data.case;
}

export async function attachFundFlowToCase(
  caseId: string,
  payload: { traceId: string; notes?: string },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/fund-flows`,
    payload
  );
  return data.case;
}

export async function removeFundFlowFromCase(
  caseId: string,
  refId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/fund-flows/${refId}`
  );
  return data.case;
}

export async function attachRelationshipToCase(
  caseId: string,
  payload: { relationshipAnalysisId: string; notes?: string },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/relationships`,
    payload
  );
  return data.case;
}

export async function removeRelationshipFromCase(
  caseId: string,
  refId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/relationships/${refId}`
  );
  return data.case;
}

export async function attachContractToCase(
  caseId: string,
  payload: { contractAnalysisId: string; notes?: string },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/contracts`,
    payload
  );
  return data.case;
}

export async function removeContractFromCase(
  caseId: string,
  refId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/contracts/${refId}`
  );
  return data.case;
}

export async function addCaseEvidence(
  caseId: string,
  payload: {
    evidenceType: EvidenceType;
    referenceId: string;
    title: string;
    description?: string;
    sourceModule: string;
  },
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/evidence`,
    payload
  );
  return data.case;
}

export async function listCaseEvidence(
  caseId: string,
  params: { evidenceType?: string; search?: string } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<CaseEvidenceItem[]> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{ success: boolean; items: CaseEvidenceItem[] }>(
    `/api/investigations/${encodeURIComponent(caseId)}/evidence`,
    { params }
  );
  return data.items || [];
}

export async function removeCaseEvidence(
  caseId: string,
  evidenceId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationCaseDetail> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.delete<{ success: boolean; case: InvestigationCaseDetail }>(
    `/api/investigations/${encodeURIComponent(caseId)}/evidence/${evidenceId}`
  );
  return data.case;
}

export async function getCaseActivityTimeline(
  caseId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationActivityItem[]> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{ success: boolean; items: InvestigationActivityItem[] }>(
    `/api/investigations/${encodeURIComponent(caseId)}/activity`
  );
  return data.items || [];
}

export async function generateInvestigationReport(
  caseId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationReportRecord> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{
    success: boolean;
    report: InvestigationReportRecord;
  }>(`/api/investigations/${encodeURIComponent(caseId)}/reports`);
  return data.report;
}

export async function listInvestigationReports(
  caseId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationReportRecord[]> {
  ensureInvestigationApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    items: InvestigationReportRecord[];
  }>(`/api/investigations/${encodeURIComponent(caseId)}/reports`);
  return data.items || [];
}

export async function downloadInvestigationReportPdf(
  caseId: string,
  reportId: string,
  fileName?: string,
  options: { useDemoMode?: boolean } = {}
): Promise<void> {
  ensureInvestigationApiReady(options.useDemoMode);
  const response = await apiClient.get(
    `/api/investigations/${encodeURIComponent(caseId)}/reports/${encodeURIComponent(reportId)}/download`,
    { responseType: 'blob' }
  );
  const blob = new Blob([response.data], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || `${reportId}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
