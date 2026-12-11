const xaiService = require('../services/xaiService');

async function explainWallet(req, res, next) {
  try {
    const walletAnalysisId = req.body.walletAnalysisId || req.body.analysisId || null;
    const walletAddress = req.body.walletAddress || null;
    const blockchain = (req.body.blockchain || req.body.chain || 'ethereum').toLowerCase();
    const refreshAnalysis = Boolean(req.body.refreshAnalysis);
    const forceRegenerate = Boolean(req.body.forceRegenerate);

    const explanation = await xaiService.generateWalletExplanation({
      userId: req.user._id,
      walletAnalysisId,
      walletAddress,
      blockchain,
      refreshAnalysis,
      forceRegenerate,
    });

    return res.status(200).json({
      success: true,
      ...explanation,
    });
  } catch (err) {
    return next(err);
  }
}

async function getExplanationByAnalysisId(req, res, next) {
  try {
    const { analysisId } = req.params;
    const explanationId = typeof req.query.explanationId === 'string' ? req.query.explanationId : null;

    const explanation = await xaiService.getExplanationByAnalysisId({
      userId: req.user._id,
      analysisId,
      explanationId,
    });

    return res.status(200).json({
      success: true,
      ...explanation,
    });
  } catch (err) {
    return next(err);
  }
}

async function getExplanationHistory(req, res, next) {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const walletAddress = typeof req.query.walletAddress === 'string' ? req.query.walletAddress : '';
    const blockchain = typeof req.query.blockchain === 'string' ? req.query.blockchain : '';

    const result = await xaiService.listExplanationHistory({
      userId: req.user._id,
      walletAddress,
      blockchain,
      page,
      limit,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function compareWalletsXai(req, res, next) {
  try {
    const result = await xaiService.compareWalletsWithXai({
      userId: req.user._id,
      analysisIdA: req.body.analysisIdA || null,
      analysisIdB: req.body.analysisIdB || null,
      walletAddressA: req.body.walletAddressA || null,
      walletAddressB: req.body.walletAddressB || null,
      blockchain: (req.body.blockchain || req.body.chain || 'ethereum').toLowerCase(),
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getGlobalImportance(req, res, next) {
  try {
    const modelScope = typeof req.query.modelScope === 'string' ? req.query.modelScope : 'ethereum_wallet';
    const result = await xaiService.getGlobalModelIntelligence(modelScope);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  explainWallet,
  getExplanationByAnalysisId,
  getExplanationHistory,
  compareWalletsXai,
  getGlobalImportance,
};
