const express = require('express');
const { body } = require('express-validator');
const networkVisualizationController = require('../controllers/networkVisualizationController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');

const router = express.Router();

// All network visualization endpoints require authentication to protect user investigation records
router.use(protect);

// Static routes MUST be declared before /:address parameter route
router.get('/relationships', networkVisualizationController.getFilteredRelationships);

router.post(
  '/clusters',
  [
    body('nodes').isArray().withMessage('nodes must be an array.'),
    body('edges').isArray().withMessage('edges must be an array.'),
    body('algorithm')
      .optional()
      .isIn(['label-propagation', 'connected-components'])
      .withMessage('algorithm must be either "label-propagation" or "connected-components".'),
    validateRequest,
  ],
  networkVisualizationController.analyzeClusters
);

router.get('/wallet/:address/details', networkVisualizationController.getWalletDetails);
router.get('/:address/connections', networkVisualizationController.getWalletConnections);
router.get('/:address', networkVisualizationController.getInitialNetwork);

module.exports = router;
