const InvestigationConversation = require('../models/InvestigationConversation');
const InvestigationMessage = require('../models/InvestigationMessage');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const XAIExplanation = require('../models/XAIExplanation');
const FundFlowTrace = require('../models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const ContractAnalysis = require('../models/ContractAnalysis');
const WalletIntelligenceProfile = require('../models/WalletIntelligenceProfile');
const InvestigationCase = require('../models/InvestigationCase');
const InvestigationReport = require('../models/InvestigationReport');
const Report = require('../models/Report');
const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isValidWalletAddress,
  isValidObjectId,
} = require('../utils/validators');
const {
  CASE_ID_REGEX,
  EVM_TX_HASH_REGEX,
  escapeRegex,
  sanitizeText,
} = require('../utils/investigationValidation');
const {
  getLlmProviderStatus,
  generateGroundedCompletion,
  LlmServiceError,
} = require('./llmService');
const {
  retrieveInvestigationEvidence,
  validateAndGroundResponse,
} = require('./aiEvidenceRetrievalService');

const MAX_QUESTION_LENGTH = 2000;
const ALLOWED_SOURCE_MODULES = [
  'ai_assistant',
  'wallet_analysis',
  'transaction_timeline',
  'behavioral_timeline',
  'behavioral_fingerprinting',
  'fund_flow',
  'multi_hop_investigation',
  'investigation_case',
  'suspicious_wallets',
  'smart_contracts',
  'xai',
];

function validateAndNormalizeContext(rawContext = {}) {
  const normalized = {};
  if (!rawContext || typeof rawContext !== 'object') {
    return normalized;
  }

  if (rawContext.walletAddress) {
    const check = isValidWalletAddress(
      String(rawContext.walletAddress).trim(),
      rawContext.blockchain ? String(rawContext.blockchain).trim().toLowerCase() : 'ethereum'
    );
    if (!check.valid) {
      throw new AppError(check.error, 400);
    }
    normalized.walletAddress = check.normalized;
  }

  if (rawContext.blockchain) {
    const chain = String(rawContext.blockchain).trim().toLowerCase();
    if (!SUPPORTED_CHAINS.includes(chain)) {
      throw new AppError(
        `Unsupported blockchain network "${chain}". Supported: ${SUPPORTED_CHAINS.join(', ')}`,
        400
      );
    }
    normalized.blockchain = chain;
  }

  if (rawContext.caseId) {
    const cId = String(rawContext.caseId).trim().toUpperCase();
    if (!CASE_ID_REGEX.test(cId)) {
      throw new AppError('Invalid investigation case ID format (expected e.g. WRA-2026-0001).', 400);
    }
    normalized.caseId = cId;
  }

  if (rawContext.analysisId) {
    const aId = String(rawContext.analysisId).trim();
    if (!isValidObjectId(aId)) {
      throw new AppError('Invalid analysisId format.', 400);
    }
    normalized.analysisId = aId;
  }

  if (rawContext.transactionHash) {
    const tx = String(rawContext.transactionHash).trim().toLowerCase();
    if (!EVM_TX_HASH_REGEX.test(tx)) {
      throw new AppError(
        'Invalid transaction hash format. Expected "0x" followed by 64 hexadecimal characters.',
        400
      );
    }
    normalized.transactionHash = tx;
  }

  if (rawContext.sourceModule) {
    const src = String(rawContext.sourceModule).trim().toLowerCase();
    normalized.sourceModule = ALLOWED_SOURCE_MODULES.includes(src) ? src : 'ai_assistant';
  }

  return normalized;
}

function buildConversationTitle(question, context) {
  const clean = sanitizeText(question || '', 80);
  if (clean.length >= 4) {
    return clean.length > 68 ? `${clean.slice(0, 65)}...` : clean;
  }
  if (context?.caseId) {
    return `Case ${context.caseId} Investigation`;
  }
  if (context?.walletAddress) {
    return `Wallet ${context.walletAddress.slice(0, 6)}...${context.walletAddress.slice(-4)}`;
  }
  return 'New Investigation';
}

async function getOwnedConversation(conversationId, userId) {
  if (!isValidObjectId(conversationId)) {
    throw new AppError('Invalid conversation ID format.', 400);
  }
  const conv = await InvestigationConversation.findById(conversationId);
  if (!conv) {
    throw new AppError('Investigation conversation not found.', 404);
  }
  if (conv.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this conversation.', 403);
  }
  return conv;
}

async function listConversations(userId, { search = '', limit = 50 } = {}) {
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
  const query = { userId };

  const trimmedSearch = typeof search === 'string' ? search.trim().slice(0, 120) : '';
  if (trimmedSearch) {
    const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
    query.$or = [
      { title: regex },
      { selectedWallet: regex },
      { investigationCaseId: regex },
      { lastMessagePreview: regex },
    ];
  }

  const docs = await InvestigationConversation.find(query)
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .limit(safeLimit);

  return docs.map((d) => d.toClientJSON());
}

async function createConversation(userId, payload = {}) {
  const context = validateAndNormalizeContext(payload.context || payload);
  const title = payload.title
    ? sanitizeText(payload.title, 160)
    : buildConversationTitle('', context);

  // Verify ownership if caseId or analysisId explicitly provided
  if (context.caseId) {
    const ownedCase = await InvestigationCase.findOne({
      userId,
      caseId: context.caseId,
      isDeleted: { $ne: true },
    }).select('_id caseId blockchainNetworks wallets');
    if (!ownedCase) {
      throw new AppError(`Investigation case ${context.caseId} not found or inaccessible.`, 404);
    }
    if (!context.walletAddress && Array.isArray(ownedCase.wallets) && ownedCase.wallets.length > 0) {
      const primary =
        ownedCase.wallets.find((w) => w.investigationLabel === 'Primary Wallet') ||
        ownedCase.wallets[0];
      if (primary?.walletAddress) {
        context.walletAddress = primary.walletAddress.toLowerCase();
      }
    }
  }

  if (context.analysisId) {
    const ownedAnalysis = await WalletAnalysis.findOne({
      _id: context.analysisId,
      userId,
    }).select('_id walletAddress blockchain');
    if (!ownedAnalysis) {
      throw new AppError('Referenced wallet analysis not found or inaccessible.', 404);
    }
    if (!context.walletAddress) {
      context.walletAddress = ownedAnalysis.walletAddress;
    }
    if (!context.blockchain) {
      context.blockchain = ownedAnalysis.blockchain;
    }
  }

  const doc = await InvestigationConversation.create({
    userId,
    title: title || 'New Investigation',
    selectedWallet: context.walletAddress || null,
    blockchain: context.blockchain || 'ethereum',
    investigationCaseId: context.caseId || null,
    selectedAnalysisId: context.analysisId || null,
    selectedTransactionHash: context.transactionHash || null,
    sourceModule: context.sourceModule || 'ai_assistant',
    messageCount: 0,
    lastMessageAt: new Date(),
  });

  // Build initial context snapshot from owned records (without calling LLM)
  const preview = await retrieveInvestigationEvidence({
    userId,
    question: '',
    context,
    conversation: doc,
  });

  return {
    conversation: doc.toClientJSON(),
    contextSnapshot: preview.contextSnapshot,
    suggestedFollowUps: preview.suggestedFollowUps,
  };
}

async function getConversationDetail(conversationId, userId) {
  const conv = await getOwnedConversation(conversationId, userId);
  const messages = await InvestigationMessage.find({
    conversationId: conv._id,
    userId,
  })
    .sort({ createdAt: 1 })
    .limit(200);

  const preview = await retrieveInvestigationEvidence({
    userId,
    question: '',
    context: {
      walletAddress: conv.selectedWallet || undefined,
      blockchain: conv.blockchain || 'ethereum',
      caseId: conv.investigationCaseId || undefined,
      analysisId: conv.selectedAnalysisId ? conv.selectedAnalysisId.toString() : undefined,
      transactionHash: conv.selectedTransactionHash || undefined,
    },
    conversation: conv,
  });

  return {
    conversation: conv.toClientJSON(),
    messages: messages.map((m) => m.toClientJSON()),
    contextSnapshot: preview.contextSnapshot,
    suggestedFollowUps:
      messages.length > 0 && messages[messages.length - 1].role === 'assistant'
        ? messages[messages.length - 1].suggestedFollowUps
        : preview.suggestedFollowUps,
  };
}

async function updateConversationContext(conversationId, userId, payload = {}) {
  const conv = await getOwnedConversation(conversationId, userId);
  const context = validateAndNormalizeContext(payload.context || payload);

  if (payload.title !== undefined) {
    const cleanTitle = sanitizeText(payload.title, 160);
    if (cleanTitle) conv.title = cleanTitle;
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'walletAddress') || Object.prototype.hasOwnProperty.call(payload?.context || {}, 'walletAddress')) {
    conv.selectedWallet = context.walletAddress || null;
  }
  if (context.blockchain) {
    conv.blockchain = context.blockchain;
  }
  if (Object.prototype.hasOwnProperty.call(payload, 'caseId') || Object.prototype.hasOwnProperty.call(payload?.context || {}, 'caseId')) {
    if (context.caseId) {
      const exists = await InvestigationCase.exists({
        userId,
        caseId: context.caseId,
        isDeleted: { $ne: true },
      });
      if (!exists) {
        throw new AppError(`Investigation case ${context.caseId} not found or inaccessible.`, 404);
      }
    }
    conv.investigationCaseId = context.caseId || null;
  }
  if (context.analysisId) {
    const exists = await WalletAnalysis.exists({ _id: context.analysisId, userId });
    if (!exists) {
      throw new AppError('Wallet analysis not found or inaccessible.', 404);
    }
    conv.selectedAnalysisId = context.analysisId;
  }

  await conv.save();

  const preview = await retrieveInvestigationEvidence({
    userId,
    question: '',
    context: {
      walletAddress: conv.selectedWallet || undefined,
      blockchain: conv.blockchain || 'ethereum',
      caseId: conv.investigationCaseId || undefined,
      analysisId: conv.selectedAnalysisId ? conv.selectedAnalysisId.toString() : undefined,
    },
    conversation: conv,
  });

  return {
    conversation: conv.toClientJSON(),
    contextSnapshot: preview.contextSnapshot,
  };
}

async function deleteConversation(conversationId, userId) {
  const conv = await getOwnedConversation(conversationId, userId);
  await InvestigationMessage.deleteMany({ conversationId: conv._id, userId });
  await InvestigationConversation.deleteOne({ _id: conv._id, userId });
  return { deleted: true, conversationId: conv._id.toString() };
}

/**
 * Main evidence-grounded chat pipeline:
 * 1. Validate question & context
 * 2. Load or create owned conversation
 * 3. Retrieve controlled, user-scoped evidence from MongoDB & analysis modules
 * 4. Check LLM provider status (never return fake AI responses when unconfigured!)
 * 5. Generate grounded answer via configured LLM provider
 * 6. Run internal evidence validation gate (strip fabricated citations, flag unverified hashes)
 * 7. Persist user + assistant messages and update conversation metadata
 */
async function handleChat({ userId, question, conversationId = null, context = {} }) {
  const rawQuestion = typeof question === 'string' ? question.trim() : '';
  if (!rawQuestion) {
    throw new AppError('Question is required.', 400);
  }
  if (rawQuestion.length > MAX_QUESTION_LENGTH) {
    throw new AppError(`Question cannot exceed ${MAX_QUESTION_LENGTH} characters.`, 400);
  }

  const normalizedContext = validateAndNormalizeContext(context);
  let conv = null;
  let isNewConversation = false;

  if (conversationId) {
    conv = await getOwnedConversation(conversationId, userId);
  } else {
    isNewConversation = true;
    conv = await InvestigationConversation.create({
      userId,
      title: buildConversationTitle(rawQuestion, normalizedContext),
      selectedWallet: normalizedContext.walletAddress || null,
      blockchain: normalizedContext.blockchain || 'ethereum',
      investigationCaseId: normalizedContext.caseId || null,
      selectedAnalysisId: normalizedContext.analysisId || null,
      selectedTransactionHash: normalizedContext.transactionHash || null,
      sourceModule: normalizedContext.sourceModule || 'ai_assistant',
      messageCount: 0,
      lastMessageAt: new Date(),
    });
  }

  // Fetch recent conversation history (user-isolated)
  const historyDocs = await InvestigationMessage.find({
    conversationId: conv._id,
    userId,
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();
  const chronologicalHistory = historyDocs.reverse();
  const previousAssistantMessage =
    [...chronologicalHistory].reverse().find((m) => m.role === 'assistant') || null;

  // Step 1-5: Controlled Evidence Retrieval
  const retrieval = await retrieveInvestigationEvidence({
    userId,
    question: rawQuestion,
    context: normalizedContext,
    conversation: conv,
    previousAssistantMessage,
  });

  // Update conversation's remembered entities if explicitly resolved
  if (retrieval.entities.explicitWalletInQuestion) {
    conv.selectedWallet = retrieval.entities.explicitWalletInQuestion;
  } else if (!conv.selectedWallet && retrieval.entities.primaryWallet) {
    conv.selectedWallet = retrieval.entities.primaryWallet;
  }
  if (retrieval.entities.blockchain) {
    conv.blockchain = retrieval.entities.blockchain;
  }
  if (retrieval.entities.caseId && retrieval.groundingFlags.hasCase) {
    conv.investigationCaseId = retrieval.entities.caseId;
  }
  if (retrieval.contextSnapshot.analysisId && !conv.selectedAnalysisId) {
    conv.selectedAnalysisId = retrieval.contextSnapshot.analysisId;
  }
  if (!isNewConversation && conv.title === 'New Investigation') {
    conv.title = buildConversationTitle(rawQuestion, {
      walletAddress: conv.selectedWallet,
      caseId: conv.investigationCaseId,
    });
  }

  // Persist user message immediately
  const userMessage = await InvestigationMessage.create({
    conversationId: conv._id,
    userId,
    role: 'user',
    content: rawQuestion,
    questionCategory: retrieval.intent,
    status: 'completed',
    isAiGenerated: false,
  });

  // Check LLM provider configuration — NEVER fabricate AI responses when unconfigured!
  const llmStatus = getLlmProviderStatus();
  if (!llmStatus.configured) {
    const setupMessage = [
      'AI Investigation Assistant is not connected to an LLM provider yet.',
      llmStatus.reason ||
        'Configure AI_PROVIDER, AI_API_KEY, and AI_MODEL in your backend .env file to generate evidence-grounded natural language responses.',
      retrieval.hasSubstantiveEvidence
        ? `However, ${retrieval.evidenceReferences.length} verified evidence record(s) were retrieved directly from your workspace and are attached below for inspection.`
        : 'No matching workspace evidence records were found for the current query.',
    ].join('\n\n');

    const assistantMessage = await InvestigationMessage.create({
      conversationId: conv._id,
      userId,
      role: 'assistant',
      content: setupMessage,
      questionCategory: retrieval.intent,
      status: 'provider_unavailable',
      isAiGenerated: false,
      evidenceReferences: retrieval.evidenceReferences,
      transactionCards: retrieval.transactionCards,
      missingDataNotices: retrieval.missingDataNotices,
      suggestedFollowUps: retrieval.suggestedFollowUps,
      discussedIndicators: retrieval.discussedIndicators,
      groundingMetadata: {
        evidenceCount: retrieval.evidenceReferences.length,
        ...retrieval.groundingFlags,
        limitations: retrieval.limitations,
        analysisTimestamp: retrieval.contextSnapshot.latestAnalysisTimestamp,
        providerConfigured: false,
        provider: llmStatus.provider,
        model: llmStatus.model,
      },
      errorCode: 'LLM_NOT_CONFIGURED',
    });

    conv.messageCount = (conv.messageCount || 0) + 2;
    conv.lastMessagePreview = rawQuestion.slice(0, 120);
    conv.lastMessageAt = new Date();
    await conv.save();

    return {
      conversation: conv.toClientJSON(),
      userMessage: userMessage.toClientJSON(),
      assistantMessage: assistantMessage.toClientJSON(),
      contextSnapshot: retrieval.contextSnapshot,
      llmStatus,
    };
  }

  // Generate grounded response via configured LLM provider
  let assistantMessage;
  try {
    const llmResult = await generateGroundedCompletion({
      question: rawQuestion,
      questionCategory: retrieval.intent,
      evidenceContext: retrieval.evidencePayload,
      history: chronologicalHistory.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    });

    // Step 8: Internal Evidence Validation Gate
    const grounded = validateAndGroundResponse({
      llmResult,
      retrieval,
      question: rawQuestion,
    });

    assistantMessage = await InvestigationMessage.create({
      conversationId: conv._id,
      userId,
      role: 'assistant',
      content: grounded.content,
      questionCategory: retrieval.intent,
      status: grounded.insufficientEvidence ? 'insufficient_evidence' : 'completed',
      isAiGenerated: true,
      evidenceReferences: grounded.evidenceReferences,
      transactionCards: grounded.transactionCards,
      observedFacts: grounded.observedFacts,
      interpretations: grounded.interpretations,
      missingDataNotices: grounded.missingDataNotices,
      suggestedFollowUps: grounded.suggestedFollowUps,
      discussedIndicators: retrieval.discussedIndicators,
      groundingMetadata: {
        evidenceCount: grounded.evidenceReferences.length,
        citedCount: grounded.evidenceReferences.filter((r) => r.citedByAssistant).length,
        ...retrieval.groundingFlags,
        limitations: retrieval.limitations,
        strippedUnverifiedRefs: grounded.strippedUnverifiedRefs,
        unverifiedHashesDetected: grounded.unverifiedHashesDetected,
        analysisTimestamp: retrieval.contextSnapshot.latestAnalysisTimestamp,
        providerConfigured: true,
        provider: llmResult.provider,
        model: llmResult.model,
        llmLatencyMs: llmResult.latencyMs,
        contextChars: llmResult.contextChars,
      },
    });
  } catch (err) {
    const safeCode = err instanceof LlmServiceError ? err.code : 'LLM_PROVIDER_ERROR';
    const safeMessage =
      err instanceof LlmServiceError
        ? err.message
        : 'Unable to generate an AI response due to a backend provider error.';

    assistantMessage = await InvestigationMessage.create({
      conversationId: conv._id,
      userId,
      role: 'assistant',
      content: safeMessage,
      questionCategory: retrieval.intent,
      status: 'error',
      isAiGenerated: false,
      evidenceReferences: retrieval.evidenceReferences,
      transactionCards: retrieval.transactionCards,
      missingDataNotices: retrieval.missingDataNotices,
      suggestedFollowUps: retrieval.suggestedFollowUps,
      discussedIndicators: retrieval.discussedIndicators,
      groundingMetadata: {
        evidenceCount: retrieval.evidenceReferences.length,
        ...retrieval.groundingFlags,
        limitations: retrieval.limitations,
        analysisTimestamp: retrieval.contextSnapshot.latestAnalysisTimestamp,
        providerConfigured: true,
        provider: llmStatus.provider,
        model: llmStatus.model,
      },
      errorCode: safeCode,
    });
  }

  conv.messageCount = (conv.messageCount || 0) + 2;
  conv.lastMessagePreview = assistantMessage.content.slice(0, 120);
  conv.lastMessageAt = new Date();
  await conv.save();

  return {
    conversation: conv.toClientJSON(),
    userMessage: userMessage.toClientJSON(),
    assistantMessage: assistantMessage.toClientJSON(),
    contextSnapshot: retrieval.contextSnapshot,
    llmStatus,
  };
}

/**
 * Retrieves a specific verified evidence record strictly owned by the authenticated user.
 * Accepts prefixed IDs (ANALYSIS:<id>, TX:<hash>, XAI:<id>, FLOW:<id>, REL:<id>, CONTRACT:<id>, PROFILE:<id>, CASE:<caseId>, REPORT:<id>)
 * or bare Mongo ObjectId / txHash / caseId.
 */
async function getEvidenceRecordById(rawId, userId) {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  if (!id || id.length > 200) {
    throw new AppError('Invalid evidence ID.', 400);
  }

  let prefix = '';
  let value = id;
  const colonIdx = id.indexOf(':');
  if (colonIdx > 0) {
    prefix = id.slice(0, colonIdx).toUpperCase();
    value = id.slice(colonIdx + 1).trim();
  }

  if (prefix === 'CASE' || CASE_ID_REGEX.test(value)) {
    const doc = await InvestigationCase.findOne({
      userId,
      caseId: value.toUpperCase(),
      isDeleted: { $ne: true },
    }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `CASE:${doc.caseId}`,
      evidenceType: 'investigation_case',
      route: `/investigations/${encodeURIComponent(doc.caseId)}`,
      record: {
        caseId: doc.caseId,
        title: doc.title,
        status: doc.status,
        priority: doc.priority,
        description: doc.description,
        investigationObjective: doc.investigationObjective,
        walletCount: (doc.wallets || []).length,
        transactionCount: (doc.transactions || []).length,
        evidenceCount: (doc.evidence || []).length,
        updatedAt: doc.updatedAt,
      },
    };
  }

  if (prefix === 'TX' || EVM_TX_HASH_REGEX.test(value)) {
    const txHash = value.toLowerCase();
    const userAnalyses = await WalletAnalysis.find({ userId }).select('_id').limit(200).lean();
    const analysisIds = userAnalyses.map((a) => a._id);
    if (analysisIds.length === 0) {
      throw new AppError('Evidence record not found or inaccessible.', 404);
    }
    const tx = await Transaction.findOne({
      analysisId: { $in: analysisIds },
      transactionHash: txHash,
    }).lean();
    if (!tx) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `TX:${tx.transactionHash}`,
      evidenceType: 'transaction',
      route: `/results/${tx.analysisId.toString()}`,
      record: {
        transactionHash: tx.transactionHash,
        fromAddress: tx.fromAddress,
        toAddress: tx.toAddress,
        value: tx.value,
        direction: tx.direction,
        status: tx.status,
        blockNumber: tx.blockNumber,
        timestamp: tx.timestamp,
        flaggedCounterparty: tx.flaggedCounterparty,
        counterpartyLabel: tx.counterpartyLabel || null,
        analysisId: tx.analysisId.toString(),
      },
    };
  }

  if (prefix === 'ANALYSIS') {
    if (!isValidObjectId(value)) throw new AppError('Invalid analysis evidence ID.', 400);
    const doc = await WalletAnalysis.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `ANALYSIS:${doc._id.toString()}`,
      evidenceType: 'wallet_analysis',
      route: `/results/${doc._id.toString()}`,
      record: {
        analysisId: doc._id.toString(),
        walletAddress: doc.walletAddress,
        blockchain: doc.blockchain,
        riskScore: doc.riskScore,
        riskCategory: doc.riskCategory,
        riskLevel: doc.riskLevel,
        modelVersion: doc.modelVersion,
        mlStatus: doc.mlStatus,
        totalTransactions: doc.totalTransactions,
        suspiciousIndicators: doc.suspiciousIndicators || [],
        analyzedAt: doc.createdAt,
        disclaimer: doc.disclaimer,
      },
    };
  }

  if (prefix === 'XAI') {
    if (!isValidObjectId(value)) throw new AppError('Invalid XAI evidence ID.', 400);
    const doc = await XAIExplanation.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `XAI:${doc._id.toString()}`,
      evidenceType: 'xai_explanation',
      route: `/xai/${doc.walletAnalysisId.toString()}`,
      record: {
        explanationId: doc._id.toString(),
        analysisId: doc.walletAnalysisId.toString(),
        walletAddress: doc.walletAddress,
        explanationMethod: doc.explanationMethod,
        explanationStatus: doc.explanationStatus,
        mlModelAvailable: doc.mlModelAvailable,
        isRuleBasedFallback: doc.isRuleBasedFallback,
        topRiskFactors: doc.topRiskFactors || [],
        riskReducingFactors: doc.riskReducingFactors || [],
        limitations: doc.limitations || [],
      },
    };
  }

  if (prefix === 'FLOW') {
    if (!isValidObjectId(value)) throw new AppError('Invalid fund flow evidence ID.', 400);
    const doc = await FundFlowTrace.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    const isMultiHop = doc.mode === 'multi_hop_investigation';
    return {
      refId: `FLOW:${doc._id.toString()}`,
      evidenceType: 'fund_flow_trace',
      route: isMultiHop
        ? `/multi-hop-investigation/${doc._id.toString()}`
        : `/fund-flow/${doc._id.toString()}`,
      record: {
        traceId: doc._id.toString(),
        mode: doc.mode,
        sourceWallet: doc.sourceWallet,
        destinationWallet: doc.destinationWallet,
        blockchain: doc.blockchain,
        pathCount: (doc.paths || []).length,
        sharedIntermediaries: doc.sharedIntermediaries || [],
        generatedAt: doc.generatedAt,
      },
    };
  }

  if (prefix === 'REL') {
    if (!isValidObjectId(value)) throw new AppError('Invalid relationship evidence ID.', 400);
    const doc = await WalletRelationshipAnalysis.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `REL:${doc._id.toString()}`,
      evidenceType: 'relationship_analysis',
      route: `/suspicious-wallets/${doc._id.toString()}`,
      record: {
        analysisId: doc._id.toString(),
        rootWalletAddress: doc.rootWalletAddress,
        blockchain: doc.blockchain,
        analysisDepth: doc.analysisDepth,
        overviewMetrics: doc.overviewMetrics || {},
        sharedCounterparties: (doc.sharedCounterparties || []).slice(0, 10),
        riskIndicators: (doc.riskIndicators || []).slice(0, 10),
      },
    };
  }

  if (prefix === 'CONTRACT') {
    if (!isValidObjectId(value)) throw new AppError('Invalid contract evidence ID.', 400);
    const doc = await ContractAnalysis.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `CONTRACT:${doc._id.toString()}`,
      evidenceType: 'contract_analysis',
      route: `/contracts/${doc._id.toString()}`,
      record: {
        analysisId: doc._id.toString(),
        contractAddress: doc.normalizedAddress,
        riskScore: doc.riskScore,
        riskCategory: doc.riskCategory,
        verificationStatus: doc.verificationStatus,
        majorFactors: doc.majorFactors || [],
        disclaimer: doc.disclaimer,
      },
    };
  }

  if (prefix === 'PROFILE') {
    if (!isValidObjectId(value)) throw new AppError('Invalid profile evidence ID.', 400);
    const doc = await WalletIntelligenceProfile.findOne({ _id: value, userId }).lean();
    if (!doc) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `PROFILE:${doc._id.toString()}`,
      evidenceType: 'intelligence_profile',
      route: `/intelligence-profile/${doc._id.toString()}`,
      record: {
        profileId: doc._id.toString(),
        walletAddress: doc.walletAddress,
        blockchain: doc.blockchain,
        activityClassification: doc.activityClassification || {},
        profileMetrics: doc.profileMetrics || {},
      },
    };
  }

  if (prefix === 'REPORT') {
    const invRep = await InvestigationReport.findOne({ userId, reportId: value }).lean();
    if (invRep) {
      return {
        refId: `REPORT:${invRep.reportId}`,
        evidenceType: 'report',
        route: `/investigations/${encodeURIComponent(invRep.caseId)}?tab=reports`,
        record: {
          reportId: invRep.reportId,
          caseId: invRep.caseId,
          reportVersion: invRep.reportVersion,
          reportStatus: invRep.reportStatus,
          generatedAt: invRep.generatedAt,
        },
      };
    }
    const rep = await Report.findOne({
      userId,
      $or: [{ reportId: value }, ...(isValidObjectId(value) ? [{ _id: value }] : [])],
    }).lean();
    if (!rep) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `REPORT:${rep.reportId || rep._id.toString()}`,
      evidenceType: 'report',
      route: '/report-center',
      record: rep.toClientJSON ? rep.toClientJSON() : rep,
    };
  }

  if (prefix === 'FP') {
    const WalletBehavioralFingerprint = require('../models/WalletBehavioralFingerprint');
    if (!isValidObjectId(value)) throw new AppError('Invalid fingerprint evidence reference.', 400);
    const fp = await WalletBehavioralFingerprint.findOne({ _id: value, userId }).lean();
    if (!fp) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `FP:${fp._id.toString()}`,
      evidenceType: 'behavioral_fingerprint',
      route: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(fp.walletAddress)}&chain=${fp.blockchain}&version=${fp.fingerprintVersion || 1}`,
      record: fp,
    };
  }

  if (prefix === 'DEV') {
    const BehavioralDeviation = require('../models/BehavioralDeviation');
    const dev = await BehavioralDeviation.findOne({
      userId,
      $or: [{ detectionId: value }, ...(isValidObjectId(value) ? [{ _id: value }] : [])],
    }).lean();
    if (!dev) throw new AppError('Evidence record not found or inaccessible.', 404);
    return {
      refId: `DEV:${dev.detectionId || dev._id.toString()}`,
      evidenceType: 'behavioral_deviation',
      route: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(dev.walletAddress)}&chain=${dev.blockchain}&tab=deviations`,
      record: dev,
    };
  }

  // Fallback: look up matching refId inside the user's own stored InvestigationMessages
  const msg = await InvestigationMessage.findOne({
    userId,
    'evidenceReferences.refId': id,
  })
    .select('evidenceReferences')
    .lean();

  if (msg) {
    const found = (msg.evidenceReferences || []).find((r) => r.refId === id);
    if (found) {
      return {
        refId: found.refId,
        evidenceType: found.evidenceType,
        route: found.route,
        record: found,
      };
    }
  }

  throw new AppError('Evidence record not found or inaccessible.', 404);
}

module.exports = {
  MAX_QUESTION_LENGTH,
  listConversations,
  createConversation,
  getConversationDetail,
  updateConversationContext,
  deleteConversation,
  handleChat,
  getEvidenceRecordById,
};
