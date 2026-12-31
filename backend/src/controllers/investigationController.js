const fs = require('fs');
const investigationService = require('../services/investigationService');
const investigationReportService = require('../services/investigationReportService');
const { AppError } = require('../middleware/errorMiddleware');

async function createCase(req, res, next) {
  try {
    const item = await investigationService.createCase(req.user, req.body);
    return res.status(201).json({
      success: true,
      message: `Investigation case ${item.caseId} created.`,
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function listCases(req, res, next) {
  try {
    const data = await investigationService.listCases(req.user._id, req.query);
    return res.status(200).json({
      success: true,
      ...data,
    });
  } catch (err) {
    return next(err);
  }
}

async function getCaseById(req, res, next) {
  try {
    const item = await investigationService.getCaseDetails(req.params.caseId, req.user._id);
    return res.status(200).json({
      success: true,
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCase(req, res, next) {
  try {
    const item = await investigationService.updateCaseDetails(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(200).json({
      success: true,
      message: 'Investigation case updated.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCaseStatus(req, res, next) {
  try {
    const item = await investigationService.updateCaseStatus(
      req.params.caseId,
      req.user,
      req.body.status
    );
    return res.status(200).json({
      success: true,
      message: `Case status updated to ${item.status}.`,
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateCasePriority(req, res, next) {
  try {
    const item = await investigationService.updateCasePriority(
      req.params.caseId,
      req.user,
      req.body.priority
    );
    return res.status(200).json({
      success: true,
      message: `Case priority updated to ${item.priority}.`,
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteCase(req, res, next) {
  try {
    const result = await investigationService.deleteCase(req.params.caseId, req.user);
    return res.status(200).json({
      success: true,
      message: `Investigation case ${result.caseId} deleted.`,
      ...result,
    });
  } catch (err) {
    return next(err);
  }
}

async function addWallet(req, res, next) {
  try {
    const item = await investigationService.addWalletToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Wallet attached to investigation case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeWallet(req, res, next) {
  try {
    const item = await investigationService.removeWalletFromCase(
      req.params.caseId,
      req.user,
      req.params.walletId
    );
    return res.status(200).json({
      success: true,
      message: 'Wallet removed from investigation case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function addTransaction(req, res, next) {
  try {
    const item = await investigationService.addTransactionToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Transaction attached to investigation case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeTransaction(req, res, next) {
  try {
    const item = await investigationService.removeTransactionFromCase(
      req.params.caseId,
      req.user,
      req.params.transactionId
    );
    return res.status(200).json({
      success: true,
      message: 'Transaction reference removed from investigation case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function addNote(req, res, next) {
  try {
    const item = await investigationService.addNoteToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Investigation note added.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function updateNote(req, res, next) {
  try {
    const item = await investigationService.updateNoteInCase(
      req.params.caseId,
      req.user,
      req.params.noteId,
      req.body
    );
    return res.status(200).json({
      success: true,
      message: 'Investigation note updated.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteNote(req, res, next) {
  try {
    const item = await investigationService.deleteNoteInCase(
      req.params.caseId,
      req.user,
      req.params.noteId
    );
    return res.status(200).json({
      success: true,
      message: 'Investigation note removed.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function attachFundFlow(req, res, next) {
  try {
    const item = await investigationService.attachFundFlowToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Fund flow analysis linked to case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeFundFlow(req, res, next) {
  try {
    const item = await investigationService.removeFundFlowFromCase(
      req.params.caseId,
      req.user,
      req.params.refId
    );
    return res.status(200).json({
      success: true,
      message: 'Fund flow reference removed from case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function attachRelationship(req, res, next) {
  try {
    const item = await investigationService.attachRelationshipToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Wallet relationship analysis linked to case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeRelationship(req, res, next) {
  try {
    const item = await investigationService.removeRelationshipFromCase(
      req.params.caseId,
      req.user,
      req.params.refId
    );
    return res.status(200).json({
      success: true,
      message: 'Wallet relationship reference removed from case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function attachContract(req, res, next) {
  try {
    const item = await investigationService.attachContractToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Smart contract analysis linked to case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeContract(req, res, next) {
  try {
    const item = await investigationService.removeContractFromCase(
      req.params.caseId,
      req.user,
      req.params.refId
    );
    return res.status(200).json({
      success: true,
      message: 'Smart contract reference removed from case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function addEvidence(req, res, next) {
  try {
    const item = await investigationService.addEvidenceToCase(
      req.params.caseId,
      req.user,
      req.body
    );
    return res.status(201).json({
      success: true,
      message: 'Evidence reference linked to case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function listEvidence(req, res, next) {
  try {
    const items = await investigationService.listCaseEvidence(
      req.params.caseId,
      req.user._id,
      req.query
    );
    return res.status(200).json({
      success: true,
      total: items.length,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

async function removeEvidence(req, res, next) {
  try {
    const item = await investigationService.removeEvidenceFromCase(
      req.params.caseId,
      req.user,
      req.params.evidenceId
    );
    return res.status(200).json({
      success: true,
      message: 'Evidence link removed from case.',
      case: item,
    });
  } catch (err) {
    return next(err);
  }
}

async function getActivity(req, res, next) {
  try {
    const items = await investigationService.getCaseActivity(
      req.params.caseId,
      req.user._id,
      req.query
    );
    return res.status(200).json({
      success: true,
      total: items.length,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

async function generateReport(req, res, next) {
  try {
    const report = await investigationReportService.generateInvestigationPdfReport(
      req.params.caseId,
      req.user
    );
    return res.status(201).json({
      success: true,
      message: `Generated investigation report ${report.reportId}.`,
      report,
    });
  } catch (err) {
    return next(err);
  }
}

async function listReports(req, res, next) {
  try {
    const items = await investigationReportService.listCaseReports(
      req.params.caseId,
      req.user._id
    );
    return res.status(200).json({
      success: true,
      total: items.length,
      items,
    });
  } catch (err) {
    return next(err);
  }
}

async function getReport(req, res, next) {
  try {
    const doc = await investigationReportService.getCaseReport(
      req.params.caseId,
      req.params.reportId,
      req.user._id
    );
    return res.status(200).json({
      success: true,
      report: investigationReportService.formatReportRecord(doc),
    });
  } catch (err) {
    return next(err);
  }
}

async function downloadReport(req, res, next) {
  try {
    const doc = await investigationReportService.getCaseReport(
      req.params.caseId,
      req.params.reportId,
      req.user._id
    );
    if (!doc.filePath || !fs.existsSync(doc.filePath)) {
      return next(new AppError('Report PDF file is unavailable on disk.', 404));
    }
    const { assertPathInsideStorage } = require('../utils/walletIdentity');
    const env = require('../config/environment');
    if (!assertPathInsideStorage(doc.filePath, env.REPORTS_STORAGE_DIR)) {
      return next(new AppError('Invalid report file path.', 400));
    }
    const safeFileName = String(doc.fileName || 'investigation-report.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (doc.sha256Hash) {
      res.setHeader('X-Report-SHA256', doc.sha256Hash);
    }
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    return res.sendFile(doc.filePath);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createCase,
  listCases,
  getCaseById,
  updateCase,
  updateCaseStatus,
  updateCasePriority,
  deleteCase,
  addWallet,
  removeWallet,
  addTransaction,
  removeTransaction,
  addNote,
  updateNote,
  deleteNote,
  attachFundFlow,
  removeFundFlow,
  attachRelationship,
  removeRelationship,
  attachContract,
  removeContract,
  addEvidence,
  listEvidence,
  removeEvidence,
  getActivity,
  generateReport,
  listReports,
  getReport,
  downloadReport,
};
