const WalletRelationshipAnalysis = require('../models/WalletRelationshipAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId, SUPPORTED_CHAINS } = require('../utils/validators');
const {
  analyzeAndPersistWalletRelationships,
  formatRelationshipDocument,
} = require('../services/walletRelationshipService');

async function loadOwnedAnalysis(id, userId, selectFields = null) {
  if (!isValidObjectId(id)) {
    throw new AppError('Invalid wallet relationship analysis ID format.', 400);
  }
  const query = WalletRelationshipAnalysis.findById(id);
  if (selectFields) {
    query.select(selectFields);
  }
  const doc = await query.lean();
  if (!doc) {
    throw new AppError('Wallet relationship analysis record not found.', 404);
  }
  if (doc.userId.toString() !== userId.toString()) {
    throw new AppError(
      'You do not have permission to access this wallet relationship analysis.',
      403
    );
  }
  return doc;
}

/**
 * POST /api/wallet-relationships/analyze
 */
async function analyzeWalletRelationships(req, res, next) {
  try {
    const result = await analyzeAndPersistWalletRelationships(req.body, req.user._id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet-relationships/history
 */
async function listRelationshipHistory(req, res, next) {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const query = { userId: req.user._id };
    const walletFilter = (req.query.walletAddress || req.query.search || '').trim().toLowerCase();
    const blockchain = (req.query.blockchain || '').trim().toLowerCase();

    if (walletFilter) {
      query.rootWalletAddress = { $regex: walletFilter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }
    if (blockchain && SUPPORTED_CHAINS.includes(blockchain)) {
      query.blockchain = blockchain;
    }

    const [total, docs] = await Promise.all([
      WalletRelationshipAnalysis.countDocuments(query),
      WalletRelationshipAnalysis.find(query)
        .sort({ generatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select(
          'rootWalletAddress blockchain analysisDepth overviewMetrics dataCoverage generatedAt'
        )
        .lean(),
    ]);

    const items = docs.map((doc) => ({
      analysisId: doc._id.toString(),
      rootWalletAddress: doc.rootWalletAddress,
      blockchain: doc.blockchain,
      analysisDepth: doc.analysisDepth,
      overviewMetrics: doc.overviewMetrics || {},
      partialHistory: Boolean(doc.dataCoverage?.partialHistory),
      insufficientData: Boolean(doc.dataCoverage?.insufficientData),
      generatedAt: new Date(doc.generatedAt).toISOString(),
    }));

    return res.status(200).json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet-relationships/:id
 */
async function getRelationshipAnalysisById(req, res, next) {
  try {
    const doc = await loadOwnedAnalysis(req.params.id, req.user._id);
    return res.status(200).json(formatRelationshipDocument(doc));
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet-relationships/:id/graph
 */
async function getRelationshipGraph(req, res, next) {
  try {
    const doc = await loadOwnedAnalysis(
      req.params.id,
      req.user._id,
      'userId rootWalletAddress blockchain analysisDepth connectedWallets relationshipEdges'
    );

    const maxDepthParam = req.query.depth ? Number.parseInt(req.query.depth, 10) : null;
    const riskFilter = req.query.riskCategory ? String(req.query.riskCategory).trim() : null;
    const directionFilter = req.query.direction ? String(req.query.direction).trim() : null;

    let nodes = Array.isArray(doc.connectedWallets) ? doc.connectedWallets : [];
    let edges = Array.isArray(doc.relationshipEdges) ? doc.relationshipEdges : [];

    if (maxDepthParam && maxDepthParam >= 1 && maxDepthParam <= 3) {
      nodes = nodes.filter((n) => (n.hopDistance ?? 0) <= maxDepthParam);
    }
    if (riskFilter && riskFilter !== 'All') {
      nodes = nodes.filter(
        (n) => n.address === doc.rootWalletAddress || n.existingRiskCategory === riskFilter
      );
    }

    const nodeIds = new Set(nodes.map((n) => n.id));
    edges = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));

    if (directionFilter && ['incoming', 'outgoing', 'between_connected'].includes(directionFilter)) {
      edges = edges.filter((e) => e.direction === directionFilter);
    }

    return res.status(200).json({
      success: true,
      analysisId: doc._id.toString(),
      rootWalletAddress: doc.rootWalletAddress,
      blockchain: doc.blockchain,
      analysisDepth: doc.analysisDepth,
      nodes,
      edges,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet-relationships/:id/counterparties
 */
async function getRelationshipCounterparties(req, res, next) {
  try {
    const doc = await loadOwnedAnalysis(
      req.params.id,
      req.user._id,
      'userId rootWalletAddress blockchain sharedCounterparties'
    );

    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const riskCategory = req.query.riskCategory ? String(req.query.riskCategory).trim() : null;
    const search = (req.query.search || '').trim().toLowerCase();

    let allItems = Array.isArray(doc.sharedCounterparties) ? doc.sharedCounterparties : [];
    if (riskCategory && riskCategory !== 'All') {
      allItems = allItems.filter((item) => item.existingRiskCategory === riskCategory);
    }
    if (search) {
      allItems = allItems.filter(
        (item) =>
          item.walletA.includes(search) ||
          item.walletB.includes(search) ||
          item.sharedCounterparty.includes(search)
      );
    }

    const total = allItems.length;
    const start = (page - 1) * limit;
    const items = allItems.slice(start, start + limit);

    return res.status(200).json({
      success: true,
      analysisId: doc._id.toString(),
      rootWalletAddress: doc.rootWalletAddress,
      blockchain: doc.blockchain,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet-relationships/:id/patterns
 */
async function getRelationshipPatterns(req, res, next) {
  try {
    const doc = await loadOwnedAnalysis(
      req.params.id,
      req.user._id,
      'userId rootWalletAddress blockchain detectedPatterns'
    );

    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const severity = req.query.severity ? String(req.query.severity).trim() : null;
    const patternType = req.query.patternType ? String(req.query.patternType).trim() : null;

    let allItems = Array.isArray(doc.detectedPatterns) ? doc.detectedPatterns : [];
    if (severity && severity !== 'All') {
      allItems = allItems.filter((p) => p.severity === severity);
    }
    if (patternType && patternType !== 'All') {
      allItems = allItems.filter((p) => p.patternType === patternType);
    }

    const total = allItems.length;
    const start = (page - 1) * limit;
    const items = allItems.slice(start, start + limit);

    return res.status(200).json({
      success: true,
      analysisId: doc._id.toString(),
      rootWalletAddress: doc.rootWalletAddress,
      blockchain: doc.blockchain,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/wallet-relationships/:id
 */
async function deleteRelationshipAnalysis(req, res, next) {
  try {
    const doc = await loadOwnedAnalysis(req.params.id, req.user._id, '_id userId');
    const InvestigationCase = require('../models/InvestigationCase');
    await InvestigationCase.updateMany(
      { userId: req.user._id, 'relationshipAnalysisReferences.relationshipAnalysisId': doc._id },
      { $pull: { relationshipAnalysisReferences: { relationshipAnalysisId: doc._id } } }
    ).catch(() => {});
    await WalletRelationshipAnalysis.deleteOne({ _id: doc._id });

    return res.status(200).json({
      success: true,
      message: 'Wallet relationship analysis deleted successfully.',
      analysisId: req.params.id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  analyzeWalletRelationships,
  listRelationshipHistory,
  getRelationshipAnalysisById,
  getRelationshipGraph,
  getRelationshipCounterparties,
  getRelationshipPatterns,
  deleteRelationshipAnalysis,
};
