const express = require('express');
const { body } = require('express-validator');
const reportCenterController = require('../controllers/reportCenterController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { reportLimiter } = require('../middleware/rateLimitMiddleware');
const { CENTER_REPORT_TYPES } = require('../services/reportDataService');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

// All Report Center endpoints require authentication
router.use(protect);

router.get('/', reportCenterController.listReports);
router.get('/sources', reportCenterController.listSources);

const generationValidation = [
  body('reportType')
    .isString()
    .trim()
    .isIn(CENTER_REPORT_TYPES)
    .withMessage(`reportType must be one of: ${CENTER_REPORT_TYPES.join(', ')}`),
  body('sourceId')
    .optional({ nullable: true })
    .isString()
    .trim(),
  body('transactionHash')
    .optional({ nullable: true })
    .isString()
    .trim(),
  body('blockchain')
    .optional({ nullable: true })
    .isString()
    .trim()
    .toLowerCase()
    .isIn(SUPPORTED_CHAINS)
    .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
  body('sections')
    .optional({ nullable: true })
    .isArray()
    .withMessage('sections must be an array of section keys.'),
  body('dateRange')
    .optional({ nullable: true })
    .isObject()
    .withMessage('dateRange must be an object.'),
  body('customTitle')
    .optional({ nullable: true })
    .isString()
    .isLength({ max: 180 })
    .withMessage('customTitle cannot exceed 180 characters.'),
  body('registerIntegrity')
    .optional()
    .isBoolean()
    .withMessage('registerIntegrity must be a boolean.'),
  validateRequest,
];

router.post('/preview', generationValidation, reportCenterController.previewReport);
router.post('/generate', reportLimiter, generationValidation, reportCenterController.generateReport);

router.get('/:id', reportCenterController.getReport);
router.get('/:id/download', reportLimiter, reportCenterController.downloadReport);
router.get('/:id/verify', reportCenterController.verifyReport);
router.post('/:id/regenerate', reportLimiter, reportCenterController.regenerateReport);
router.delete('/:id', reportCenterController.deleteReport);

module.exports = router;
