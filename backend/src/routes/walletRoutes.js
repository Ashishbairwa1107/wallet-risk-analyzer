const express = require('express');
const { body } = require('express-validator');
const walletController = require('../controllers/walletController');
const { optionalAuth } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { analysisLimiter } = require('../middleware/rateLimitMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

router.post(
  '/analyze',
  optionalAuth,
  analysisLimiter,
  [
    body('wallet_address')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('wallet_address cannot be empty.'),
    body('walletAddress')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('walletAddress cannot be empty.'),
    body().custom((value) => {
      if (!value.wallet_address && !value.walletAddress) {
        throw new Error('wallet_address is required.');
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
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    validateRequest,
  ],
  walletController.analyzeWallet
);

module.exports = router;
