const service = require('../services/behavioralFingerprintingService');

async function generateFingerprint(req, res, next) {
  try {
    const walletAddress = req.params.walletAddress;
    const body = req.body || {};
    const query = req.query || {};

    const result = await service.generateFingerprint({
      userId: req.user._id,
      walletAddress,
      blockchain: body.blockchain || body.chain || query.blockchain || query.chain || 'ethereum',
      period: body.period || query.period || '30d',
      startDate: body.startDate || query.startDate || null,
      endDate: body.endDate || query.endDate || null,
      baselineStartDate: body.baselineStartDate || query.baselineStartDate || null,
      baselineEndDate: body.baselineEndDate || query.baselineEndDate || null,
      asset: body.asset || query.asset || null,
      timezone: body.timezone || query.timezone || 'UTC',
      refreshFromChain: Boolean(body.refreshFromChain || query.refreshFromChain === 'true'),
      force: Boolean(body.force || query.force === 'true'),
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function getFingerprint(req, res, next) {
  try {
    const result = await service.getFingerprint({
      userId: req.user._id,
      walletAddress: req.params.walletAddress,
      blockchain: req.query.blockchain || req.query.chain || 'ethereum',
      version: req.query.version ?? null,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function getFingerprintById(req, res, next) {
  try {
    const result = await service.getFingerprintById({
      userId: req.user._id,
      id: req.params.id,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function compareBehavior(req, res, next) {
  try {
    const result = await service.compareBehavior({
      userId: req.user._id,
      walletAddress: req.params.walletAddress,
      blockchain: req.query.blockchain || req.query.chain || 'ethereum',
      period: req.query.period || '30d',
      startDate: req.query.startDate || null,
      endDate: req.query.endDate || null,
      baselineStartDate: req.query.baselineStartDate || null,
      baselineEndDate: req.query.baselineEndDate || null,
      asset: req.query.asset || null,
      timezone: req.query.timezone || 'UTC',
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function getDeviations(req, res, next) {
  try {
    const result = await service.getDeviations({
      userId: req.user._id,
      walletAddress: req.params.walletAddress,
      blockchain: req.query.blockchain || req.query.chain || 'ethereum',
      category: req.query.category || req.query.metric || null,
      severity: req.query.severity || null,
      methodology: req.query.methodology || null,
      version: req.query.version || null,
      page: req.query.page || 1,
      limit: req.query.limit || 25,
    });
    res.set('X-Total-Count', String(result.total));
    res.set('X-Page', String(result.page));
    res.set('X-Limit', String(result.limit));
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function getCounterparties(req, res, next) {
  try {
    const result = await service.getCounterparties({
      userId: req.user._id,
      walletAddress: req.params.walletAddress,
      blockchain: req.query.blockchain || req.query.chain || 'ethereum',
      search: req.query.search || '',
      direction: req.query.direction || 'all',
      asset: req.query.asset || null,
      page: req.query.page || 1,
      limit: req.query.limit || 20,
    });
    res.set('X-Total-Count', String(result.total));
    res.set('X-Page', String(result.page));
    res.set('X-Limit', String(result.limit));
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function getFingerprintHistory(req, res, next) {
  try {
    const result = await service.getFingerprintHistory({
      userId: req.user._id,
      walletAddress: req.params.walletAddress,
      blockchain: req.query.blockchain || req.query.chain || 'ethereum',
      page: req.query.page || 1,
      limit: req.query.limit || 20,
    });
    res.set('X-Total-Count', String(result.total));
    res.set('X-Page', String(result.page));
    res.set('X-Limit', String(result.limit));
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function listUserFingerprints(req, res, next) {
  try {
    const result = await service.listUserFingerprints({
      userId: req.user._id,
      blockchain: req.query.blockchain || req.query.chain || null,
      page: req.query.page || 1,
      limit: req.query.limit || 40,
    });
    res.set('X-Total-Count', String(result.total));
    res.set('X-Page', String(result.page));
    res.set('X-Limit', String(result.limit));
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

async function listUserDeviationsSummary(req, res, next) {
  try {
    const result = await service.listUserDeviationsSummary({
      userId: req.user._id,
      limit: req.query.limit || 25,
    });
    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  generateFingerprint,
  getFingerprint,
  getFingerprintById,
  compareBehavior,
  getDeviations,
  getCounterparties,
  getFingerprintHistory,
  listUserFingerprints,
  listUserDeviationsSummary,
};
