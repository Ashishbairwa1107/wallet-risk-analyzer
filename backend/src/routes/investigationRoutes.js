const express = require('express');
const { body } = require('express-validator');
const investigationController = require('../controllers/investigationController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const {
  CASE_PRIORITIES,
  CASE_STATUSES,
  WALLET_LABELS,
  NOTE_CATEGORIES,
  EVIDENCE_TYPES,
} = require('../utils/investigationValidation');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

// All investigation endpoints require authenticated user ownership
router.use(protect);

// Case Management
router.post(
  '/',
  [
    body('title')
      .isString()
      .trim()
      .isLength({ min: 3, max: 160 })
      .withMessage('Case title must be between 3 and 160 characters.'),
    body('description')
      .isString()
      .trim()
      .isLength({ min: 5, max: 4000 })
      .withMessage('Case description must be between 5 and 4000 characters.'),
    body('investigationObjective')
      .isString()
      .trim()
      .isLength({ min: 3, max: 2000 })
      .withMessage('Investigation objective must be between 3 and 2000 characters.'),
    body('priority')
      .optional()
      .isIn(CASE_PRIORITIES)
      .withMessage(`priority must be one of: ${CASE_PRIORITIES.join(', ')}`),
    body('status')
      .optional()
      .isIn(CASE_STATUSES)
      .withMessage(`status must be one of: ${CASE_STATUSES.join(', ')}`),
    body('initialNotes')
      .optional({ values: 'null' })
      .isString()
      .isLength({ max: 5000 })
      .withMessage('Initial investigation notes cannot exceed 5000 characters.'),
    validateRequest,
  ],
  investigationController.createCase
);

router.get('/', investigationController.listCases);
router.get('/:caseId', investigationController.getCaseById);

router.put(
  '/:caseId',
  [
    body('title')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 3, max: 160 })
      .withMessage('Case title must be between 3 and 160 characters.'),
    body('description')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 5, max: 4000 })
      .withMessage('Case description must be between 5 and 4000 characters.'),
    body('investigationObjective')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 3, max: 2000 })
      .withMessage('Investigation objective must be between 3 and 2000 characters.'),
    body('priority')
      .optional()
      .isIn(CASE_PRIORITIES)
      .withMessage(`priority must be one of: ${CASE_PRIORITIES.join(', ')}`),
    body('status')
      .optional()
      .isIn(CASE_STATUSES)
      .withMessage(`status must be one of: ${CASE_STATUSES.join(', ')}`),
    validateRequest,
  ],
  investigationController.updateCase
);

router.patch(
  '/:caseId/status',
  [
    body('status')
      .isString()
      .isIn(CASE_STATUSES)
      .withMessage(`status must be one of: ${CASE_STATUSES.join(', ')}`),
    validateRequest,
  ],
  investigationController.updateCaseStatus
);

router.patch(
  '/:caseId/priority',
  [
    body('priority')
      .isString()
      .isIn(CASE_PRIORITIES)
      .withMessage(`priority must be one of: ${CASE_PRIORITIES.join(', ')}`),
    validateRequest,
  ],
  investigationController.updateCasePriority
);

router.delete('/:caseId', investigationController.deleteCase);

// Wallet Management
router.post(
  '/:caseId/wallets',
  [
    body('walletAddress')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('walletAddress is required.'),
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('investigationLabel')
      .optional()
      .isIn(WALLET_LABELS)
      .withMessage(`investigationLabel must be one of: ${WALLET_LABELS.join(', ')}`),
    body('description')
      .optional({ values: 'null' })
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Wallet description cannot exceed 1000 characters.'),
    validateRequest,
  ],
  investigationController.addWallet
);

router.delete('/:caseId/wallets/:walletId', investigationController.removeWallet);

// Transaction Management
router.post(
  '/:caseId/transactions',
  [
    body('transactionHash')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('transactionHash is required.'),
    body('blockchain')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_CHAINS)
      .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
    body('description')
      .optional({ values: 'null' })
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Transaction description cannot exceed 1000 characters.'),
    body('linkedWalletIds')
      .optional()
      .isArray()
      .withMessage('linkedWalletIds must be an array.'),
    validateRequest,
  ],
  investigationController.addTransaction
);

router.delete('/:caseId/transactions/:transactionId', investigationController.removeTransaction);

// Notes
router.post(
  '/:caseId/notes',
  [
    body('content')
      .isString()
      .trim()
      .isLength({ min: 1, max: 5000 })
      .withMessage('Note content is required and cannot exceed 5000 characters.'),
    body('category')
      .optional()
      .isIn(NOTE_CATEGORIES)
      .withMessage(`category must be one of: ${NOTE_CATEGORIES.join(', ')}`),
    validateRequest,
  ],
  investigationController.addNote
);

router.put(
  '/:caseId/notes/:noteId',
  [
    body('content')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 1, max: 5000 })
      .withMessage('Note content cannot be empty or exceed 5000 characters.'),
    body('category')
      .optional()
      .isIn(NOTE_CATEGORIES)
      .withMessage(`category must be one of: ${NOTE_CATEGORIES.join(', ')}`),
    validateRequest,
  ],
  investigationController.updateNote
);

router.delete('/:caseId/notes/:noteId', investigationController.deleteNote);

// Module Reference Integrations (Fund Flow, Relationships, Smart Contracts)
router.post(
  '/:caseId/fund-flows',
  [
    body('traceId').isString().trim().notEmpty().withMessage('traceId is required.'),
    validateRequest,
  ],
  investigationController.attachFundFlow
);
router.delete('/:caseId/fund-flows/:refId', investigationController.removeFundFlow);

router.post(
  '/:caseId/relationships',
  [
    body('relationshipAnalysisId')
      .optional()
      .isString()
      .trim()
      .notEmpty(),
    body('analysisId').optional().isString().trim().notEmpty(),
    body().custom((val) => {
      if (!val.relationshipAnalysisId && !val.analysisId) {
        throw new Error('relationshipAnalysisId is required.');
      }
      return true;
    }),
    validateRequest,
  ],
  investigationController.attachRelationship
);
router.delete('/:caseId/relationships/:refId', investigationController.removeRelationship);

router.post(
  '/:caseId/contracts',
  [
    body('contractAnalysisId').optional().isString().trim().notEmpty(),
    body('analysisId').optional().isString().trim().notEmpty(),
    body().custom((val) => {
      if (!val.contractAnalysisId && !val.analysisId) {
        throw new Error('contractAnalysisId is required.');
      }
      return true;
    }),
    validateRequest,
  ],
  investigationController.attachContract
);
router.delete('/:caseId/contracts/:refId', investigationController.removeContract);

// Evidence
router.post(
  '/:caseId/evidence',
  [
    body('evidenceType')
      .isString()
      .isIn(EVIDENCE_TYPES)
      .withMessage(`evidenceType must be one of: ${EVIDENCE_TYPES.join(', ')}`),
    body('referenceId').isString().trim().notEmpty().withMessage('referenceId is required.'),
    body('title')
      .isString()
      .trim()
      .isLength({ min: 2, max: 200 })
      .withMessage('Evidence title must be between 2 and 200 characters.'),
    body('sourceModule')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 2, max: 120 }),
    body('description')
      .optional({ values: 'null' })
      .isString()
      .isLength({ max: 2000 }),
    validateRequest,
  ],
  investigationController.addEvidence
);
router.get('/:caseId/evidence', investigationController.listEvidence);
router.delete('/:caseId/evidence/:evidenceId', investigationController.removeEvidence);

// Activity Timeline
router.get('/:caseId/activity', investigationController.getActivity);

// Report Generation
router.post('/:caseId/reports', investigationController.generateReport);
router.get('/:caseId/reports', investigationController.listReports);
router.get('/:caseId/reports/:reportId', investigationController.getReport);
router.get('/:caseId/reports/:reportId/download', investigationController.downloadReport);

module.exports = router;
