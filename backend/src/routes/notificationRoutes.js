const express = require('express');
const { body, query } = require('express-validator');
const notificationController = require('../controllers/notificationController');
const { NOTIFICATION_TYPES } = require('../models/Notification');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');

const router = express.Router();

// All notification endpoints enforce JWT authentication and user ownership
router.use(protect);

router.get(
  '/',
  [
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('page must be a positive integer.'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('limit must be an integer between 1 and 100.'),
    query('status')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['all', 'unread', 'read'])
      .withMessage('status must be one of: all, unread, read.'),
    query('isRead')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['true', 'false'])
      .withMessage('isRead must be true or false.'),
    query('type')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['all', ...NOTIFICATION_TYPES])
      .withMessage(`type must be one of: all, ${NOTIFICATION_TYPES.join(', ')}.`),
    validateRequest,
  ],
  notificationController.listNotifications
);

router.get('/unread-count', notificationController.getUnreadCount);

router.get('/preferences', notificationController.getPreferences);

const preferenceValidators = [
  body('analysisCompleted')
    .optional()
    .isBoolean()
    .withMessage('analysisCompleted must be a boolean.'),
  body('highRisk')
    .optional()
    .isBoolean()
    .withMessage('highRisk must be a boolean.'),
  body('reportGenerated')
    .optional()
    .isBoolean()
    .withMessage('reportGenerated must be a boolean.'),
  body().custom((value) => {
    if (
      value.analysisCompleted === undefined &&
      value.highRisk === undefined &&
      value.reportGenerated === undefined
    ) {
      throw new Error('At least one notification preference field must be provided.');
    }
    return true;
  }),
  validateRequest,
];

router.put('/preferences', preferenceValidators, notificationController.updatePreferences);
router.patch('/preferences', preferenceValidators, notificationController.updatePreferences);

// Static route must precede /:id/read
router.patch('/mark-all-read', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);

router.delete('/:id', notificationController.deleteNotification);
router.delete('/', notificationController.clearAllNotifications);

module.exports = router;
