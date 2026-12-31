const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const NOTIFICATION_TYPES = [
  'analysis_completed',
  'high_risk',
  'report_generated',
  'contract_analysis_completed',
  'contract_high_risk',
  'contract_findings_changed',
  'contract_report_generated',
  'xai_explanation_generated',
  'relationship_alert',
  'investigation_updated',
];

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
      index: true,
    },
    type: {
      type: String,
      required: [true, 'Notification type is required.'],
      enum: {
        values: NOTIFICATION_TYPES,
        message: `Notification type must be one of: ${NOTIFICATION_TYPES.join(', ')}`,
      },
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required.'],
      trim: true,
      maxlength: [160, 'Notification title cannot exceed 160 characters.'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required.'],
      trim: true,
      maxlength: [1000, 'Notification message cannot exceed 1000 characters.'],
    },
    walletAddress: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined,
    },
    blockchain: {
      type: String,
      enum: SUPPORTED_CHAINS,
      default: undefined,
    },
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      default: undefined,
    },
    contractAddress: {
      type: String,
      lowercase: true,
      trim: true,
      default: undefined,
    },
    contractAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ContractAnalysis',
      default: undefined,
    },
    reportId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      default: undefined,
    },
    relationshipAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletRelationshipAnalysis',
      default: undefined,
    },
    caseId: {
      type: String,
      uppercase: true,
      trim: true,
      default: undefined,
    },
    investigationCaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InvestigationCase',
      default: undefined,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    dedupKey: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
  }
);

// Single-field and compound indexes for efficient user-specific notification queries
notificationSchema.index({ createdAt: -1 });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, type: 1, createdAt: -1 });
notificationSchema.index({ dedupKey: 1 }, { unique: true, sparse: true });

notificationSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    userId: this.userId.toString(),
    type: this.type,
    title: this.title,
    message: this.message,
    walletAddress: this.walletAddress || undefined,
    blockchain: this.blockchain || undefined,
    analysisId: this.analysisId ? this.analysisId.toString() : undefined,
    contractAddress: this.contractAddress || undefined,
    contractAnalysisId: this.contractAnalysisId ? this.contractAnalysisId.toString() : undefined,
    reportId: this.reportId ? this.reportId.toString() : undefined,
    caseId: this.caseId || undefined,
    investigationCaseId: this.investigationCaseId
      ? this.investigationCaseId.toString()
      : undefined,
    relationshipAnalysisId: this.relationshipAnalysisId
      ? this.relationshipAnalysisId.toString()
      : undefined,
    metadata: this.metadata || {},
    isRead: Boolean(this.isRead),
    createdAt: this.createdAt instanceof Date ? this.createdAt.toISOString() : this.createdAt,
  };
};

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
