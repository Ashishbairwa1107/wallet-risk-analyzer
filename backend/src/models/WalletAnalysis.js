const mongoose = require('mongoose');

const suspiciousIndicatorSchema = new mongoose.Schema(
  {
    id: String,
    title: String,
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'low',
    },
    description: String,
    evidence: String,
    observedPeriod: String,
  },
  { _id: false }
);

const walletAnalysisSchema = new mongoose.Schema(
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
      enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'],
      default: 'ethereum',
      index: true,
    },
    riskScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    riskLevel: {
      type: String,
      required: true,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
    },
    riskCategory: {
      type: String,
      required: true,
      enum: ['Low', 'Medium', 'High', 'Critical'],
    },
    confidence: {
      type: Number,
      default: null,
    },
    analysisSource: {
      type: String,
      required: true,
      enum: ['live', 'demo', 'dataset'],
      default: 'live',
    },
    totalTransactions: {
      type: Number,
      required: true,
      default: 0,
    },
    incomingTransactions: {
      type: Number,
      required: true,
      default: 0,
    },
    outgoingTransactions: {
      type: Number,
      required: true,
      default: 0,
    },
    incomingValue: {
      type: Number,
      required: true,
      default: 0,
    },
    outgoingValue: {
      type: Number,
      required: true,
      default: 0,
    },
    averageTransactionValue: {
      type: Number,
      required: true,
      default: 0,
    },
    uniqueCounterparties: {
      type: Number,
      required: true,
      default: 0,
    },
    suspiciousIndicators: {
      type: [suspiciousIndicatorSchema],
      default: [],
    },
    featureSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    analysisPeriod: {
      firstTransactionDate: { type: String, default: '' },
      lastTransactionDate: { type: String, default: '' },
      windowDays: { type: Number, default: 0 },
    },
    timeline: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    networkGraph: {
      nodes: { type: [mongoose.Schema.Types.Mixed], default: [] },
      edges: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
    riskBreakdown: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    riskMethodology: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    mlAssessment: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    ruleBasedBaseline: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    dataCoverage: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    dataLimitations: {
      type: [String],
      default: [],
    },
    summaryNote: {
      type: String,
      default: '',
    },
    modelVersion: {
      type: String,
      required: true,
      default: 'rule-based-baseline-v1',
    },
    mlStatus: {
      type: String,
      enum: ['trained_model', 'unavailable', 'disabled', 'error'],
      default: 'disabled',
    },
    disclaimer: {
      type: String,
      required: true,
      default:
        'This automated risk assessment is an indicator based on statistical and behavioral features, not proof of wrongdoing.',
    },
  },
  {
    timestamps: true,
  }
);

walletAnalysisSchema.index({ createdAt: -1 });
walletAnalysisSchema.index({ userId: 1, createdAt: -1 });
walletAnalysisSchema.index({ userId: 1, walletAddress: 1, blockchain: 1 });
walletAnalysisSchema.index({ userId: 1, blockchain: 1, createdAt: -1 });
walletAnalysisSchema.index({ userId: 1, blockchain: 1, riskCategory: 1 });

module.exports = mongoose.model('WalletAnalysis', walletAnalysisSchema);
