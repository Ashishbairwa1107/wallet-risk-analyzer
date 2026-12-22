const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const fundFlowTraceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sourceWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    destinationWallet: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      index: true,
    },
    blockchain: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
      index: true,
    },
    filters: {
      maxHops: { type: Number, default: 3, min: 1, max: 5 },
      startDate: { type: String, default: null },
      endDate: { type: String, default: null },
      minimumValue: { type: Number, default: 0 },
      traceDirection: {
        type: String,
        enum: ['both', 'outgoing', 'incoming'],
        default: 'both',
      },
    },
    nodes: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    edges: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    paths: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    incomingSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    outgoingSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timeline: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    unusualMovements: {
      type: mongoose.Schema.Types.Mixed,
      default: { findings: [], insufficientDataNotices: [] },
    },
    dataCoverage: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: {},
    },
    // Multi-Hop Investigation extensions (backward compatible with existing fund flow traces)
    mode: {
      type: String,
      enum: ['trace', 'multi_hop_investigation'],
      default: 'trace',
      index: true,
    },
    title: {
      type: String,
      trim: true,
      maxlength: 180,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: '',
    },
    saved: {
      type: Boolean,
      default: false,
      index: true,
    },
    status: {
      type: String,
      enum: ['completed', 'timed_out', 'insufficient_data', 'cancelled'],
      default: 'completed',
    },
    sharedIntermediaries: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    evidenceReferences: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    investigationSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    graphMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    linkedCaseIds: {
      type: [String],
      default: [],
    },
    generatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

fundFlowTraceSchema.index({ userId: 1, generatedAt: -1 });
fundFlowTraceSchema.index({ userId: 1, sourceWallet: 1, blockchain: 1, generatedAt: -1 });
fundFlowTraceSchema.index({ userId: 1, mode: 1, saved: 1, generatedAt: -1 });

module.exports = mongoose.model('FundFlowTrace', fundFlowTraceSchema);
