const mongoose = require('mongoose');

const investigationReportSchema = new mongoose.Schema(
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
    reportId: {
      type: String,
      required: true,
      trim: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    fileSizeBytes: {
      type: Number,
      default: null,
    },
    sha256Hash: {
      type: String,
      trim: true,
      default: null,
    },
    hashAlgorithm: {
      type: String,
      default: 'SHA-256',
    },
    evidenceId: {
      type: String,
      trim: true,
      default: null,
    },
    reportVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    generatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    generatedByName: {
      type: String,
      default: '',
    },
    reportStatus: {
      type: String,
      enum: ['generated', 'failed'],
      default: 'generated',
    },
    summarySnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

investigationReportSchema.index({ reportId: 1 }, { unique: true });
investigationReportSchema.index({ userId: 1, caseId: 1, reportVersion: -1 });
investigationReportSchema.index({ userId: 1, caseObjectId: 1, generatedAt: -1 });

module.exports = mongoose.model('InvestigationReport', investigationReportSchema);
