const mongoose = require('mongoose');

const evidenceReferenceSubSchema = new mongoose.Schema(
  {
    refId: {
      type: String,
      required: true,
      trim: true,
    },
    evidenceType: {
      type: String,
      required: true,
      enum: [
        'wallet_analysis',
        'transaction',
        'xai_explanation',
        'anomaly_record',
        'fund_flow_trace',
        'fund_flow_path',
        'relationship_analysis',
        'contract_analysis',
        'intelligence_profile',
        'behavioral_fingerprint',
        'behavioral_deviation',
        'investigation_case',
        'investigation_note',
        'case_evidence',
        'report',
      ],
    },
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    summary: {
      type: String,
      trim: true,
      maxlength: 600,
      default: '',
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
    },
    route: {
      type: String,
      trim: true,
      default: null,
    },
    walletAddress: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    transactionHash: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    analysisId: {
      type: String,
      trim: true,
      default: null,
    },
    caseId: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },
    sourceModule: {
      type: String,
      trim: true,
      default: '',
    },
    timestamp: {
      type: String,
      default: null,
    },
    verified: {
      type: Boolean,
      default: true,
    },
    citedByAssistant: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const transactionCardSubSchema = new mongoose.Schema(
  {
    transactionHash: { type: String, required: true, lowercase: true, trim: true },
    fromAddress: { type: String, required: true, lowercase: true, trim: true },
    toAddress: { type: String, required: true, lowercase: true, trim: true },
    value: { type: Number, required: true, default: 0 },
    assetSymbol: { type: String, default: 'ETH' },
    timestamp: { type: String, default: null },
    direction: { type: String, enum: ['incoming', 'outgoing', 'unknown'], default: 'unknown' },
    status: { type: String, default: 'confirmed' },
    riskIndicator: { type: String, default: null },
    evidenceRefId: { type: String, default: null },
    analysisId: { type: String, default: null },
    route: { type: String, default: null },
  },
  { _id: false }
);

const investigationMessageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InvestigationConversation',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    role: {
      type: String,
      required: true,
      enum: ['user', 'assistant'],
    },
    content: {
      type: String,
      required: true,
      maxlength: 20000,
    },
    questionCategory: {
      type: String,
      enum: [
        'wallet_risk',
        'transaction',
        'fund_flow',
        'network_relationship',
        'investigation',
        'smart_contract',
        'comparison',
        'behavioral_fingerprint',
        'general',
      ],
      default: 'general',
    },
    status: {
      type: String,
      enum: ['completed', 'insufficient_evidence', 'provider_unavailable', 'error'],
      default: 'completed',
    },
    isAiGenerated: {
      type: Boolean,
      default: false,
    },
    evidenceReferences: {
      type: [evidenceReferenceSubSchema],
      default: [],
    },
    transactionCards: {
      type: [transactionCardSubSchema],
      default: [],
    },
    observedFacts: {
      type: [String],
      default: [],
    },
    interpretations: {
      type: [String],
      default: [],
    },
    missingDataNotices: {
      type: [String],
      default: [],
    },
    suggestedFollowUps: {
      type: [String],
      default: [],
    },
    discussedIndicators: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    groundingMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    errorCode: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

investigationMessageSchema.index({ conversationId: 1, createdAt: 1 });
investigationMessageSchema.index({ userId: 1, createdAt: -1 });
investigationMessageSchema.index({ userId: 1, 'evidenceReferences.refId': 1 });

investigationMessageSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    conversationId: this.conversationId.toString(),
    role: this.role,
    content: this.content,
    questionCategory: this.questionCategory || 'general',
    status: this.status || 'completed',
    isAiGenerated: Boolean(this.isAiGenerated),
    evidenceReferences: Array.isArray(this.evidenceReferences) ? this.evidenceReferences : [],
    transactionCards: Array.isArray(this.transactionCards) ? this.transactionCards : [],
    observedFacts: Array.isArray(this.observedFacts) ? this.observedFacts : [],
    interpretations: Array.isArray(this.interpretations) ? this.interpretations : [],
    missingDataNotices: Array.isArray(this.missingDataNotices) ? this.missingDataNotices : [],
    suggestedFollowUps: Array.isArray(this.suggestedFollowUps) ? this.suggestedFollowUps : [],
    groundingMetadata: this.groundingMetadata || {},
    errorCode: this.errorCode || null,
    createdAt: this.createdAt ? new Date(this.createdAt).toISOString() : null,
  };
};

module.exports = mongoose.model('InvestigationMessage', investigationMessageSchema);
