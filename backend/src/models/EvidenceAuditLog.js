const mongoose = require('mongoose');

const AUDIT_EVENT_TYPES = [
  'evidence_registered',
  'original_hash_generated',
  'file_verified',
  'integrity_mismatch_detected',
  'evidence_not_found_check',
  'evidence_downloaded',
  'new_evidence_version_registered',
  'evidence_archived',
];

const evidenceAuditLogSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      immutable: true,
      index: true,
    },
    evidenceId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      immutable: true,
      index: true,
    },
    evidenceObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EvidenceIntegrityRecord',
      default: null,
      immutable: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
      index: true,
    },
    performedByName: {
      type: String,
      trim: true,
      default: '',
      immutable: true,
    },
    caseId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      immutable: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: AUDIT_EVENT_TYPES,
      required: true,
      immutable: true,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
      index: true,
    },
    relevantHash: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      immutable: true,
    },
    verificationResult: {
      type: String,
      enum: ['verified', 'mismatch', 'not_found', null],
      default: null,
      immutable: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

evidenceAuditLogSchema.index({ evidenceObjectId: 1, timestamp: -1 });
evidenceAuditLogSchema.index({ userId: 1, timestamp: -1 });
evidenceAuditLogSchema.index({ caseId: 1, timestamp: -1 });

// Application-level append-only enforcement: audit records cannot be modified or deleted by app operations
function rejectAuditMutation(next) {
  return next(new Error('Evidence audit logs are append-only and cannot be modified or deleted.'));
}

evidenceAuditLogSchema.pre('updateOne', rejectAuditMutation);
evidenceAuditLogSchema.pre('findOneAndUpdate', rejectAuditMutation);
evidenceAuditLogSchema.pre('updateMany', rejectAuditMutation);
evidenceAuditLogSchema.pre('deleteOne', rejectAuditMutation);
evidenceAuditLogSchema.pre('findOneAndDelete', rejectAuditMutation);

evidenceAuditLogSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    eventId: this.eventId,
    evidenceId: this.evidenceId || null,
    userId: this.userId ? this.userId.toString() : null,
    performedByName: this.performedByName || 'Investigator',
    caseId: this.caseId || null,
    eventType: this.eventType,
    timestamp: this.timestamp ? new Date(this.timestamp).toISOString() : null,
    relevantHash: this.relevantHash || null,
    verificationResult: this.verificationResult || null,
    metadata: this.metadata || {},
  };
};

module.exports = mongoose.model('EvidenceAuditLog', evidenceAuditLogSchema);
module.exports.AUDIT_EVENT_TYPES = AUDIT_EVENT_TYPES;
