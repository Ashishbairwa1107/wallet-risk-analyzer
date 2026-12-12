const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const walletRelationshipController = require('../controllers/walletRelationshipController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');
const { MIN_DEPTH, MAX_DEPTH } = require('../utils/walletRelationshipValidation');

const router = express.Router();

const analyzeLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(30, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message:
            'Too many wallet relationship analysis requests. Please wait before retrying.',
        },
      });

router.use(protect);

router.post(
  '/analyze',
  analyzeLimiter,
  [
    body('walletAddress')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('walletAddress cannot be empty.'),
    body('wallet_address')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('wallet_address cannot be empty.'),
    body().custom((value) => {
      if (!value.walletAddress && !value.wallet_address) {
        throw new Error('walletAddress is required.');
      }
      return true;
    }),
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('chain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`chain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('depth')
      .optional({ nullable: true })
      .isInt({ min: MIN_DEPTH, max: MAX_DEPTH })
      .withMessage(`depth must be an integer between ${MIN_DEPTH} and ${MAX_DEPTH}.`),
    validateRequest,
  ],
  walletRelationshipController.analyzeWalletRelationships
);

router.get('/history', walletRelationshipController.listRelationshipHistory);
router.get('/:id/graph', walletRelationshipController.getRelationshipGraph);
router.get('/:id/counterparties', walletRelationshipController.getRelationshipCounterparties);
router.get('/:id/patterns', walletRelationshipController.getRelationshipPatterns);
router.get('/:id', walletRelationshipController.getRelationshipAnalysisById);
router.delete('/:id', walletRelationshipController.deleteRelationshipAnalysis);

module.exports = router;
