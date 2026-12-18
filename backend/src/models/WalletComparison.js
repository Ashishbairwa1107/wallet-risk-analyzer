const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const comparedWalletRefSchema = new mongoose.Schema(
  {
    address: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    network: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
    },
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      default: null,
    },
    label: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
  },
  { _id: false }
);

const walletComparisonSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Comparison title is required.'],
      trim: true,
      maxlength: [140, 'Title cannot exceed 140 characters.'],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters.'],
      default: '',
    },
    network: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
    },
    wallets: {
      type: [comparedWalletRefSchema],
      required: true,
      validate: {
        validator(val) {
          return Array.isArray(val) && val.length >= 2 && val.length <= 4;
        },
        message: 'A saved comparison must contain between 2 and 4 wallets.',
      },
    },
    filters: {
      startDate: { type: String, default: null },
      endDate: { type: String, default: null },
    },
    summarySnapshot: {
      comparedWallets: { type: Number, default: 0 },
      analyzedWallets: { type: Number, default: 0 },
      highestRiskAddress: { type: String, default: null },
      highestRiskScore: { type: Number, default: null },
      commonCounterpartyCount: { type: Number, default: 0 },
      sharedIndicatorCount: { type: Number, default: 0 },
    },
  },
  {
    timestamps: true,
  }
);

walletComparisonSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('WalletComparison', walletComparisonSchema);
