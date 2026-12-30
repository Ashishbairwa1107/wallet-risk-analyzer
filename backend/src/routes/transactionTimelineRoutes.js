const express = require('express');
const rateLimit = require('express-rate-limit');
const { param, query } = require('express-validator');
const env = require('../config/environment');
const transactionTimelineController = require('../controllers/transactionTimelineController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

const timelineLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(120, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many transaction timeline requests. Please retry shortly.',
        },
      });

const commonTimelineValidators = [
  param('walletAddress').isString().trim().notEmpty().withMessage('walletAddress is required.'),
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
  query('range')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', '24h', '7d', '30d', '90d', 'custom'])
    .withMessage('range must be one of: all, 24h, 7d, 30d, 90d, custom'),
  query('direction')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', 'incoming', 'outgoing'])
    .withMessage('direction must be one of: all, incoming, outgoing'),
  query('status')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', 'confirmed', 'failed', 'unavailable'])
    .withMessage('status must be one of: all, confirmed, failed, unavailable'),
  query('sortOrder')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be either asc or desc'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer.'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be an integer between 1 and 100.'),
  query('minAmount')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('minAmount must be a non-negative number.'),
  query('maxAmount')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('maxAmount must be a non-negative number.'),
  validateRequest,
];

router.use(protect);
router.use(timelineLimiter);

router.get('/:walletAddress/anomalies', commonTimelineValidators, transactionTimelineController.getAnomalies);
router.get(
  '/:walletAddress/tx/:txHash',
  [
    param('walletAddress').isString().trim().notEmpty().withMessage('walletAddress is required.'),
    param('txHash').isString().trim().notEmpty().withMessage('txHash is required.'),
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
    validateRequest,
  ],
  transactionTimelineController.getTransactionDetail
);
router.get('/:walletAddress', commonTimelineValidators, transactionTimelineController.getTimeline);

module.exports = router;
