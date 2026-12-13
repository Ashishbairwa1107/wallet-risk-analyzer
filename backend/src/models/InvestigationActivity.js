const mongoose = require('mongoose');

const ACTIVITY_EVENT_TYPES = [
  'Case Created',
  'Case Updated',
  'Wallet Added',
  'Wallet Removed',
  'Transaction Attached',
  'Transaction Removed',
  'Evidence Added',
  'Evidence Removed',
  'Investigation Note Added',
  'Investigation Note Updated',
  'Investigation Note Deleted',
  'Fund Flow Linked',
  'Fund Flow Unlinked',
  'Relationship Analysis Linked',
  'Relationship Analysis Unlinked',
  'Contract Analysis Linked',
  'Contract Analysis Unlinked',
  'Priority Changed',
  'Status Changed',
  'Report Generated',
  'Case Archived',
  'Case Deleted',
];

const investigationActivitySchema = new mongoose.Schema(
  {
    caseObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InvestigationCase',
      required: true,
      index: true,
    },
    caseId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    createdByName: {
      type: String,
      default: '',
    },
    eventType: {
      type: String,
      required: true,
      enum: ACTIVITY_EVENT_TYPES,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    relatedEntityType: {
      type: String,
      default: null,
    },
    relatedEntityId: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

investigationActivitySchema.index({ caseId: 1, userId: 1, createdAt: 1 });
investigationActivitySchema.index({ caseObjectId: 1, userId: 1, createdAt: 1 });

module.exports = mongoose.model('InvestigationActivity', investigationActivitySchema);
module.exports.ACTIVITY_EVENT_TYPES = ACTIVITY_EVENT_TYPES;
