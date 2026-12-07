const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const intelligenceProfileController = require('../controllers/intelligenceProfileController');
const { optionalAuth, protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

const profileLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(60, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many intelligence profile requests. Please wait before retrying.',
        },
      });

router.post(
  '/intelligence-profile',
  profileLimiter,
  optionalAuth,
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
    body('dateRange')
      .optional({ nullable: true })
      .isObject()
      .withMessage('dateRange must be an object.'),
    body('dormancyDays')
      .optional({ nullable: true })
      .isInt({ min: 7, max: 3650 })
      .withMessage('dormancyDays must be an integer between 7 and 3650.'),
    validateRequest,
  ],
  intelligenceProfileController.generateProfile
);

router.get(
  '/intelligence-profile/history',
  protect,
  intelligenceProfileController.listProfiles
);

router.get(
  '/intelligence-profile/:profileId',
  protect,
  intelligenceProfileController.getProfileById
);

router.delete(
  '/intelligence-profile/:profileId',
  protect,
  intelligenceProfileController.deleteProfile
);

module.exports = router;
