const {
  compareMultipleWallets,
  saveComparisonRecord,
  listSavedComparisons,
  getSavedComparisonById,
  deleteSavedComparison,
} = require('../services/walletComparisonService');

async function compareWallets(req, res, next) {
  try {
    const result = await compareMultipleWallets({
      wallets: req.body.wallets,
      filters: req.body.filters || {},
      analyzeMissing: Boolean(req.body.analyzeMissing),
      userId: req.user._id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

async function createSavedComparison(req, res, next) {
  try {
    const saved = await saveComparisonRecord({
      userId: req.user._id,
      title: req.body.title,
      notes: req.body.notes,
      wallets: req.body.wallets,
      filters: req.body.filters || {},
    });
    return res.status(201).json({
      success: true,
      comparison: saved,
    });
  } catch (err) {
    return next(err);
  }
}

async function getSavedComparisons(req, res, next) {
  try {
    const result = await listSavedComparisons({
      userId: req.user._id,
      page: req.query.page,
      limit: req.query.limit,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getSavedComparison(req, res, next) {
  try {
    const result = await getSavedComparisonById({
      id: req.params.id,
      userId: req.user._id,
    });
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeSavedComparison(req, res, next) {
  try {
    const result = await deleteSavedComparison({
      id: req.params.id,
      userId: req.user._id,
    });
    return res.status(200).json({
      success: true,
      message: 'Saved comparison deleted successfully.',
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  compareWallets,
  createSavedComparison,
  getSavedComparisons,
  getSavedComparison,
  removeSavedComparison,
};
