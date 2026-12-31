const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const CASE_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const CASE_STATUSES = ['Open', 'In Progress', 'Under Review', 'Closed', 'Archived'];
const WALLET_LABELS = [
  'Primary Wallet',
  'Suspicious Wallet',
  'Connected Wallet',
  'Counterparty',
  'Recipient',
  'Sender',
  'Unverified Wallet',
];
const NOTE_CATEGORIES = [
  'General Observation',
  'Wallet Behavior',
  'Transaction Analysis',
  'Relationship Findings',
  'Fund Flow Observation',
  'Smart Contract Findings',
  'Investigation Conclusion',
];
const EVIDENCE_TYPES = [
  'Wallet Analysis',
  'Transaction',
  'Fund Flow Analysis',
  'Wallet Relationship Analysis',
  'Smart Contract Analysis',
  'XAI Explanation',
  'Behavioral Fingerprint',
  'Behavioral Deviation',
  'Investigation Note',
];

const attachedWalletSchema = new mongoose.Schema(
  {
    walletAddress: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    blockchain: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
    },
    investigationLabel: {
      type: String,
      enum: WALLET_LABELS,
      default: 'Unverified Wallet',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    linkedAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      default: null,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const attachedTransactionSchema = new mongoose.Schema(
  {
    transactionHash: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    blockchain: {
      type: String,
      required: true,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    linkedWalletIds: {
      type: [mongoose.Schema.Types.ObjectId],
      default: [],
    },
    linkedWalletAddresses: {
      type: [String],
      default: [],
    },
    fromAddress: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    toAddress: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    value: {
      type: Number,
      default: null,
    },
    assetSymbol: {
      type: String,
      trim: true,
      default: null,
    },
    timestamp: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: ['confirmed', 'failed', 'unavailable'],
      default: 'unavailable',
    },
    blockNumber: {
      type: Number,
      default: null,
    },
    detailsAvailable: {
      type: Boolean,
      default: false,
    },
    retrievalStatus: {
      type: String,
      enum: ['retrieved', 'unavailable_reference_only'],
      default: 'unavailable_reference_only',
    },
    providerSource: {
      type: String,
      default: null,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const fundFlowRefSchema = new mongoose.Schema(
  {
    traceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FundFlowTrace',
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const relationshipRefSchema = new mongoose.Schema(
  {
    relationshipAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletRelationshipAnalysis',
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const contractRefSchema = new mongoose.Schema(
  {
    contractAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ContractAnalysis',
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const evidenceRefSchema = new mongoose.Schema(
  {
    evidenceCode: {
      type: String,
      required: true,
      trim: true,
    },
    evidenceType: {
      type: String,
      required: true,
      enum: EVIDENCE_TYPES,
    },
    referenceId: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    sourceModule: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const noteAuditHistorySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['created', 'edited', 'deleted'],
      required: true,
    },
    previousContent: {
      type: String,
      default: null,
    },
    newContent: {
      type: String,
      default: null,
    },
    previousCategory: {
      type: String,
      default: null,
    },
    newCategory: {
      type: String,
      default: null,
    },
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    editedByName: {
      type: String,
      default: '',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const investigationNoteSchema = new mongoose.Schema(
  {
    noteCode: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    category: {
      type: String,
      enum: NOTE_CATEGORIES,
      default: 'General Observation',
    },
    authorType: {
      type: String,
      enum: ['investigator', 'system'],
      default: 'investigator',
    },
    linkedWallets: {
      type: [String],
      default: [],
    },
    linkedTransactions: {
      type: [String],
      default: [],
    },
    linkedFundFlowIds: {
      type: [String],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByName: {
      type: String,
      default: '',
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    history: {
      type: [noteAuditHistorySchema],
      default: [],
    },
  },
  { _id: true, timestamps: true }
);

const investigationCaseSchema = new mongoose.Schema(
  {
    caseId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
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
    title: {
      type: String,
      required: [true, 'Case title is required.'],
      trim: true,
      minlength: [3, 'Case title must be at least 3 characters.'],
      maxlength: [160, 'Case title cannot exceed 160 characters.'],
    },
    description: {
      type: String,
      required: [true, 'Case description is required.'],
      trim: true,
      minlength: [5, 'Case description must be at least 5 characters.'],
      maxlength: [4000, 'Case description cannot exceed 4000 characters.'],
    },
    investigationObjective: {
      type: String,
      required: [true, 'Investigation objective is required.'],
      trim: true,
      minlength: [3, 'Investigation objective must be at least 3 characters.'],
      maxlength: [2000, 'Investigation objective cannot exceed 2000 characters.'],
    },
    blockchainNetworks: {
      type: [String],
      required: true,
      validate: {
        validator(arr) {
          return (
            Array.isArray(arr) &&
            arr.length > 0 &&
            arr.every((c) => SUPPORTED_CHAINS.includes(c))
          );
        },
        message: `At least one supported blockchain network is required (${SUPPORTED_CHAINS.join(', ')}).`,
      },
      default: ['ethereum'],
    },
    priority: {
      type: String,
      enum: CASE_PRIORITIES,
      default: 'Medium',
    },
    status: {
      type: String,
      enum: CASE_STATUSES,
      default: 'Open',
    },
    wallets: {
      type: [attachedWalletSchema],
      default: [],
    },
    transactions: {
      type: [attachedTransactionSchema],
      default: [],
    },
    fundFlowReferences: {
      type: [fundFlowRefSchema],
      default: [],
    },
    relationshipAnalysisReferences: {
      type: [relationshipRefSchema],
      default: [],
    },
    contractAnalysisReferences: {
      type: [contractRefSchema],
      default: [],
    },
    evidence: {
      type: [evidenceRefSchema],
      default: [],
    },
    notes: {
      type: [investigationNoteSchema],
      default: [],
    },
    noteSequence: {
      type: Number,
      default: 0,
    },
    evidenceSequence: {
      type: Number,
      default: 0,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

investigationCaseSchema.index({ caseId: 1 }, { unique: true });
investigationCaseSchema.index({ userId: 1, createdAt: -1 });
investigationCaseSchema.index({ userId: 1, updatedAt: -1 });
investigationCaseSchema.index({ userId: 1, status: 1 });
investigationCaseSchema.index({ userId: 1, status: 1, updatedAt: -1 });
investigationCaseSchema.index({ userId: 1, priority: 1 });
investigationCaseSchema.index({ userId: 1, isDeleted: 1, createdAt: -1 });
investigationCaseSchema.index({ userId: 1, isDeleted: 1, title: 1 });
investigationCaseSchema.index({ userId: 1, isDeleted: 1, 'wallets.walletAddress': 1 });
investigationCaseSchema.index({ userId: 1, isDeleted: 1, 'transactions.transactionHash': 1 });

module.exports = mongoose.model('InvestigationCase', investigationCaseSchema);
module.exports.CASE_PRIORITIES = CASE_PRIORITIES;
module.exports.CASE_STATUSES = CASE_STATUSES;
module.exports.WALLET_LABELS = WALLET_LABELS;
module.exports.NOTE_CATEGORIES = NOTE_CATEGORIES;
module.exports.EVIDENCE_TYPES = EVIDENCE_TYPES;
