const express = require('express');
const rateLimit = require('express-rate-limit');
const { query, body } = require('express-validator');
const env = require('../config/environment');
const controller = require('../controllers/behavioralFingerprintingController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

const fpLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(120, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many behavioral fingerprinting requests. Please wait before retrying.',
        },
      });

const commonQueryValidators = [
  query('blockchain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(SUPPORTED_CHAINS)
    .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
  query('chain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(SUPPORTED_CHAINS)
    .withMessage(`chain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
  query('period')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['24h', '7d', '30d', '90d', 'custom'])
    .withMessage('period must be one of: 24h, 7d, 30d, 90d, custom'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer.'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100.'),
  validateRequest,
];

router.use(protect);
router.use(fpLimiter);

// Static routes before /:walletAddress
router.get('/', commonQueryValidators, controller.listUserFingerprints);
router.get('/deviations/recent', commonQueryValidators, controller.listUserDeviationsSummary);
router.get('/record/:id', controller.getFingerprintById);

// Wallet-scoped endpoints
router.post(
  '/:walletAddress/generate',
  [
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('period')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['24h', '7d', '30d', '90d', 'custom'])
      .withMessage('period must be one of: 24h, 7d, 30d, 90d, custom'),
    body('refreshFromChain').optional().isBoolean(),
    body('force').optional().isBoolean(),
    validateRequest,
  ],
  controller.generateFingerprint
);

router.get('/:walletAddress/compare', commonQueryValidators, controller.compareBehavior);
router.get('/:walletAddress/deviations', commonQueryValidators, controller.getDeviations);
router.get('/:walletAddress/counterparties', commonQueryValidators, controller.getCounterparties);
router.get('/:walletAddress/history', commonQueryValidators, controller.getFingerprintHistory);
router.get('/:walletAddress', commonQueryValidators, controller.getFingerprint);

module.exports = router;
