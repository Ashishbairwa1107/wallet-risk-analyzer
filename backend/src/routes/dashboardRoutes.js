const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/metrics', dashboardController.getDashboardMetrics);
router.get('/preferences', dashboardController.getDashboardPreferences);
router.put('/preferences', dashboardController.updateDashboardPreferences);
router.post('/preferences/reset', dashboardController.resetDashboardPreferences);

module.exports = router;
