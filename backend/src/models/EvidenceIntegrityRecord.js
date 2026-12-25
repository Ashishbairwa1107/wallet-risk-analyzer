const mongoose = require('mongoose');

const EVIDENCE_CATEGORIES = [
  'Investigation Report',
  'Wallet Analysis Report',
  'Transaction Analysis Report',
  'Fund Flow Report',
  'Blockchain Evidence',
  'Supporting Document',
  'Screenshot / Visual',
  'Dataset / Export',
  'Other',
];

const VERIFICATION_STATUSES = ['pending', 'verified', 'mismatch'];
const EVIDENCE_SOURCES = ['manual_upload', 'report_center', 'investigation_report'];

const evidenceIntegrityRecordSchema = new mongoose.Schema(
  {
    evidenceId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      immutable: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    investigationCaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InvestigationCase',
      default: null,
      index: true,
    },
    caseId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
      index: true,
    },
    reportId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    reportObjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Report',
      default: null,
    },
    reportVersion: {
      type: Number,
      min: 1,
      default: null,
    },
    title: {
      type: String,
      required: [true, 'Evidence title is required.'],
      trim: true,
      minlength: [2, 'Evidence title must be at least 2 characters.'],
      maxlength: [200, 'Evidence title cannot exceed 200 characters.'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Evidence description cannot exceed 2000 characters.'],
      default: '',
    },
    category: {
      type: String,
      enum: EVIDENCE_CATEGORIES,
      default: 'Supporting Document',
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    // Internal server-side file reference — NEVER exposed in API responses
    storedFilePath: {
      type: String,
      required: true,
      select: false,
    },
    storageKey: {
      type: String,
      required: true,
      trim: true,
      select: false,
    },
    storageScope: {
      type: String,
      enum: ['evidence', 'reports'],
      default: 'evidence',
      select: false,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    fileExtension: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 1,
    },
    hashAlgorithm: {
      type: String,
      enum: ['SHA-256'],
      default: 'SHA-256',
      required: true,
      immutable: true,
    },
    originalHash: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      immutable: true,
      match: [/^[a-f0-9]{64}$/, 'originalHash must be a valid 64-character SHA-256 hex digest.'],
      index: true,
    },
    latestCalculatedHash: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    registeredAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
      index: true,
    },
    registeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    registeredByName: {
      type: String,
      trim: true,
      default: '',
    },
    latestVerificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'pending',
      index: true,
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
    verificationCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    version: {
      type: Number,
      min: 1,
      default: 1,
    },
    previousEvidenceId: {
      type: String,
      trim: true,
      default: null,
    },
    source: {
      type: String,
      enum: EVIDENCE_SOURCES,
      default: 'manual_upload',
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
      index: true,
    },
    archivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

evidenceIntegrityRecordSchema.index({ userId: 1, registeredAt: -1 });
evidenceIntegrityRecordSchema.index({ userId: 1, latestVerificationStatus: 1, archivedAt: 1 });
evidenceIntegrityRecordSchema.index({ userId: 1, originalHash: 1 });
evidenceIntegrityRecordSchema.index({ userId: 1, caseId: 1, registeredAt: -1 });
evidenceIntegrityRecordSchema.index({ userId: 1, reportId: 1 });

// Protect immutable cryptographic fields from accidental update queries
const IMMUTABLE_FIELDS = ['originalHash', 'hashAlgorithm', 'evidenceId', 'registeredAt', 'registeredBy'];

function stripOrRejectImmutableMutation(next) {
  const update = this.getUpdate() || {};
  const checkObj = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    return IMMUTABLE_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(obj, field));
  };
  if (checkObj(update) || checkObj(update.$set) || checkObj(update.$unset)) {
    return next(new Error('Original evidence hash and registration metadata are immutable.'));
  }
  return next();
}

evidenceIntegrityRecordSchema.pre('updateOne', stripOrRejectImmutableMutation);
evidenceIntegrityRecordSchema.pre('findOneAndUpdate', stripOrRejectImmutableMutation);
evidenceIntegrityRecordSchema.pre('updateMany', stripOrRejectImmutableMutation);

evidenceIntegrityRecordSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    evidenceId: this.evidenceId,
    title: this.title,
    description: this.description || '',
    category: this.category,
    fileName: this.fileName,
    mimeType: this.mimeType,
    fileExtension: this.fileExtension,
    fileSize: this.fileSize,
    hashAlgorithm: this.hashAlgorithm || 'SHA-256',
    originalHash: this.originalHash,
    latestCalculatedHash: this.latestCalculatedHash || null,
    registeredAt: this.registeredAt ? new Date(this.registeredAt).toISOString() : null,
    registeredByName: this.registeredByName || 'Investigator',
    investigationCaseId: this.investigationCaseId ? this.investigationCaseId.toString() : null,
    caseId: this.caseId || null,
    reportId: this.reportId || null,
    reportVersion: this.reportVersion ?? null,
    latestVerificationStatus: this.latestVerificationStatus || 'pending',
    lastVerifiedAt: this.lastVerifiedAt ? new Date(this.lastVerifiedAt).toISOString() : null,
    verificationCount: this.verificationCount || 0,
    version: this.version || 1,
    previousEvidenceId: this.previousEvidenceId || null,
    source: this.source || 'manual_upload',
    archivedAt: this.archivedAt ? new Date(this.archivedAt).toISOString() : null,
    isArchived: Boolean(this.archivedAt),
    createdAt: this.createdAt ? new Date(this.createdAt).toISOString() : null,
    updatedAt: this.updatedAt ? new Date(this.updatedAt).toISOString() : null,
  };
};

module.exports = mongoose.model('EvidenceIntegrityRecord', evidenceIntegrityRecordSchema);
module.exports.EVIDENCE_CATEGORIES = EVIDENCE_CATEGORIES;
module.exports.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
module.exports.EVIDENCE_SOURCES = EVIDENCE_SOURCES;
