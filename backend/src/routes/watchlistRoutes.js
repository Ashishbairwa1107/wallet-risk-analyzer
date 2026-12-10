const express = require('express');
const { body } = require('express-validator');
const watchlistController = require('../controllers/watchlistController');
const { protect } = require('../middleware/authMiddleware');
const { validateRequest } = require('../middleware/validationMiddleware');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const router = express.Router();

// All watchlist endpoints require authenticated user ownership
router.use(protect);

router.post(
  '/',
  [
    body('walletAddress')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('walletAddress cannot be empty.'),
    body('wallet_address')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('wallet_address cannot be empty.'),
    body().custom((value) => {
      if (!value.walletAddress && !value.wallet_address) {
        throw new Error('Wallet address is required.');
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
    body('label')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 80 })
      .withMessage('Label cannot exceed 80 characters.'),
    body('addressType')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['wallet', 'contract'])
      .withMessage('addressType must be either "wallet" or "contract".'),
    body('contractName')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 120 })
      .withMessage('contractName cannot exceed 120 characters.'),
    body('notes')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 1000 })
      .withMessage('Notes cannot exceed 1000 characters.'),
    validateRequest,
  ],
  watchlistController.createWatchlistEntry
);

router.get('/', watchlistController.listWatchlist);

router.get('/:id', watchlistController.getWatchlistEntryById);

router.put(
  '/:id',
  [
    body('label')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 80 })
      .withMessage('Label cannot exceed 80 characters.'),
    body('addressType')
      .optional()
      .isString()
      .trim()
      .toLowerCase()
      .isIn(['wallet', 'contract'])
      .withMessage('addressType must be either "wallet" or "contract".'),
    body('contractName')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 120 })
      .withMessage('contractName cannot exceed 120 characters.'),
    body('notes')
      .optional({ values: 'null' })
      .isString()
      .trim()
      .isLength({ max: 1000 })
      .withMessage('Notes cannot exceed 1000 characters.'),
    validateRequest,
  ],
  watchlistController.updateWatchlistEntry
);

router.delete('/:id', watchlistController.deleteWatchlistEntry);

module.exports = router;
