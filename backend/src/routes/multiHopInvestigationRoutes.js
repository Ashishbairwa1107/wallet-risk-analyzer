const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const controller = require('../controllers/multiHopInvestigationController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

// Enforce authentication and user-level authorization across all endpoints
router.use(protect);

const searchLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(35, env.RATE_LIMIT_MAX_REQUESTS),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many multi-hop investigation requests. Please try again shortly.',
        },
      });

router.post(
  '/search',
  searchLimiter,
  [
    body('sourceWallet')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('sourceWallet is required.'),
    body('destinationWallet')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('destinationWallet is required.'),
    body('network')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`network must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('maxHops')
      .optional({ nullable: true })
      .isInt({ min: 1, max: 5 })
      .withMessage('maxHops must be an integer between 1 and 5.'),
    body('maxPaths')
      .optional({ nullable: true })
      .isInt({ min: 1, max: 100 })
      .withMessage('maxPaths must be an integer between 1 and 100.'),
    validateRequest,
  ],
  controller.searchInvestigation
);

router.post(
  '/expand-wallet',
  searchLimiter,
  [
    body('address').isString().trim().notEmpty().withMessage('address is required.'),
    body('network')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`network must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    validateRequest,
  ],
  controller.expandWallet
);

// Place static /history before parameterized /:id
router.get('/history', controller.listHistory);

router.get('/:id', controller.getInvestigationById);
router.get('/:id/paths', controller.getInvestigationPaths);
router.get('/:id/paths/:pathId', controller.getInvestigationPathDetail);
router.get('/:id/shared-intermediaries', controller.getSharedIntermediaries);
router.get('/:id/compare', controller.comparePaths);

router.patch(
  '/:id/save',
  [
    body('title')
      .isString()
      .trim()
      .isLength({ min: 2, max: 180 })
      .withMessage('title must be between 2 and 180 characters.'),
    body('notes')
      .optional({ nullable: true })
      .isString()
      .isLength({ max: 4000 })
      .withMessage('notes cannot exceed 4000 characters.'),
    validateRequest,
  ],
  controller.saveInvestigation
);

router.post(
  '/:id/link-case',
  [
    body('caseId').isString().trim().notEmpty().withMessage('caseId is required.'),
    body('notes')
      .optional({ nullable: true })
      .isString()
      .isLength({ max: 1000 })
      .withMessage('notes cannot exceed 1000 characters.'),
    validateRequest,
  ],
  controller.linkToCase
);

router.delete('/:id', controller.deleteInvestigation);

module.exports = router;
