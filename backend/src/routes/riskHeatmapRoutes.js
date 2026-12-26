const express = require('express');
const rateLimit = require('express-rate-limit');
const { query, body } = require('express-validator');
const env = require('../config/environment');
const riskHeatmapController = require('../controllers/riskHeatmapController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

const heatmapLimiter =
  env.NODE_ENV === 'test'
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: Math.min(240, env.RATE_LIMIT_MAX_REQUESTS * 2),
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          success: false,
          message: 'Too many Risk Heatmap requests. Please retry shortly.',
        },
      });

const commonQueryValidators = [
  query('blockchain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', ...SUPPORTED_CHAINS])
    .withMessage(`blockchain must be one of: all, ${SUPPORTED_CHAINS.join(', ')}`),
  query('chain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', ...SUPPORTED_CHAINS])
    .withMessage(`chain must be one of: all, ${SUPPORTED_CHAINS.join(', ')}`),
  query('datePreset')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', '24h', '7d', '30d', '90d', 'custom'])
    .withMessage('datePreset must be one of: all, 24h, 7d, 30d, 90d, custom'),
  query('direction')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['all', 'incoming', 'outgoing'])
    .withMessage('direction must be one of: all, incoming, outgoing'),
  query('interval')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(['hour', 'day', 'week', 'month'])
    .withMessage('interval must be one of: hour, day, week, month'),
  query('riskCategory')
    .optional()
    .isString()
    .trim()
    .custom((val) => {
      const allowed = ['all', 'low', 'medium', 'high', 'critical', 'unavailable', 'unknown'];
      if (!allowed.includes(String(val).toLowerCase())) {
        throw new Error('riskCategory must be one of: all, Low, Medium, High, Critical, Unavailable');
      }
      return true;
    }),
  query('minAmount')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('minAmount must be a non-negative number.'),
  query('maxAmount')
    .optional({ checkFalsy: true })
    .isFloat({ min: 0 })
    .withMessage('maxAmount must be a non-negative number.'),
  query('metric')
    .optional()
    .isIn(['avgRiskScore', 'maxRiskScore', 'highRiskCount', 'anomalyCount', 'txCount'])
    .withMessage('Invalid wallet heatmap metric.'),
  query('sortBy')
    .optional()
    .isIn(['riskScore', 'activity', 'anomalies', 'recent'])
    .withMessage('Invalid sortBy value.'),
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc.'),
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
router.use(heatmapLimiter);

router.get('/overview', commonQueryValidators, riskHeatmapController.getOverview);
router.get('/time', commonQueryValidators, riskHeatmapController.getTimeHeatmap);
router.get('/volume', commonQueryValidators, riskHeatmapController.getVolumeHeatmap);
router.get('/wallets', commonQueryValidators, riskHeatmapController.getWalletHeatmap);
router.get('/clusters', commonQueryValidators, riskHeatmapController.getClusterHeatmap);
router.get('/anomalies', commonQueryValidators, riskHeatmapController.getAnomalyHeatmap);
router.get('/cell-details', commonQueryValidators, riskHeatmapController.getCellDetails);
router.get('/export/csv', commonQueryValidators, riskHeatmapController.exportCsv);
router.post(
  '/export/pdf',
  [
    body('section')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['summary', 'time', 'volume', 'wallets', 'clusters', 'anomalies'])
      .withMessage('section must be one of: summary, time, volume, wallets, clusters, anomalies'),
    body('registerIntegrity')
      .optional()
      .isBoolean()
      .withMessage('registerIntegrity must be a boolean.'),
    body('caseId')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isLength({ max: 60 })
      .withMessage('caseId cannot exceed 60 characters.'),
    validateRequest,
  ],
  riskHeatmapController.exportPdf
);

module.exports = router;
