const { body, param, query } = require('express-validator');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const validateExplainRequest = [
  body('walletAnalysisId')
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('walletAnalysisId cannot be empty.'),
  body('analysisId')
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('analysisId cannot be empty.'),
  body('walletAddress')
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('walletAddress cannot be empty.'),
  body().custom((value) => {
    if (!value.walletAnalysisId && !value.analysisId && !value.walletAddress) {
      throw new Error('Provide either walletAnalysisId or walletAddress to generate an explanation.');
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
  body('refreshAnalysis')
    .optional()
    .isBoolean()
    .withMessage('refreshAnalysis must be a boolean.'),
  body('forceRegenerate')
    .optional()
    .isBoolean()
    .withMessage('forceRegenerate must be a boolean.'),
  validateRequest,
];

const validateAnalysisIdParam = [
  param('analysisId')
    .isMongoId()
    .withMessage('Invalid analysisId format.'),
  validateRequest,
];

const validateCompareRequest = [
  body('analysisIdA')
    .optional()
    .isMongoId()
    .withMessage('Invalid analysisIdA format.'),
  body('analysisIdB')
    .optional()
    .isMongoId()
    .withMessage('Invalid analysisIdB format.'),
  body('walletAddressA').optional().isString().trim(),
  body('walletAddressB').optional().isString().trim(),
  body('blockchain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(SUPPORTED_CHAINS)
    .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
  body().custom((value) => {
    const hasIds = value.analysisIdA && value.analysisIdB;
    const hasAddrs = value.walletAddressA && value.walletAddressB;
    if (!hasIds && !hasAddrs) {
      throw new Error('Provide either analysisIdA & analysisIdB or walletAddressA & walletAddressB.');
    }
    return true;
  }),
  validateRequest,
];

const validateHistoryQuery = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be >= 1.'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100.'),
  query('blockchain')
    .optional()
    .isString()
    .trim()
    .toLowerCase()
    .isIn(SUPPORTED_CHAINS)
    .withMessage(`blockchain must be one of: ${SUPPORTED_CHAINS.join(', ')}`),
  validateRequest,
];

module.exports = {
  validateExplainRequest,
  validateAnalysisIdParam,
  validateCompareRequest,
  validateHistoryQuery,
};
