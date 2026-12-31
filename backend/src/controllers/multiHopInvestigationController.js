const FundFlowTrace = require('../models/FundFlowTrace');
const { AppError } = require('../middleware/errorMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');
const {
  runAndPersistMultiHopInvestigation,
  findOwnedInvestigation,
  formatInvestigationDocument,
  compareSelectedPaths,
  linkInvestigationToCase,
  expandWalletConnections,
} = require('../services/multiHopInvestigationService');

/**
 * POST /api/multi-hop-investigation/search
 * Execute a bounded multi-hop path investigation and persist results for the authenticated user.
 */
async function searchInvestigation(req, res, next) {
  try {
    const result = await runAndPersistMultiHopInvestigation(
      {
        sourceWallet: req.body.sourceWallet,
        destinationWallet: req.body.destinationWallet,
        network: req.body.network || req.body.blockchain || req.body.chain || 'ethereum',
        maxHops: req.body.maxHops,
        maxPaths: req.body.maxPaths,
        filters: req.body.filters || {},
        startDate: req.body.startDate,
        endDate: req.body.endDate,
        minimumValue: req.body.minimumValue,
        timeRangePreset: req.body.timeRangePreset,
        chronologicalOnly: req.body.chronologicalOnly,
        includeFailedTransactions: req.body.includeFailedTransactions,
        title: req.body.title,
        notes: req.body.notes,
      },
      req.user._id
    );

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/history
 * List authenticated user's multi-hop investigations (saved and recent).
 */
async function listHistory(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const savedOnly = req.query.saved === 'true';
    const network = String(req.query.network || req.query.blockchain || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();

    const query = {
      userId: req.user._id,
      mode: 'multi_hop_investigation',
    };

    if (savedOnly) query.saved = true;
    if (network && SUPPORTED_CHAINS.includes(network)) {
      query.blockchain = network;
    }

    const docs = await FundFlowTrace.find(query)
      .sort({ generatedAt: -1 })
      .limit(limit)
      .select(
        'title notes saved status sourceWallet destinationWallet blockchain filters investigationSummary sharedIntermediaries paths nodes edges linkedCaseIds dataCoverage generatedAt updatedAt'
      )
      .lean();

    let items = docs.map((doc) => ({
      investigationId: doc._id.toString(),
      traceId: doc._id.toString(),
      title: doc.title || null,
      notes: doc.notes || '',
      saved: Boolean(doc.saved),
      status: doc.status || 'completed',
      sourceWallet: doc.sourceWallet,
      destinationWallet: doc.destinationWallet || null,
      blockchain: doc.blockchain,
      maxHops: doc.filters?.maxHops ?? null,
      timeRangePreset: doc.filters?.timeRangePreset || 'custom',
      startDate: doc.filters?.startDate || null,
      endDate: doc.filters?.endDate || null,
      totalPaths: Array.isArray(doc.paths) ? doc.paths.length : 0,
      sharedIntermediaryCount: Array.isArray(doc.sharedIntermediaries)
        ? doc.sharedIntermediaries.length
        : 0,
      uniqueWalletCount: doc.investigationSummary?.totalUniqueWallets ?? (doc.nodes?.length || 0),
      evidenceCount: doc.investigationSummary?.totalSupportingTransactions ?? 0,
      linkedCaseIds: doc.linkedCaseIds || [],
      partialHistory: Boolean(doc.dataCoverage?.partialHistory),
      generatedAt: doc.generatedAt ? new Date(doc.generatedAt).toISOString() : null,
      updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    }));

    if (search) {
      items = items.filter(
        (item) =>
          (item.title && item.title.toLowerCase().includes(search)) ||
          item.sourceWallet.toLowerCase().includes(search) ||
          (item.destinationWallet && item.destinationWallet.toLowerCase().includes(search))
      );
    }

    return res.status(200).json({
      success: true,
      total: items.length,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/:id
 * Retrieve full investigation results (owner only).
 */
async function getInvestigationById(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    return res.status(200).json(formatInvestigationDocument(doc));
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/:id/paths
 * Retrieve discovered paths with pagination, hop filter, chronological filter, and sorting.
 */
async function getInvestigationPaths(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    let paths = Array.isArray(doc.paths) ? [...doc.paths] : [];

    const hopCount = req.query.hopCount ? Number.parseInt(req.query.hopCount, 10) : null;
    if (hopCount && hopCount >= 1 && hopCount <= 5) {
      paths = paths.filter((p) => p.hopCount === hopCount);
    }

    if (req.query.chronologicalOnly === 'true') {
      paths = paths.filter((p) => Boolean(p.isChronologicallyOrdered));
    }

    if (req.query.sharedOnly === 'true') {
      paths = paths.filter((p) => (p.sharedIntermediaryCount || 0) > 0);
    }

    const search = String(req.query.search || '').trim().toLowerCase();
    if (search) {
      paths = paths.filter(
        (p) =>
          p.pathId.toLowerCase().includes(search) ||
          (p.wallets || []).some((w) => w.toLowerCase().includes(search))
      );
    }

    const sortBy = String(req.query.sortBy || 'hops').toLowerCase();
    if (sortBy === 'transactions') {
      paths.sort((a, b) => (b.transactionCount || 0) - (a.transactionCount || 0));
    } else if (sortBy === 'shared') {
      paths.sort((a, b) => (b.sharedIntermediaryCount || 0) - (a.sharedIntermediaryCount || 0));
    } else if (sortBy === 'duration') {
      paths.sort((a, b) => {
        const da = a.chronology?.totalDurationSeconds ?? Number.MAX_SAFE_INTEGER;
        const db = b.chronology?.totalDurationSeconds ?? Number.MAX_SAFE_INTEGER;
        return da - db;
      });
    } else {
      paths.sort((a, b) => (a.hopCount || 0) - (b.hopCount || 0));
    }

    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 15, 1), 100);
    const total = paths.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;
    const items = paths.slice(offset, offset + limit);

    return res.status(200).json({
      success: true,
      investigationId: doc._id.toString(),
      page,
      limit,
      total,
      totalPages,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/:id/paths/:pathId
 * Retrieve a specific path and its full transaction-level evidence references.
 */
async function getInvestigationPathDetail(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    const targetId = String(req.params.pathId || '').trim().toLowerCase();
    const path = (doc.paths || []).find((p) => p.pathId.toLowerCase() === targetId);

    if (!path) {
      return next(new AppError(`Path "${req.params.pathId}" not found in this investigation.`, 404));
    }

    const evidenceIds = new Set(path.evidenceIds || []);
    const evidence = (doc.evidenceReferences || []).filter((ev) => evidenceIds.has(ev.evidenceId));

    return res.status(200).json({
      success: true,
      investigationId: doc._id.toString(),
      blockchain: doc.blockchain,
      path,
      evidence,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/:id/shared-intermediaries
 * Retrieve shared intermediary wallets across discovered paths.
 */
async function getSharedIntermediaries(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    return res.status(200).json({
      success: true,
      investigationId: doc._id.toString(),
      total: Array.isArray(doc.sharedIntermediaries) ? doc.sharedIntermediaries.length : 0,
      items: doc.sharedIntermediaries || [],
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/multi-hop-investigation/:id/compare?pathIds=PATH-001,PATH-002
 * Compare two or more selected paths side by side.
 */
async function comparePaths(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    const rawParam = req.query.pathIds;
    const selectedPathIds = Array.isArray(rawParam)
      ? rawParam.flatMap((v) => String(v).split(','))
      : String(rawParam || '').split(',');

    const cleaned = selectedPathIds.map((s) => s.trim()).filter(Boolean);
    const comparison = compareSelectedPaths(doc.paths || [], cleaned);

    return res.status(200).json({
      success: true,
      investigationId: doc._id.toString(),
      blockchain: doc.blockchain,
      ...comparison,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/multi-hop-investigation/:id/save
 * Save an investigation with custom title and investigator notes.
 */
async function saveInvestigation(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    const title = req.body.title !== undefined ? String(req.body.title).trim().slice(0, 180) : doc.title;
    const notes = req.body.notes !== undefined ? String(req.body.notes).trim().slice(0, 4000) : doc.notes;

    if (!title || title.length < 2) {
      return next(new AppError('Investigation title must be at least 2 characters.', 400));
    }

    doc.title = title;
    doc.notes = notes;
    doc.saved = true;
    await doc.save();

    return res.status(200).json({
      success: true,
      message: 'Investigation saved successfully.',
      investigation: formatInvestigationDocument(doc),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/multi-hop-investigation/:id/link-case
 * Link this investigation to an existing Investigation Case.
 */
async function linkToCase(req, res, next) {
  try {
    const result = await linkInvestigationToCase({
      investigationId: req.params.id,
      caseId: req.body.caseId,
      notes: req.body.notes || '',
      user: req.user,
    });
    return res.status(200).json({
      success: true,
      message: result.alreadyLinked
        ? 'Investigation is already linked to this case.'
        : 'Investigation linked to case successfully.',
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/multi-hop-investigation/expand-wallet
 * Expand direct neighbors for a wallet node inside the interactive network graph.
 */
async function expandWallet(req, res, next) {
  try {
    const data = await expandWalletConnections({
      address: req.body.address,
      blockchain: req.body.network || req.body.blockchain || 'ethereum',
    });
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/multi-hop-investigation/:id
 * Delete a saved multi-hop investigation owned by the authenticated user.
 */
async function deleteInvestigation(req, res, next) {
  try {
    const doc = await findOwnedInvestigation(req.params.id, req.user._id);
    const InvestigationCase = require('../models/InvestigationCase');
    await InvestigationCase.updateMany(
      { userId: req.user._id, 'fundFlowReferences.traceId': doc._id },
      { $pull: { fundFlowReferences: { traceId: doc._id } } }
    ).catch(() => {});
    await FundFlowTrace.deleteOne({ _id: doc._id });
    return res.status(200).json({
      success: true,
      message: 'Multi-hop investigation deleted successfully.',
      investigationId: req.params.id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  searchInvestigation,
  listHistory,
  getInvestigationById,
  getInvestigationPaths,
  getInvestigationPathDetail,
  getSharedIntermediaries,
  comparePaths,
  saveInvestigation,
  linkToCase,
  expandWallet,
  deleteInvestigation,
};
