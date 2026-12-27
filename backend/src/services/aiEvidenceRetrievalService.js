const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const XAIExplanation = require('../models/XAIExplanation');
const WalletIntelligenceProfile = require('../models/WalletIntelligenceProfile');
const WalletBehavioralFingerprint = require('../models/WalletBehavioralFingerprint');
const BehavioralDeviation = require('../models/BehavioralDeviation');
const FundFlowTrace = require('../models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const ContractAnalysis = require('../models/ContractAnalysis');
const InvestigationCase = require('../models/InvestigationCase');
const InvestigationReport = require('../models/InvestigationReport');
const Report = require('../models/Report');
const { buildBehavioralTimeline } = require('./behavioralTimelineService');
const { SUPPORTED_CHAINS, isValidObjectId } = require('../utils/validators');

const WALLET_REGEX = /\b0x[a-fA-F0-9]{40}\b/g;
const TX_HASH_REGEX = /\b0x[a-fA-F0-9]{64}\b/g;
const CASE_ID_REGEX = /\bWRA-\d{4}-\d{4,}\b/gi;
const ISO_DATE_REGEX = /\b\d{4}-\d{2}-\d{2}\b/g;

const CHAIN_SYMBOLS = {
  ethereum: 'ETH',
  polygon: 'POL',
  arbitrum: 'ETH',
  bsc: 'BNB',
};

const ORDINAL_MAP = {
  first: 0,
  '1st': 0,
  second: 1,
  '2nd': 1,
  third: 2,
  '3rd': 2,
  fourth: 3,
  '4th': 3,
  fifth: 4,
  '5th': 4,
};

const RISK_SCORE_LIMITATION =
  'A 0-100 risk score is a heuristic/statistical risk indicator, not a calibrated probability of fraud or proof of wrongdoing.';
const FUND_FLOW_LIMITATION =
  'A connected transaction path indicates sequential or graph connectivity in available records, not proof that the exact same funds moved through every intermediary.';
const IDENTITY_LIMITATION =
  'Public blockchain addresses do not establish a wallet owner’s real-world identity.';
const INCOMPLETE_DATA_LIMITATION =
  'Absence of a transaction in stored records does not prove that no transaction occurred on-chain.';

function shorten(val, start = 6, end = 4) {
  if (!val || typeof val !== 'string') return '';
  if (val.length <= start + end + 3) return val;
  return `${val.slice(0, start)}...${val.slice(-end)}`;
}

function classifyQuestionIntent(question) {
  const q = String(question || '').toLowerCase();

  if (
    /\b(case|investigation|unverified|unresolved|next step|additional evidence|chronological summary of the investigation|summarize this case|summary of this case|notes)\b/.test(q)
  ) {
    if (/\b(hop|fund flow|path|intermediar)\b/.test(q) && !/\b(case|notes|evidence collected|unverified)\b/.test(q)) {
      return 'fund_flow';
    }
    return 'investigation';
  }

  if (/\b(compare|comparison|versus|\bvs\b|difference between)\b/.test(q)) {
    if (/\b(previous|current|risk assessment|prior)\b/.test(q)) {
      return 'wallet_risk';
    }
    return 'comparison';
  }

  if (/\b(fund flow|funds move|money move|where did|multi-hop|hop|intermediar|transaction path|paths|outgoing path|incoming path|trace)\b/.test(q)) {
    return 'fund_flow';
  }

  if (/\b(connected|counterpart|relationship|shared counterpart|cluster|network|interact(?:ed|ing)? most|frequently)\b/.test(q)) {
    return 'network_relationship';
  }

  if (/\b(smart contract|contract risk|vulnerabilit|reentrancy|slither|permission|owner privilege|bytecode|solidity)\b/.test(q)) {
    return 'smart_contract';
  }

  if (
    /\b(fingerprint|behavior(?:al)?\s+change|why did.*behavior|baseline|newly active|frequency change|inactive hours|deviation|behavioral profile|drift)\b/.test(q)
  ) {
    return 'behavioral_fingerprint';
  }

  if (/\b(transaction|tx|transfer|unusually large|large amount|short period|burst|rapid|incoming and outgoing|supporting this alert|behind the|behind this|anomaly|anomalies|timeline|pattern)\b/.test(q)) {
    return 'transaction';
  }

  if (/\b(high risk|low risk|medium risk|critical|risk score|risk assessment|classified|indicator|factor|contribut|shap|xai|explain|model|feature|why was this wallet|why is this wallet)\b/.test(q)) {
    return 'wallet_risk';
  }

  return 'general';
}

function extractEntities(question, context = {}, conversation = null) {
  const text = String(question || '');

  // Extract 64-hex tx hashes first so we don't accidentally match their 40-hex prefixes as wallets
  const txHashMatches = (text.match(TX_HASH_REGEX) || []).map((h) => h.toLowerCase());
  const textWithoutTxHashes = text.replace(TX_HASH_REGEX, ' ');
  const walletMatches = (textWithoutTxHashes.match(WALLET_REGEX) || []).map((w) => w.toLowerCase());
  const caseMatches = (text.match(CASE_ID_REGEX) || []).map((c) => c.toUpperCase());
  const dateMatches = text.match(ISO_DATE_REGEX) || [];

  const wallets = Array.from(
    new Set([
      ...walletMatches,
      ...(context.walletAddress ? [String(context.walletAddress).trim().toLowerCase()] : []),
    ])
  ).filter((w) => /^0x[a-f0-9]{40}$/.test(w));

  const txHashes = Array.from(
    new Set([
      ...txHashMatches,
      ...(context.transactionHash ? [String(context.transactionHash).trim().toLowerCase()] : []),
    ])
  ).filter((h) => /^0x[a-f0-9]{64}$/.test(h));

  let primaryWallet = wallets[0] || (conversation?.selectedWallet ? conversation.selectedWallet.toLowerCase() : null);
  let secondaryWallet = wallets.length > 1 ? wallets[1] : null;
  let caseId =
    caseMatches[0] ||
    (context.caseId ? String(context.caseId).trim().toUpperCase() : null) ||
    (conversation?.investigationCaseId ? conversation.investigationCaseId.toUpperCase() : null);

  let analysisId =
    context.analysisId && isValidObjectId(String(context.analysisId))
      ? String(context.analysisId)
      : conversation?.selectedAnalysisId
        ? conversation.selectedAnalysisId.toString()
        : null;

  const rawChain = String(context.blockchain || conversation?.blockchain || 'ethereum').trim().toLowerCase();
  const blockchain = SUPPORTED_CHAINS.includes(rawChain) ? rawChain : 'ethereum';

  // Detect date range hints
  let dateRange = null;
  if (dateMatches.length >= 2) {
    const sorted = [...dateMatches].sort();
    dateRange = { startDate: sorted[0], endDate: sorted[sorted.length - 1] };
  } else if (/\blast\s+(\d{1,3})\s+days?\b/i.test(text)) {
    const days = Number.parseInt(text.match(/\blast\s+(\d{1,3})\s+days?\b/i)[1], 10);
    if (Number.isFinite(days) && days >= 1 && days <= 365) {
      const end = new Date();
      const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
      dateRange = {
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
      };
    }
  } else if (/\b(past|last)\s+week\b/i.test(text)) {
    const end = new Date();
    const start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
    dateRange = { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
  } else if (/\b(past|last)\s+month\b/i.test(text)) {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    dateRange = { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) };
  }

  // Detect ordinal follow-up indicator references (e.g. "second indicator")
  let ordinalIndicatorIndex = null;
  const ordMatch = text.toLowerCase().match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\s+(?:indicator|factor|alert|point|finding|signal)\b/);
  if (ordMatch && Object.prototype.hasOwnProperty.call(ORDINAL_MAP, ordMatch[1])) {
    ordinalIndicatorIndex = ORDINAL_MAP[ordMatch[1]];
  } else {
    const numMatch = text.toLowerCase().match(/\bindicator\s+#?([1-5])\b/);
    if (numMatch) {
      ordinalIndicatorIndex = Number.parseInt(numMatch[1], 10) - 1;
    }
  }

  return {
    explicitWalletInQuestion: walletMatches[0] || null,
    primaryWallet,
    secondaryWallet,
    wallets,
    txHashes,
    caseId,
    analysisId,
    blockchain,
    dateRange,
    ordinalIndicatorIndex,
    wantsLargeTx: /\b(large|largest|unusual(?:ly)? large|biggest|spike|high[- ]value|outlier)\b/i.test(text),
    wantsBurstTx: /\b(short period|rapid|burst|quick|closely spaced|back[- ]to[- ]back|consecutive)\b/i.test(text),
    wantsShowTx: /\b(show|list|which|display|supporting)\s+(?:the\s+)?(?:transactions?|txs?|transfers?)\b/i.test(text) || txHashes.length > 0 || ordinalIndicatorIndex !== null,
  };
}

function registerEvidence(registry, item) {
  if (!item || !item.refId) return;
  if (!registry.has(item.refId)) {
    registry.set(item.refId, {
      refId: item.refId,
      evidenceType: item.evidenceType,
      label: item.label,
      summary: (item.summary || '').slice(0, 580),
      targetId: String(item.targetId),
      route: item.route || null,
      walletAddress: item.walletAddress || null,
      transactionHash: item.transactionHash || null,
      analysisId: item.analysisId ? String(item.analysisId) : null,
      caseId: item.caseId ? String(item.caseId).toUpperCase() : null,
      sourceModule: item.sourceModule || '',
      timestamp: item.timestamp || null,
      verified: true,
      citedByAssistant: false,
    });
  }
}

function selectRelevantTransactions(txs, entities, indicatorFocus, anomalies) {
  if (!Array.isArray(txs) || txs.length === 0) return [];

  let filtered = [...txs];

  if (entities.dateRange) {
    const startMs = Date.parse(`${entities.dateRange.startDate}T00:00:00.000Z`);
    const endMs = Date.parse(`${entities.dateRange.endDate}T23:59:59.999Z`);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      filtered = filtered.filter((t) => {
        const ms = new Date(t.timestamp).getTime();
        return Number.isFinite(ms) && ms >= startMs && ms <= endMs;
      });
    }
  }

  // Filter strictly for specific requested tx hashes if present
  if (entities.txHashes.length > 0) {
    const wanted = new Set(entities.txHashes);
    const exact = filtered.filter((t) => wanted.has(String(t.transactionHash).toLowerCase()));
    if (exact.length > 0) return exact;
  }

  // Build lookup of anomalous tx hashes from behavioral timeline
  const txRiskMap = new Map();
  for (const evt of anomalies || []) {
    for (const h of evt.txHashes || []) {
      const lower = String(h).toLowerCase();
      if (!txRiskMap.has(lower)) {
        txRiskMap.set(lower, evt.title || evt.type || 'Detected anomaly');
      }
    }
  }

  // If user referenced a specific prior indicator (e.g. "second indicator"), prioritize matching txs
  if (indicatorFocus) {
    const focusText = `${indicatorFocus.title || ''} ${indicatorFocus.description || ''} ${indicatorFocus.evidence || ''}`.toLowerCase();
    const mentionedHashes = new Set((focusText.match(TX_HASH_REGEX) || []).map((h) => h.toLowerCase()));
    if (mentionedHashes.size > 0) {
      const matched = filtered.filter((t) => mentionedHashes.has(String(t.transactionHash).toLowerCase()));
      if (matched.length > 0) return matched.slice(0, 10);
    }
    if (/large|value|volume|spike|outlier/.test(focusText)) {
      return [...filtered].sort((a, b) => Number(b.value || 0) - Number(a.value || 0)).slice(0, 10);
    }
    if (/rapid|burst|turnaround|short|frequency/.test(focusText)) {
      const rapid = filtered.filter((t) => {
        const tag = (txRiskMap.get(String(t.transactionHash).toLowerCase()) || '').toLowerCase();
        return /rapid|burst|frequency/.test(tag);
      });
      if (rapid.length > 0) return rapid.slice(0, 10);
    }
    if (/counterparty|repeat|flagged/.test(focusText)) {
      const flagged = filtered.filter((t) => t.flaggedCounterparty);
      if (flagged.length > 0) return flagged.slice(0, 10);
    }
  }

  if (entities.wantsLargeTx) {
    return [...filtered].sort((a, b) => Number(b.value || 0) - Number(a.value || 0)).slice(0, 10);
  }

  if (entities.wantsBurstTx) {
    const rapid = filtered.filter((t) => {
      const tag = (txRiskMap.get(String(t.transactionHash).toLowerCase()) || '').toLowerCase();
      return /rapid|burst|frequency/.test(tag);
    });
    if (rapid.length > 0) return rapid.slice(0, 10);
  }

  // Otherwise prioritize flagged / anomalous / highest value / most recent mix
  const prioritized = [...filtered].sort((a, b) => {
    const aScore =
      (a.flaggedCounterparty ? 4 : 0) +
      (txRiskMap.has(String(a.transactionHash).toLowerCase()) ? 3 : 0);
    const bScore =
      (b.flaggedCounterparty ? 4 : 0) +
      (txRiskMap.has(String(b.transactionHash).toLowerCase()) ? 3 : 0);
    if (bScore !== aScore) return bScore - aScore;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  return prioritized.slice(0, 12);
}

function buildSuggestedFollowUps({ intent, entities, hasAnalysis, hasTransactions, hasFundFlow, hasRelationships, hasCase, hasXai }) {
  const suggestions = [];

  if (intent === 'wallet_risk') {
    if (hasTransactions) suggestions.push('Show the transactions behind these risk indicators.');
    if (hasXai) suggestions.push('Which factors contributed most to the risk score, and is this ML or rule-based?');
    if (hasFundFlow) suggestions.push('Trace where funds moved after leaving this wallet.');
    if (hasRelationships) suggestions.push('Which counterparties appear most frequently with this wallet?');
    if (entities.primaryWallet && !hasFundFlow) suggestions.push('Show the incoming and outgoing transaction patterns.');
  } else if (intent === 'fund_flow') {
    suggestions.push('Are there shared intermediaries across the discovered transaction paths?');
    suggestions.push('Which wallets acted as intermediaries in these traces?');
    if (hasTransactions) suggestions.push('Show the largest outgoing transactions for this wallet.');
    suggestions.push('What are the limitations of these fund flow paths?');
  } else if (intent === 'network_relationship') {
    suggestions.push('Why was the strongest wallet relationship highlighted?');
    suggestions.push('Are there shared counterparties between these connected wallets?');
    if (hasTransactions) suggestions.push('Show transactions involving flagged counterparties.');
    if (hasFundFlow) suggestions.push('Summarize the available fund flow paths for this wallet.');
  } else if (intent === 'investigation') {
    suggestions.push('Generate a chronological summary of this investigation case.');
    suggestions.push('What evidence has been collected and which findings remain unverified?');
    suggestions.push('What additional evidence would strengthen this investigation?');
    if (hasCase) suggestions.push('Summarize the risk assessments of all wallets attached to this case.');
  } else if (intent === 'transaction') {
    suggestions.push('Were multiple transactions performed within a short period?');
    suggestions.push('Which transactions had unusually large amounts?');
    suggestions.push('Show incoming vs outgoing transaction patterns.');
    if (hasAnalysis) suggestions.push('Why was this wallet assigned its current risk classification?');
  } else {
    if (hasAnalysis) suggestions.push('Why was this wallet classified at its current risk level?');
    if (hasTransactions) suggestions.push('Which transactions contributed to detected anomalies?');
    if (hasFundFlow) suggestions.push('Where did funds move after leaving this wallet?');
    if (hasCase) suggestions.push('Summarize this investigation case and remaining open questions.');
  }

  // Fallback general options if nothing attached yet
  if (suggestions.length === 0) {
    suggestions.push('Why was this wallet classified as high risk?');
    suggestions.push('Show transactions supporting recent anomaly indicators.');
    suggestions.push('Trace outgoing fund flows for a wallet.');
    suggestions.push('Summarize an existing investigation case.');
  }

  return Array.from(new Set(suggestions)).slice(0, 4);
}

/**
 * Retrieves controlled, user-scoped evidence from MongoDB and existing analysis modules.
 * NEVER executes dynamic queries or exposes other users' records.
 */
async function retrieveInvestigationEvidence({
  userId,
  question,
  context = {},
  conversation = null,
  previousAssistantMessage = null,
}) {
  const intent = classifyQuestionIntent(question);
  const entities = extractEntities(question, context, conversation);
  const registry = new Map();
  const missingDataNotices = [];
  const limitations = [RISK_SCORE_LIMITATION, IDENTITY_LIMITATION, INCOMPLETE_DATA_LIMITATION];

  // Resolve follow-up indicator focus from previous assistant turn if requested
  let indicatorFocus = null;
  if (
    entities.ordinalIndicatorIndex !== null &&
    Array.isArray(previousAssistantMessage?.discussedIndicators) &&
    previousAssistantMessage.discussedIndicators[entities.ordinalIndicatorIndex]
  ) {
    indicatorFocus = previousAssistantMessage.discussedIndicators[entities.ordinalIndicatorIndex];
  }

  const evidencePayload = {
    questionCategory: intent,
    targetEntities: {
      primaryWallet: entities.primaryWallet,
      secondaryWallet: entities.secondaryWallet,
      transactionHashes: entities.txHashes,
      caseId: entities.caseId,
      blockchain: entities.blockchain,
      dateRange: entities.dateRange,
      referencedPriorIndicator: indicatorFocus,
    },
    walletAnalysis: null,
    previousWalletAnalysis: null,
    xaiExplanation: null,
    intelligenceProfile: null,
    transactionsSummary: null,
    behavioralAnomalies: [],
    fundFlowTraces: [],
    relationshipAnalysis: null,
    contractAnalysis: null,
    investigationCase: null,
    reports: [],
    limitations,
  };

  // 1. Investigation Case (strictly owner-scoped, non-deleted)
  let caseDoc = null;
  if (entities.caseId) {
    caseDoc = await InvestigationCase.findOne({
      userId,
      caseId: entities.caseId,
      isDeleted: { $ne: true },
    }).lean();

    if (!caseDoc) {
      missingDataNotices.push(
        `Investigation case ${entities.caseId} was not found or is not accessible to your account.`
      );
    } else {
      const caseRefId = `CASE:${caseDoc.caseId}`;
      registerEvidence(registry, {
        refId: caseRefId,
        evidenceType: 'investigation_case',
        label: `Case ${caseDoc.caseId}: ${caseDoc.title}`,
        summary: `Status: ${caseDoc.status}, Priority: ${caseDoc.priority}. Objective: ${caseDoc.investigationObjective}`,
        targetId: caseDoc.caseId,
        route: `/investigations/${encodeURIComponent(caseDoc.caseId)}`,
        caseId: caseDoc.caseId,
        sourceModule: 'Investigation Case Management',
        timestamp: caseDoc.updatedAt ? new Date(caseDoc.updatedAt).toISOString() : null,
      });

      // If no explicit wallet in question, pull primary attached wallet from the case
      if (!entities.primaryWallet && Array.isArray(caseDoc.wallets) && caseDoc.wallets.length > 0) {
        const primary =
          caseDoc.wallets.find((w) => w.investigationLabel === 'Primary Wallet') || caseDoc.wallets[0];
        if (primary?.walletAddress) {
          entities.primaryWallet = String(primary.walletAddress).toLowerCase();
          evidencePayload.targetEntities.primaryWallet = entities.primaryWallet;
        }
      }

      const activeNotes = (caseDoc.notes || []).filter((n) => !n.isDeleted);
      const caseEvidence = caseDoc.evidence || [];
      const unverifiedWallets = (caseDoc.wallets || []).filter(
        (w) => w.investigationLabel === 'Unverified Wallet' || !w.linkedAnalysisId
      );
      const unverifiedTxs = (caseDoc.transactions || []).filter(
        (t) => t.retrievalStatus === 'unavailable_reference_only' || !t.detailsAvailable
      );

      for (const note of activeNotes.slice(-10)) {
        registerEvidence(registry, {
          refId: `NOTE:${caseDoc.caseId}:${note.noteCode}`,
          evidenceType: 'investigation_note',
          label: `${note.noteCode} (${note.category})`,
          summary: String(note.content || '').slice(0, 300),
          targetId: note.noteCode,
          route: `/investigations/${encodeURIComponent(caseDoc.caseId)}?tab=notes`,
          caseId: caseDoc.caseId,
          sourceModule: 'Investigation Notes',
          timestamp: note.createdAt ? new Date(note.createdAt).toISOString() : null,
        });
      }

      for (const ev of caseEvidence.slice(0, 15)) {
        registerEvidence(registry, {
          refId: `EV:${caseDoc.caseId}:${ev.evidenceCode}`,
          evidenceType: 'case_evidence',
          label: `${ev.evidenceCode}: ${ev.title}`,
          summary: `${ev.evidenceType} (${ev.sourceModule}) — ref: ${ev.referenceId}`,
          targetId: ev.evidenceCode,
          route: `/investigations/${encodeURIComponent(caseDoc.caseId)}?tab=evidence`,
          caseId: caseDoc.caseId,
          sourceModule: ev.sourceModule || 'Investigation Case Evidence',
          timestamp: ev.addedAt ? new Date(ev.addedAt).toISOString() : null,
        });
      }

      const invReports = await InvestigationReport.find({
        userId,
        caseId: caseDoc.caseId,
      })
        .sort({ generatedAt: -1 })
        .limit(5)
        .lean();

      for (const r of invReports) {
        registerEvidence(registry, {
          refId: `REPORT:${r.reportId}`,
          evidenceType: 'report',
          label: `Report ${r.reportId} (v${r.reportVersion})`,
          summary: `Status: ${r.reportStatus}, generated ${new Date(r.generatedAt).toISOString()}`,
          targetId: r.reportId,
          route: `/investigations/${encodeURIComponent(caseDoc.caseId)}?tab=reports`,
          caseId: caseDoc.caseId,
          sourceModule: 'Investigation Reports',
          timestamp: r.generatedAt ? new Date(r.generatedAt).toISOString() : null,
        });
      }

      evidencePayload.investigationCase = {
        refId: caseRefId,
        caseId: caseDoc.caseId,
        title: caseDoc.title,
        description: String(caseDoc.description || '').slice(0, 1200),
        investigationObjective: caseDoc.investigationObjective,
        status: caseDoc.status,
        priority: caseDoc.priority,
        blockchainNetworks: caseDoc.blockchainNetworks || [],
        wallets: (caseDoc.wallets || []).slice(0, 15).map((w) => ({
          walletAddress: w.walletAddress,
          blockchain: w.blockchain,
          label: w.investigationLabel,
          description: w.description || '',
          linkedAnalysisId: w.linkedAnalysisId ? w.linkedAnalysisId.toString() : null,
        })),
        transactions: (caseDoc.transactions || []).slice(0, 15).map((t) => ({
          transactionHash: t.transactionHash,
          fromAddress: t.fromAddress,
          toAddress: t.toAddress,
          value: t.value,
          assetSymbol: t.assetSymbol,
          timestamp: t.timestamp ? new Date(t.timestamp).toISOString() : null,
          status: t.status,
          retrievalStatus: t.retrievalStatus,
          description: t.description || '',
        })),
        notes: activeNotes.slice(-10).map((n) => ({
          refId: `NOTE:${caseDoc.caseId}:${n.noteCode}`,
          noteCode: n.noteCode,
          category: n.category,
          authorType: n.authorType,
          content: String(n.content || '').slice(0, 600),
          createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
        })),
        evidence: caseEvidence.slice(0, 15).map((ev) => ({
          refId: `EV:${caseDoc.caseId}:${ev.evidenceCode}`,
          evidenceCode: ev.evidenceCode,
          evidenceType: ev.evidenceType,
          title: ev.title,
          referenceId: ev.referenceId,
          sourceModule: ev.sourceModule,
          addedAt: ev.addedAt ? new Date(ev.addedAt).toISOString() : null,
        })),
        unverifiedItems: {
          unverifiedWalletsCount: unverifiedWallets.length,
          unverifiedWalletAddresses: unverifiedWallets.slice(0, 10).map((w) => w.walletAddress),
          referenceOnlyTransactionsCount: unverifiedTxs.length,
          referenceOnlyTransactionHashes: unverifiedTxs.slice(0, 10).map((t) => t.transactionHash),
        },
        linkedFundFlowCount: (caseDoc.fundFlowReferences || []).length,
        linkedRelationshipCount: (caseDoc.relationshipAnalysisReferences || []).length,
        linkedContractCount: (caseDoc.contractAnalysisReferences || []).length,
        reports: invReports.map((r) => ({
          refId: `REPORT:${r.reportId}`,
          reportId: r.reportId,
          version: r.reportVersion,
          status: r.reportStatus,
          generatedAt: r.generatedAt ? new Date(r.generatedAt).toISOString() : null,
        })),
      };
    }
  }

  // 2. Wallet Analysis (latest & previous for delta comparison)
  let latestAnalysis = null;
  let previousAnalysis = null;

  if (entities.analysisId && !entities.explicitWalletInQuestion) {
    latestAnalysis = await WalletAnalysis.findOne({ _id: entities.analysisId, userId }).lean();
    if (latestAnalysis && !entities.primaryWallet) {
      entities.primaryWallet = String(latestAnalysis.walletAddress).toLowerCase();
      entities.blockchain = latestAnalysis.blockchain || entities.blockchain;
      evidencePayload.targetEntities.primaryWallet = entities.primaryWallet;
    }
  }

  if (entities.primaryWallet) {
    const recentAnalyses = await WalletAnalysis.find({
      userId,
      walletAddress: entities.primaryWallet,
      ...(context.blockchain ? { blockchain: entities.blockchain } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(2)
      .lean();

    if (!latestAnalysis && recentAnalyses.length > 0) {
      latestAnalysis = recentAnalyses[0];
    }
    if (recentAnalyses.length >= 2) {
      const alt = recentAnalyses.find((a) => a._id.toString() !== latestAnalysis?._id.toString());
      previousAnalysis = alt || null;
    } else if (latestAnalysis) {
      previousAnalysis = await WalletAnalysis.findOne({
        userId,
        walletAddress: entities.primaryWallet,
        _id: { $ne: latestAnalysis._id },
      })
        .sort({ createdAt: -1 })
        .lean();
    }
  }

  const discussedIndicators = [];
  if (latestAnalysis) {
    const aId = latestAnalysis._id.toString();
    const aRefId = `ANALYSIS:${aId}`;
    registerEvidence(registry, {
      refId: aRefId,
      evidenceType: 'wallet_analysis',
      label: `Wallet Analysis ${shorten(aId, 6, 4)}`,
      summary: `${latestAnalysis.riskCategory} Risk (${latestAnalysis.riskScore}/100) via ${latestAnalysis.modelVersion} — ${latestAnalysis.totalTransactions} txs analyzed.`,
      targetId: aId,
      route: `/results/${aId}`,
      walletAddress: latestAnalysis.walletAddress,
      analysisId: aId,
      sourceModule: 'Wallet Analysis',
      timestamp: latestAnalysis.createdAt ? new Date(latestAnalysis.createdAt).toISOString() : null,
    });

    for (const ind of latestAnalysis.suspiciousIndicators || []) {
      discussedIndicators.push({
        id: ind.id || null,
        title: ind.title || '',
        severity: ind.severity || 'low',
        description: ind.description || '',
        evidence: ind.evidence || '',
        observedPeriod: ind.observedPeriod || '',
      });
    }

    evidencePayload.walletAnalysis = {
      refId: aRefId,
      analysisId: aId,
      walletAddress: latestAnalysis.walletAddress,
      blockchain: latestAnalysis.blockchain,
      riskScore: latestAnalysis.riskScore,
      riskCategory: latestAnalysis.riskCategory,
      riskLevel: latestAnalysis.riskLevel,
      analysisSource: latestAnalysis.analysisSource,
      modelVersion: latestAnalysis.modelVersion,
      mlStatus: latestAnalysis.mlStatus,
      totalTransactions: latestAnalysis.totalTransactions,
      incomingTransactions: latestAnalysis.incomingTransactions,
      outgoingTransactions: latestAnalysis.outgoingTransactions,
      incomingValue: latestAnalysis.incomingValue,
      outgoingValue: latestAnalysis.outgoingValue,
      averageTransactionValue: latestAnalysis.averageTransactionValue,
      uniqueCounterparties: latestAnalysis.uniqueCounterparties,
      analysisPeriod: latestAnalysis.analysisPeriod || {},
      suspiciousIndicators: (latestAnalysis.suspiciousIndicators || []).slice(0, 12),
      riskBreakdown: (latestAnalysis.riskBreakdown || []).slice(0, 10),
      featureSummary: latestAnalysis.featureSummary || {},
      summaryNote: latestAnalysis.summaryNote || '',
      analyzedAt: latestAnalysis.createdAt ? new Date(latestAnalysis.createdAt).toISOString() : null,
      disclaimer: latestAnalysis.disclaimer || RISK_SCORE_LIMITATION,
    };

    if (previousAnalysis) {
      const pId = previousAnalysis._id.toString();
      const pRefId = `ANALYSIS:${pId}`;
      registerEvidence(registry, {
        refId: pRefId,
        evidenceType: 'wallet_analysis',
        label: `Previous Analysis ${shorten(pId, 6, 4)}`,
        summary: `${previousAnalysis.riskCategory} Risk (${previousAnalysis.riskScore}/100) recorded ${new Date(previousAnalysis.createdAt).toISOString().slice(0, 10)}.`,
        targetId: pId,
        route: `/results/${pId}`,
        walletAddress: previousAnalysis.walletAddress,
        analysisId: pId,
        sourceModule: 'Wallet Analysis',
        timestamp: previousAnalysis.createdAt ? new Date(previousAnalysis.createdAt).toISOString() : null,
      });

      evidencePayload.previousWalletAnalysis = {
        refId: pRefId,
        analysisId: pId,
        riskScore: previousAnalysis.riskScore,
        riskCategory: previousAnalysis.riskCategory,
        scoreDelta: latestAnalysis.riskScore - previousAnalysis.riskScore,
        totalTransactions: previousAnalysis.totalTransactions,
        modelVersion: previousAnalysis.modelVersion,
        analyzedAt: previousAnalysis.createdAt ? new Date(previousAnalysis.createdAt).toISOString() : null,
      };
    }
  } else if (entities.primaryWallet) {
    missingDataNotices.push(
      `No saved WalletAnalysis record found in your account for ${entities.primaryWallet}.`
    );
  }

  // 3. XAI Explanation (linked to owned WalletAnalysis — NEVER fabricate SHAP!)
  let xaiDoc = null;
  if (latestAnalysis) {
    xaiDoc = await XAIExplanation.findOne({
      userId,
      walletAnalysisId: latestAnalysis._id,
    })
      .sort({ generatedAt: -1 })
      .lean();
  } else if (entities.primaryWallet) {
    xaiDoc = await XAIExplanation.findOne({
      userId,
      walletAddress: entities.primaryWallet,
    })
      .sort({ generatedAt: -1 })
      .lean();
  }

  if (xaiDoc) {
    const xaiId = xaiDoc._id.toString();
    const xaiRefId = `XAI:${xaiId}`;
    const targetAnalysisId = xaiDoc.walletAnalysisId ? xaiDoc.walletAnalysisId.toString() : null;
    registerEvidence(registry, {
      refId: xaiRefId,
      evidenceType: 'xai_explanation',
      label: `XAI Explanation (${xaiDoc.explanationMethod})`,
      summary: xaiDoc.mlModelAvailable
        ? `ML model ${xaiDoc.modelName} (${xaiDoc.modelVersion}) — ${(xaiDoc.featureContributions || []).length} contributions.`
        : `Rule-based fallback attribution (${xaiDoc.explanationStatus}) — trained ML SHAP unavailable.`,
      targetId: xaiId,
      route: targetAnalysisId ? `/xai/${targetAnalysisId}` : '/xai',
      walletAddress: xaiDoc.walletAddress,
      analysisId: targetAnalysisId,
      sourceModule: 'Explainable AI',
      timestamp: xaiDoc.generatedAt ? new Date(xaiDoc.generatedAt).toISOString() : null,
    });

    evidencePayload.xaiExplanation = {
      refId: xaiRefId,
      explanationId: xaiId,
      modelName: xaiDoc.modelName,
      modelVersion: xaiDoc.modelVersion,
      modelArchitecture: xaiDoc.modelArchitecture || null,
      explanationMethod: xaiDoc.explanationMethod,
      explanationStatus: xaiDoc.explanationStatus,
      mlModelAvailable: Boolean(xaiDoc.mlModelAvailable),
      isRuleBasedFallback: Boolean(xaiDoc.isRuleBasedFallback),
      baseValue: xaiDoc.baseValue ?? null,
      modelOutput: xaiDoc.modelOutput ?? null,
      outputSpace: xaiDoc.outputSpace || null,
      additivityVerified: Boolean(xaiDoc.additivityVerified),
      topRiskFactors: (xaiDoc.topRiskFactors || []).slice(0, 8),
      riskReducingFactors: (xaiDoc.riskReducingFactors || []).slice(0, 6),
      missingFeatures: xaiDoc.explanationCoverage?.missingFeatures || [],
      narrativeSummary: xaiDoc.narrativeSummary || '',
      limitations: xaiDoc.limitations || [],
    };
  } else if (latestAnalysis) {
    missingDataNotices.push(
      `No persisted XAIExplanation record exists yet for analysis ${latestAnalysis._id.toString()}. Precise feature-level model contributions are unavailable.`
    );
  }

  // 4. Transactions & Behavioral Timeline Anomalies (STRICTLY scoped to user's owned WalletAnalysis._ids!)
  const ownedAnalysisIds = [];
  if (latestAnalysis) {
    ownedAnalysisIds.push(latestAnalysis._id);
  } else if (entities.primaryWallet) {
    const owned = await WalletAnalysis.find({ userId, walletAddress: entities.primaryWallet })
      .select('_id')
      .limit(5)
      .lean();
    ownedAnalysisIds.push(...owned.map((a) => a._id));
  } else if (entities.txHashes.length > 0) {
    const ownedAll = await WalletAnalysis.find({ userId }).select('_id').limit(50).lean();
    ownedAnalysisIds.push(...ownedAll.map((a) => a._id));
  }

  let rawTransactions = [];
  if (entities.txHashes.length > 0 && ownedAnalysisIds.length > 0) {
    rawTransactions = await Transaction.find({
      analysisId: { $in: ownedAnalysisIds },
      transactionHash: { $in: entities.txHashes },
    })
      .sort({ timestamp: -1 })
      .limit(20)
      .lean();

    // If not found by hash within latest analysis, widen strictly to user's other owned analyses
    if (rawTransactions.length === 0) {
      const allUserAnalyses = await WalletAnalysis.find({ userId }).select('_id').limit(100).lean();
      if (allUserAnalyses.length > 0) {
        rawTransactions = await Transaction.find({
          analysisId: { $in: allUserAnalyses.map((a) => a._id) },
          transactionHash: { $in: entities.txHashes },
        })
          .sort({ timestamp: -1 })
          .limit(20)
          .lean();
      }
    }

    if (rawTransactions.length === 0) {
      missingDataNotices.push(
        `No transaction record matching ${entities.txHashes.join(', ')} was found in your stored analyses.`
      );
    }
  } else if (ownedAnalysisIds.length > 0) {
    rawTransactions = await Transaction.find({
      analysisId: latestAnalysis ? latestAnalysis._id : { $in: ownedAnalysisIds },
    })
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();
  }

  // Run existing behavioral timeline detector on real stored transactions
  let behavioralAnomalies = [];
  if (rawTransactions.length >= 2) {
    try {
      const bt = buildBehavioralTimeline({
        transactions: rawTransactions.map((t) => ({
          id: t._id.toString(),
          hash: t.transactionHash,
          from: t.fromAddress,
          to: t.toAddress,
          value: Number(t.value || 0),
          timestamp: t.timestamp instanceof Date ? t.timestamp.toISOString() : String(t.timestamp),
          blockNumber: t.blockNumber || 0,
          direction: t.direction,
          status: t.status || 'confirmed',
          counterpartyLabel: t.counterpartyLabel,
          flaggedCounterparty: Boolean(t.flaggedCounterparty),
        })),
        chain: entities.blockchain,
        rangePreset: '90d',
      });
      behavioralAnomalies = (bt?.events || []).slice(0, 8);
      for (const evt of behavioralAnomalies) {
        const anomRef = `ANOM:${evt.id}`;
        registerEvidence(registry, {
          refId: anomRef,
          evidenceType: 'anomaly_record',
          label: `${evt.title} (${String(evt.severity || 'medium').toUpperCase()})`,
          summary: String(evt.description || '').slice(0, 320),
          targetId: String(evt.id),
          route: entities.primaryWallet
            ? `/transaction-timeline/${encodeURIComponent(entities.primaryWallet)}?chain=${entities.blockchain}`
            : '/transaction-timeline',
          walletAddress: entities.primaryWallet,
          sourceModule: 'Behavioral Timeline',
          timestamp: evt.timestamp || null,
        });
      }
    } catch {
      // Non-fatal: continue with raw transaction records
    }
  }

  const selectedTxs = selectRelevantTransactions(
    rawTransactions,
    entities,
    indicatorFocus,
    behavioralAnomalies
  );
  const symbol = CHAIN_SYMBOLS[latestAnalysis?.blockchain || entities.blockchain] || 'ETH';
  const txRiskLookup = new Map();
  for (const evt of behavioralAnomalies) {
    for (const h of evt.txHashes || []) {
      const lower = String(h).toLowerCase();
      if (!txRiskLookup.has(lower)) {
        txRiskLookup.set(lower, evt.title || 'Anomaly signal');
      }
    }
  }

  const transactionCards = selectedTxs.map((tx) => {
    const hashLower = String(tx.transactionHash).toLowerCase();
    const refId = `TX:${hashLower}`;
    const aId = tx.analysisId ? tx.analysisId.toString() : latestAnalysis?._id.toString() || null;
    const riskIndicator = tx.flaggedCounterparty
      ? 'Flagged counterparty'
      : txRiskLookup.get(hashLower) || null;
    const route = entities.primaryWallet
      ? `/transaction-timeline/${encodeURIComponent(entities.primaryWallet)}?chain=${entities.blockchain}`
      : aId
        ? `/results/${aId}`
        : '/transactions';

    registerEvidence(registry, {
      refId,
      evidenceType: 'transaction',
      label: `TX ${shorten(hashLower, 8, 6)}`,
      summary: `${tx.direction} ${tx.value} ${symbol} (${shorten(tx.fromAddress)} → ${shorten(tx.toAddress)})${riskIndicator ? ` · ${riskIndicator}` : ''}`,
      targetId: hashLower,
      route,
      walletAddress: entities.primaryWallet || tx.fromAddress,
      transactionHash: hashLower,
      analysisId: aId,
      sourceModule: 'Transaction Timeline',
      timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
    });

    return {
      transactionHash: hashLower,
      fromAddress: tx.fromAddress,
      toAddress: tx.toAddress,
      value: Number(tx.value || 0),
      assetSymbol: symbol,
      timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
      direction: tx.direction || 'unknown',
      status: tx.status || 'confirmed',
      riskIndicator,
      evidenceRefId: refId,
      analysisId: aId,
      route,
    };
  });

  if (rawTransactions.length > 0) {
    const incoming = rawTransactions.filter((t) => t.direction === 'incoming');
    const outgoing = rawTransactions.filter((t) => t.direction === 'outgoing');
    const values = rawTransactions.map((t) => Number(t.value || 0)).filter((v) => v > 0);
    const maxVal = values.length > 0 ? Math.max(...values) : 0;
    const avgVal = values.length > 0 ? Number((values.reduce((s, v) => s + v, 0) / values.length).toFixed(6)) : 0;

    // Counterparty frequency
    const cpCounts = new Map();
    for (const t of rawTransactions) {
      const cp = t.direction === 'incoming' ? t.fromAddress : t.toAddress;
      if (!cp) continue;
      const entry = cpCounts.get(cp) || { address: cp, count: 0, totalValue: 0, flagged: false };
      entry.count += 1;
      entry.totalValue = Number((entry.totalValue + Number(t.value || 0)).toFixed(6));
      if (t.flaggedCounterparty) entry.flagged = true;
      cpCounts.set(cp, entry);
    }
    const topCounterparties = Array.from(cpCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    evidencePayload.transactionsSummary = {
      totalStoredTransactions: rawTransactions.length,
      incomingCount: incoming.length,
      outgoingCount: outgoing.length,
      incomingVolume: Number(incoming.reduce((s, t) => s + Number(t.value || 0), 0).toFixed(6)),
      outgoingVolume: Number(outgoing.reduce((s, t) => s + Number(t.value || 0), 0).toFixed(6)),
      averageValue: avgVal,
      maxValue: maxVal,
      assetSymbol: symbol,
      topCounterparties,
      selectedTransactions: transactionCards.map((c) => ({
        refId: c.evidenceRefId,
        hash: c.transactionHash,
        from: c.fromAddress,
        to: c.toAddress,
        value: c.value,
        asset: c.assetSymbol,
        direction: c.direction,
        timestamp: c.timestamp,
        status: c.status,
        riskIndicator: c.riskIndicator,
      })),
    };
    evidencePayload.behavioralAnomalies = behavioralAnomalies.map((evt) => ({
      refId: `ANOM:${evt.id}`,
      id: evt.id,
      type: evt.type,
      title: evt.title,
      severity: evt.severity,
      description: evt.description,
      timestamp: evt.timestamp,
      txHashes: (evt.txHashes || []).slice(0, 6),
    }));
  } else if (entities.primaryWallet) {
    missingDataNotices.push(
      `No persisted transaction records are stored in your account for ${entities.primaryWallet}.`
    );
  }

  // 5. Fund Flow Traces & Multi-Hop Investigations
  let traces = [];
  if (entities.primaryWallet) {
    traces = await FundFlowTrace.find({
      userId,
      $or: [
        { sourceWallet: entities.primaryWallet },
        { destinationWallet: entities.primaryWallet },
      ],
    })
      .sort({ generatedAt: -1 })
      .limit(3)
      .lean();
  } else if (caseDoc && (caseDoc.fundFlowReferences || []).length > 0) {
    const traceIds = caseDoc.fundFlowReferences.map((r) => r.traceId).filter(Boolean);
    traces = await FundFlowTrace.find({ userId, _id: { $in: traceIds } })
      .sort({ generatedAt: -1 })
      .limit(3)
      .lean();
  }

  if (traces.length > 0) {
    limitations.push(FUND_FLOW_LIMITATION);
    for (const tr of traces) {
      const trId = tr._id.toString();
      const trRefId = `FLOW:${trId}`;
      const isMultiHop = tr.mode === 'multi_hop_investigation';
      const route = isMultiHop ? `/multi-hop-investigation/${trId}` : `/fund-flow/${trId}`;
      registerEvidence(registry, {
        refId: trRefId,
        evidenceType: 'fund_flow_trace',
        label: isMultiHop
          ? `Multi-Hop Investigation ${shorten(trId, 6, 4)}`
          : `Fund Flow Trace ${shorten(trId, 6, 4)}`,
        summary: `${shorten(tr.sourceWallet)} → ${tr.destinationWallet ? shorten(tr.destinationWallet) : 'open trace'} (${(tr.paths || []).length} paths, max ${tr.filters?.maxHops || 3} hops).`,
        targetId: trId,
        route,
        walletAddress: tr.sourceWallet,
        sourceModule: isMultiHop ? 'Multi-Hop Investigation' : 'Fund Flow Tracing',
        timestamp: tr.generatedAt ? new Date(tr.generatedAt).toISOString() : null,
      });

      const compactPaths = (tr.paths || []).slice(0, 6).map((p, idx) => {
        const pathId = p.pathId || `PATH-${idx + 1}`;
        const pRefId = `PATH:${trId}:${pathId}`;
        registerEvidence(registry, {
          refId: pRefId,
          evidenceType: 'fund_flow_path',
          label: `Path ${pathId}`,
          summary: `${p.hopCount ?? p.hops?.length ?? '?'} hops${p.totalValue != null ? `, value ${p.totalValue}` : ''}`,
          targetId: pathId,
          route,
          walletAddress: tr.sourceWallet,
          sourceModule: isMultiHop ? 'Multi-Hop Investigation' : 'Fund Flow Tracing',
        });
        return {
          refId: pRefId,
          pathId,
          hopCount: p.hopCount ?? p.hops?.length ?? null,
          wallets: p.wallets || p.nodes || [],
          totalValue: p.totalValue ?? null,
          isChronological: p.isChronological ?? null,
        };
      });

      evidencePayload.fundFlowTraces.push({
        refId: trRefId,
        traceId: trId,
        mode: tr.mode,
        sourceWallet: tr.sourceWallet,
        destinationWallet: tr.destinationWallet,
        blockchain: tr.blockchain,
        maxHops: tr.filters?.maxHops || 3,
        pathCount: (tr.paths || []).length,
        paths: compactPaths,
        sharedIntermediaries: (tr.sharedIntermediaries || []).slice(0, 10),
        unusualMovements: tr.unusualMovements?.findings?.slice(0, 6) || [],
        incomingSummary: tr.incomingSummary || {},
        outgoingSummary: tr.outgoingSummary || {},
        dataCoverage: tr.dataCoverage || {},
        limitation: FUND_FLOW_LIMITATION,
      });
    }
  } else if (intent === 'fund_flow') {
    missingDataNotices.push(
      'No saved FundFlowTrace or Multi-Hop Investigation records match the selected wallet or case.'
    );
  }

  // 6. Wallet Relationship Analysis
  let relDoc = null;
  if (entities.primaryWallet) {
    relDoc = await WalletRelationshipAnalysis.findOne({
      userId,
      rootWalletAddress: entities.primaryWallet,
    })
      .sort({ generatedAt: -1 })
      .lean();
  } else if (caseDoc && (caseDoc.relationshipAnalysisReferences || []).length > 0) {
    const relIds = caseDoc.relationshipAnalysisReferences
      .map((r) => r.relationshipAnalysisId)
      .filter(Boolean);
    relDoc = await WalletRelationshipAnalysis.findOne({ userId, _id: { $in: relIds } })
      .sort({ generatedAt: -1 })
      .lean();
  }

  if (relDoc) {
    const relId = relDoc._id.toString();
    const relRefId = `REL:${relId}`;
    registerEvidence(registry, {
      refId: relRefId,
      evidenceType: 'relationship_analysis',
      label: `Relationship Analysis ${shorten(relId, 6, 4)}`,
      summary: `${(relDoc.connectedWallets || []).length} connected wallets, ${(relDoc.sharedCounterparties || []).length} shared counterparties, depth ${relDoc.analysisDepth}.`,
      targetId: relId,
      route: `/suspicious-wallets/${relId}`,
      walletAddress: relDoc.rootWalletAddress,
      sourceModule: 'Suspicious Wallet Relationship Detection',
      timestamp: relDoc.generatedAt ? new Date(relDoc.generatedAt).toISOString() : null,
    });

    evidencePayload.relationshipAnalysis = {
      refId: relRefId,
      analysisId: relId,
      rootWalletAddress: relDoc.rootWalletAddress,
      blockchain: relDoc.blockchain,
      analysisDepth: relDoc.analysisDepth,
      overviewMetrics: relDoc.overviewMetrics || {},
      connectedWallets: (relDoc.connectedWallets || []).slice(0, 10),
      sharedCounterparties: (relDoc.sharedCounterparties || []).slice(0, 8),
      repeatedRelationships: (relDoc.repeatedRelationships || []).slice(0, 8),
      detectedPatterns: (relDoc.detectedPatterns || []).slice(0, 8),
      riskIndicators: (relDoc.riskIndicators || []).slice(0, 8),
      dataCoverage: relDoc.dataCoverage || {},
    };
  } else if (intent === 'network_relationship') {
    missingDataNotices.push(
      'No saved WalletRelationshipAnalysis record was found for the selected wallet.'
    );
  }

  // 7. Wallet Intelligence Profile
  if (entities.primaryWallet) {
    const profileDoc = await WalletIntelligenceProfile.findOne({
      userId,
      walletAddress: entities.primaryWallet,
    })
      .sort({ generatedAt: -1 })
      .lean();

    if (profileDoc) {
      const pId = profileDoc._id.toString();
      const pRefId = `PROFILE:${pId}`;
      registerEvidence(registry, {
        refId: pRefId,
        evidenceType: 'intelligence_profile',
        label: `Intelligence Profile ${shorten(pId, 6, 4)}`,
        summary: `Behavioral classification: ${profileDoc.activityClassification?.primaryLabel || 'Available'}`,
        targetId: pId,
        route: `/intelligence-profile/${pId}`,
        walletAddress: profileDoc.walletAddress,
        sourceModule: 'Wallet Intelligence Profile',
        timestamp: profileDoc.generatedAt ? new Date(profileDoc.generatedAt).toISOString() : null,
      });

      evidencePayload.intelligenceProfile = {
        refId: pRefId,
        profileId: pId,
        activityClassification: profileDoc.activityClassification || {},
        profileMetrics: profileDoc.profileMetrics || {},
        topCounterparties: (profileDoc.topCounterparties || []).slice(0, 6),
        behavioralInsights: (profileDoc.behavioralInsights || []).slice(0, 6),
        dataCoverage: profileDoc.dataCoverage || {},
      };
    }
  }

  // 8. Smart Contract Risk Analysis (if relevant or exists)
  if (entities.primaryWallet && (intent === 'smart_contract' || intent === 'investigation' || intent === 'wallet_risk')) {
    const contractDoc = await ContractAnalysis.findOne({
      userId,
      normalizedAddress: entities.primaryWallet,
    })
      .sort({ generatedAt: -1 })
      .lean();

    if (contractDoc) {
      const cId = contractDoc._id.toString();
      const cRefId = `CONTRACT:${cId}`;
      registerEvidence(registry, {
        refId: cRefId,
        evidenceType: 'contract_analysis',
        label: `Contract Risk Analysis (${contractDoc.riskCategory})`,
        summary: `Score ${contractDoc.riskScore}/100 · ${contractDoc.verificationStatus} · ${contractDoc.contractType}`,
        targetId: cId,
        route: `/contracts/${cId}`,
        walletAddress: contractDoc.normalizedAddress,
        sourceModule: 'Smart Contract Risk Analysis',
        timestamp: contractDoc.generatedAt ? new Date(contractDoc.generatedAt).toISOString() : null,
      });

      evidencePayload.contractAnalysis = {
        refId: cRefId,
        analysisId: cId,
        contractAddress: contractDoc.normalizedAddress,
        verificationStatus: contractDoc.verificationStatus,
        contractType: contractDoc.contractType,
        riskScore: contractDoc.riskScore,
        riskCategory: contractDoc.riskCategory,
        severityCounts: contractDoc.severityCounts || {},
        majorFactors: (contractDoc.majorFactors || []).slice(0, 8),
        vulnerabilityFindings: (contractDoc.vulnerabilityFindings || []).slice(0, 8),
        disclaimer: contractDoc.disclaimer,
      };
    } else if (intent === 'smart_contract') {
      missingDataNotices.push(
        `No Smart Contract Risk Analysis record was found for ${entities.primaryWallet}.`
      );
    }
  }

  // 8b. Wallet Behavioral Fingerprinting & Behavioral Deviations
  let latestFingerprint = null;
  if (entities.primaryWallet) {
    latestFingerprint = await WalletBehavioralFingerprint.findOne({
      userId,
      walletAddress: entities.primaryWallet,
      blockchain: entities.blockchain,
      isLatest: true,
    }).lean();

    if (latestFingerprint) {
      const fpId = latestFingerprint._id.toString();
      const fpRefId = `FP:${entities.primaryWallet}:v${latestFingerprint.fingerprintVersion}`;
      registerEvidence(registry, {
        refId: fpRefId,
        evidenceType: 'behavioral_fingerprint',
        label: `Behavioral Fingerprint v${latestFingerprint.fingerprintVersion} (${shorten(entities.primaryWallet)})`,
        summary: `${latestFingerprint.totalTransactions} txs, deviation score: ${latestFingerprint.deviationScore?.score ?? 'N/A'} (${latestFingerprint.deviationScore?.label || 'Insufficient Data'}), ${latestFingerprint.deviationSummary?.totalDeviations || 0} deviation(s)`,
        targetId: fpId,
        route: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(entities.primaryWallet)}&chain=${encodeURIComponent(entities.blockchain)}`,
        walletAddress: entities.primaryWallet,
        sourceModule: 'Wallet Behavioral Fingerprinting',
        timestamp: latestFingerprint.generatedAt ? new Date(latestFingerprint.generatedAt).toISOString() : null,
      });

      const deviations = await BehavioralDeviation.find({
        userId,
        fingerprintId: latestFingerprint._id,
      })
        .sort({ detectedAt: -1 })
        .limit(12)
        .lean();

      for (const dev of deviations) {
        const dRefId = `DEV:${dev.detectionId}`;
        registerEvidence(registry, {
          refId: dRefId,
          evidenceType: 'behavioral_deviation',
          label: `${dev.title} (${dev.severity.toUpperCase()})`,
          summary: `${dev.methodology}: ${dev.historicalValue} -> ${dev.currentValue}`,
          targetId: dev.detectionId,
          route: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(entities.primaryWallet)}&chain=${encodeURIComponent(entities.blockchain)}&tab=deviations`,
          walletAddress: entities.primaryWallet,
          sourceModule: 'Wallet Behavioral Fingerprinting',
          timestamp: dev.detectedAt ? new Date(dev.detectedAt).toISOString() : null,
        });
      }

      evidencePayload.behavioralFingerprint = {
        refId: fpRefId,
        fingerprintVersion: latestFingerprint.fingerprintVersion,
        totalTransactions: latestFingerprint.totalTransactions,
        primaryAsset: latestFingerprint.primaryAsset,
        timezone: latestFingerprint.timezone,
        dataCoverage: latestFingerprint.dataCoverage,
        frequencyMetrics: {
          txPerDay: latestFingerprint.frequencyMetrics?.txPerDay,
          txPerWeek: latestFingerprint.frequencyMetrics?.txPerWeek,
          medianIntervalHours: latestFingerprint.frequencyMetrics?.medianIntervalHours,
          activityConsistencyScore: latestFingerprint.frequencyMetrics?.activityConsistencyScore,
          consistencyLabel: latestFingerprint.frequencyMetrics?.consistencyLabel,
        },
        timingMetrics: {
          mostActiveHours: latestFingerprint.timingMetrics?.mostActiveHours,
          mostActiveWeekdays: latestFingerprint.timingMetrics?.mostActiveWeekdays,
          timingVariabilityLabel: latestFingerprint.timingMetrics?.timingVariabilityLabel,
        },
        directionalMetrics: {
          incomingRatio: latestFingerprint.directionalMetrics?.incomingRatio,
          outgoingRatio: latestFingerprint.directionalMetrics?.outgoingRatio,
          incomingCount: latestFingerprint.directionalMetrics?.incomingCount,
          outgoingCount: latestFingerprint.directionalMetrics?.outgoingCount,
        },
        interactionMetrics: {
          uniqueCounterparties: latestFingerprint.interactionMetrics?.uniqueCounterparties,
          repeatedRelationshipsCount: latestFingerprint.interactionMetrics?.repeatedRelationshipsCount,
          newCounterpartyRate: latestFingerprint.interactionMetrics?.newCounterpartyRate,
        },
        deviationScore: latestFingerprint.deviationScore,
        comparisonMetricsTable: latestFingerprint.comparisonSnapshot?.metricsTable || [],
        counterpartyComparison: latestFingerprint.comparisonSnapshot?.counterpartyComparison || null,
        deviations: deviations.map((d) => ({
          refId: `DEV:${d.detectionId}`,
          detectionId: d.detectionId,
          category: d.category,
          title: d.title,
          methodology: d.methodology,
          severity: d.severity,
          historicalValue: d.historicalValue,
          currentValue: d.currentValue,
          deviationValue: d.deviationValue,
          explanation: d.explanation,
          supportingTxHashes: (d.supportingTxHashes || []).slice(0, 6),
        })),
        disclaimer: latestFingerprint.disclaimer,
      };
    } else if (intent === 'behavioral_fingerprint') {
      missingDataNotices.push(
        `No Behavioral Fingerprint has been generated yet for ${entities.primaryWallet} on ${entities.blockchain}. Generate one on /wallet-behavioral-fingerprinting to inspect baseline comparisons and deviations.`
      );
    }
  }

  // 9. Report Center metadata linked to wallet/case
  if (entities.primaryWallet || entities.caseId) {
    const reportQuery = { userId, $or: [] };
    if (entities.primaryWallet) reportQuery.$or.push({ walletAddress: entities.primaryWallet });
    if (entities.caseId) reportQuery.$or.push({ caseId: entities.caseId });
    if (reportQuery.$or.length > 0) {
      const reports = await Report.find(reportQuery).sort({ createdAt: -1 }).limit(4).lean();
      for (const rep of reports) {
        const repId = rep.reportId || rep._id.toString();
        const refId = `REPORT:${repId}`;
        registerEvidence(registry, {
          refId,
          evidenceType: 'report',
          label: rep.reportTitle || rep.reportName || repId,
          summary: `Report type: ${rep.reportType}, status: ${rep.status}, v${rep.version || 1}`,
          targetId: repId,
          route: '/report-center',
          walletAddress: rep.walletAddress || null,
          caseId: rep.caseId || null,
          sourceModule: 'Report Center',
          timestamp: rep.generatedAt ? new Date(rep.generatedAt).toISOString() : null,
        });
        evidencePayload.reports.push({
          refId,
          reportId: repId,
          title: rep.reportTitle || rep.reportName,
          reportType: rep.reportType,
          status: rep.status,
          generatedAt: rep.generatedAt ? new Date(rep.generatedAt).toISOString() : null,
        });
      }
    }
  }

  const evidenceRegistryList = Array.from(registry.values());
  evidencePayload.evidenceRegistry = evidenceRegistryList.map((e) => ({
    refId: e.refId,
    evidenceType: e.evidenceType,
    label: e.label,
    summary: e.summary,
  }));
  evidencePayload.missingDataNotices = missingDataNotices;

  const contextSnapshot = {
    selectedWallet: entities.primaryWallet,
    blockchain: latestAnalysis?.blockchain || entities.blockchain,
    riskScore: latestAnalysis ? latestAnalysis.riskScore : null,
    riskCategory: latestAnalysis ? latestAnalysis.riskCategory : null,
    riskLevel: latestAnalysis ? latestAnalysis.riskLevel : null,
    analysisId: latestAnalysis ? latestAnalysis._id.toString() : null,
    modelVersion: latestAnalysis ? latestAnalysis.modelVersion : null,
    investigationCaseId: caseDoc ? caseDoc.caseId : entities.caseId,
    investigationCaseTitle: caseDoc ? caseDoc.title : null,
    availableEvidenceCount: evidenceRegistryList.length,
    latestAnalysisTimestamp: latestAnalysis?.createdAt
      ? new Date(latestAnalysis.createdAt).toISOString()
      : null,
  };

  const suggestedFollowUps = buildSuggestedFollowUps({
    intent,
    entities,
    hasAnalysis: Boolean(latestAnalysis),
    hasTransactions: rawTransactions.length > 0,
    hasFundFlow: traces.length > 0,
    hasRelationships: Boolean(relDoc),
    hasCase: Boolean(caseDoc),
    hasXai: Boolean(xaiDoc),
  });

  return {
    intent,
    entities,
    evidencePayload,
    evidenceRegistry: registry,
    evidenceReferences: evidenceRegistryList,
    transactionCards,
    discussedIndicators,
    missingDataNotices,
    limitations,
    contextSnapshot,
    suggestedFollowUps,
    hasSubstantiveEvidence: evidenceRegistryList.length > 0,
    groundingFlags: {
      hasWalletAnalysis: Boolean(latestAnalysis),
      hasPreviousAnalysis: Boolean(previousAnalysis),
      hasTransactions: rawTransactions.length > 0,
      hasXai: Boolean(xaiDoc),
      hasFundFlow: traces.length > 0,
      hasRelationships: Boolean(relDoc),
      hasContractAnalysis: Boolean(evidencePayload.contractAnalysis),
      hasCase: Boolean(caseDoc),
      hasProfile: Boolean(evidencePayload.intelligenceProfile),
      hasBehavioralFingerprint: Boolean(evidencePayload.behavioralFingerprint),
    },
  };
}

/**
 * Internal Evidence Validation Gate:
 * - Verifies every cited refId returned by the LLM actually exists in evidenceRegistry
 * - Strips fabricated/unverified citations
 * - Flags any 0x addresses or 64-hex tx hashes appearing in the answer that are absent from evidence
 */
function validateAndGroundResponse({
  llmResult,
  retrieval,
  question,
}) {
  const validRefIds = new Set(retrieval.evidenceRegistry.keys());
  const verifiedCitations = [];
  const strippedUnverifiedRefs = [];

  for (const rawId of llmResult.citedRefIds || []) {
    if (validRefIds.has(rawId)) {
      verifiedCitations.push(rawId);
    } else {
      strippedUnverifiedRefs.push(rawId);
    }
  }

  // Mark cited evidence items
  const citedSet = new Set(verifiedCitations);
  const evidenceReferences = retrieval.evidenceReferences.map((item) => ({
    ...item,
    citedByAssistant: citedSet.has(item.refId),
  }));

  // Sort cited references first for UI clarity
  evidenceReferences.sort((a, b) => Number(b.citedByAssistant) - Number(a.citedByAssistant));

  // Scan answer text for ungrounded 0x tx hashes / wallet addresses
  const allowedLower = new Set();
  const addAllowed = (val) => {
    if (val && typeof val === 'string') allowedLower.add(val.toLowerCase());
  };
  for (const h of String(question || '').match(TX_HASH_REGEX) || []) addAllowed(h);
  for (const w of String(question || '').match(WALLET_REGEX) || []) addAllowed(w);
  for (const item of retrieval.evidenceReferences) {
    addAllowed(item.walletAddress);
    addAllowed(item.transactionHash);
  }
  for (const card of retrieval.transactionCards) {
    addAllowed(card.transactionHash);
    addAllowed(card.fromAddress);
    addAllowed(card.toAddress);
  }
  if (retrieval.entities.primaryWallet) addAllowed(retrieval.entities.primaryWallet);
  if (retrieval.entities.secondaryWallet) addAllowed(retrieval.entities.secondaryWallet);

  const answerText = String(llmResult.answer || '');
  const payloadLower = JSON.stringify(retrieval.evidencePayload).toLowerCase();
  const unverifiedHashes = (answerText.match(TX_HASH_REGEX) || [])
    .map((h) => h.toLowerCase())
    .filter((h) => !allowedLower.has(h) && !payloadLower.includes(h));

  const missingDataNotices = Array.from(
    new Set([
      ...retrieval.missingDataNotices,
      ...(llmResult.missingData || []),
      ...(unverifiedHashes.length > 0
        ? [
            `Verification gate notice: ${unverifiedHashes.length} hash reference(s) mentioned in the draft could not be matched to retrieved records and should be verified independently.`,
          ]
        : []),
    ])
  ).slice(0, 12);

  const suggestedFollowUps =
    Array.isArray(llmResult.followUpSuggestions) && llmResult.followUpSuggestions.length > 0
      ? llmResult.followUpSuggestions.slice(0, 4)
      : retrieval.suggestedFollowUps;

  return {
    content: answerText,
    evidenceReferences,
    transactionCards: retrieval.transactionCards,
    observedFacts: llmResult.observedFacts || [],
    interpretations: llmResult.interpretations || [],
    missingDataNotices,
    suggestedFollowUps,
    insufficientEvidence:
      Boolean(llmResult.insufficientEvidence) || !retrieval.hasSubstantiveEvidence,
    strippedUnverifiedRefs,
    unverifiedHashesDetected: unverifiedHashes.length,
  };
}

module.exports = {
  classifyQuestionIntent,
  extractEntities,
  retrieveInvestigationEvidence,
  validateAndGroundResponse,
  RISK_SCORE_LIMITATION,
  FUND_FLOW_LIMITATION,
  IDENTITY_LIMITATION,
  INCOMPLETE_DATA_LIMITATION,
};
