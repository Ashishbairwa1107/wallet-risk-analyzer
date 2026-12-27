const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const DEVIATION_CATEGORIES = [
  'frequency_increase',
  'frequency_decrease',
  'transaction_size_change',
  'large_transaction',
  'inactive_period_activity',
  'new_counterparty_spike',
  'directional_ratio_shift',
  'interval_pattern_change',
  'volume_change',
  'interaction_pattern_change',
  'ml_behavioral_outlier',
];

const DEVIATION_METHODOLOGIES = ['statistical', 'rule_based', 'ml_based'];
const DEVIATION_SEVERITIES = ['low', 'medium', 'high', 'critical'];

const behavioralDeviationSchema = new mongoose.Schema(
  {
    detectionId: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    fingerprintId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletBehavioralFingerprint',
      default: null,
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
    },
    category: {
      type: String,
      required: true,
      enum: DEVIATION_CATEGORIES,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    asset: {
      type: String,
      default: null,
    },
    historicalValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    currentValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    deviationValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    percentageChange: {
      type: Number,
      default: null,
    },
    methodology: {
      type: String,
      required: true,
      enum: DEVIATION_METHODOLOGIES,
    },
    ruleReference: {
      type: String,
      default: '',
    },
    statisticalDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    severity: {
      type: String,
      required: true,
      enum: DEVIATION_SEVERITIES,
      default: 'low',
      index: true,
    },
    explanation: {
      type: String,
      required: true,
      trim: true,
    },
    comparisonPeriod: {
      preset: { type: String, default: null },
      baselineStartDate: { type: Date, default: null },
      baselineEndDate: { type: Date, default: null },
      currentStartDate: { type: Date, default: null },
      currentEndDate: { type: Date, default: null },
      baselineTxCount: { type: Number, default: 0 },
      currentTxCount: { type: Number, default: 0 },
    },
    supportingTransactionIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'Transaction',
      default: [],
    },
    supportingTxHashes: {
      type: [String],
      default: [],
    },
    detectedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

behavioralDeviationSchema.index({ userId: 1, walletAddress: 1, blockchain: 1, fingerprintVersion: -1, detectedAt: -1 });
behavioralDeviationSchema.index({ userId: 1, walletAddress: 1, blockchain: 1, category: 1 });
behavioralDeviationSchema.index({ userId: 1, severity: 1, detectedAt: -1 });

module.exports = mongoose.model('BehavioralDeviation', behavioralDeviationSchema);
module.exports.DEVIATION_CATEGORIES = DEVIATION_CATEGORIES;
module.exports.DEVIATION_METHODOLOGIES = DEVIATION_METHODOLOGIES;
module.exports.DEVIATION_SEVERITIES = DEVIATION_SEVERITIES;
