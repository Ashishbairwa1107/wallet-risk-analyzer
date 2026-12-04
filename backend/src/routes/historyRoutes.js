const express = require('express');
const historyController = require('../controllers/historyController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/history', protect, historyController.getHistory);
router.get('/:analysisId/timeline', protect, historyController.getAnalysisTimeline);
router.get('/:analysisId', protect, historyController.getAnalysisById);
router.delete('/:analysisId', protect, historyController.deleteAnalysis);

module.exports = router;
