const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const xaiExplanationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    walletAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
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
    },
    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    riskCategory: {
      type: String,
      required: true,
      enum: ['Low', 'Medium', 'High', 'Critical'],
    },
    riskLevel: {
      type: String,
      required: true,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    },
    modelName: {
      type: String,
      required: true,
      default: 'rule-based-behavioral-baseline',
    },
    modelVersion: {
      type: String,
      required: true,
      default: 'rule-based-baseline-v1',
    },
    modelArchitecture: {
      type: String,
      default: null,
    },
    featureSchemaVersion: {
      type: String,
      required: true,
      default: 'wallet-features-v1',
    },
    explanationMethod: {
      type: String,
      required: true,
    },
    explainerType: {
      type: String,
      default: null,
    },
    explanationStatus: {
      type: String,
      required: true,
      enum: ['success', 'rule_based_fallback', 'model_unavailable', 'error'],
      default: 'success',
    },
    mlModelAvailable: {
      type: Boolean,
      default: false,
    },
    isRuleBasedFallback: {
      type: Boolean,
      default: false,
    },
    predictedClass: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    explainedClass: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    classLabels: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    classProbabilities: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    baseValue: {
      type: Number,
      default: null,
    },
    modelOutput: {
      type: Number,
      default: null,
    },
    reconstructedOutput: {
      type: Number,
      default: null,
    },
    outputSpace: {
      type: String,
      default: null,
    },
    additivityVerified: {
      type: Boolean,
      default: false,
    },
    additivityError: {
      type: Number,
      default: null,
    },
    featureContributions: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    topRiskFactors: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    riskReducingFactors: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    explanationCoverage: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    narrativeSummary: {
      type: String,
      default: '',
    },
    narrativeDetails: {
      type: [String],
      default: [],
    },
    limitations: {
      type: [String],
      default: [],
    },
    analysisTimestamp: {
      type: Date,
      default: null,
    },
    generatedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

xaiExplanationSchema.index({ userId: 1, generatedAt: -1 });
xaiExplanationSchema.index({ walletAnalysisId: 1, generatedAt: -1 });
xaiExplanationSchema.index({ userId: 1, walletAddress: 1, generatedAt: -1 });
xaiExplanationSchema.index({ userId: 1, walletAnalysisId: 1, modelVersion: 1 });

xaiExplanationSchema.methods.toClientJSON = function toClientJSON() {
  return {
    explanationId: this._id.toString(),
    analysisId: this.walletAnalysisId.toString(),
    walletAnalysisId: this.walletAnalysisId.toString(),
    walletAddress: this.walletAddress,
    blockchain: this.blockchain,
    riskScore: this.riskScore,
    riskCategory: this.riskCategory,
    riskLevel: this.riskLevel,
    modelName: this.modelName,
    modelVersion: this.modelVersion,
    modelArchitecture: this.modelArchitecture || null,
    featureSchemaVersion: this.featureSchemaVersion,
    explanationMethod: this.explanationMethod,
    explainerType: this.explainerType || null,
    explanationStatus: this.explanationStatus,
    mlModelAvailable: Boolean(this.mlModelAvailable),
    isRuleBasedFallback: Boolean(this.isRuleBasedFallback),
    predictedClass: this.predictedClass ?? null,
    explainedClass: this.explainedClass ?? null,
    classLabels: Array.isArray(this.classLabels) ? this.classLabels : [],
    classProbabilities: this.classProbabilities || {},
    baseValue: this.baseValue ?? null,
    modelOutput: this.modelOutput ?? null,
    reconstructedOutput: this.reconstructedOutput ?? null,
    outputSpace: this.outputSpace || null,
    additivityVerified: Boolean(this.additivityVerified),
    additivityError: this.additivityError ?? null,
    featureContributions: Array.isArray(this.featureContributions) ? this.featureContributions : [],
    topRiskFactors: Array.isArray(this.topRiskFactors) ? this.topRiskFactors : [],
    riskReducingFactors: Array.isArray(this.riskReducingFactors) ? this.riskReducingFactors : [],
    explanationCoverage: this.explanationCoverage || {},
    narrativeSummary: this.narrativeSummary || '',
    narrativeDetails: Array.isArray(this.narrativeDetails) ? this.narrativeDetails : [],
    limitations: Array.isArray(this.limitations) ? this.limitations : [],
    analysisTimestamp:
      this.analysisTimestamp instanceof Date
        ? this.analysisTimestamp.toISOString()
        : this.analysisTimestamp || null,
    generatedAt:
      this.generatedAt instanceof Date ? this.generatedAt.toISOString() : this.generatedAt,
  };
};

module.exports = mongoose.model('XAIExplanation', xaiExplanationSchema);
