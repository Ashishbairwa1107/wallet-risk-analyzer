const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const fundFlowController = require('../controllers/fundFlowController');
const { optionalAuth, protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

const traceLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(40, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many fund flow trace requests. Please wait before retrying.',
        },
      });

router.post(
  '/trace',
  traceLimiter,
  optionalAuth,
  [
    body('sourceWallet')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('sourceWallet is required.'),
    body('destinationWallet')
      .optional({ nullable: true })
      .isString()
      .trim(),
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
    body('maxHops')
      .optional({ nullable: true })
      .isInt({ min: 1, max: 5 })
      .withMessage('maxHops must be an integer between 1 and 5.'),
    body('minimumValue')
      .optional({ nullable: true })
      .isFloat({ min: 0 })
      .withMessage('minimumValue must be a non-negative number.'),
    body('traceDirection')
      .optional({ nullable: true })
      .isIn(['both', 'outgoing', 'incoming'])
      .withMessage('traceDirection must be one of: both, outgoing, incoming.'),
    validateRequest,
  ],
  fundFlowController.traceFundFlow
);

router.get('/history', protect, fundFlowController.listTraces);
router.get('/:id', protect, fundFlowController.getTraceById);
router.delete('/:id', protect, fundFlowController.deleteTrace);

module.exports = router;
