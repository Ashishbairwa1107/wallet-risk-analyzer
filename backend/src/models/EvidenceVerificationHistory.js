const mongoose = require('mongoose');

const VERIFICATION_RESULTS = ['verified', 'mismatch', 'not_found'];

const evidenceVerificationHistorySchema = new mongoose.Schema(
  {
    verificationId: {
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
    originalHash: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      immutable: true,
    },
    calculatedHash: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      immutable: true,
      match: [/^[a-f0-9]{64}$/, 'calculatedHash must be a valid 64-character SHA-256 hex digest.'],
    },
    comparedFileName: {
      type: String,
      trim: true,
      default: '',
      immutable: true,
    },
    comparedFileSize: {
      type: Number,
      default: null,
      immutable: true,
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_RESULTS,
      required: true,
      immutable: true,
      index: true,
    },
    verifiedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

evidenceVerificationHistorySchema.index({ evidenceObjectId: 1, verifiedAt: -1 });
evidenceVerificationHistorySchema.index({ userId: 1, verifiedAt: -1 });
evidenceVerificationHistorySchema.index({ userId: 1, verificationStatus: 1, verifiedAt: -1 });

// Application-level append-only enforcement: verification history entries cannot be mutated or removed
function rejectAppendOnlyMutation(next) {
  return next(new Error('Verification history records are append-only and cannot be modified or deleted.'));
}

evidenceVerificationHistorySchema.pre('updateOne', rejectAppendOnlyMutation);
evidenceVerificationHistorySchema.pre('findOneAndUpdate', rejectAppendOnlyMutation);
evidenceVerificationHistorySchema.pre('updateMany', rejectAppendOnlyMutation);
evidenceVerificationHistorySchema.pre('deleteOne', rejectAppendOnlyMutation);
evidenceVerificationHistorySchema.pre('findOneAndDelete', rejectAppendOnlyMutation);

evidenceVerificationHistorySchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    verificationId: this.verificationId,
    evidenceId: this.evidenceId || null,
    evidenceObjectId: this.evidenceObjectId ? this.evidenceObjectId.toString() : null,
    performedByName: this.performedByName || 'Investigator',
    originalHash: this.originalHash || null,
    calculatedHash: this.calculatedHash,
    comparedFileName: this.comparedFileName || '',
    comparedFileSize: this.comparedFileSize ?? null,
    verificationStatus: this.verificationStatus,
    verifiedAt: this.verifiedAt ? new Date(this.verifiedAt).toISOString() : null,
    notes: this.notes || '',
  };
};

module.exports = mongoose.model('EvidenceVerificationHistory', evidenceVerificationHistorySchema);
module.exports.VERIFICATION_RESULTS = VERIFICATION_RESULTS;
