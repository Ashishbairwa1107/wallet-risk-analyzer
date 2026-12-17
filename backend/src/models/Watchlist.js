const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const watchlistSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
      index: true,
    },
    walletAddress: {
      type: String,
      required: [true, 'Wallet address is required.'],
      lowercase: true,
      trim: true,
    },
    blockchain: {
      type: String,
      required: [true, 'Blockchain network is required.'],
      enum: {
        values: SUPPORTED_CHAINS,
        message: `Unsupported blockchain network. Supported: ${SUPPORTED_CHAINS.join(', ')}`,
      },
      default: 'ethereum',
    },
    label: {
      type: String,
      trim: true,
      maxlength: [80, 'Custom label cannot exceed 80 characters.'],
      default: '',
    },
    addressType: {
      type: String,
      enum: ['wallet', 'contract'],
      default: 'wallet',
    },
    contractName: {
      type: String,
      trim: true,
      maxlength: [120, 'Contract name cannot exceed 120 characters.'],
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters.'],
      default: '',
    },
    // Extensible placeholder for future background monitoring phases (manual only for now)
    monitoringStatus: {
      type: String,
      enum: ['manual'],
      default: 'manual',
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate wallet entries per user and blockchain network
watchlistSchema.index({ userId: 1, walletAddress: 1, blockchain: 1 }, { unique: true });
watchlistSchema.index({ userId: 1, createdAt: -1 });
watchlistSchema.index({ userId: 1, label: 1 });

module.exports = mongoose.model('Watchlist', watchlistSchema);
