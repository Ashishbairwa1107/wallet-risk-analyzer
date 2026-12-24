const aiInvestigationService = require('../services/aiInvestigationService');
const { getLlmProviderStatus } = require('../services/llmService');

async function getStatus(req, res, next) {
  try {
    const status = getLlmProviderStatus();
    return res.status(200).json({
      success: true,
      llm: status,
    });
  } catch (err) {
    return next(err);
  }
}

async function chat(req, res, next) {
  try {
    const { question, conversationId = null, context = {} } = req.body || {};
    const result = await aiInvestigationService.handleChat({
      userId: req.user._id,
      question,
      conversationId,
      context,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function listConversations(req, res, next) {
  try {
    const conversations = await aiInvestigationService.listConversations(req.user._id, {
      search: req.query.search,
      limit: req.query.limit,
    });
    return res.status(200).json({
      success: true,
      conversations,
    });
  } catch (err) {
    return next(err);
  }
}

async function createConversation(req, res, next) {
  try {
    const result = await aiInvestigationService.createConversation(req.user._id, req.body || {});
    return res.status(201).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getConversation(req, res, next) {
  try {
    const result = await aiInvestigationService.getConversationDetail(req.params.id, req.user._id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateConversation(req, res, next) {
  try {
    const result = await aiInvestigationService.updateConversationContext(
      req.params.id,
      req.user._id,
      req.body || {}
    );
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteConversation(req, res, next) {
  try {
    const result = await aiInvestigationService.deleteConversation(req.params.id, req.user._id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getEvidence(req, res, next) {
  try {
    const result = await aiInvestigationService.getEvidenceRecordById(
      req.params.id,
      req.user._id
    );
    return res.status(200).json({
      success: true,
      evidence: result,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getStatus,
  chat,
  listConversations,
  createConversation,
  getConversation,
  updateConversation,
  deleteConversation,
  getEvidence,
};
