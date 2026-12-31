const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { authLimiter } = require('../middleware/rateLimitMiddleware');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  [
    body('fullName')
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Full name must be between 2 and 100 characters.'),
    body('email').trim().isEmail().withMessage('Please provide a valid email address.'),
    body('password')
      .isString()
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long.'),
    body('organization').optional().isString().isLength({ max: 120 }),
    validateRequest,
  ],
  authController.register
);

router.post(
  '/login',
  authLimiter,
  [
    body('email').trim().isEmail().withMessage('Please provide a valid email address.'),
    body('password').isString().notEmpty().withMessage('Password is required.'),
    body('rememberMe').optional().isBoolean(),
    validateRequest,
  ],
  authController.login
);

router.get('/me', protect, authController.getMe);
router.post('/logout', authController.logout);

router.post(
  '/change-password',
  authLimiter,
  protect,
  [
    body('currentPassword').isString().notEmpty().withMessage('Current password is required.'),
    body('newPassword')
      .isString()
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters long.'),
    validateRequest,
  ],
  authController.changePassword
);

module.exports = router;
