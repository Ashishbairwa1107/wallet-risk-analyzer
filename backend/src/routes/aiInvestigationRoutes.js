const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, param } = require('express-validator');
const env = require('../config/environment');
const controller = require('../controllers/aiInvestigationController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { MAX_QUESTION_LENGTH } = require('../services/aiInvestigationService');

const router = express.Router();

// All AI Investigation endpoints require authenticated user ownership
router.use(protect);

// Dedicated stricter rate limit for AI chat generation (relaxed during automated Jest runs)
const chatLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.AI_RATE_LIMIT_WINDOW_MS,
        max: env.AI_RATE_LIMIT_MAX_REQUESTS,
        standardHeaders: true,
        legacyHeaders: false,
        keyGenerator: (req) => req.user?._id?.toString() || req.ip,
        message: {
          success: false,
          message: 'AI Investigation Assistant rate limit reached. Please try again shortly.',
        },
      });

router.get('/status', controller.getStatus);

router.post(
  '/chat',
  chatLimiter,
  [
    body('question')
      .isString()
      .trim()
      .isLength({ min: 1, max: MAX_QUESTION_LENGTH })
      .withMessage(`question must be between 1 and ${MAX_QUESTION_LENGTH} characters.`),
    body('conversationId')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ min: 12, max: 64 })
      .withMessage('Invalid conversationId format.'),
    body('context').optional().isObject().withMessage('context must be an object.'),
    validateRequest,
  ],
  controller.chat
);

router.get('/conversations', controller.listConversations);

router.post(
  '/conversations',
  [
    body('title')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 160 })
      .withMessage('title cannot exceed 160 characters.'),
    body('context').optional().isObject().withMessage('context must be an object.'),
    validateRequest,
  ],
  controller.createConversation
);

router.get(
  '/conversations/:id',
  [param('id').isString().trim().notEmpty(), validateRequest],
  controller.getConversation
);

router.patch(
  '/conversations/:id',
  [
    param('id').isString().trim().notEmpty(),
    body('title')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 160 })
      .withMessage('title cannot exceed 160 characters.'),
    validateRequest,
  ],
  controller.updateConversation
);

router.delete(
  '/conversations/:id',
  [param('id').isString().trim().notEmpty(), validateRequest],
  controller.deleteConversation
);

router.get(
  '/evidence/:id',
  [param('id').isString().trim().isLength({ min: 2, max: 200 }), validateRequest],
  controller.getEvidence
);

module.exports = router;
