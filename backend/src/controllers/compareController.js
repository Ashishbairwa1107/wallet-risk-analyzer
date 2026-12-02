const { AppError } = require('../middleware/errorMiddleware');
const { isValidWalletAddress } = require('../utils/validators');
const { analyzeAndPersistWallet } = require('../services/walletAnalysisService');

async function compareWallets(req, res, next) {
  try {
    const walletA = req.body.walletA || req.body.wallet_a;
    const walletB = req.body.walletB || req.body.wallet_b;
    const chain = (req.body.chain || req.body.blockchain || 'ethereum').toLowerCase();

    const checkA = isValidWalletAddress(walletA, chain);
    if (!checkA.valid) {
      return next(new AppError(`Wallet A invalid: ${checkA.error}`, 400));
    }
    const checkB = isValidWalletAddress(walletB, chain);
    if (!checkB.valid) {
      return next(new AppError(`Wallet B invalid: ${checkB.error}`, 400));
    }
    if (checkA.normalized === checkB.normalized) {
      return next(new AppError('Please provide two distinct wallet addresses to compare.', 400));
    }

    const userId = req.user ? req.user._id : null;

    const [resA, resB] = await Promise.all([
      analyzeAndPersistWallet({ walletAddress: checkA.normalized, chain, userId }),
      analyzeAndPersistWallet({ walletAddress: checkB.normalized, chain, userId }),
    ]);

    const compatibleSources =
      resA.analysisSource === resB.analysisSource &&
      resA.modelVersion === resB.modelVersion;

    if (!compatibleSources) {
      return next(
        new AppError(
          'Comparison aborted: both wallets must be evaluated using compatible data sources and model versions.',
          409
        )
      );
    }

    const scoreDiff = Math.abs(resA.riskScore - resB.riskScore);
    const higherWallet =
      resA.riskScore > resB.riskScore
        ? 'Wallet A'
        : resB.riskScore > resA.riskScore
          ? 'Wallet B'
          : 'Equal';

    const behavioralSummary = [
      higherWallet === 'Equal'
        ? `Both wallets received an identical risk score of ${resA.riskScore}/100 (${resA.riskCategory}).`
        : `${higherWallet} exhibits a higher risk score (${Math.max(resA.riskScore, resB.riskScore)} vs ${Math.min(resA.riskScore, resB.riskScore)}, difference of ${scoreDiff} points).`,
      `Transaction activity: Wallet A recorded ${resA.totalTransactions} transfers across ${resA.uniqueCounterparties} counterparties, compared to ${resB.totalTransactions} transfers across ${resB.uniqueCounterparties} counterparties for Wallet B.`,
      `Value flow: Wallet A moved ${resA.incomingValue} ETH in / ${resA.outgoingValue} ETH out; Wallet B moved ${resB.incomingValue} ETH in / ${resB.outgoingValue} ETH out.`,
    ];

    return res.status(200).json({
      success: true,
      walletA: resA,
      walletB: resB,
      behavioralSummary,
      comparison: {
        riskScoreDiff: scoreDiff,
        higherRiskWallet: higherWallet,
        riskCategoryComparison: {
          walletA: resA.riskCategory,
          walletB: resB.riskCategory,
        },
        transactionStatistics: {
          walletA: resA.statistics,
          walletB: resB.statistics,
        },
        counterpartyComparison: {
          walletAUniqueCounterparties: resA.uniqueCounterparties,
          walletBUniqueCounterparties: resB.uniqueCounterparties,
        },
        compatibleSources,
        modelVersion: resA.modelVersion,
      },
      dataSource: 'backend',
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  compareWallets,
};
