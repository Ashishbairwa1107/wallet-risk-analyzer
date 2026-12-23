const {
  getTransactionTimelineData,
  getTransactionTimelineAnomalies,
  getTransactionDetailsForWallet,
} = require('../services/transactionTimelineService');

/**
 * GET /api/transaction-timeline/:walletAddress
 * Retrieve paginated, filterable chronological transaction timeline with chart buckets and anomaly indicators.
 */
async function getTimeline(req, res, next) {
  try {
    const { walletAddress } = req.params;
    const result = await getTransactionTimelineData({
      walletAddress,
      query: req.query,
      userId: req.user ? req.user._id : null,
    });

    res.set('X-Total-Count', String(result.pagination.total));
    res.set('X-Page', String(result.pagination.page));
    res.set('X-Limit', String(result.pagination.limit));

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/transaction-timeline/:walletAddress/anomalies
 * Retrieve rule-based unusual activity indicators and methodology metadata.
 */
async function getAnomalies(req, res, next) {
  try {
    const { walletAddress } = req.params;
    const result = await getTransactionTimelineAnomalies({
      walletAddress,
      query: req.query,
      userId: req.user ? req.user._id : null,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/transaction-timeline/:walletAddress/tx/:txHash
 * Retrieve optional on-chain fee/gas metadata for a single transaction hash.
 */
async function getTransactionDetail(req, res, next) {
  try {
    const { walletAddress, txHash } = req.params;
    const blockchain = req.query.blockchain || req.query.chain || 'ethereum';
    const result = await getTransactionDetailsForWallet({
      walletAddress,
      txHash,
      blockchain,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getTimeline,
  getAnomalies,
  getTransactionDetail,
};
