const searchService = require('../services/searchService');

/**
 * GET /api/search
 * Centralized search across authenticated user's wallets, transactions, investigation cases, and analyses.
 */
async function globalSearch(req, res, next) {
  try {
    const payload = await searchService.performGlobalSearch(req.user._id, req.query);
    return res.status(200).json(payload);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  globalSearch,
};
