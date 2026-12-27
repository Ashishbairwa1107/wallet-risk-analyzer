import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Briefcase,
  Database,
  ExternalLink,
  History,
  Info,
  Loader2,
  MessageSquarePlus,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { AssistantMessageCard } from '@/components/aiInvestigation/AssistantMessageCard';
import { ContextPanel } from '@/components/aiInvestigation/ContextPanel';
import { useSettings } from '@/context/SettingsContext';
import {
  createAiConversation,
  deleteAiConversation,
  getAiAssistantStatus,
  getAiConversationById,
  listAiConversations,
  sendAiChatMessage,
  updateAiConversationContext,
} from '@/services/aiInvestigationService';
import { addCaseNote, listInvestigationCases } from '@/services/investigationService';
import {
  AiContextSnapshot,
  AiInvestigationContextInput,
  InvestigationConversationItem,
  InvestigationMessageItem,
  LlmProviderStatus,
  TransactionEvidenceCardItem,
} from '@/types/aiInvestigation';
import { BlockchainNetworkId } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

const EMPTY_CONTEXT_SNAPSHOT: AiContextSnapshot = {
  selectedWallet: null,
  blockchain: 'ethereum',
  riskScore: null,
  riskCategory: null,
  riskLevel: null,
  analysisId: null,
  modelVersion: null,
  investigationCaseId: null,
  investigationCaseTitle: null,
  availableEvidenceCount: 0,
  latestAnalysisTimestamp: null,
};

const EXAMPLE_PROMPTS = [
  {
    category: 'Wallet Risk',
    prompt: 'Why was this wallet classified as high risk?',
  },
  {
    category: 'Transactions',
    prompt: 'Which transactions had unusually large amounts or occurred in a short burst?',
  },
  {
    category: 'Fund Flow',
    prompt: 'Where did the funds move after leaving this wallet?',
  },
  {
    category: 'Relationships',
    prompt: 'Which counterparties appear most frequently and why was the relationship highlighted?',
  },
  {
    category: 'Investigation Case',
    prompt: 'Summarize this investigation case, collected evidence, and unverified findings.',
  },
  {
    category: 'Behavioral Fingerprint',
    prompt: 'Why did this wallet’s behavior change compared to its historical baseline?',
  },
  {
    category: 'Behavioral Deviations',
    prompt: 'Which counterparties are newly active and which transactions explain the frequency change?',
  },
];

export function AIInvestigationAssistantPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { useDemoMode } = useSettings();

  const [llmStatus, setLlmStatus] = useState<LlmProviderStatus | null>(null);
  const [conversations, setConversations] = useState<InvestigationConversationItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeConversation, setActiveConversation] = useState<InvestigationConversationItem | null>(null);
  const [messages, setMessages] = useState<InvestigationMessageItem[]>([]);
  const [contextSnapshot, setContextSnapshot] = useState<AiContextSnapshot>(EMPTY_CONTEXT_SNAPSHOT);
  const [availableCases, setAvailableCases] = useState<Array<{ caseId: string; title: string }>>([]);

  const [questionInput, setQuestionInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const [showMobileHistory, setShowMobileHistory] = useState(false);
  const [showContextPanel, setShowContextPanel] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<InvestigationConversationItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [saveNoteTarget, setSaveNoteTarget] = useState<InvestigationMessageItem | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  const [selectedTxModal, setSelectedTxModal] = useState<TransactionEvidenceCardItem | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const urlContextAppliedRef = useRef(false);

  const urlContext = useMemo<AiInvestigationContextInput>(() => {
    const walletAddress = searchParams.get('wallet')?.trim() || undefined;
    const rawChain = searchParams.get('chain')?.trim().toLowerCase();
    const blockchain: BlockchainNetworkId | undefined =
      rawChain && ['ethereum', 'polygon', 'arbitrum', 'bsc'].includes(rawChain)
        ? (rawChain as BlockchainNetworkId)
        : undefined;
    const caseId = searchParams.get('caseId')?.trim().toUpperCase() || undefined;
    const analysisId = searchParams.get('analysisId')?.trim() || undefined;
    const transactionHash = searchParams.get('tx')?.trim() || undefined;
    const sourceModule = searchParams.get('source')?.trim() || undefined;
    return { walletAddress, blockchain, caseId, analysisId, transactionHash, sourceModule };
  }, [searchParams]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    });
  }, []);

  const loadConversations = useCallback(
    async (search = '') => {
      try {
        const list = await listAiConversations({ search: search.trim() || undefined }, { useDemoMode });
        setConversations(list);
      } catch (err) {
        setPageError(
          err instanceof Error ? err.message : 'Unable to load AI investigation conversations.'
        );
      } finally {
        setLoadingConversations(false);
      }
    },
    [useDemoMode]
  );

  const openConversation = useCallback(
    async (conversationId: string) => {
      setLoadingMessages(true);
      setPageError(null);
      try {
        const detail = await getAiConversationById(conversationId, { useDemoMode });
        setActiveConversation(detail.conversation);
        setMessages(detail.messages);
        setContextSnapshot(detail.contextSnapshot);
        setShowMobileHistory(false);
        scrollToBottom();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load conversation.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [scrollToBottom, useDemoMode]
  );

  // Initial load: LLM status, cases, conversations, and optional URL context seed
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setLoadingConversations(true);
      setPageError(null);
      try {
        const [status, list, casesRes] = await Promise.all([
          getAiAssistantStatus({ useDemoMode }),
          listAiConversations({}, { useDemoMode }),
          listInvestigationCases({ limit: 50 }, { useDemoMode }).catch(() => ({ items: [] })),
        ]);
        if (!active) return;

        setLlmStatus(status);
        setConversations(list);
        setAvailableCases(
          (casesRes.items || []).map((c) => ({ caseId: c.caseId, title: c.title }))
        );

        const hasUrlContext = Boolean(
          urlContext.walletAddress ||
            urlContext.caseId ||
            urlContext.analysisId ||
            urlContext.transactionHash
        );

        if (hasUrlContext && !urlContextAppliedRef.current) {
          urlContextAppliedRef.current = true;
          const created = await createAiConversation(
            {
              title: urlContext.caseId
                ? `Case ${urlContext.caseId} Investigation`
                : urlContext.walletAddress
                  ? `Wallet ${shortenAddress(urlContext.walletAddress, 6, 4)}`
                  : 'New Investigation',
              context: urlContext,
            },
            { useDemoMode }
          );
          if (!active) return;
          setActiveConversation(created.conversation);
          setContextSnapshot(created.contextSnapshot);
          setMessages([]);
          setConversations((prev) => [created.conversation, ...prev]);
          if (searchParams.toString()) {
            setSearchParams({}, { replace: true });
          }
        }
      } catch (err) {
        if (!active) return;
        setPageError(
          err instanceof Error ? err.message : 'AI Investigation Assistant backend unavailable.'
        );
      } finally {
        if (active) setLoadingConversations(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDemoMode]);

  // Debounced conversation search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!pageError) {
        void loadConversations(searchQuery);
      }
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  const handleNewInvestigation = () => {
    setActiveConversation(null);
    setMessages([]);
    setContextSnapshot(EMPTY_CONTEXT_SNAPSHOT);
    setQuestionInput('');
    setShowMobileHistory(false);
  };

  const handleSendQuestion = async (overrideQuestion?: string) => {
    const text = (overrideQuestion ?? questionInput).trim();
    if (!text || sending) return;

    setSending(true);
    setPageError(null);
    if (!overrideQuestion) {
      setQuestionInput('');
    }

    const optimisticUserMsg: InvestigationMessageItem = {
      id: `temp-${Date.now()}`,
      conversationId: activeConversation?.conversationId || 'pending',
      role: 'user',
      content: text,
      questionCategory: 'general',
      status: 'completed',
      isAiGenerated: false,
      evidenceReferences: [],
      transactionCards: [],
      observedFacts: [],
      interpretations: [],
      missingDataNotices: [],
      suggestedFollowUps: [],
      groundingMetadata: {},
      errorCode: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    scrollToBottom();

    try {
      const contextPayload: AiInvestigationContextInput = {
        walletAddress: contextSnapshot.selectedWallet || urlContext.walletAddress || undefined,
        blockchain: contextSnapshot.blockchain || urlContext.blockchain || 'ethereum',
        caseId: contextSnapshot.investigationCaseId || urlContext.caseId || undefined,
        analysisId: contextSnapshot.analysisId || urlContext.analysisId || undefined,
      };

      const res = await sendAiChatMessage(
        {
          question: text,
          conversationId: activeConversation?.conversationId || null,
          context: contextPayload,
        },
        { useDemoMode }
      );

      setActiveConversation(res.conversation);
      setContextSnapshot(res.contextSnapshot);
      setLlmStatus(res.llmStatus);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUserMsg.id),
        res.userMessage,
        res.assistantMessage,
      ]);

      setConversations((prev) => {
        const filtered = prev.filter((c) => c.conversationId !== res.conversation.conversationId);
        return [res.conversation, ...filtered];
      });
      scrollToBottom();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      toast.error(err instanceof Error ? err.message : 'Failed to send question.');
    } finally {
      setSending(false);
    }
  };

  const handleRetryLastUserMessage = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      void handleSendQuestion(lastUser.content);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAiConversation(deleteTarget.conversationId, { useDemoMode });
      setConversations((prev) =>
        prev.filter((c) => c.conversationId !== deleteTarget.conversationId)
      );
      if (activeConversation?.conversationId === deleteTarget.conversationId) {
        handleNewInvestigation();
      }
      toast.success('Conversation deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete conversation.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleUpdateContext = async (payload: {
    walletAddress: string | null;
    blockchain: BlockchainNetworkId;
    caseId: string | null;
  }) => {
    try {
      if (activeConversation) {
        const updated = await updateAiConversationContext(
          activeConversation.conversationId,
          payload,
          { useDemoMode }
        );
        setActiveConversation(updated.conversation);
        setContextSnapshot(updated.contextSnapshot);
        setConversations((prev) =>
          prev.map((c) =>
            c.conversationId === updated.conversation.conversationId ? updated.conversation : c
          )
        );
      } else {
        const created = await createAiConversation(
          {
            context: {
              walletAddress: payload.walletAddress || undefined,
              blockchain: payload.blockchain,
              caseId: payload.caseId || undefined,
              sourceModule: 'ai_assistant',
            },
          },
          { useDemoMode }
        );
        setActiveConversation(created.conversation);
        setContextSnapshot(created.contextSnapshot);
        setConversations((prev) => [created.conversation, ...prev]);
      }
      toast.success('Investigation context updated.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update context.');
    }
  };

  const handleConfirmSaveNote = async () => {
    if (!saveNoteTarget || !contextSnapshot.investigationCaseId) return;
    setSavingNote(true);
    try {
      const refsText =
        saveNoteTarget.evidenceReferences.length > 0
          ? `\n\nEvidence References:\n${saveNoteTarget.evidenceReferences
              .slice(0, 10)
              .map((r) => `- ${r.refId}: ${r.label}`)
              .join('\n')}`
          : '';
      const content = `[AI-Generated Summary — Review Required]\n\n${saveNoteTarget.content}${refsText}`.slice(
        0,
        4950
      );

      await addCaseNote(
        contextSnapshot.investigationCaseId,
        {
          content,
          category: 'General Observation',
          linkedWallets: contextSnapshot.selectedWallet ? [contextSnapshot.selectedWallet] : [],
          linkedTransactions: saveNoteTarget.transactionCards
            .slice(0, 10)
            .map((t) => t.transactionHash),
        },
        { useDemoMode }
      );
      toast.success(
        `AI-generated summary saved to case ${contextSnapshot.investigationCaseId} notes.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save note to case.');
    } finally {
      setSavingNote(false);
      setSaveNoteTarget(null);
    }
  };

  const renderConversationList = () => (
    <div className="flex h-full flex-col rounded-2xl border border-amber-200/80 bg-gradient-to-b from-amber-50/80 via-white to-white p-3 shadow-card dark:border-[#1E2D47] dark:from-[#131E34] dark:via-[#131E34] dark:to-[#0D1526]">
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-amber-300">
          <History className="h-3.5 w-3.5 text-amber-500" />
          Investigations
        </span>
        <button
          type="button"
          onClick={() => setShowMobileHistory(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={handleNewInvestigation}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300 active:scale-[0.99]"
      >
        <MessageSquarePlus className="h-4 w-4" />
        New Investigation
      </button>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search conversations..."
          className="wra-input py-2 pl-8 text-[11px]"
        />
      </div>

      <div className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {loadingConversations ? (
          <div className="flex items-center justify-center py-8 text-xs text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-amber-500" />
            Loading history...
          </div>
        ) : conversations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-amber-300/80 bg-white/70 p-4 text-center text-[11px] text-slate-500 dark:border-[#263654] dark:bg-[#0D1526]/60 dark:text-slate-400">
            No conversations yet. Start asking about a wallet, transaction, or investigation case.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = activeConversation?.conversationId === conv.conversationId;
            return (
              <div
                key={conv.conversationId}
                className={`group relative rounded-xl border p-2.5 transition ${
                  isActive
                    ? 'border-amber-400 bg-amber-100/80 shadow-sm dark:border-amber-500/50 dark:bg-amber-500/15'
                    : 'border-slate-200/80 bg-white/90 hover:border-amber-300 hover:bg-amber-50/50 dark:border-[#1E2D47] dark:bg-[#0D1526]/70 dark:hover:border-amber-500/35'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void openConversation(conv.conversationId)}
                  className="w-full pr-6 text-left"
                >
                  <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    {conv.title}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                    {conv.selectedWallet && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-700 dark:bg-[#1E2D47] dark:text-slate-300">
                        <Wallet className="h-2.5 w-2.5 text-amber-500" />
                        {shortenAddress(conv.selectedWallet, 4, 3)}
                      </span>
                    )}
                    {conv.investigationCaseId && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-pink-500/10 px-1.5 py-0.5 font-mono font-semibold text-pink-700 dark:text-pink-300">
                        <Briefcase className="h-2.5 w-2.5" />
                        {conv.investigationCaseId}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-400">
                    {conv.messageCount} msg{conv.messageCount === 1 ? '' : 's'}
                    {conv.lastMessageAt ? ` · ${formatDateTime(conv.lastMessageAt)}` : ''}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(conv)}
                  title="Delete conversation"
                  className="absolute right-2 top-2 rounded-lg p-1 text-slate-400 opacity-0 transition hover:bg-red-500/10 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <DashboardLayout
      title="AI Investigation Assistant"
      subtitle="Ask. Investigate. Understand the Evidence."
    >
      <div className="space-y-4">
        {/* Top Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-300 px-5 py-3.5 text-slate-950 shadow-sm dark:border-amber-500/40 dark:from-amber-500/25 dark:via-yellow-500/15 dark:to-amber-500/20 dark:text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 text-amber-400 shadow-sm dark:bg-amber-400 dark:text-slate-950">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight sm:text-base">
                AI Investigation Assistant
              </h2>
              <p className="text-xs font-medium opacity-85">
                Ask. Investigate. Understand the Evidence. Grounded strictly in verified project data.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileHistory(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-sm lg:hidden dark:bg-[#0D1526] dark:text-white"
            >
              <History className="h-3.5 w-3.5" />
              History ({conversations.length})
            </button>

            {activeConversation && (
              <button
                type="button"
                onClick={() => setDeleteTarget(activeConversation)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/15 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-red-50 hover:text-red-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowContextPanel((v) => !v)}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-900/15 bg-white/85 px-3 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-white xl:inline-flex dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-100"
            >
              {showContextPanel ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              Context
            </button>
          </div>
        </div>

        {/* Backend / Demo Mode / LLM Unconfigured Notice */}
        {pageError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <p className="font-bold">Unable to connect to AI Investigation backend</p>
              <p className="mt-0.5">{pageError}</p>
            </div>
          </div>
        )}

        {!pageError && llmStatus && !llmStatus.configured && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/25 dark:text-amber-200">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <p className="font-bold">LLM Provider Not Configured (Zero Fake Responses Policy)</p>
              <p className="mt-0.5">
                {llmStatus.reason} You can still test evidence retrieval — matching verified database records will be returned without simulated AI prose.
              </p>
            </div>
          </div>
        )}

        {/* 3-Panel Investigation Workspace */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Panel: Conversation History (Desktop) */}
          <div className="hidden lg:col-span-3 lg:block lg:h-[calc(100vh-230px)] lg:min-h-[540px]">
            {renderConversationList()}
          </div>

          {/* Mobile History Drawer */}
          {showMobileHistory && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <div
                className="fixed inset-0 bg-slate-950/60"
                onClick={() => setShowMobileHistory(false)}
              />
              <div className="relative z-10 h-full w-80 max-w-[88vw] p-3">
                {renderConversationList()}
              </div>
            </div>
          )}

          {/* Main Chat Panel */}
          <section
            className={`flex h-[calc(100vh-230px)] min-h-[540px] flex-col rounded-2xl border border-slate-200/90 bg-white shadow-card dark:border-[#1E2D47] dark:bg-[#131E34] ${
              showContextPanel ? 'lg:col-span-9 xl:col-span-6' : 'lg:col-span-9'
            }`}
          >
            {/* Active Context Pill Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-[11px] dark:border-[#1E2D47]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  Evidence-Grounded Workspace
                </span>
                {contextSnapshot.selectedWallet && (
                  <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                    {shortenAddress(contextSnapshot.selectedWallet, 6, 4)}
                  </span>
                )}
                {contextSnapshot.investigationCaseId && (
                  <span className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 font-mono font-semibold text-pink-800 dark:border-pink-500/35 dark:bg-pink-500/15 dark:text-pink-300">
                    {contextSnapshot.investigationCaseId}
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                <Database className="h-3 w-3 text-amber-500" />
                {contextSnapshot.availableEvidenceCount} evidence record(s)
              </span>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {loadingMessages ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-500" />
                  Loading conversation &amp; re-validating evidence...
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-2 py-6 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950 shadow-md">
                    <Bot className="h-7 w-7" />
                  </div>
                  <h3 className="mt-4 text-base font-extrabold text-slate-900 dark:text-white">
                    Ask About Wallets, Flows &amp; Evidence
                  </h3>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Every answer is synthesized strictly from your stored WalletRisk analyses, transaction timelines, XAI attributions, fund-flow paths, and investigation cases.
                  </p>

                  <div className="mt-5 grid w-full max-w-xl grid-cols-1 gap-2 text-left sm:grid-cols-2">
                    {EXAMPLE_PROMPTS.map((item) => (
                      <button
                        key={item.prompt}
                        type="button"
                        onClick={() => void handleSendQuestion(item.prompt)}
                        className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 transition hover:border-amber-400 hover:bg-amber-50/70 dark:border-[#263654] dark:bg-[#0D1526] dark:hover:border-amber-500/50 dark:hover:bg-amber-500/10"
                      >
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                          {item.category}
                        </p>
                        <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
                          {item.prompt}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg, idx) => (
                    <AssistantMessageCard
                      key={msg.id}
                      message={msg}
                      isLatest={idx === messages.length - 1}
                      canSaveToCase={Boolean(contextSnapshot.investigationCaseId)}
                      onFollowUpClick={(q) => void handleSendQuestion(q)}
                      onRetry={handleRetryLastUserMessage}
                      onSaveSummaryToCase={(m) => setSaveNoteTarget(m)}
                      onInspectTransaction={(tx) => setSelectedTxModal(tx)}
                    />
                  ))}

                  {sending && (
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950">
                        <Bot className="h-4 w-4" />
                      </div>
                      <div className="rounded-2xl rounded-tl-sm border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs font-medium text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 dark:text-amber-400" />
                          Retrieving verified evidence &amp; generating grounded answer...
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Composer */}
            <div className="border-t border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendQuestion();
                }}
                className="flex items-end gap-2"
              >
                <div className="min-w-0 flex-1">
                  <textarea
                    rows={2}
                    maxLength={2000}
                    value={questionInput}
                    onChange={(e) => setQuestionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendQuestion();
                      }
                    }}
                    placeholder="Ask about a wallet risk score, supporting transactions, fund flows, or case WRA-..."
                    className="wra-input resize-none py-2.5 text-xs"
                  />
                  <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-slate-400">
                    <span>Press Enter to send · Shift+Enter for new line</span>
                    <span>{questionInput.length} / 2000</span>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={!questionInput.trim() || sending || Boolean(pageError)}
                  className="mb-5 inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-300 disabled:pointer-events-none disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Ask
                </button>
              </form>
            </div>
          </section>

          {/* Right Context Panel */}
          {showContextPanel && (
            <div className="lg:col-span-12 xl:col-span-3">
              <ContextPanel
                snapshot={contextSnapshot}
                llmStatus={llmStatus}
                availableCases={availableCases}
                onUpdateContext={handleUpdateContext}
              />
            </div>
          )}
        </div>
      </div>

      {/* Delete Conversation Confirmation */}
      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Investigation Conversation?"
        description={`This will permanently remove "${deleteTarget?.title || 'this conversation'}" and all stored messages. Underlying wallet analyses and case evidence will NOT be affected.`}
        confirmLabel={deleting ? 'Deleting...' : 'Delete'}
        variant="danger"
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Save AI Summary to Case Notes Confirmation */}
      <ConfirmationModal
        open={Boolean(saveNoteTarget)}
        title="Save AI-Generated Summary to Case Notes?"
        description={`This will append the assistant's response (explicitly labeled "[AI-Generated Summary — Review Required]") as an investigation note inside case ${contextSnapshot.investigationCaseId || ''}. Existing case evidence will not be modified.`}
        confirmLabel={savingNote ? 'Saving...' : 'Save to Notes'}
        variant="primary"
        onConfirm={() => void handleConfirmSaveNote()}
        onCancel={() => setSaveNoteTarget(null)}
      />

      {/* Transaction Detail Inspection Modal */}
      {selectedTxModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="wra-card w-full max-w-lg p-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-[#1E2D47]">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Transaction Evidence Details
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                  {selectedTxModal.evidenceRefId || selectedTxModal.transactionHash}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTxModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2D47]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="rounded-xl bg-slate-50 p-3 font-mono dark:bg-[#0D1526]">
                <p className="text-[10px] font-bold uppercase text-slate-400">Transaction Hash</p>
                <p className="mt-0.5 break-all text-slate-900 dark:text-slate-100">
                  {selectedTxModal.transactionHash}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0D1526]">
                  <p className="text-[10px] font-bold uppercase text-slate-400">From</p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {selectedTxModal.fromAddress}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-[#0D1526]">
                  <p className="text-[10px] font-bold uppercase text-slate-400">To</p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {selectedTxModal.toAddress}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-[#0D1526]">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Amount</p>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                    {selectedTxModal.value} {selectedTxModal.assetSymbol}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-[#0D1526]">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Direction</p>
                  <p className="mt-0.5 font-bold capitalize text-slate-900 dark:text-white">
                    {selectedTxModal.direction}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-[#0D1526]">
                  <p className="text-[10px] font-bold uppercase text-slate-400">Status</p>
                  <p className="mt-0.5 font-bold capitalize text-slate-900 dark:text-white">
                    {selectedTxModal.status}
                  </p>
                </div>
              </div>
              {selectedTxModal.riskIndicator && (
                <div className="rounded-xl border border-red-200 bg-red-50/70 p-2.5 text-red-800 dark:border-red-500/30 dark:bg-red-950/20 dark:text-red-300">
                  <strong>Risk Indicator:</strong> {selectedTxModal.riskIndicator}
                </div>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Recorded Timestamp:{' '}
                {selectedTxModal.timestamp
                  ? formatDateTime(selectedTxModal.timestamp)
                  : 'Unavailable'}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {selectedTxModal.route && (
                <Link
                  to={selectedTxModal.route}
                  onClick={() => setSelectedTxModal(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                >
                  Open Full Timeline
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedTxModal(null)}
                className="wra-btn-secondary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
