const { analyzeAndPersistWallet } = require('../services/walletAnalysisService');

async function analyzeWallet(req, res, next) {
  try {
    const walletAddress = req.body.wallet_address || req.body.walletAddress;
    const chain = (req.body.chain || req.body.blockchain || 'ethereum').toLowerCase();
    const userId = req.user ? req.user._id : null;

    const result = await analyzeAndPersistWallet({
      walletAddress,
      chain,
      userId,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  analyzeWallet,
};
