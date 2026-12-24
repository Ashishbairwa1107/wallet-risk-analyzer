import { apiClient, ApiError, isApiConfigured } from './api';
import {
  AiContextSnapshot,
  AiInvestigationContextInput,
  ChatResponsePayload,
  EvidenceDetailPayload,
  InvestigationConversationItem,
  InvestigationMessageItem,
  LlmProviderStatus,
} from '@/types/aiInvestigation';

function ensureAiApiReady(useDemoMode?: boolean): void {
  if (!isApiConfigured()) {
    throw new ApiError(
      'AI Investigation Assistant requires a live backend API (VITE_API_BASE_URL). Configure your backend server to query real investigation evidence.',
      { isNotConfigured: true }
    );
  }
  if (useDemoMode) {
    throw new ApiError(
      'AI Investigation Assistant never uses fake or demo responses. Disable Demo Mode in Settings to connect to your backend.',
      { isNotConfigured: true }
    );
  }
}

export async function getAiAssistantStatus(
  options: { useDemoMode?: boolean } = {}
): Promise<LlmProviderStatus> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{ success: boolean; llm: LlmProviderStatus }>(
    '/api/ai-investigation/status'
  );
  return data.llm;
}

export async function listAiConversations(
  params: { search?: string; limit?: number } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<InvestigationConversationItem[]> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    conversations: InvestigationConversationItem[];
  }>('/api/ai-investigation/conversations', { params });
  return data.conversations;
}

export async function createAiConversation(
  payload: { title?: string; context?: AiInvestigationContextInput } = {},
  options: { useDemoMode?: boolean } = {}
): Promise<{
  conversation: InvestigationConversationItem;
  contextSnapshot: AiContextSnapshot;
  suggestedFollowUps: string[];
}> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{
    success: boolean;
    conversation: InvestigationConversationItem;
    contextSnapshot: AiContextSnapshot;
    suggestedFollowUps: string[];
  }>('/api/ai-investigation/conversations', payload);
  return {
    conversation: data.conversation,
    contextSnapshot: data.contextSnapshot,
    suggestedFollowUps: data.suggestedFollowUps,
  };
}

export async function getAiConversationById(
  conversationId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<{
  conversation: InvestigationConversationItem;
  messages: InvestigationMessageItem[];
  contextSnapshot: AiContextSnapshot;
  suggestedFollowUps: string[];
}> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    conversation: InvestigationConversationItem;
    messages: InvestigationMessageItem[];
    contextSnapshot: AiContextSnapshot;
    suggestedFollowUps: string[];
  }>(`/api/ai-investigation/conversations/${encodeURIComponent(conversationId)}`);
  return {
    conversation: data.conversation,
    messages: data.messages,
    contextSnapshot: data.contextSnapshot,
    suggestedFollowUps: data.suggestedFollowUps,
  };
}

export async function updateAiConversationContext(
  conversationId: string,
  payload: { title?: string; context?: AiInvestigationContextInput; walletAddress?: string | null; caseId?: string | null },
  options: { useDemoMode?: boolean } = {}
): Promise<{
  conversation: InvestigationConversationItem;
  contextSnapshot: AiContextSnapshot;
}> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.patch<{
    success: boolean;
    conversation: InvestigationConversationItem;
    contextSnapshot: AiContextSnapshot;
  }>(`/api/ai-investigation/conversations/${encodeURIComponent(conversationId)}`, payload);
  return {
    conversation: data.conversation,
    contextSnapshot: data.contextSnapshot,
  };
}

export async function deleteAiConversation(
  conversationId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<void> {
  ensureAiApiReady(options.useDemoMode);
  await apiClient.delete(
    `/api/ai-investigation/conversations/${encodeURIComponent(conversationId)}`
  );
}

export async function sendAiChatMessage(
  payload: {
    question: string;
    conversationId?: string | null;
    context?: AiInvestigationContextInput;
  },
  options: { useDemoMode?: boolean } = {}
): Promise<ChatResponsePayload> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.post<{ success: boolean } & ChatResponsePayload>(
    '/api/ai-investigation/chat',
    payload,
    { timeout: 65000 }
  );
  return {
    conversation: data.conversation,
    userMessage: data.userMessage,
    assistantMessage: data.assistantMessage,
    contextSnapshot: data.contextSnapshot,
    llmStatus: data.llmStatus,
  };
}

export async function getAiEvidenceRecord(
  refId: string,
  options: { useDemoMode?: boolean } = {}
): Promise<EvidenceDetailPayload> {
  ensureAiApiReady(options.useDemoMode);
  const { data } = await apiClient.get<{
    success: boolean;
    evidence: EvidenceDetailPayload;
  }>(`/api/ai-investigation/evidence/${encodeURIComponent(refId)}`);
  return data.evidence;
}
