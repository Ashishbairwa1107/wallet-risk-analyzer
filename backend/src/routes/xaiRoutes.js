const express = require('express');
const xaiController = require('../controllers/xaiController');
const { protect } = require('../middleware/authMiddleware');
const {
  validateExplainRequest,
  validateAnalysisIdParam,
  validateCompareRequest,
  validateHistoryQuery,
} = require('../utils/xaiValidation');

const router = express.Router();

// All XAI endpoints require authentication to protect user-scoped analysis records
router.use(protect);

router.post('/explain', validateExplainRequest, xaiController.explainWallet);
router.get('/history', validateHistoryQuery, xaiController.getExplanationHistory);
router.get('/global-importance', xaiController.getGlobalImportance);
router.post('/compare', validateCompareRequest, xaiController.compareWalletsXai);
router.get('/:analysisId', validateAnalysisIdParam, xaiController.getExplanationByAnalysisId);

module.exports = router;
