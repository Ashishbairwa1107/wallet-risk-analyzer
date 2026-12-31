const express = require('express');
const { body } = require('express-validator');
const contractController = require('../controllers/contractController');
const { protect, optionalAuth } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { analysisLimiter } = require('../middleware/rateLimitMiddleware');
const { SUPPORTED_CHAINS, SUPPORTED_ANALYSIS_TYPES } = require('../utils/contractValidation');

const router = express.Router();

router.post(
  '/analyze',
  optionalAuth,
  analysisLimiter,
  [
    body('contractAddress')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('contractAddress cannot be empty.'),
    body('contract_address')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('contract_address cannot be empty.'),
    body().custom((value) => {
      if (!value.contractAddress && !value.contract_address) {
        throw new Error('contractAddress is required.');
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
    body('analysisType')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(SUPPORTED_ANALYSIS_TYPES)
      .withMessage(`analysisType must be one of: ${SUPPORTED_ANALYSIS_TYPES.join(', ')}`),
    body('contractName')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 120 })
      .withMessage('contractName cannot exceed 120 characters.'),
    validateRequest,
  ],
  contractController.analyzeContract
);

router.get('/history', protect, contractController.getContractHistory);

router.post(
  '/compare',
  optionalAuth,
  analysisLimiter,
  [
    body().custom((value) => {
      const hasA = value.contractA || value.contract_a || value.analysisIdA;
      const hasB = value.contractB || value.contract_b || value.analysisIdB;
      if (!hasA || !hasB) {
        throw new Error('Two contract addresses or analysis IDs are required to compare.');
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
    validateRequest,
  ],
  contractController.compareContracts
);

router.get('/:id/findings', protect, contractController.getContractFindingsById);
router.get('/:id/report', protect, contractController.downloadContractReport);
router.get('/:id', protect, contractController.getContractAnalysisById);
router.delete('/:id', protect, contractController.deleteContractAnalysis);

module.exports = router;
