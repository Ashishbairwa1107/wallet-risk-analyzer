const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const walletIntelligenceProfileSchema = new mongoose.Schema(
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
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      default: null,
      index: true,
    },
    riskSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    contentHash: {
      type: String,
      default: null,
      index: true,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    isLatest: {
      type: Boolean,
      default: true,
      index: true,
    },
    dateRange: {
      preset: { type: String, default: 'all' },
      startDate: { type: String, default: null },
      endDate: { type: String, default: null },
    },
    profileMetrics: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    activityClassification: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    topCounterparties: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    behavioralInsights: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    chartData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    tokenActivity: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    dataCoverage: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    generatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

walletIntelligenceProfileSchema.index({ userId: 1, generatedAt: -1 });
walletIntelligenceProfileSchema.index({ userId: 1, walletAddress: 1, blockchain: 1, generatedAt: -1 });

module.exports = mongoose.model('WalletIntelligenceProfile', walletIntelligenceProfileSchema);
