const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const contractAnalysisSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    contractAddress: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedAddress: {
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
    analysisType: {
      type: String,
      enum: ['basic', 'vulnerability', 'permissions', 'comprehensive'],
      default: 'comprehensive',
    },
    contractMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    verificationStatus: {
      type: String,
      enum: [
        'Verified Source Code',
        'Unverified Source Code',
        'Partially Available Source Code',
        'Source Code Unavailable',
      ],
      default: 'Source Code Unavailable',
    },
    compilerVersion: {
      type: String,
      default: null,
    },
    contractType: {
      type: String,
      default: 'Unknown Contract',
    },
    ownershipDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    permissionDetails: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    vulnerabilityFindings: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    activityFindings: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    activitySummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    riskLevel: {
      type: String,
      enum: ['LOW', 'MODERATE', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
    },
    riskCategory: {
      type: String,
      enum: ['Low Risk', 'Moderate Risk', 'Medium Risk', 'High Risk', 'Critical Risk'],
      required: true,
    },
    severityCounts: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    riskBreakdown: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    majorFactors: {
      type: [String],
      default: [],
    },
    recommendedActions: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    analysisCoverage: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    analysisEngine: {
      type: String,
      required: true,
      default: 'WRA Solidity & Bytecode Static Analyzer',
    },
    analyzerVersion: {
      type: String,
      required: true,
      default: 'wra-static-analyzer-v1.0.0',
    },
    slitherStatus: {
      type: String,
      default: 'disabled',
    },
    slitherMessage: {
      type: String,
      default: '',
    },
    modelVersion: {
      type: String,
      default: 'unavailable',
    },
    mlAnalysis: {
      type: mongoose.Schema.Types.Mixed,
      default: { modelStatus: 'disabled', predictions: null },
    },
    analysisStatus: {
      type: String,
      enum: ['completed', 'partial', 'failed'],
      default: 'completed',
    },
    disclaimer: {
      type: String,
      default:
        'Defensive automated screening only. Does not replace a professional manual smart contract security audit.',
    },
    generatedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: { createdAt: 'generatedAt', updatedAt: 'updatedAt' },
  }
);

contractAnalysisSchema.index({ userId: 1, generatedAt: -1 });
contractAnalysisSchema.index({ userId: 1, normalizedAddress: 1, blockchain: 1, generatedAt: -1 });

module.exports = mongoose.model('ContractAnalysis', contractAnalysisSchema);
