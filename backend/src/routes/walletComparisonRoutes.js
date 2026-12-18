const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const walletComparisonController = require('../controllers/walletComparisonController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');

const router = express.Router();

const compareLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(60, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many wallet comparison requests. Please wait before retrying.',
        },
      });

router.use(protect);

router.post(
  '/compare',
  compareLimiter,
  [
    body('wallets')
      .isArray({ min: 2, max: 4 })
      .withMessage('wallets must be an array containing between 2 and 4 wallets.'),
    body('filters')
      .optional({ nullable: true })
      .isObject()
      .withMessage('filters must be an object.'),
    body('analyzeMissing')
      .optional()
      .isBoolean()
      .withMessage('analyzeMissing must be a boolean.'),
    validateRequest,
  ],
  walletComparisonController.compareWallets
);

router.post(
  '/history',
  [
    body('title')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('Comparison title is required.')
      .isLength({ max: 140 })
      .withMessage('Title cannot exceed 140 characters.'),
    body('notes')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 1000 })
      .withMessage('Notes cannot exceed 1000 characters.'),
    body('wallets')
      .isArray({ min: 2, max: 4 })
      .withMessage('wallets must be an array containing between 2 and 4 wallets.'),
    body('filters')
      .optional({ nullable: true })
      .isObject()
      .withMessage('filters must be an object.'),
    validateRequest,
  ],
  walletComparisonController.createSavedComparison
);

router.get('/history', walletComparisonController.getSavedComparisons);
router.get('/history/:id', walletComparisonController.getSavedComparison);
router.delete('/history/:id', walletComparisonController.removeSavedComparison);

module.exports = router;
