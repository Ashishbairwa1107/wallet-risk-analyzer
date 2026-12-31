const FundFlowTrace = require('../models/FundFlowTrace');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId, SUPPORTED_CHAINS } = require('../utils/validators');
const {
  traceAndPersistFundFlow,
  formatTraceDocument,
} = require('../services/fundFlowService');

/**
 * POST /api/fund-flow/trace
 * Execute a multi-hop fund flow trace from live blockchain data.
 */
async function traceFundFlow(req, res, next) {
  try {
    const result = await traceAndPersistFundFlow({
      sourceWallet: req.body.sourceWallet,
      destinationWallet: req.body.destinationWallet,
      blockchain: req.body.blockchain || req.body.chain || 'ethereum',
      maxHops: req.body.maxHops,
      startDate: req.body.startDate,
      endDate: req.body.endDate,
      minimumValue: req.body.minimumValue,
      traceDirection: req.body.traceDirection,
      userId: req.user ? req.user._id : null,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/fund-flow/history
 * List saved fund flow traces belonging to the authenticated user.
 */
async function listTraces(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const sourceWallet = (req.query.sourceWallet || '').trim().toLowerCase();
    const blockchain = (req.query.blockchain || '').trim().toLowerCase();
    const mode = (req.query.mode || '').trim().toLowerCase();

    const query = { userId: req.user._id };
    if (sourceWallet) {
      query.sourceWallet = sourceWallet;
    }
    if (blockchain && SUPPORTED_CHAINS.includes(blockchain)) {
      query.blockchain = blockchain;
    }
    if (mode === 'trace' || mode === 'multi_hop_investigation') {
      query.mode = mode;
    }

    const docs = await FundFlowTrace.find(query)
      .sort({ generatedAt: -1 })
      .limit(limit)
      .select(
        'mode title linkedCaseIds sourceWallet destinationWallet blockchain filters nodes edges paths unusualMovements dataCoverage generatedAt'
      )
      .lean();

    const items = docs.map((doc) => ({
      traceId: doc._id.toString(),
      mode: doc.mode || 'trace',
      title: doc.title || null,
      linkedCaseIds: Array.isArray(doc.linkedCaseIds) ? doc.linkedCaseIds : [],
      sourceWallet: doc.sourceWallet,
      destinationWallet: doc.destinationWallet || null,
      blockchain: doc.blockchain,
      filters: doc.filters,
      nodeCount: Array.isArray(doc.nodes) ? doc.nodes.length : 0,
      edgeCount: Array.isArray(doc.edges) ? doc.edges.length : 0,
      pathCount: Array.isArray(doc.paths) ? doc.paths.length : 0,
      unusualCount: Array.isArray(doc.unusualMovements?.findings)
        ? doc.unusualMovements.findings.length
        : 0,
      partialHistory: Boolean(doc.dataCoverage?.partialHistory),
      generatedAt: new Date(doc.generatedAt).toISOString(),
    }));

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
 * GET /api/fund-flow/:id
 * Retrieve a single saved fund flow trace (owner only).
 */
async function getTraceById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid trace ID format.', 400));
    }

    const doc = await FundFlowTrace.findById(id).lean();
    if (!doc) {
      return next(new AppError('Fund flow trace record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to access this fund flow trace.', 403)
      );
    }

    return res.status(200).json(formatTraceDocument(doc));
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/fund-flow/:id
 * Delete a saved fund flow trace owned by the authenticated user.
 */
async function deleteTrace(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid trace ID format.', 400));
    }

    const doc = await FundFlowTrace.findById(id);
    if (!doc) {
      return next(new AppError('Fund flow trace record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to delete this fund flow trace.', 403)
      );
    }

    await FundFlowTrace.deleteOne({ _id: doc._id });

    return res.status(200).json({
      success: true,
      message: 'Fund flow trace deleted successfully.',
      traceId: id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  traceFundFlow,
  listTraces,
  getTraceById,
  deleteTrace,
};
