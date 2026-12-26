const mongoose = require('mongoose');

const REPORT_TYPES = [
  'pdf',
  'wallet_analysis',
  'transaction_analysis',
  'fund_flow',
  'complete_investigation',
  'risk_heatmap',
];

const REPORT_STATUSES = ['pending', 'generating', 'completed', 'failed'];

const reportSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    analysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      required: false,
      default: null,
      index: true,
    },
    reportId: {
      type: String,
      trim: true,
      index: { unique: true, sparse: true },
    },
    reportName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    reportTitle: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    reportType: {
      type: String,
      enum: REPORT_TYPES,
      default: 'pdf',
      index: true,
    },
    fileFormat: {
      type: String,
      enum: ['pdf'],
      default: 'pdf',
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: 'completed',
      index: true,
    },
    version: {
      type: Number,
      min: 1,
      default: 1,
    },
    previousReportId: {
      type: String,
      trim: true,
      default: null,
    },
    sourceId: {
      type: String,
      trim: true,
      default: null,
      index: true,
    },
    sourceType: {
      type: String,
      enum: ['WalletAnalysis', 'Transaction', 'FundFlowTrace', 'InvestigationCase', 'RiskHeatmap', null],
      default: null,
    },
    sourceRefId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    caseId: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
    },
    walletAddress: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    transactionHash: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    blockchain: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    selectedSections: {
      type: [String],
      default: [],
    },
    dateRange: {
      startDate: { type: String, default: null },
      endDate: { type: String, default: null },
    },
    fileName: {
      type: String,
      trim: true,
      default: '',
    },
    filePath: {
      type: String,
      default: '',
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
      index: true,
    },
    generatedAt: {
      type: Date,
      default: Date.now,
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    generatedByName: {
      type: String,
      trim: true,
      default: '',
    },
    errorMessage: {
      type: String,
      trim: true,
      default: null,
    },
    evidenceSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    evidenceItems: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    metadataSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
  }
);

reportSchema.index({ userId: 1, createdAt: -1 });
reportSchema.index({ userId: 1, reportType: 1, createdAt: -1 });
reportSchema.index({ userId: 1, reportType: 1, sourceId: 1, version: -1 });

reportSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    reportId: this.reportId || `rep-${this._id.toString()}`,
    reportName: this.reportName,
    reportTitle: this.reportTitle || this.reportName,
    reportType: this.reportType,
    fileFormat: this.fileFormat || 'pdf',
    status: this.status || 'completed',
    version: this.version || 1,
    previousReportId: this.previousReportId || null,
    sourceId: this.sourceId || (this.analysisId ? this.analysisId.toString() : null),
    sourceType: this.sourceType || (this.analysisId ? 'WalletAnalysis' : null),
    caseId: this.caseId || null,
    walletAddress: this.walletAddress || null,
    transactionHash: this.transactionHash || null,
    blockchain: this.blockchain || null,
    selectedSections: Array.isArray(this.selectedSections) ? this.selectedSections : [],
    dateRange: {
      startDate: this.dateRange?.startDate || null,
      endDate: this.dateRange?.endDate || null,
    },
    fileName: this.fileName || '',
    fileSizeBytes: this.fileSizeBytes ?? null,
    sha256Hash: this.sha256Hash || null,
    hashAlgorithm: this.hashAlgorithm || 'SHA-256',
    evidenceId: this.evidenceId || null,
    generatedAt: this.generatedAt
      ? new Date(this.generatedAt).toISOString()
      : this.createdAt
        ? new Date(this.createdAt).toISOString()
        : null,
    generatedByName: this.generatedByName || '',
    errorMessage: this.errorMessage || null,
    evidenceSummary: this.evidenceSummary || null,
    evidenceItems: Array.isArray(this.evidenceItems) ? this.evidenceItems : [],
    metadataSnapshot: this.metadataSnapshot || {},
    createdAt: this.createdAt ? new Date(this.createdAt).toISOString() : null,
  };
};

module.exports = mongoose.model('Report', reportSchema);
module.exports.REPORT_TYPES = REPORT_TYPES;
module.exports.REPORT_STATUSES = REPORT_STATUSES;
