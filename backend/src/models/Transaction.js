const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      required: true,
      index: true,
    },
    transactionHash: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    fromAddress: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    toAddress: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    value: {
      type: Number,
      required: true,
      default: 0,
    },
    timestamp: {
      type: Date,
      required: true,
    },
    blockNumber: {
      type: Number,
      required: true,
      default: 0,
    },
    direction: {
      type: String,
      required: true,
      enum: ['incoming', 'outgoing'],
    },
    status: {
      type: String,
      required: true,
      enum: ['confirmed', 'failed'],
      default: 'confirmed',
    },
    network: {
      type: String,
      enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'],
      default: 'ethereum',
    },
    asset: {
      type: String,
      default: 'ETH',
      trim: true,
    },
    assetType: {
      type: String,
      enum: ['native', 'erc20'],
      default: 'native',
    },
    gasUsed: {
      type: Number,
      default: null,
    },
    timestampMissing: {
      type: Boolean,
      default: false,
    },
    counterpartyLabel: {
      type: String,
      default: undefined,
    },
    flaggedCounterparty: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

transactionSchema.index({ analysisId: 1, timestamp: -1 });
transactionSchema.index({ analysisId: 1, transactionHash: 1 }, { unique: true });
transactionSchema.index({ analysisId: 1, status: 1, timestamp: -1 });
transactionSchema.index({ analysisId: 1, direction: 1, timestamp: -1 });
transactionSchema.index({ analysisId: 1, flaggedCounterparty: 1, timestamp: -1 });
transactionSchema.index({ timestamp: -1, status: 1 });
transactionSchema.index({ fromAddress: 1, toAddress: 1 });
transactionSchema.index({ fromAddress: 1, timestamp: -1 });
transactionSchema.index({ toAddress: 1, timestamp: -1 });

module.exports = mongoose.model('Transaction', transactionSchema);
