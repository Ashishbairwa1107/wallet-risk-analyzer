const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const walletBehavioralFingerprintSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    walletAddress: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    blockchain: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
      index: true,
    },
    fingerprintVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    isLatest: {
      type: Boolean,
      default: true,
      index: true,
    },
    contentHash: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    baselineStartDate: {
      type: Date,
      default: null,
    },
    baselineEndDate: {
      type: Date,
      default: null,
    },
    firstObservedTxDate: {
      type: Date,
      default: null,
    },
    latestObservedTxDate: {
      type: Date,
      default: null,
    },
    totalTransactions: {
      type: Number,
      required: true,
      default: 0,
    },
    rawTransactionsScanned: {
      type: Number,
      default: 0,
    },
    duplicateTransactionsRemoved: {
      type: Number,
      default: 0,
    },
    timezone: {
      type: String,
      default: 'UTC',
    },
    primaryAsset: {
      type: String,
      default: 'ETH',
    },
    availableAssets: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    frequencyMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timingMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    transactionSizeMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    directionalMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    interactionMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    normalizedProfile: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    deviationScore: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    deviationSummary: {
      totalDeviations: { type: Number, default: 0 },
      highOrCritical: { type: Number, default: 0 },
      categories: { type: [String], default: [] },
      status: {
        type: String,
        enum: ['ok', 'insufficient_data', 'no_changes_detected'],
        default: 'no_changes_detected',
      },
    },
    comparisonSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    dataCoverage: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    sourceSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    mlAnomalyStatus: {
      type: String,
      enum: ['disabled', 'unavailable', 'insufficient_data', 'evaluated', 'error'],
      default: 'disabled',
    },
    disclaimer: {
      type: String,
      default:
        'A behavioral fingerprint describes observed on-chain activity for this address only. It does not identify the real-world owner or establish intent or wrongdoing.',
    },
    generatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lastComparedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

walletBehavioralFingerprintSchema.index(
  { userId: 1, walletAddress: 1, blockchain: 1, fingerprintVersion: -1 },
  { unique: true }
);
walletBehavioralFingerprintSchema.index({ userId: 1, walletAddress: 1, blockchain: 1, isLatest: 1 });
walletBehavioralFingerprintSchema.index({ userId: 1, generatedAt: -1 });
walletBehavioralFingerprintSchema.index({ userId: 1, walletAddress: 1, blockchain: 1, generatedAt: -1 });

module.exports = mongoose.model('WalletBehavioralFingerprint', walletBehavioralFingerprintSchema);
