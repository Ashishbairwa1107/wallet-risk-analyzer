const WalletIntelligenceProfile = require('../models/WalletIntelligenceProfile');
const { AppError } = require('../middleware/errorMiddleware');
const { isValidObjectId, SUPPORTED_CHAINS } = require('../utils/validators');
const { getNativeSymbol } = require('../utils/walletIdentity');
const {
  generateAndPersistIntelligenceProfile,
  formatProfileDocument,
  DEFAULT_DORMANCY_DAYS,
} = require('../services/intelligenceProfileService');

/**
 * POST /api/wallet/intelligence-profile
 * Generate a behavioral intelligence profile from historical blockchain transactions.
 */
async function generateProfile(req, res, next) {
  try {
    const walletAddress = req.body.walletAddress || req.body.wallet_address;
    const blockchain = (req.body.blockchain || req.body.chain || 'ethereum').toLowerCase();
    const dateRange = req.body.dateRange || null;
    const analysisId = req.body.analysisId || null;
    const useStoredAnalysis = Boolean(req.body.useStoredAnalysis);
    const rawDormancy = Number.parseInt(req.body.dormancyDays, 10);
    const dormancyDays =
      !Number.isNaN(rawDormancy) && rawDormancy >= 7 && rawDormancy <= 3650
        ? rawDormancy
        : DEFAULT_DORMANCY_DAYS;
    const userId = req.user ? req.user._id : null;

    const profile = await generateAndPersistIntelligenceProfile({
      walletAddress,
      blockchain,
      dateRange,
      analysisId,
      useStoredAnalysis,
      dormancyDays,
      userId,
    });

    return res.status(200).json(profile);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/wallet/intelligence-profile/history
 * List previously generated intelligence profiles for the authenticated user.
 */
async function listProfiles(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const walletAddress = (req.query.walletAddress || '').trim().toLowerCase();
    const blockchain = (req.query.blockchain || req.query.chain || '').trim().toLowerCase();

    const query = { userId: req.user._id };
    if (walletAddress) {
      query.walletAddress = walletAddress;
    }
    if (blockchain) {
      if (!SUPPORTED_CHAINS.includes(blockchain)) {
        return next(new AppError(`Unsupported blockchain network: ${blockchain}`, 400));
      }
      query.blockchain = blockchain;
    }

    const docs = await WalletIntelligenceProfile.find(query)
      .sort({ generatedAt: -1 })
      .limit(limit)
      .lean();

    const items = docs.map((doc) => ({
      profileId: doc._id.toString(),
      walletAddress: doc.walletAddress,
      blockchain: doc.blockchain,
      analysisId: doc.analysisId ? doc.analysisId.toString() : null,
      riskSummary: doc.riskSummary || null,
      version: doc.version || 1,
      isLatest: doc.isLatest !== false,
      unit: doc.profileMetrics?.unit || getNativeSymbol(doc.blockchain),
      totalTransactions: doc.profileMetrics?.totalTransactions ?? 0,
      totalCounterparties: doc.profileMetrics?.totalCounterparties ?? 0,
      totalTransactionVolume: doc.profileMetrics?.totalTransactionVolume ?? 0,
      primaryClassification: doc.activityClassification?.primaryLabel || 'Unclassified',
      partialHistory: Boolean(doc.dataCoverage?.partialHistory),
      dateRange: doc.dateRange || { preset: 'all' },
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
 * GET /api/wallet/intelligence-profile/:profileId
 * Retrieve a previously generated intelligence profile belonging to the authenticated user.
 */
async function getProfileById(req, res, next) {
  try {
    const { profileId } = req.params;
    if (!isValidObjectId(profileId)) {
      return next(new AppError('Invalid profile ID format.', 400));
    }

    const doc = await WalletIntelligenceProfile.findById(profileId).lean();
    if (!doc) {
      return next(new AppError('Wallet intelligence profile not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to access this intelligence profile.', 403)
      );
    }

    return res.status(200).json(formatProfileDocument(doc));
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/wallet/intelligence-profile/:profileId
 * Delete a saved intelligence profile owned by the authenticated user.
 */
async function deleteProfile(req, res, next) {
  try {
    const { profileId } = req.params;
    if (!isValidObjectId(profileId)) {
      return next(new AppError('Invalid profile ID format.', 400));
    }

    const doc = await WalletIntelligenceProfile.findById(profileId);
    if (!doc) {
      return next(new AppError('Wallet intelligence profile not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to delete this intelligence profile.', 403)
      );
    }

    await WalletIntelligenceProfile.deleteOne({ _id: doc._id });

    return res.status(200).json({
      success: true,
      message: 'Wallet intelligence profile deleted successfully.',
      profileId,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  generateProfile,
  listProfiles,
  getProfileById,
  deleteProfile,
};
