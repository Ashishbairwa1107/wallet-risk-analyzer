const fs = require('fs');
const ContractAnalysis = require('../models/ContractAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const { SUPPORTED_CHAINS, isValidObjectId } = require('../utils/contractValidation');
const {
  analyzeAndPersistContract,
  compareContractAnalyses,
  formatContractAnalysisResponse,
} = require('../services/contractService');
const { generateContractPdfReport } = require('../services/reportService');

/**
 * POST /api/contracts/analyze
 */
async function analyzeContract(req, res, next) {
  try {
    const contractAddress = req.body.contractAddress || req.body.contract_address;
    const blockchain = (req.body.blockchain || req.body.chain || 'ethereum').toLowerCase();
    const contractName = req.body.contractName || req.body.contract_name || '';
    const analysisType = (req.body.analysisType || req.body.analysis_type || 'comprehensive').toLowerCase();
    const userId = req.user ? req.user._id : null;

    const result = await analyzeAndPersistContract({
      contractAddress,
      blockchain,
      contractName,
      analysisType,
      userId,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/contracts/history
 */
async function getContractHistory(req, res, next) {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 100);
    const search = (req.query.search || '').trim().toLowerCase();
    const blockchain = (req.query.blockchain || req.query.chain || '').trim().toLowerCase();
    const riskCategory = (req.query.riskCategory || '').trim();

    const query = { userId: req.user._id };

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { normalizedAddress: { $regex: escaped, $options: 'i' } },
        { 'contractMetadata.contractName': { $regex: escaped, $options: 'i' } },
      ];
    }
    if (blockchain && SUPPORTED_CHAINS.includes(blockchain)) {
      query.blockchain = blockchain;
    }
    if (riskCategory) {
      query.riskCategory = riskCategory;
    }

    const total = await ContractAnalysis.countDocuments(query);
    const docs = await ContractAnalysis.find(query)
      .sort({ generatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select(
        '_id contractAddress normalizedAddress blockchain analysisType contractMetadata.contractName contractType verificationStatus compilerVersion riskScore riskLevel riskCategory severityCounts analysisCoverage.coveragePercentage analysisEngine analyzerVersion generatedAt'
      )
      .lean();

    const items = docs.map((doc) => ({
      analysisId: doc._id.toString(),
      contractAddress: doc.contractAddress,
      normalizedAddress: doc.normalizedAddress,
      contractName: doc.contractMetadata?.contractName || null,
      blockchain: doc.blockchain,
      analysisType: doc.analysisType,
      contractType: doc.contractType,
      verificationStatus: doc.verificationStatus,
      compilerVersion: doc.compilerVersion || null,
      riskScore: doc.riskScore,
      riskLevel: doc.riskLevel,
      riskCategory: doc.riskCategory,
      severityCounts: doc.severityCounts || {},
      coveragePercentage: doc.analysisCoverage?.coveragePercentage ?? null,
      analysisEngine: doc.analysisEngine,
      analyzerVersion: doc.analyzerVersion,
      generatedAt: new Date(doc.generatedAt).toISOString(),
    }));

    return res.status(200).json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      items,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/contracts/:id
 */
async function getContractAnalysisById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid contract analysis ID format.', 400));
    }

    const doc = await ContractAnalysis.findById(id).lean();
    if (!doc) {
      return next(new AppError('Smart contract analysis record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to access this smart contract analysis.', 403)
      );
    }

    return res.status(200).json(formatContractAnalysisResponse(doc));
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/contracts/:id/findings
 */
async function getContractFindingsById(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid contract analysis ID format.', 400));
    }

    const doc = await ContractAnalysis.findById(id).lean();
    if (!doc) {
      return next(new AppError('Smart contract analysis record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to access findings for this analysis.', 403)
      );
    }

    const severityFilter = typeof req.query.severity === 'string' ? req.query.severity.trim() : '';
    let findings = doc.vulnerabilityFindings || [];
    if (severityFilter && severityFilter.toLowerCase() !== 'all') {
      findings = findings.filter(
        (f) => String(f.severity || '').toLowerCase() === severityFilter.toLowerCase()
      );
    }

    return res.status(200).json({
      success: true,
      analysisId: doc._id.toString(),
      contractAddress: doc.normalizedAddress,
      blockchain: doc.blockchain,
      totalFindings: findings.length,
      severityCounts: doc.severityCounts || {},
      findings,
      activityFindings: doc.activityFindings || [],
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/contracts/compare
 * Supports comparing two saved analysis IDs (owner-verified) or two contract addresses.
 */
async function compareContracts(req, res, next) {
  try {
    const {
      analysisIdA,
      analysisIdB,
      contractAddressA,
      contractAddressB,
      blockchain = 'ethereum',
      analysisType = 'comprehensive',
    } = req.body;

    let contractA;
    let contractB;

    if (analysisIdA && analysisIdB) {
      if (!req.user) {
        return next(new AppError('Authentication required to compare saved analyses.', 401));
      }
      if (!isValidObjectId(analysisIdA) || !isValidObjectId(analysisIdB)) {
        return next(new AppError('Invalid analysisIdA or analysisIdB format.', 400));
      }
      if (analysisIdA === analysisIdB) {
        return next(new AppError('Please select two distinct contract analyses to compare.', 400));
      }

      const [docA, docB] = await Promise.all([
        ContractAnalysis.findById(analysisIdA).lean(),
        ContractAnalysis.findById(analysisIdB).lean(),
      ]);

      if (!docA || !docB) {
        return next(new AppError('One or both contract analysis records were not found.', 404));
      }
      if (
        docA.userId.toString() !== req.user._id.toString() ||
        docB.userId.toString() !== req.user._id.toString()
      ) {
        return next(
          new AppError('You do not have permission to compare one or both analyses.', 403)
        );
      }

      contractA = formatContractAnalysisResponse(docA);
      contractB = formatContractAnalysisResponse(docB);
    } else if (contractAddressA && contractAddressB) {
      if (
        String(contractAddressA).trim().toLowerCase() ===
        String(contractAddressB).trim().toLowerCase()
      ) {
        return next(new AppError('Please enter two distinct smart contract addresses.', 400));
      }

      const userId = req.user ? req.user._id : null;
      [contractA, contractB] = await Promise.all([
        analyzeAndPersistContract({
          contractAddress: contractAddressA,
          blockchain,
          analysisType,
          userId,
        }),
        analyzeAndPersistContract({
          contractAddress: contractAddressB,
          blockchain,
          analysisType,
          userId,
        }),
      ]);
    } else {
      return next(
        new AppError(
          'Provide either (analysisIdA, analysisIdB) or (contractAddressA, contractAddressB).',
          400
        )
      );
    }

    return res.status(200).json(compareContractAnalyses(contractA, contractB));
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/contracts/:id/report
 */
async function downloadContractReport(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid contract analysis ID format.', 400));
    }

    const doc = await ContractAnalysis.findById(id).lean();
    if (!doc) {
      return next(new AppError('Smart contract analysis record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to download a report for this analysis.', 403)
      );
    }

    const { filePath, fileName } = await generateContractPdfReport({ analysis: doc });
    if (!fs.existsSync(filePath)) {
      return next(new AppError('Generated PDF report could not be located on disk.', 500));
    }

    const { assertPathInsideStorage } = require('../utils/walletIdentity');
    const env = require('../config/environment');
    if (!assertPathInsideStorage(filePath, env.REPORTS_STORAGE_DIR)) {
      return next(new AppError('Invalid report file path.', 400));
    }

    try {
      const { notifyContractReportGenerated } = require('../services/notificationService');
      await notifyContractReportGenerated({ userId: req.user._id, contractAnalysis: doc });
    } catch (notifErr) {
      if (process.env.NODE_ENV !== 'test') {
        console.error('[Notification Error] Contract report notification failed:', notifErr.message);
      }
    }

    const safeFileName = String(fileName || 'contract-report.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    return res.sendFile(filePath);
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/contracts/:id
 */
async function deleteContractAnalysis(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return next(new AppError('Invalid contract analysis ID format.', 400));
    }

    const doc = await ContractAnalysis.findById(id);
    if (!doc) {
      return next(new AppError('Smart contract analysis record not found.', 404));
    }

    if (doc.userId.toString() !== req.user._id.toString()) {
      return next(
        new AppError('You do not have permission to delete this smart contract analysis.', 403)
      );
    }

    await ContractAnalysis.deleteOne({ _id: doc._id });

    return res.status(200).json({
      success: true,
      message: 'Smart contract analysis record deleted.',
      analysisId: id,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  analyzeContract,
  getContractHistory,
  getContractAnalysisById,
  getContractFindingsById,
  compareContracts,
  downloadContractReport,
  deleteContractAnalysis,
};
