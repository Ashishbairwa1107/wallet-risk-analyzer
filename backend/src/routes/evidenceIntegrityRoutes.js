const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const env = require('../config/environment');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const controller = require('../controllers/evidenceIntegrityController');

const router = express.Router();

// Strict rate limiting on verification endpoints outside automated test runs
const verifyLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.EVIDENCE_VERIFY_RATE_LIMIT_WINDOW_MS,
        max: env.EVIDENCE_VERIFY_RATE_LIMIT_MAX_REQUESTS,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many integrity verification requests. Please wait before trying again.',
        },
      });

// All Evidence Integrity endpoints require authentication
router.use(protect);

router.get('/stats', controller.getStats);
router.get('/history', controller.listAllHistory);
router.get('/', controller.listEvidence);

router.post('/register', verifyLimiter, controller.registerEvidence);
router.post('/verify-lookup', verifyLimiter, controller.verifyLookup);

router.get('/:id', controller.getEvidenceById);
router.post('/:id/verify', verifyLimiter, controller.verifyEvidence);
router.get('/:id/history', controller.getEvidenceHistory);
router.get('/:id/audit', controller.getEvidenceAudit);
router.get('/:id/download', controller.downloadEvidence);

router.patch(
  '/:id/archive',
  [
    body('reason')
      .optional({ values: 'null' })
      .isString()
      .isLength({ max: 500 })
      .withMessage('Archive reason cannot exceed 500 characters.'),
    validateRequest,
  ],
  controller.archiveEvidence
);

module.exports = router;
