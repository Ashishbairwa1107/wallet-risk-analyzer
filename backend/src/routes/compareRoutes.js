const express = require('express');
const { body } = require('express-validator');
const compareController = require('../controllers/compareController');
const { optionalAuth } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { analysisLimiter } = require('../middleware/rateLimitMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

router.post(
  '/compare',
  optionalAuth,
  analysisLimiter,
  [
    body().custom((value) => {
      if (!value.walletA && !value.wallet_a) {
        throw new Error('walletA (or wallet_a) is required.');
      }
      if (!value.walletB && !value.wallet_b) {
        throw new Error('walletB (or wallet_b) is required.');
      }
      return true;
    }),
    body('chain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`chain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    validateRequest,
  ],
  compareController.compareWallets
);

module.exports = router;
