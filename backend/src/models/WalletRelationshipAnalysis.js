const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const walletRelationshipAnalysisSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    rootWalletAddress: {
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
    analysisDepth: {
      type: Number,
      required: true,
      min: 1,
      max: 3,
      default: 2,
    },
    thresholds: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    dataSignature: {
      type: String,
      index: true,
    },
    overviewMetrics: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    connectedWallets: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    relationshipEdges: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    sharedCounterparties: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    repeatedRelationships: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    detectedPatterns: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    riskIndicators: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    networkSummary: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    dataCoverage: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    providerMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    generatedAt: {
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

walletRelationshipAnalysisSchema.index({ userId: 1, generatedAt: -1 });
walletRelationshipAnalysisSchema.index({
  userId: 1,
  rootWalletAddress: 1,
  blockchain: 1,
  analysisDepth: 1,
  generatedAt: -1,
});
walletRelationshipAnalysisSchema.index({
  userId: 1,
  rootWalletAddress: 1,
  blockchain: 1,
  analysisDepth: 1,
  dataSignature: 1,
});

module.exports = mongoose.model(
  'WalletRelationshipAnalysis',
  walletRelationshipAnalysisSchema
);
