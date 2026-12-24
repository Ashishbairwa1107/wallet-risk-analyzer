const mongoose = require('mongoose');
const { SUPPORTED_CHAINS } = require('../utils/validators');

const investigationConversationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
      default: 'New Investigation',
    },
    selectedWallet: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      index: true,
    },
    blockchain: {
      type: String,
      enum: SUPPORTED_CHAINS,
      default: 'ethereum',
    },
    investigationCaseId: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
      index: true,
    },
    selectedAnalysisId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WalletAnalysis',
      default: null,
    },
    selectedTransactionHash: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },
    sourceModule: {
      type: String,
      trim: true,
      maxlength: 80,
      default: 'ai_assistant',
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastMessagePreview: {
      type: String,
      trim: true,
      maxlength: 240,
      default: '',
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

investigationConversationSchema.index({ userId: 1, lastMessageAt: -1 });
investigationConversationSchema.index({ userId: 1, selectedWallet: 1, lastMessageAt: -1 });
investigationConversationSchema.index({ userId: 1, investigationCaseId: 1, lastMessageAt: -1 });

investigationConversationSchema.methods.toClientJSON = function toClientJSON() {
  return {
    id: this._id.toString(),
    conversationId: this._id.toString(),
    title: this.title,
    selectedWallet: this.selectedWallet || null,
    blockchain: this.blockchain || 'ethereum',
    investigationCaseId: this.investigationCaseId || null,
    selectedAnalysisId: this.selectedAnalysisId ? this.selectedAnalysisId.toString() : null,
    selectedTransactionHash: this.selectedTransactionHash || null,
    sourceModule: this.sourceModule || 'ai_assistant',
    messageCount: this.messageCount || 0,
    lastMessagePreview: this.lastMessagePreview || '',
    lastMessageAt: this.lastMessageAt ? new Date(this.lastMessageAt).toISOString() : null,
    createdAt: this.createdAt ? new Date(this.createdAt).toISOString() : null,
    updatedAt: this.updatedAt ? new Date(this.updatedAt).toISOString() : null,
  };
};

module.exports = mongoose.model('InvestigationConversation', investigationConversationSchema);
