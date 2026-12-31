const mongoose = require('mongoose');
const InvestigationCase = require('../models/InvestigationCase');
const InvestigationActivity = require('../models/InvestigationActivity');
const InvestigationCounter = require('../models/InvestigationCounter');
const WalletAnalysis = require('../models/WalletAnalysis');
const Transaction = require('../models/Transaction');
const FundFlowTrace = require('../models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const ContractAnalysis = require('../models/ContractAnalysis');
const XAIExplanation = require('../models/XAIExplanation');
const WalletBehavioralFingerprint = require('../models/WalletBehavioralFingerprint');
const BehavioralDeviation = require('../models/BehavioralDeviation');
const Watchlist = require('../models/Watchlist');
const { AppError } = require('../middleware/errorMiddleware');
const { fetchTransactionByHash } = require('./blockchainService');
const {
  CASE_PRIORITIES,
  CASE_STATUSES,
  WALLET_LABELS,
  NOTE_CATEGORIES,
  EVIDENCE_TYPES,
  CASE_ID_REGEX,
  sanitizeText,
  escapeRegex,
  isValidWalletAddress,
  isValidTransactionHash,
  isValidObjectId,
  isValidCaseIdentifier,
  normalizeBlockchainNetworks,
} = require('../utils/investigationValidation');

const FUND_FLOW_LIMITATION_NOTE =
  'A connected transaction path indicates sequential or graph connectivity in available records, not proof that the exact same funds were transferred through every wallet.';

async function generateNextCaseId() {
  const year = new Date().getUTCFullYear();
  const counterId = `WRA-${year}`;

  const counter = await InvestigationCounter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );

  let seq = counter.seq;
  // Ensure no collision if existing records were seeded directly
  while (true) {
    const candidate = `${counterId}-${String(seq).padStart(4, '0')}`;
    const exists = await InvestigationCase.exists({ caseId: candidate });
    if (!exists) {
      if (seq !== counter.seq) {
        await InvestigationCounter.updateOne({ _id: counterId }, { $set: { seq } });
      }
      return candidate;
    }
    seq += 1;
  }
}

async function recordActivity({
  caseDoc,
  user,
  eventType,
  description,
  relatedEntityType = null,
  relatedEntityId = null,
  metadata = {},
}) {
  return InvestigationActivity.create({
    caseObjectId: caseDoc._id,
    caseId: caseDoc.caseId,
    userId: user._id,
    createdByName: user.fullName || user.email || 'Investigator',
    eventType,
    description: sanitizeText(description, 1000),
    relatedEntityType,
    relatedEntityId: relatedEntityId ? String(relatedEntityId) : null,
    metadata,
  });
}

async function findOwnedCase(caseIdParam, userId) {
  if (!isValidCaseIdentifier(caseIdParam)) {
    throw new AppError('Invalid investigation case ID format.', 400);
  }

  const trimmed = String(caseIdParam).trim();
  const query = CASE_ID_REGEX.test(trimmed)
    ? { caseId: trimmed.toUpperCase(), isDeleted: { $ne: true } }
    : { _id: trimmed, isDeleted: { $ne: true } };

  const caseDoc = await InvestigationCase.findOne(query);
  if (!caseDoc) {
    throw new AppError('Investigation case not found.', 404);
  }

  if (caseDoc.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this investigation case.', 403);
  }

  return caseDoc;
}

async function resolveEvidenceReference(ev, caseDoc, userId) {
  const base = {
    id: ev._id.toString(),
    evidenceId: ev.evidenceCode,
    evidenceType: ev.evidenceType,
    referenceId: ev.referenceId,
    title: ev.title,
    description: ev.description || '',
    sourceModule: ev.sourceModule,
    addedBy: ev.addedBy ? ev.addedBy.toString() : null,
    addedAt: ev.addedAt ? new Date(ev.addedAt).toISOString() : null,
  };

  try {
    if (ev.evidenceType === 'Wallet Analysis') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid analysis reference ID.' };
      }
      const doc = await WalletAnalysis.findOne({ _id: ev.referenceId, userId })
        .select('walletAddress blockchain riskScore riskCategory totalTransactions createdAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced wallet analysis record was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          walletAddress: doc.walletAddress,
          blockchain: doc.blockchain,
          riskScore: doc.riskScore,
          riskCategory: doc.riskCategory,
          totalTransactions: doc.totalTransactions,
          analyzedAt: new Date(doc.createdAt).toISOString(),
        },
        targetRoute: `/results/${doc._id.toString()}`,
      };
    }

    if (ev.evidenceType === 'Transaction') {
      const txMatch = (caseDoc.transactions || []).find(
        (t) =>
          t._id.toString() === ev.referenceId ||
          t.transactionHash.toLowerCase() === ev.referenceId.toLowerCase()
      );
      if (!txMatch) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced transaction was removed from this case.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          transactionHash: txMatch.transactionHash,
          blockchain: txMatch.blockchain,
          detailsAvailable: Boolean(txMatch.detailsAvailable),
          status: txMatch.status,
          value: txMatch.value,
          assetSymbol: txMatch.assetSymbol,
        },
      };
    }

    if (ev.evidenceType === 'Fund Flow Analysis') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid trace reference ID.' };
      }
      const doc = await FundFlowTrace.findOne({ _id: ev.referenceId, userId })
        .select('mode title sourceWallet destinationWallet blockchain paths nodes edges linkedCaseIds generatedAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced fund flow trace was deleted or is unavailable.',
        };
      }
      const isMultiHop = doc.mode === 'multi_hop_investigation';
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          mode: doc.mode || 'trace',
          title: doc.title || null,
          sourceWallet: doc.sourceWallet,
          destinationWallet: doc.destinationWallet || null,
          blockchain: doc.blockchain,
          pathCount: Array.isArray(doc.paths) ? doc.paths.length : 0,
          nodeCount: Array.isArray(doc.nodes) ? doc.nodes.length : 0,
          edgeCount: Array.isArray(doc.edges) ? doc.edges.length : 0,
          linkedCaseIds: Array.isArray(doc.linkedCaseIds) ? doc.linkedCaseIds : [],
          generatedAt: new Date(doc.generatedAt).toISOString(),
        },
        targetRoute: isMultiHop
          ? `/multi-hop-investigation/${doc._id.toString()}`
          : `/fund-flow/${doc._id.toString()}`,
      };
    }

    if (ev.evidenceType === 'Wallet Relationship Analysis') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid relationship analysis reference ID.' };
      }
      const doc = await WalletRelationshipAnalysis.findOne({ _id: ev.referenceId, userId })
        .select('rootWalletAddress blockchain analysisDepth overviewMetrics generatedAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced wallet relationship analysis was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          rootWalletAddress: doc.rootWalletAddress,
          blockchain: doc.blockchain,
          analysisDepth: doc.analysisDepth,
          overviewMetrics: doc.overviewMetrics || {},
          generatedAt: new Date(doc.generatedAt).toISOString(),
        },
        targetRoute: `/suspicious-wallets/${doc._id.toString()}`,
      };
    }

    if (ev.evidenceType === 'Smart Contract Analysis') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid contract analysis reference ID.' };
      }
      const doc = await ContractAnalysis.findOne({ _id: ev.referenceId, userId })
        .select('normalizedAddress blockchain verificationStatus riskScore riskCategory generatedAt contractMetadata.contractName')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced smart contract analysis was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          contractAddress: doc.normalizedAddress,
          contractName: doc.contractMetadata?.contractName || null,
          blockchain: doc.blockchain,
          verificationStatus: doc.verificationStatus,
          riskScore: doc.riskScore,
          riskCategory: doc.riskCategory,
          generatedAt: new Date(doc.generatedAt).toISOString(),
        },
        targetRoute: `/contracts/${doc._id.toString()}`,
      };
    }

    if (ev.evidenceType === 'XAI Explanation') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid XAI explanation reference ID.' };
      }
      const doc = await XAIExplanation.findOne({ _id: ev.referenceId, userId })
        .select('walletAnalysisId walletAddress blockchain riskScore riskCategory explanationMethod generatedAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced XAI explanation was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          walletAnalysisId: doc.walletAnalysisId.toString(),
          walletAddress: doc.walletAddress,
          blockchain: doc.blockchain,
          riskScore: doc.riskScore,
          riskCategory: doc.riskCategory,
          explanationMethod: doc.explanationMethod,
          generatedAt: new Date(doc.generatedAt).toISOString(),
        },
        targetRoute: `/xai/${doc.walletAnalysisId.toString()}`,
      };
    }

    if (ev.evidenceType === 'Behavioral Fingerprint') {
      if (!isValidObjectId(ev.referenceId)) {
        return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Invalid behavioral fingerprint reference ID.' };
      }
      const doc = await WalletBehavioralFingerprint.findOne({ _id: ev.referenceId, userId })
        .select('walletAddress blockchain fingerprintVersion totalTransactions primaryAsset deviationScore deviationSummary generatedAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced behavioral fingerprint was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          walletAddress: doc.walletAddress,
          blockchain: doc.blockchain,
          fingerprintVersion: doc.fingerprintVersion,
          totalTransactions: doc.totalTransactions,
          primaryAsset: doc.primaryAsset,
          deviationScore: doc.deviationScore?.score ?? null,
          deviationLabel: doc.deviationScore?.label ?? 'Insufficient Data',
          totalDeviations: doc.deviationSummary?.totalDeviations ?? 0,
          generatedAt: new Date(doc.generatedAt).toISOString(),
        },
        targetRoute: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(doc.walletAddress)}&chain=${encodeURIComponent(doc.blockchain)}&version=${doc.fingerprintVersion}`,
      };
    }

    if (ev.evidenceType === 'Behavioral Deviation') {
      const devQuery = isValidObjectId(ev.referenceId)
        ? { _id: ev.referenceId, userId }
        : { detectionId: String(ev.referenceId).trim().toUpperCase(), userId };
      const doc = await BehavioralDeviation.findOne(devQuery)
        .select('detectionId walletAddress blockchain fingerprintVersion category title severity methodology detectedAt')
        .lean();
      if (!doc) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced behavioral deviation was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          detectionId: doc.detectionId,
          walletAddress: doc.walletAddress,
          blockchain: doc.blockchain,
          fingerprintVersion: doc.fingerprintVersion,
          category: doc.category,
          title: doc.title,
          severity: doc.severity,
          methodology: doc.methodology,
          detectedAt: new Date(doc.detectedAt).toISOString(),
        },
        targetRoute: `/wallet-behavioral-fingerprinting?address=${encodeURIComponent(doc.walletAddress)}&chain=${encodeURIComponent(doc.blockchain)}&tab=deviations`,
      };
    }

    if (ev.evidenceType === 'Investigation Note') {
      const note = (caseDoc.notes || []).find(
        (n) =>
          !n.isDeleted &&
          (n._id.toString() === ev.referenceId || n.noteCode === ev.referenceId)
      );
      if (!note) {
        return {
          ...base,
          referenceStatus: 'unavailable',
          unavailableReason: 'Referenced investigation note was deleted or is unavailable.',
        };
      }
      return {
        ...base,
        referenceStatus: 'available',
        summary: {
          noteCode: note.noteCode,
          category: note.category,
          createdAt: new Date(note.createdAt).toISOString(),
        },
      };
    }
  } catch {
    return {
      ...base,
      referenceStatus: 'unavailable',
      unavailableReason: 'Unable to resolve original referenced record.',
    };
  }

  return { ...base, referenceStatus: 'unavailable', unavailableReason: 'Unknown evidence type.' };
}

async function enrichCaseDocument(caseDoc, userId) {
  const doc = typeof caseDoc.toObject === 'function' ? caseDoc.toObject() : caseDoc;
  const userObjId = new mongoose.Types.ObjectId(userId);

  // 1. Enrich Wallets with latest WalletAnalysis & Watchlist membership
  const wallets = doc.wallets || [];
  const walletPairs = wallets.map((w) => ({
    walletAddress: w.walletAddress.toLowerCase(),
    blockchain: w.blockchain,
  }));

  const latestAnalysisMap = new Map();
  const explicitAnalysisMap = new Map();
  const watchlistMap = new Map();

  if (walletPairs.length > 0) {
    const [latestAgg, explicitIds, watchDocs] = await Promise.all([
      WalletAnalysis.aggregate([
        { $match: { userId: userObjId, $or: walletPairs } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: { walletAddress: '$walletAddress', blockchain: '$blockchain' },
            analysisId: { $first: '$_id' },
            riskScore: { $first: '$riskScore' },
            riskLevel: { $first: '$riskLevel' },
            riskCategory: { $first: '$riskCategory' },
            totalTransactions: { $first: '$totalTransactions' },
            analysisSource: { $first: '$analysisSource' },
            analyzedAt: { $first: '$createdAt' },
          },
        },
      ]),
      WalletAnalysis.find({
        userId: userObjId,
        _id: {
          $in: wallets
            .map((w) => w.linkedAnalysisId)
            .filter(Boolean),
        },
      })
        .select('_id walletAddress blockchain riskScore riskLevel riskCategory totalTransactions analysisSource createdAt')
        .lean(),
      Watchlist.find({ userId: userObjId, $or: walletPairs })
        .select('_id walletAddress blockchain label')
        .lean(),
    ]);

    for (const row of latestAgg) {
      const key = `${row._id.walletAddress}:${row._id.blockchain}`;
      latestAnalysisMap.set(key, {
        analysisId: row.analysisId.toString(),
        riskScore: row.riskScore,
        riskLevel: row.riskLevel,
        riskCategory: row.riskCategory,
        totalTransactions: row.totalTransactions,
        analysisSource: row.analysisSource,
        analyzedAt: new Date(row.analyzedAt).toISOString(),
      });
    }
    for (const exp of explicitIds) {
      explicitAnalysisMap.set(exp._id.toString(), {
        analysisId: exp._id.toString(),
        riskScore: exp.riskScore,
        riskLevel: exp.riskLevel,
        riskCategory: exp.riskCategory,
        totalTransactions: exp.totalTransactions,
        analysisSource: exp.analysisSource,
        analyzedAt: new Date(exp.createdAt).toISOString(),
      });
    }
    for (const wl of watchDocs) {
      watchlistMap.set(`${wl.walletAddress.toLowerCase()}:${wl.blockchain}`, wl._id.toString());
    }
  }

  const enrichedWallets = wallets.map((w) => {
    const key = `${w.walletAddress.toLowerCase()}:${w.blockchain}`;
    const explicit = w.linkedAnalysisId ? explicitAnalysisMap.get(w.linkedAnalysisId.toString()) : null;
    const latest = explicit || latestAnalysisMap.get(key) || null;
    const watchlistId = watchlistMap.get(key) || null;

    return {
      id: w._id.toString(),
      walletAddress: w.walletAddress,
      blockchain: w.blockchain,
      investigationLabel: w.investigationLabel,
      description: w.description || '',
      linkedAnalysisId: latest ? latest.analysisId : null,
      analysisStatus: latest ? 'Analyzed' : 'Not Analyzed',
      existingRiskScore: latest ? latest.riskScore : null,
      existingRiskLevel: latest ? latest.riskLevel : null,
      existingRiskCategory: latest ? latest.riskCategory : null,
      totalTransactions: latest ? latest.totalTransactions : null,
      lastAnalyzedAt: latest ? latest.analyzedAt : null,
      isWatchlisted: Boolean(watchlistId),
      watchlistId,
      addedAt: w.addedAt ? new Date(w.addedAt).toISOString() : null,
    };
  });

  // 2. Enrich Transactions
  const enrichedTransactions = (doc.transactions || []).map((t) => ({
    id: t._id.toString(),
    transactionHash: t.transactionHash,
    blockchain: t.blockchain,
    description: t.description || '',
    linkedWalletIds: (t.linkedWalletIds || []).map((id) => id.toString()),
    linkedWalletAddresses: t.linkedWalletAddresses || [],
    fromAddress: t.fromAddress || null,
    toAddress: t.toAddress || null,
    value: t.value !== undefined && t.value !== null ? t.value : null,
    assetSymbol: t.assetSymbol || null,
    timestamp: t.timestamp ? new Date(t.timestamp).toISOString() : null,
    status: t.status || 'unavailable',
    blockNumber: t.blockNumber !== undefined && t.blockNumber !== null ? t.blockNumber : null,
    detailsAvailable: Boolean(t.detailsAvailable),
    retrievalStatus: t.retrievalStatus || 'unavailable_reference_only',
    providerSource: t.providerSource || null,
    addedAt: t.addedAt ? new Date(t.addedAt).toISOString() : null,
  }));

  // 3. Enrich Fund Flow & Multi-Hop Investigation References
  const ffRefs = doc.fundFlowReferences || [];
  const ffIds = ffRefs.map((r) => r.traceId).filter(Boolean);
  const ffDocs = ffIds.length
    ? await FundFlowTrace.find({ _id: { $in: ffIds }, userId: userObjId })
        .select('mode title linkedCaseIds sharedIntermediaries investigationSummary status sourceWallet destinationWallet blockchain filters nodes edges paths unusualMovements dataCoverage generatedAt')
        .lean()
    : [];
  const ffMap = new Map(ffDocs.map((d) => [d._id.toString(), d]));

  const enrichedFundFlows = ffRefs.map((ref) => {
    const trace = ffMap.get(ref.traceId.toString());
    if (!trace) {
      return {
        id: ref._id.toString(),
        traceId: ref.traceId.toString(),
        notes: ref.notes || '',
        addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
        referenceAvailable: false,
        unavailableReason: 'Original fund flow trace was deleted or is unavailable.',
        limitationNote: FUND_FLOW_LIMITATION_NOTE,
      };
    }

    const intermediateWallets = (trace.nodes || [])
      .filter((n) => ['intermediate', 'intermediary', 'shared_intermediary'].includes(n.role))
      .map((n) => n.address);
    const linkedWallets = (trace.nodes || []).map((n) => n.address);

    // Collect unique tx hashes from both aggregated edge.transactions[] and single edge.txHash
    const txHashSet = new Set();
    let totalObservedTxCount = 0;
    for (const e of trace.edges || []) {
      if (Array.isArray(e.transactions) && e.transactions.length > 0) {
        totalObservedTxCount += e.transactions.length;
        for (const t of e.transactions) {
          const h = t?.txHash || t?.hash || t?.transactionHash;
          if (h) txHashSet.add(String(h).toLowerCase());
        }
      } else {
        totalObservedTxCount += Number(e.txCount || 1);
        if (e.txHash) txHashSet.add(String(e.txHash).toLowerCase());
      }
    }
    const txReferences = Array.from(txHashSet).slice(0, 50);

    const maxPathHops = (trace.paths || []).reduce(
      (max, p) => Math.max(max, Number(p.totalHops || p.hopCount || 0)),
      trace.filters?.maxHops || 0
    );

    const isMultiHop = trace.mode === 'multi_hop_investigation';

    return {
      id: ref._id.toString(),
      traceId: trace._id.toString(),
      mode: trace.mode || 'trace',
      title: trace.title || null,
      status: trace.status || 'completed',
      targetRoute: isMultiHop
        ? `/multi-hop-investigation/${trace._id.toString()}`
        : `/fund-flow/${trace._id.toString()}`,
      sharedIntermediaryCount: Array.isArray(trace.sharedIntermediaries)
        ? trace.sharedIntermediaries.length
        : 0,
      sharedIntermediaries: Array.isArray(trace.sharedIntermediaries)
        ? trace.sharedIntermediaries.slice(0, 10)
        : [],
      linkedCaseIds: Array.isArray(trace.linkedCaseIds) ? trace.linkedCaseIds : [],
      notes: ref.notes || '',
      addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
      referenceAvailable: true,
      sourceWallet: trace.sourceWallet,
      destinationWallet: trace.destinationWallet || null,
      blockchain: trace.blockchain,
      numberOfHops: maxPathHops,
      configuredMaxHops: trace.filters?.maxHops || null,
      intermediateWallets,
      intermediateWalletCount: intermediateWallets.length,
      transactionCount: txHashSet.size > 0 ? txHashSet.size : totalObservedTxCount,
      edgeCount: Array.isArray(trace.edges) ? trace.edges.length : 0,
      nodeCount: Array.isArray(trace.nodes) ? trace.nodes.length : 0,
      pathCount: Array.isArray(trace.paths) ? trace.paths.length : 0,
      linkedWallets,
      txReferences,
      partialHistory: Boolean(trace.dataCoverage?.partialHistory),
      coverageReasons: Array.isArray(trace.dataCoverage?.reasons) ? trace.dataCoverage.reasons : [],
      analysisDate: new Date(trace.generatedAt).toISOString(),
      limitationNote: FUND_FLOW_LIMITATION_NOTE,
    };
  });

  // 4. Enrich Wallet Relationship References
  const relRefs = doc.relationshipAnalysisReferences || [];
  const relIds = relRefs.map((r) => r.relationshipAnalysisId).filter(Boolean);
  const relDocs = relIds.length
    ? await WalletRelationshipAnalysis.find({ _id: { $in: relIds }, userId: userObjId })
        .select(
          'rootWalletAddress blockchain analysisDepth overviewMetrics connectedWallets sharedCounterparties repeatedRelationships detectedPatterns networkSummary dataCoverage generatedAt'
        )
        .lean()
    : [];
  const relMap = new Map(relDocs.map((d) => [d._id.toString(), d]));

  const enrichedRelationships = relRefs.map((ref) => {
    const rel = relMap.get(ref.relationshipAnalysisId.toString());
    if (!rel) {
      return {
        id: ref._id.toString(),
        relationshipAnalysisId: ref.relationshipAnalysisId.toString(),
        notes: ref.notes || '',
        addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
        referenceAvailable: false,
        unavailableReason: 'Original wallet relationship analysis was deleted or is unavailable.',
      };
    }

    return {
      id: ref._id.toString(),
      relationshipAnalysisId: rel._id.toString(),
      notes: ref.notes || '',
      addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
      referenceAvailable: true,
      rootWalletAddress: rel.rootWalletAddress,
      blockchain: rel.blockchain,
      analysisDepth: rel.analysisDepth,
      overviewMetrics: rel.overviewMetrics || {},
      connectedWalletsPreview: (rel.connectedWallets || []).slice(0, 10).map((w) => ({
        address: w.address,
        role: w.role,
        existingRiskScore: w.existingRiskScore ?? null,
        existingRiskCategory: w.existingRiskCategory || 'Not Analyzed',
        totalTransactions: w.totalTransactions || 0,
      })),
      sharedCounterpartiesPreview: (rel.sharedCounterparties || []).slice(0, 8).map((s) => ({
        sharedCounterparty: s.sharedCounterparty,
        walletA: s.walletA,
        walletB: s.walletB,
        interactionCount: s.interactionCount,
        existingRiskCategory: s.existingRiskCategory || 'Not Analyzed',
      })),
      repeatedRelationshipsPreview: (rel.repeatedRelationships || []).slice(0, 8).map((r) => ({
        walletA: r.walletA,
        walletB: r.walletB,
        transactionCount: r.transactionCount,
        isReciprocal: Boolean(r.isReciprocal),
        indicatorFlags: r.indicatorFlags || [],
      })),
      detectedPatternsPreview: (rel.detectedPatterns || []).slice(0, 8).map((p) => ({
        patternId: p.patternId,
        patternName: p.patternName,
        patternType: p.patternType,
        severity: p.severity,
        detectionReason: p.detectionReason,
      })),
      narrativeSummary: rel.networkSummary?.narrativeSummary || '',
      partialHistory: Boolean(rel.dataCoverage?.partialHistory),
      insufficientData: Boolean(rel.dataCoverage?.insufficientData),
      analysisDate: new Date(rel.generatedAt).toISOString(),
    };
  });

  // 5. Enrich Smart Contract References
  const contractRefs = doc.contractAnalysisReferences || [];
  const contractIds = contractRefs.map((r) => r.contractAnalysisId).filter(Boolean);
  const contractDocs = contractIds.length
    ? await ContractAnalysis.find({ _id: { $in: contractIds }, userId: userObjId })
        .select(
          'contractAddress normalizedAddress blockchain contractMetadata.contractName contractType verificationStatus riskScore riskLevel riskCategory severityCounts majorFactors vulnerabilityFindings generatedAt'
        )
        .lean()
    : [];
  const contractMap = new Map(contractDocs.map((d) => [d._id.toString(), d]));

  const enrichedContracts = contractRefs.map((ref) => {
    const ca = contractMap.get(ref.contractAnalysisId.toString());
    if (!ca) {
      return {
        id: ref._id.toString(),
        contractAnalysisId: ref.contractAnalysisId.toString(),
        notes: ref.notes || '',
        addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
        referenceAvailable: false,
        unavailableReason: 'Original smart contract analysis was deleted or is unavailable.',
      };
    }

    return {
      id: ref._id.toString(),
      contractAnalysisId: ca._id.toString(),
      notes: ref.notes || '',
      addedAt: ref.addedAt ? new Date(ref.addedAt).toISOString() : null,
      referenceAvailable: true,
      contractAddress: ca.normalizedAddress || ca.contractAddress,
      contractName: ca.contractMetadata?.contractName || null,
      blockchain: ca.blockchain,
      contractType: ca.contractType,
      verificationStatus: ca.verificationStatus,
      riskScore: ca.riskScore,
      riskLevel: ca.riskLevel,
      riskCategory: ca.riskCategory,
      severityCounts: ca.severityCounts || {},
      detectedFindingsCount: Array.isArray(ca.vulnerabilityFindings)
        ? ca.vulnerabilityFindings.length
        : 0,
      detectedFindingsPreview: (ca.vulnerabilityFindings || []).slice(0, 6).map((f) => ({
        id: f.id,
        vulnerabilityName: f.vulnerabilityName,
        category: f.category,
        severity: f.severity,
        affectedFunction: f.affectedFunction,
      })),
      majorFactors: ca.majorFactors || [],
      analysisDate: new Date(ca.generatedAt).toISOString(),
    };
  });

  // 6. Enrich Evidence Records
  const enrichedEvidence = await Promise.all(
    (doc.evidence || []).map((ev) => resolveEvidenceReference(ev, doc, userObjId))
  );

  // 7. Format Notes (active chronological + deleted audit archive)
  const allNotes = (doc.notes || []).map((n) => ({
    id: n._id.toString(),
    noteId: n.noteCode,
    content: n.content,
    category: n.category,
    authorType: n.authorType || 'investigator',
    linkedWallets: n.linkedWallets || [],
    linkedTransactions: n.linkedTransactions || [],
    linkedFundFlowIds: n.linkedFundFlowIds || [],
    createdBy: n.createdBy ? n.createdBy.toString() : null,
    createdByName: n.createdByName || 'Investigator',
    createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
    updatedAt: n.updatedAt ? new Date(n.updatedAt).toISOString() : null,
    isDeleted: Boolean(n.isDeleted),
    deletedAt: n.deletedAt ? new Date(n.deletedAt).toISOString() : null,
    history: (n.history || []).map((h) => ({
      id: h._id ? h._id.toString() : undefined,
      action: h.action,
      previousContent: h.previousContent,
      newContent: h.newContent,
      previousCategory: h.previousCategory,
      newCategory: h.newCategory,
      editedBy: h.editedBy ? h.editedBy.toString() : null,
      editedByName: h.editedByName || '',
      timestamp: h.timestamp ? new Date(h.timestamp).toISOString() : null,
    })),
  }));

  const activeNotes = allNotes
    .filter((n) => !n.isDeleted)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const deletedNotesAudit = allNotes
    .filter((n) => n.isDeleted)
    .sort((a, b) => new Date(a.deletedAt || a.updatedAt).getTime() - new Date(b.deletedAt || b.updatedAt).getTime());

  return {
    id: doc._id.toString(),
    caseId: doc.caseId,
    userId: doc.userId.toString(),
    createdByName: doc.createdByName || 'Investigator',
    title: doc.title,
    description: doc.description,
    investigationObjective: doc.investigationObjective,
    blockchainNetworks: doc.blockchainNetworks || ['ethereum'],
    priority: doc.priority,
    status: doc.status,
    wallets: enrichedWallets,
    transactions: enrichedTransactions,
    fundFlowReferences: enrichedFundFlows,
    relationshipAnalysisReferences: enrichedRelationships,
    contractAnalysisReferences: enrichedContracts,
    evidence: enrichedEvidence,
    notes: activeNotes,
    deletedNotesAudit,
    counts: {
      wallets: enrichedWallets.length,
      transactions: enrichedTransactions.length,
      fundFlows: enrichedFundFlows.length,
      relationships: enrichedRelationships.length,
      contracts: enrichedContracts.length,
      evidence: enrichedEvidence.length,
      notes: activeNotes.length,
    },
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
    archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
  };
}

async function createCase(user, payload) {
  const title = sanitizeText(payload.title, 160);
  const description = sanitizeText(payload.description, 4000);
  const investigationObjective = sanitizeText(payload.investigationObjective, 2000);
  const initialNotes = sanitizeText(payload.initialNotes || '', 5000);

  if (title.length < 3) {
    throw new AppError('Case title must be at least 3 characters.', 400);
  }
  if (description.length < 5) {
    throw new AppError('Case description must be at least 5 characters.', 400);
  }
  if (investigationObjective.length < 3) {
    throw new AppError('Investigation objective must be at least 3 characters.', 400);
  }

  const netResult = normalizeBlockchainNetworks(
    payload.blockchainNetworks ?? payload.blockchainNetwork ?? 'ethereum'
  );
  if (!netResult.valid) {
    throw new AppError(netResult.error, 400);
  }

  const priority = payload.priority || 'Medium';
  if (!CASE_PRIORITIES.includes(priority)) {
    throw new AppError(`Invalid priority. Supported: ${CASE_PRIORITIES.join(', ')}`, 400);
  }

  const status = payload.status || 'Open';
  if (!CASE_STATUSES.includes(status)) {
    throw new AppError(`Invalid status. Supported: ${CASE_STATUSES.join(', ')}`, 400);
  }

  const caseId = await generateNextCaseId();

  const notes = [];
  let noteSequence = 0;
  if (initialNotes) {
    noteSequence = 1;
    notes.push({
      noteCode: 'NOTE-001',
      content: initialNotes,
      category: 'General Observation',
      authorType: 'investigator',
      linkedWallets: [],
      linkedTransactions: [],
      linkedFundFlowIds: [],
      createdBy: user._id,
      createdByName: user.fullName || user.email || 'Investigator',
      history: [
        {
          action: 'created',
          previousContent: null,
          newContent: initialNotes,
          previousCategory: null,
          newCategory: 'General Observation',
          editedBy: user._id,
          editedByName: user.fullName || user.email || 'Investigator',
          timestamp: new Date(),
        },
      ],
    });
  }

  const created = await InvestigationCase.create({
    caseId,
    userId: user._id,
    createdByName: user.fullName || user.email || 'Investigator',
    title,
    description,
    investigationObjective,
    blockchainNetworks: netResult.networks,
    priority,
    status,
    notes,
    noteSequence,
    archivedAt: status === 'Archived' ? new Date() : null,
  });

  await recordActivity({
    caseDoc: created,
    user,
    eventType: 'Case Created',
    description: `Investigation case ${created.caseId} ("${created.title}") created with priority ${created.priority} and status ${created.status}.`,
    relatedEntityType: 'InvestigationCase',
    relatedEntityId: created.caseId,
  });

  if (initialNotes) {
    await recordActivity({
      caseDoc: created,
      user,
      eventType: 'Investigation Note Added',
      description: `Initial investigation note NOTE-001 recorded during case creation.`,
      relatedEntityType: 'InvestigationNote',
      relatedEntityId: 'NOTE-001',
    });
  }

  return enrichCaseDocument(created, user._id);
}

async function listCases(userId, queryParams = {}) {
  const userObjId = new mongoose.Types.ObjectId(userId);
  const baseMatch = { userId: userObjId, isDeleted: { $ne: true } };

  // Real MongoDB stats across all non-deleted cases owned by the user
  const statsAgg = await InvestigationCase.aggregate([
    { $match: baseMatch },
    {
      $group: {
        _id: null,
        totalCases: { $sum: 1 },
        openCases: { $sum: { $cond: [{ $eq: ['$status', 'Open'] }, 1, 0] } },
        inProgressCases: { $sum: { $cond: [{ $eq: ['$status', 'In Progress'] }, 1, 0] } },
        underReviewCases: { $sum: { $cond: [{ $eq: ['$status', 'Under Review'] }, 1, 0] } },
        closedCases: { $sum: { $cond: [{ $eq: ['$status', 'Closed'] }, 1, 0] } },
        archivedCases: { $sum: { $cond: [{ $eq: ['$status', 'Archived'] }, 1, 0] } },
        highPriorityCases: {
          $sum: { $cond: [{ $in: ['$priority', ['High', 'Critical']] }, 1, 0] },
        },
      },
    },
  ]);

  const stats = statsAgg[0]
    ? {
        totalCases: statsAgg[0].totalCases,
        openCases: statsAgg[0].openCases,
        inProgressCases: statsAgg[0].inProgressCases,
        underReviewCases: statsAgg[0].underReviewCases,
        closedCases: statsAgg[0].closedCases,
        archivedCases: statsAgg[0].archivedCases,
        highPriorityCases: statsAgg[0].highPriorityCases,
      }
    : {
        totalCases: 0,
        openCases: 0,
        inProgressCases: 0,
        underReviewCases: 0,
        closedCases: 0,
        archivedCases: 0,
        highPriorityCases: 0,
      };

  const page = Math.max(Number.parseInt(queryParams.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(queryParams.limit, 10) || 10, 1), 100);
  const skip = (page - 1) * limit;

  const filter = { ...baseMatch };

  const status = typeof queryParams.status === 'string' ? queryParams.status.trim() : '';
  if (status && status !== 'All') {
    if (!CASE_STATUSES.includes(status)) {
      throw new AppError(`Invalid status filter "${status}".`, 400);
    }
    filter.status = status;
  }

  const priority = typeof queryParams.priority === 'string' ? queryParams.priority.trim() : '';
  if (priority && priority !== 'All') {
    if (!CASE_PRIORITIES.includes(priority)) {
      throw new AppError(`Invalid priority filter "${priority}".`, 400);
    }
    filter.priority = priority;
  }

  const search = typeof queryParams.search === 'string' ? queryParams.search.trim() : '';
  if (search) {
    const escaped = escapeRegex(search);
    filter.$or = [
      { caseId: { $regex: escaped, $options: 'i' } },
      { title: { $regex: escaped, $options: 'i' } },
      { 'wallets.walletAddress': { $regex: escaped, $options: 'i' } },
    ];
  }

  const sortBy = queryParams.sortBy === 'updatedAt' ? 'updatedAt' : 'createdAt';
  const sortDir = queryParams.order === 'asc' ? 1 : -1;

  const [total, docs] = await Promise.all([
    InvestigationCase.countDocuments(filter),
    InvestigationCase.find(filter)
      .sort({ [sortBy]: sortDir })
      .skip(skip)
      .limit(limit)
      .lean(),
  ]);

  const items = docs.map((doc) => {
    const activeNoteCount = (doc.notes || []).filter((n) => !n.isDeleted).length;
    return {
      id: doc._id.toString(),
      caseId: doc.caseId,
      title: doc.title,
      description: doc.description,
      investigationObjective: doc.investigationObjective,
      blockchainNetworks: doc.blockchainNetworks || ['ethereum'],
      priority: doc.priority,
      status: doc.status,
      createdByName: doc.createdByName || 'Investigator',
      counts: {
        wallets: (doc.wallets || []).length,
        transactions: (doc.transactions || []).length,
        fundFlows: (doc.fundFlowReferences || []).length,
        relationships: (doc.relationshipAnalysisReferences || []).length,
        contracts: (doc.contractAnalysisReferences || []).length,
        evidence: (doc.evidence || []).length,
        notes: activeNoteCount,
      },
      walletAddresses: (doc.wallets || []).map((w) => w.walletAddress),
      createdAt: new Date(doc.createdAt).toISOString(),
      updatedAt: new Date(doc.updatedAt).toISOString(),
      archivedAt: doc.archivedAt ? new Date(doc.archivedAt).toISOString() : null,
    };
  });

  return {
    stats,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    items,
  };
}

async function getCaseDetails(caseIdParam, userId) {
  const caseDoc = await findOwnedCase(caseIdParam, userId);
  return enrichCaseDocument(caseDoc, userId);
}

async function updateCaseDetails(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const changes = [];

  if (payload.title !== undefined) {
    const title = sanitizeText(payload.title, 160);
    if (title.length < 3) throw new AppError('Case title must be at least 3 characters.', 400);
    if (title !== caseDoc.title) {
      caseDoc.title = title;
      changes.push('title');
    }
  }
  if (payload.description !== undefined) {
    const description = sanitizeText(payload.description, 4000);
    if (description.length < 5) {
      throw new AppError('Case description must be at least 5 characters.', 400);
    }
    if (description !== caseDoc.description) {
      caseDoc.description = description;
      changes.push('description');
    }
  }
  if (payload.investigationObjective !== undefined) {
    const obj = sanitizeText(payload.investigationObjective, 2000);
    if (obj.length < 3) {
      throw new AppError('Investigation objective must be at least 3 characters.', 400);
    }
    if (obj !== caseDoc.investigationObjective) {
      caseDoc.investigationObjective = obj;
      changes.push('investigation objective');
    }
  }
  if (payload.blockchainNetworks !== undefined || payload.blockchainNetwork !== undefined) {
    const netResult = normalizeBlockchainNetworks(
      payload.blockchainNetworks ?? payload.blockchainNetwork
    );
    if (!netResult.valid) throw new AppError(netResult.error, 400);
    caseDoc.blockchainNetworks = netResult.networks;
    changes.push('blockchain networks');
  }

  let priorityChanged = null;
  if (payload.priority !== undefined && payload.priority !== caseDoc.priority) {
    if (!CASE_PRIORITIES.includes(payload.priority)) {
      throw new AppError(`Invalid priority. Supported: ${CASE_PRIORITIES.join(', ')}`, 400);
    }
    priorityChanged = { from: caseDoc.priority, to: payload.priority };
    caseDoc.priority = payload.priority;
  }

  let statusChanged = null;
  if (payload.status !== undefined && payload.status !== caseDoc.status) {
    if (!CASE_STATUSES.includes(payload.status)) {
      throw new AppError(`Invalid status. Supported: ${CASE_STATUSES.join(', ')}`, 400);
    }
    statusChanged = { from: caseDoc.status, to: payload.status };
    caseDoc.status = payload.status;
    caseDoc.archivedAt = payload.status === 'Archived' ? new Date() : null;
  }

  await caseDoc.save();

  if (changes.length > 0) {
    await recordActivity({
      caseDoc,
      user,
      eventType: 'Case Updated',
      description: `Updated case details (${changes.join(', ')}).`,
      relatedEntityType: 'InvestigationCase',
      relatedEntityId: caseDoc.caseId,
    });
  }
  if (priorityChanged) {
    await recordActivity({
      caseDoc,
      user,
      eventType: 'Priority Changed',
      description: `Priority changed from ${priorityChanged.from} to ${priorityChanged.to}.`,
      relatedEntityType: 'InvestigationCase',
      relatedEntityId: caseDoc.caseId,
      metadata: priorityChanged,
    });
  }
  if (statusChanged) {
    await recordActivity({
      caseDoc,
      user,
      eventType: statusChanged.to === 'Archived' ? 'Case Archived' : 'Status Changed',
      description:
        statusChanged.to === 'Archived'
          ? `Case archived (previous status: ${statusChanged.from}).`
          : `Status changed from ${statusChanged.from} to ${statusChanged.to}.`,
      relatedEntityType: 'InvestigationCase',
      relatedEntityId: caseDoc.caseId,
      metadata: statusChanged,
    });
  }

  return enrichCaseDocument(caseDoc, user._id);
}

async function updateCaseStatus(caseIdParam, user, nextStatus) {
  if (!CASE_STATUSES.includes(nextStatus)) {
    throw new AppError(`Invalid status. Supported: ${CASE_STATUSES.join(', ')}`, 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const previousStatus = caseDoc.status;
  if (previousStatus === nextStatus) {
    return enrichCaseDocument(caseDoc, user._id);
  }

  caseDoc.status = nextStatus;
  caseDoc.archivedAt = nextStatus === 'Archived' ? new Date() : null;
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: nextStatus === 'Archived' ? 'Case Archived' : 'Status Changed',
    description:
      nextStatus === 'Archived'
        ? `Case archived (previous status: ${previousStatus}).`
        : `Case status changed from ${previousStatus} to ${nextStatus}.`,
    relatedEntityType: 'InvestigationCase',
    relatedEntityId: caseDoc.caseId,
    metadata: { from: previousStatus, to: nextStatus },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function updateCasePriority(caseIdParam, user, nextPriority) {
  if (!CASE_PRIORITIES.includes(nextPriority)) {
    throw new AppError(`Invalid priority. Supported: ${CASE_PRIORITIES.join(', ')}`, 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const previousPriority = caseDoc.priority;
  if (previousPriority === nextPriority) {
    return enrichCaseDocument(caseDoc, user._id);
  }

  caseDoc.priority = nextPriority;
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Priority Changed',
    description: `Case priority changed from ${previousPriority} to ${nextPriority}.`,
    relatedEntityType: 'InvestigationCase',
    relatedEntityId: caseDoc.caseId,
    metadata: { from: previousPriority, to: nextPriority },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function deleteCase(caseIdParam, user) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  caseDoc.isDeleted = true;
  caseDoc.deletedAt = new Date();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Case Deleted',
    description: `Investigation case ${caseDoc.caseId} was deleted by investigator.`,
    relatedEntityType: 'InvestigationCase',
    relatedEntityId: caseDoc.caseId,
  });

  return { caseId: caseDoc.caseId, deleted: true };
}

async function addWalletToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const blockchain = (payload.blockchain || payload.chain || 'ethereum').trim().toLowerCase();
  const validation = isValidWalletAddress(payload.walletAddress, blockchain);
  if (!validation.valid) {
    throw new AppError(validation.error, 400);
  }

  const label = payload.investigationLabel || 'Unverified Wallet';
  if (!WALLET_LABELS.includes(label)) {
    throw new AppError(`Invalid wallet investigation label. Supported: ${WALLET_LABELS.join(', ')}`, 400);
  }

  const duplicate = (caseDoc.wallets || []).some(
    (w) =>
      w.walletAddress.toLowerCase() === validation.normalized &&
      w.blockchain === blockchain
  );
  if (duplicate) {
    throw new AppError(
      'This wallet address is already attached to this investigation case for the selected blockchain.',
      409
    );
  }

  // Link to an existing WalletAnalysis owned by the user if available (never fabricate one)
  let linkedAnalysisId = null;
  if (payload.linkedAnalysisId && isValidObjectId(payload.linkedAnalysisId)) {
    const ownedAnalysis = await WalletAnalysis.findOne({
      _id: payload.linkedAnalysisId,
      userId: user._id,
    })
      .select('_id')
      .lean();
    if (ownedAnalysis) linkedAnalysisId = ownedAnalysis._id;
  } else {
    const latestAnalysis = await WalletAnalysis.findOne({
      userId: user._id,
      walletAddress: validation.normalized,
      blockchain,
    })
      .sort({ createdAt: -1 })
      .select('_id')
      .lean();
    if (latestAnalysis) linkedAnalysisId = latestAnalysis._id;
  }

  caseDoc.wallets.push({
    walletAddress: validation.normalized,
    blockchain,
    investigationLabel: label,
    description: sanitizeText(payload.description || '', 1000),
    linkedAnalysisId,
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const addedWallet = caseDoc.wallets[caseDoc.wallets.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Wallet Added',
    description: `Attached wallet ${validation.normalized} (${blockchain.toUpperCase()}) labeled "${label}".`,
    relatedEntityType: 'Wallet',
    relatedEntityId: addedWallet._id.toString(),
    metadata: {
      walletAddress: validation.normalized,
      blockchain,
      investigationLabel: label,
    },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function removeWalletFromCase(caseIdParam, user, walletId) {
  if (!isValidObjectId(walletId)) {
    throw new AppError('Invalid case wallet ID format.', 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target = caseDoc.wallets.id(walletId);
  if (!target) {
    throw new AppError('Attached wallet not found in this case.', 404);
  }

  const removedAddr = target.walletAddress;
  const removedChain = target.blockchain;
  target.deleteOne();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Wallet Removed',
    description: `Removed wallet ${removedAddr} (${removedChain.toUpperCase()}) from case.`,
    relatedEntityType: 'Wallet',
    relatedEntityId: walletId,
    metadata: { walletAddress: removedAddr, blockchain: removedChain },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function addTransactionToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const blockchain = (payload.blockchain || payload.chain || 'ethereum').trim().toLowerCase();
  const validation = isValidTransactionHash(payload.transactionHash, blockchain);
  if (!validation.valid) {
    throw new AppError(validation.error, 400);
  }

  const duplicate = (caseDoc.transactions || []).some(
    (t) =>
      t.transactionHash.toLowerCase() === validation.normalized &&
      t.blockchain === blockchain
  );
  if (duplicate) {
    throw new AppError(
      'This transaction hash is already attached to this investigation case for the selected blockchain.',
      409
    );
  }

  const rawLinkedIds = Array.isArray(payload.linkedWalletIds) ? payload.linkedWalletIds : [];
  const validLinkedWalletIds = [];
  const linkedWalletAddresses = [];
  for (const wId of rawLinkedIds) {
    if (!isValidObjectId(String(wId))) continue;
    const match = caseDoc.wallets.id(String(wId));
    if (match) {
      validLinkedWalletIds.push(match._id);
      linkedWalletAddresses.push(match.walletAddress);
    }
  }

  // Try resolving transaction details:
  // 1) From user's already-indexed Transaction documents in MongoDB
  let resolvedTx = null;
  let providerSource = null;

  const userAnalysisIds = await WalletAnalysis.find({
    userId: user._id,
    blockchain,
  })
    .distinct('_id');

  if (userAnalysisIds.length > 0) {
    const dbTx = await Transaction.findOne({
      analysisId: { $in: userAnalysisIds },
      transactionHash: validation.normalized,
    }).lean();

    if (dbTx) {
      resolvedTx = {
        fromAddress: dbTx.fromAddress,
        toAddress: dbTx.toAddress,
        value: dbTx.value,
        assetSymbol: blockchain === 'polygon' ? 'POL' : blockchain === 'bsc' ? 'BNB' : 'ETH',
        timestamp: dbTx.timestamp,
        status: dbTx.status || 'confirmed',
        blockNumber: dbTx.blockNumber,
      };
      providerSource = 'local_analysis_db';
    }
  }

  // 2) Otherwise query existing live blockchain provider integration
  if (!resolvedTx) {
    const providerResult = await fetchTransactionByHash(validation.normalized, blockchain);
    if (providerResult.available && providerResult.transaction) {
      resolvedTx = providerResult.transaction;
      providerSource = providerResult.provider || 'blockchain_provider';
    }
  }

  const detailsAvailable = Boolean(resolvedTx);
  caseDoc.transactions.push({
    transactionHash: validation.normalized,
    blockchain,
    description: sanitizeText(payload.description || '', 1000),
    linkedWalletIds: validLinkedWalletIds,
    linkedWalletAddresses,
    fromAddress: resolvedTx?.fromAddress ?? null,
    toAddress: resolvedTx?.toAddress ?? null,
    value: resolvedTx?.value !== undefined && resolvedTx?.value !== null ? resolvedTx.value : null,
    assetSymbol: resolvedTx?.assetSymbol ?? null,
    timestamp: resolvedTx?.timestamp ? new Date(resolvedTx.timestamp) : null,
    status: resolvedTx?.status || 'unavailable',
    blockNumber:
      resolvedTx?.blockNumber !== undefined && resolvedTx?.blockNumber !== null
        ? resolvedTx.blockNumber
        : null,
    detailsAvailable,
    retrievalStatus: detailsAvailable ? 'retrieved' : 'unavailable_reference_only',
    providerSource,
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const addedTx = caseDoc.transactions[caseDoc.transactions.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Transaction Attached',
    description: detailsAvailable
      ? `Attached transaction ${validation.normalized} (${blockchain.toUpperCase()}) with retrieved on-chain metadata.`
      : `Attached transaction ${validation.normalized} (${blockchain.toUpperCase()}) as reference-only (on-chain details unavailable).`,
    relatedEntityType: 'Transaction',
    relatedEntityId: addedTx._id.toString(),
    metadata: {
      transactionHash: validation.normalized,
      blockchain,
      detailsAvailable,
    },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function removeTransactionFromCase(caseIdParam, user, transactionId) {
  if (!isValidObjectId(transactionId)) {
    throw new AppError('Invalid case transaction ID format.', 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target = caseDoc.transactions.id(transactionId);
  if (!target) {
    throw new AppError('Attached transaction not found in this case.', 404);
  }

  const removedHash = target.transactionHash;
  const removedChain = target.blockchain;
  target.deleteOne();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Transaction Removed',
    description: `Removed transaction reference ${removedHash} (${removedChain.toUpperCase()}) from case.`,
    relatedEntityType: 'Transaction',
    relatedEntityId: transactionId,
    metadata: { transactionHash: removedHash, blockchain: removedChain },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function addNoteToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const content = sanitizeText(payload.content, 5000);
  if (!content) {
    throw new AppError('Investigation note content is required.', 400);
  }

  const category = payload.category || 'General Observation';
  if (!NOTE_CATEGORIES.includes(category)) {
    throw new AppError(`Invalid note category. Supported: ${NOTE_CATEGORIES.join(', ')}`, 400);
  }

  const nextSeq = (caseDoc.noteSequence || caseDoc.notes.length) + 1;
  caseDoc.noteSequence = nextSeq;
  const noteCode = `NOTE-${String(nextSeq).padStart(3, '0')}`;
  const authorName = user.fullName || user.email || 'Investigator';

  const linkedWallets = Array.isArray(payload.linkedWallets)
    ? payload.linkedWallets.map((w) => String(w).trim().toLowerCase()).filter(Boolean)
    : [];
  const linkedTransactions = Array.isArray(payload.linkedTransactions)
    ? payload.linkedTransactions.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : [];
  const linkedFundFlowIds = Array.isArray(payload.linkedFundFlowIds)
    ? payload.linkedFundFlowIds.map((f) => String(f).trim()).filter(Boolean)
    : [];

  caseDoc.notes.push({
    noteCode,
    content,
    category,
    authorType: 'investigator',
    linkedWallets,
    linkedTransactions,
    linkedFundFlowIds,
    createdBy: user._id,
    createdByName: authorName,
    history: [
      {
        action: 'created',
        previousContent: null,
        newContent: content,
        previousCategory: null,
        newCategory: category,
        editedBy: user._id,
        editedByName: authorName,
        timestamp: new Date(),
      },
    ],
  });

  await caseDoc.save();
  const addedNote = caseDoc.notes[caseDoc.notes.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Investigation Note Added',
    description: `Added investigation note ${noteCode} [${category}].`,
    relatedEntityType: 'InvestigationNote',
    relatedEntityId: addedNote._id.toString(),
    metadata: { noteCode, category },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

function findNoteSubdoc(caseDoc, noteIdParam) {
  const byId = isValidObjectId(noteIdParam) ? caseDoc.notes.id(noteIdParam) : null;
  if (byId) return byId;
  return (caseDoc.notes || []).find((n) => n.noteCode === noteIdParam) || null;
}

async function updateNoteInCase(caseIdParam, user, noteIdParam, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const note = findNoteSubdoc(caseDoc, noteIdParam);
  if (!note || note.isDeleted) {
    throw new AppError('Investigation note not found.', 404);
  }
  if (note.createdBy.toString() !== user._id.toString()) {
    throw new AppError('You can only edit your own investigation notes.', 403);
  }

  const nextContent =
    payload.content !== undefined ? sanitizeText(payload.content, 5000) : note.content;
  if (!nextContent) {
    throw new AppError('Investigation note content cannot be empty.', 400);
  }

  const nextCategory = payload.category || note.category;
  if (!NOTE_CATEGORIES.includes(nextCategory)) {
    throw new AppError(`Invalid note category. Supported: ${NOTE_CATEGORIES.join(', ')}`, 400);
  }

  const authorName = user.fullName || user.email || 'Investigator';
  note.history.push({
    action: 'edited',
    previousContent: note.content,
    newContent: nextContent,
    previousCategory: note.category,
    newCategory: nextCategory,
    editedBy: user._id,
    editedByName: authorName,
    timestamp: new Date(),
  });

  note.content = nextContent;
  note.category = nextCategory;

  if (Array.isArray(payload.linkedWallets)) {
    note.linkedWallets = payload.linkedWallets
      .map((w) => String(w).trim().toLowerCase())
      .filter(Boolean);
  }
  if (Array.isArray(payload.linkedTransactions)) {
    note.linkedTransactions = payload.linkedTransactions
      .map((t) => String(t).trim().toLowerCase())
      .filter(Boolean);
  }
  if (Array.isArray(payload.linkedFundFlowIds)) {
    note.linkedFundFlowIds = payload.linkedFundFlowIds
      .map((f) => String(f).trim())
      .filter(Boolean);
  }

  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Investigation Note Updated',
    description: `Edited investigation note ${note.noteCode} (audit history preserved).`,
    relatedEntityType: 'InvestigationNote',
    relatedEntityId: note._id.toString(),
    metadata: { noteCode: note.noteCode, category: note.category },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function deleteNoteInCase(caseIdParam, user, noteIdParam) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const note = findNoteSubdoc(caseDoc, noteIdParam);
  if (!note || note.isDeleted) {
    throw new AppError('Investigation note not found.', 404);
  }
  if (note.createdBy.toString() !== user._id.toString()) {
    throw new AppError('You can only delete your own investigation notes.', 403);
  }

  const authorName = user.fullName || user.email || 'Investigator';
  note.history.push({
    action: 'deleted',
    previousContent: note.content,
    newContent: null,
    previousCategory: note.category,
    newCategory: null,
    editedBy: user._id,
    editedByName: authorName,
    timestamp: new Date(),
  });
  note.isDeleted = true;
  note.deletedAt = new Date();

  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Investigation Note Deleted',
    description: `Soft-deleted investigation note ${note.noteCode} (audit record preserved).`,
    relatedEntityType: 'InvestigationNote',
    relatedEntityId: note._id.toString(),
    metadata: { noteCode: note.noteCode },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function attachFundFlowToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const traceId = String(payload.traceId || '').trim();
  if (!isValidObjectId(traceId)) {
    throw new AppError('Invalid fund flow trace ID format.', 400);
  }

  const trace = await FundFlowTrace.findById(traceId).select('userId sourceWallet destinationWallet blockchain').lean();
  if (!trace) {
    throw new AppError('Fund flow analysis record not found.', 404);
  }
  if (trace.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to attach this fund flow analysis.', 403);
  }

  const exists = (caseDoc.fundFlowReferences || []).some(
    (r) => r.traceId.toString() === traceId
  );
  if (exists) {
    throw new AppError('This fund flow analysis is already linked to this case.', 409);
  }

  caseDoc.fundFlowReferences.push({
    traceId: trace._id,
    notes: sanitizeText(payload.notes || '', 1000),
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const addedRef = caseDoc.fundFlowReferences[caseDoc.fundFlowReferences.length - 1];

  // Keep two-way linkedCaseIds synchronized on the referenced FundFlowTrace / multi-hop investigation
  await FundFlowTrace.updateOne(
    { _id: trace._id, userId: user._id },
    { $addToSet: { linkedCaseIds: caseDoc.caseId } }
  ).catch(() => {});

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Fund Flow Linked',
    description: `Linked fund flow trace ${traceId} (source: ${trace.sourceWallet}).`,
    relatedEntityType: 'FundFlowTrace',
    relatedEntityId: addedRef._id.toString(),
    metadata: { traceId, sourceWallet: trace.sourceWallet, blockchain: trace.blockchain },
  });

  try {
    const { notifyInvestigationUpdated } = require('./notificationService');
    await notifyInvestigationUpdated({
      userId: user._id,
      caseDoc,
      actionTitle: 'Investigation Case Updated',
      actionMessage: `Linked fund flow / multi-hop analysis to case ${caseDoc.caseId}.`,
      eventKey: `ff:${traceId}`,
    });
  } catch (notifErr) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Notification Error] Investigation update notification failed:', notifErr.message);
    }
  }

  return enrichCaseDocument(caseDoc, user._id);
}

async function removeFundFlowFromCase(caseIdParam, user, refId) {
  if (!isValidObjectId(refId)) {
    throw new AppError('Invalid fund flow reference ID format.', 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target =
    caseDoc.fundFlowReferences.id(refId) ||
    caseDoc.fundFlowReferences.find((r) => r.traceId.toString() === refId);
  if (!target) {
    throw new AppError('Linked fund flow reference not found in this case.', 404);
  }
  const traceId = target.traceId.toString();
  target.deleteOne();
  await caseDoc.save();

  await FundFlowTrace.updateOne(
    { _id: traceId, userId: user._id },
    { $pull: { linkedCaseIds: caseDoc.caseId } }
  ).catch(() => {});

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Fund Flow Unlinked',
    description: `Removed fund flow trace reference ${traceId} from case.`,
    relatedEntityType: 'FundFlowTrace',
    relatedEntityId: traceId,
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function attachRelationshipToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const relId = String(payload.relationshipAnalysisId || payload.analysisId || '').trim();
  if (!isValidObjectId(relId)) {
    throw new AppError('Invalid wallet relationship analysis ID format.', 400);
  }

  const relDoc = await WalletRelationshipAnalysis.findById(relId)
    .select('userId rootWalletAddress blockchain analysisDepth')
    .lean();
  if (!relDoc) {
    throw new AppError('Wallet relationship analysis record not found.', 404);
  }
  if (relDoc.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to attach this relationship analysis.', 403);
  }

  const exists = (caseDoc.relationshipAnalysisReferences || []).some(
    (r) => r.relationshipAnalysisId.toString() === relId
  );
  if (exists) {
    throw new AppError('This wallet relationship analysis is already linked to this case.', 409);
  }

  caseDoc.relationshipAnalysisReferences.push({
    relationshipAnalysisId: relDoc._id,
    notes: sanitizeText(payload.notes || '', 1000),
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const addedRef =
    caseDoc.relationshipAnalysisReferences[caseDoc.relationshipAnalysisReferences.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Relationship Analysis Linked',
    description: `Linked wallet relationship analysis ${relId} (root: ${relDoc.rootWalletAddress}, depth ${relDoc.analysisDepth}).`,
    relatedEntityType: 'WalletRelationshipAnalysis',
    relatedEntityId: addedRef._id.toString(),
    metadata: {
      relationshipAnalysisId: relId,
      rootWalletAddress: relDoc.rootWalletAddress,
      blockchain: relDoc.blockchain,
    },
  });

  try {
    const { notifyInvestigationUpdated } = require('./notificationService');
    await notifyInvestigationUpdated({
      userId: user._id,
      caseDoc,
      actionTitle: 'Investigation Case Updated',
      actionMessage: `Linked wallet relationship analysis to case ${caseDoc.caseId}.`,
      eventKey: `rel:${relId}`,
    });
  } catch (notifErr) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Notification Error] Investigation update notification failed:', notifErr.message);
    }
  }

  return enrichCaseDocument(caseDoc, user._id);
}

async function removeRelationshipFromCase(caseIdParam, user, refId) {
  if (!isValidObjectId(refId)) {
    throw new AppError('Invalid relationship reference ID format.', 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target =
    caseDoc.relationshipAnalysisReferences.id(refId) ||
    caseDoc.relationshipAnalysisReferences.find(
      (r) => r.relationshipAnalysisId.toString() === refId
    );
  if (!target) {
    throw new AppError('Linked relationship analysis reference not found in this case.', 404);
  }
  const relId = target.relationshipAnalysisId.toString();
  target.deleteOne();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Relationship Analysis Unlinked',
    description: `Removed wallet relationship analysis reference ${relId} from case.`,
    relatedEntityType: 'WalletRelationshipAnalysis',
    relatedEntityId: relId,
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function attachContractToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const contractAnalysisId = String(payload.contractAnalysisId || payload.analysisId || '').trim();
  if (!isValidObjectId(contractAnalysisId)) {
    throw new AppError('Invalid smart contract analysis ID format.', 400);
  }

  const caDoc = await ContractAnalysis.findById(contractAnalysisId)
    .select('userId normalizedAddress blockchain riskCategory')
    .lean();
  if (!caDoc) {
    throw new AppError('Smart contract analysis record not found.', 404);
  }
  if (caDoc.userId.toString() !== user._id.toString()) {
    throw new AppError('You do not have permission to attach this smart contract analysis.', 403);
  }

  const exists = (caseDoc.contractAnalysisReferences || []).some(
    (r) => r.contractAnalysisId.toString() === contractAnalysisId
  );
  if (exists) {
    throw new AppError('This smart contract analysis is already linked to this case.', 409);
  }

  caseDoc.contractAnalysisReferences.push({
    contractAnalysisId: caDoc._id,
    notes: sanitizeText(payload.notes || '', 1000),
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const addedRef =
    caseDoc.contractAnalysisReferences[caseDoc.contractAnalysisReferences.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Contract Analysis Linked',
    description: `Linked smart contract analysis ${contractAnalysisId} (${caDoc.normalizedAddress}, ${caDoc.riskCategory}).`,
    relatedEntityType: 'ContractAnalysis',
    relatedEntityId: addedRef._id.toString(),
    metadata: {
      contractAnalysisId,
      contractAddress: caDoc.normalizedAddress,
      blockchain: caDoc.blockchain,
    },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function removeContractFromCase(caseIdParam, user, refId) {
  if (!isValidObjectId(refId)) {
    throw new AppError('Invalid smart contract reference ID format.', 400);
  }
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target =
    caseDoc.contractAnalysisReferences.id(refId) ||
    caseDoc.contractAnalysisReferences.find(
      (r) => r.contractAnalysisId.toString() === refId
    );
  if (!target) {
    throw new AppError('Linked smart contract analysis reference not found in this case.', 404);
  }
  const contractAnalysisId = target.contractAnalysisId.toString();
  target.deleteOne();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Contract Analysis Unlinked',
    description: `Removed smart contract analysis reference ${contractAnalysisId} from case.`,
    relatedEntityType: 'ContractAnalysis',
    relatedEntityId: contractAnalysisId,
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function verifyReferenceOwnership(evidenceType, referenceId, caseDoc, userId) {
  if (evidenceType === 'Wallet Analysis') {
    if (!isValidObjectId(referenceId)) throw new AppError('Invalid WalletAnalysis referenceId.', 400);
    const doc = await WalletAnalysis.findById(referenceId).select('userId').lean();
    if (!doc) throw new AppError('Referenced wallet analysis not found.', 404);
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to reference this wallet analysis.', 403);
    }
    return;
  }
  if (evidenceType === 'Fund Flow Analysis') {
    if (!isValidObjectId(referenceId)) throw new AppError('Invalid FundFlowTrace referenceId.', 400);
    const doc = await FundFlowTrace.findById(referenceId).select('userId').lean();
    if (!doc) throw new AppError('Referenced fund flow analysis not found.', 404);
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to reference this fund flow analysis.', 403);
    }
    return;
  }
  if (evidenceType === 'Wallet Relationship Analysis') {
    if (!isValidObjectId(referenceId)) throw new AppError('Invalid WalletRelationshipAnalysis referenceId.', 400);
    const doc = await WalletRelationshipAnalysis.findById(referenceId).select('userId').lean();
    if (!doc) throw new AppError('Referenced wallet relationship analysis not found.', 404);
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to reference this relationship analysis.', 403);
    }
    return;
  }
  if (evidenceType === 'Smart Contract Analysis') {
    if (!isValidObjectId(referenceId)) throw new AppError('Invalid ContractAnalysis referenceId.', 400);
    const doc = await ContractAnalysis.findById(referenceId).select('userId').lean();
    if (!doc) throw new AppError('Referenced smart contract analysis not found.', 404);
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to reference this contract analysis.', 403);
    }
    return;
  }
  if (evidenceType === 'XAI Explanation') {
    if (!isValidObjectId(referenceId)) throw new AppError('Invalid XAIExplanation referenceId.', 400);
    const doc = await XAIExplanation.findById(referenceId).select('userId').lean();
    if (!doc) throw new AppError('Referenced XAI explanation not found.', 404);
    if (doc.userId.toString() !== userId.toString()) {
      throw new AppError('You do not have permission to reference this XAI explanation.', 403);
    }
    return;
  }
  if (evidenceType === 'Transaction') {
    const txMatch = (caseDoc.transactions || []).find(
      (t) =>
        t._id.toString() === referenceId ||
        t.transactionHash.toLowerCase() === referenceId.toLowerCase()
    );
    if (!txMatch) {
      throw new AppError('Referenced transaction must be attached to this case first.', 404);
    }
    return;
  }
  if (evidenceType === 'Investigation Note') {
    const noteMatch = (caseDoc.notes || []).find(
      (n) => !n.isDeleted && (n._id.toString() === referenceId || n.noteCode === referenceId)
    );
    if (!noteMatch) {
      throw new AppError('Referenced investigation note not found in this case.', 404);
    }
  }
}

async function addEvidenceToCase(caseIdParam, user, payload) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const evidenceType = String(payload.evidenceType || '').trim();
  if (!EVIDENCE_TYPES.includes(evidenceType)) {
    throw new AppError(`Invalid evidenceType. Supported: ${EVIDENCE_TYPES.join(', ')}`, 400);
  }

  const referenceId = sanitizeText(String(payload.referenceId || ''), 200);
  if (!referenceId) {
    throw new AppError('referenceId is required.', 400);
  }

  const title = sanitizeText(payload.title || '', 200);
  if (title.length < 2) {
    throw new AppError('Evidence title is required (min 2 characters).', 400);
  }

  const sourceModule = sanitizeText(payload.sourceModule || evidenceType, 120);
  const description = sanitizeText(payload.description || '', 2000);

  await verifyReferenceOwnership(evidenceType, referenceId, caseDoc, user._id);

  const duplicate = (caseDoc.evidence || []).some(
    (e) =>
      e.evidenceType === evidenceType &&
      e.referenceId.toLowerCase() === referenceId.toLowerCase()
  );
  if (duplicate) {
    throw new AppError('This evidence reference is already linked to this case.', 409);
  }

  const nextSeq = (caseDoc.evidenceSequence || caseDoc.evidence.length) + 1;
  caseDoc.evidenceSequence = nextSeq;
  const evidenceCode = `EVD-${String(nextSeq).padStart(3, '0')}`;

  caseDoc.evidence.push({
    evidenceCode,
    evidenceType,
    referenceId,
    title,
    description,
    sourceModule,
    addedBy: user._id,
    addedAt: new Date(),
  });

  await caseDoc.save();
  const added = caseDoc.evidence[caseDoc.evidence.length - 1];

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Evidence Added',
    description: `Linked evidence ${evidenceCode} (${evidenceType}: "${title}").`,
    relatedEntityType: 'Evidence',
    relatedEntityId: added._id.toString(),
    metadata: { evidenceCode, evidenceType, referenceId },
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function listCaseEvidence(caseIdParam, userId, queryParams = {}) {
  const caseDoc = await findOwnedCase(caseIdParam, userId);
  const userObjId = new mongoose.Types.ObjectId(userId);
  let items = await Promise.all(
    (caseDoc.evidence || []).map((ev) => resolveEvidenceReference(ev, caseDoc, userObjId))
  );

  const evidenceType = typeof queryParams.evidenceType === 'string' ? queryParams.evidenceType.trim() : '';
  if (evidenceType && evidenceType !== 'All') {
    items = items.filter((item) => item.evidenceType === evidenceType);
  }

  const search = typeof queryParams.search === 'string' ? queryParams.search.trim().toLowerCase() : '';
  if (search) {
    items = items.filter(
      (item) =>
        item.evidenceId.toLowerCase().includes(search) ||
        item.title.toLowerCase().includes(search) ||
        item.description.toLowerCase().includes(search) ||
        item.referenceId.toLowerCase().includes(search) ||
        item.sourceModule.toLowerCase().includes(search)
    );
  }

  return items;
}

async function removeEvidenceFromCase(caseIdParam, user, evidenceIdParam) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const target = isValidObjectId(evidenceIdParam)
    ? caseDoc.evidence.id(evidenceIdParam)
    : (caseDoc.evidence || []).find((e) => e.evidenceCode === evidenceIdParam);

  if (!target) {
    throw new AppError('Evidence link not found in this case.', 404);
  }

  const evidenceCode = target.evidenceCode;
  const title = target.title;
  target.deleteOne();
  await caseDoc.save();

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Evidence Removed',
    description: `Removed evidence link ${evidenceCode} ("${title}") from case.`,
    relatedEntityType: 'Evidence',
    relatedEntityId: evidenceIdParam,
  });

  return enrichCaseDocument(caseDoc, user._id);
}

async function getCaseActivity(caseIdParam, userId, queryParams = {}) {
  const caseDoc = await findOwnedCase(caseIdParam, userId);
  const limit = Math.min(Math.max(Number.parseInt(queryParams.limit, 10) || 100, 1), 500);

  const events = await InvestigationActivity.find({
    caseObjectId: caseDoc._id,
    userId: new mongoose.Types.ObjectId(userId),
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();

  return events.map((ev) => ({
    id: ev._id.toString(),
    caseId: ev.caseId,
    eventType: ev.eventType,
    description: ev.description,
    user: ev.createdByName || 'Investigator',
    relatedEntityType: ev.relatedEntityType || null,
    relatedEntityId: ev.relatedEntityId || null,
    metadata: ev.metadata || {},
    timestamp: new Date(ev.createdAt).toISOString(),
  }));
}

module.exports = {
  createCase,
  listCases,
  getCaseDetails,
  updateCaseDetails,
  updateCaseStatus,
  updateCasePriority,
  deleteCase,
  addWalletToCase,
  removeWalletFromCase,
  addTransactionToCase,
  removeTransactionFromCase,
  addNoteToCase,
  updateNoteInCase,
  deleteNoteInCase,
  attachFundFlowToCase,
  removeFundFlowFromCase,
  attachRelationshipToCase,
  removeRelationshipFromCase,
  attachContractToCase,
  removeContractFromCase,
  addEvidenceToCase,
  listCaseEvidence,
  removeEvidenceFromCase,
  getCaseActivity,
  findOwnedCase,
  enrichCaseDocument,
  recordActivity,
};
