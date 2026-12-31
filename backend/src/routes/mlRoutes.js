const express = require('express');
const { body, param, query } = require('express-validator');
const mlController = require('../controllers/mlController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { analysisLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

const SAFE_VERSION_RE = /^[a-zA-Z0-9._-]+$/;
const ALLOWED_SCOPES = ['elliptic', 'ethereum_wallet', 'contract'];
const ALLOWED_STRATEGIES = [
  'none',
  'class_weight',
  'random_oversample',
  'random_undersample',
  'smote',
];

const optionalVersionQueryValidator = [
  query('version')
    .optional({ nullable: true })
    .isString()
    .trim()
    .matches(SAFE_VERSION_RE)
    .withMessage('Invalid model version query parameter.'),
  validateRequest,
];

// Read-only evaluation & registry inspection endpoints (matches public /model-evaluation page)
router.get('/evaluation/summary', optionalVersionQueryValidator, mlController.getEvaluationSummary);
router.get('/evaluation/confusion-matrix', optionalVersionQueryValidator, mlController.getConfusionMatrix);
router.get('/evaluation/model-comparison', optionalVersionQueryValidator, mlController.getModelComparison);
router.get('/evaluation/model-info', optionalVersionQueryValidator, mlController.getModelInfo);
router.get('/pipelines', mlController.getPipelines);
router.get(
  '/models',
  [
    query('scope')
      .optional({ nullable: true })
      .isString()
      .trim()
      .isIn(ALLOWED_SCOPES)
      .withMessage(`scope must be one of: ${ALLOWED_SCOPES.join(', ')}`),
    validateRequest,
  ],
  mlController.listModels
);
router.get(
  '/models/:version',
  [
    param('version')
      .isString()
      .trim()
      .matches(SAFE_VERSION_RE)
      .withMessage('Invalid model version format.'),
    validateRequest,
  ],
  mlController.getModelDetail
);

// Sensitive training operations strictly require authenticated admin role
router.post(
  '/train',
  protect,
  authorize('admin'),
  analysisLimiter,
  [
    body('data_dir')
      .isString()
      .trim()
      .notEmpty()
      .withMessage('data_dir is required.'),
    body('include_causal_graph_features').optional().isBoolean(),
    body('imbalance_strategies')
      .optional()
      .isArray({ min: 1 })
      .custom((arr) => arr.every((s) => ALLOWED_STRATEGIES.includes(s)))
      .withMessage(`imbalance_strategies must be drawn from: ${ALLOWED_STRATEGIES.join(', ')}`),
    body('random_seed').optional().isInt({ min: 0, max: 999999 }),
    body('model_version')
      .optional({ nullable: true })
      .isString()
      .trim()
      .matches(SAFE_VERSION_RE)
      .withMessage('Invalid model_version format.'),
    validateRequest,
  ],
  mlController.triggerTraining
);

router.get(
  '/train/:jobId',
  protect,
  authorize('admin'),
  [
    param('jobId')
      .isString()
      .trim()
      .matches(SAFE_VERSION_RE)
      .withMessage('Invalid job ID format.'),
    validateRequest,
  ],
  mlController.getTrainingJob
);

module.exports = router;
