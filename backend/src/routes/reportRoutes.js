const express = require('express');
const reportController = require('../controllers/reportController');
const { protect } = require('../middleware/authMiddleware');
const { reportLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.get('/reports', protect, reportController.listReports);
router.get('/report/:analysisId', protect, reportLimiter, reportController.downloadReport);

module.exports = router;
