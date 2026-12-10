const crypto = require('crypto');
const ContractAnalysis = require('../models/ContractAnalysis');
const { AppError } = require('../middleware/errorMiddleware');
const { validateContractInput, sanitizeContractName } = require('../utils/contractValidation');
const { fetchContractMetadata } = require('./contractMetadataService');
const { runContractStaticAnalysis } = require('./contractAnalyzerService');
const { analyzeContractOnChainBehavior } = require('./contractActivityService');
const {
  calculateContractRiskScore,
  generateRecommendedActions,
} = require('./contractRiskScoringService');
const { analyzeContractWithMl } = require('./mlService');
const { handleContractAnalysisNotifications } = require('./notificationService');

const CONTRACT_DISCLAIMER =
  'This is an automated defensive screening tool based on static code rules, bytecode inspection, and public on-chain indicators. It does NOT replace a professional manual smart contract security audit and does not prove absence of vulnerabilities or malicious intent.';

// Prevent duplicate concurrent analysis jobs for the same user/contract/network/type
const inFlightAnalyses = new Map();

function buildSafeMetadataSnapshot(metadata) {
  const sourceFiles = Array.isArray(metadata.sourceFiles) ? metadata.sourceFiles : [];
  const combinedText = sourceFiles.map((f) => f.content || '').join('\n');
  const sourceHash =
    combinedText.length > 0
      ? crypto.createHash('sha256').update(combinedText).digest('hex')
      : null;

  return {
    contractAddress: metadata.contractAddress,
    normalizedAddress: metadata.normalizedAddress,
    contractName: metadata.contractName || null,
    blockchain: metadata.blockchain,
    contractCreator: metadata.contractCreator || null,
    deploymentTxHash: metadata.deploymentTxHash || null,
    deploymentBlock: metadata.deploymentBlock ?? null,
    deploymentTimestamp: metadata.deploymentTimestamp || null,
    contractBalanceEth: metadata.contractBalanceEth ?? null,
    contractBalanceWei: metadata.contractBalanceWei ?? null,
    contractType: metadata.contractType || 'Unknown Contract',
    verificationStatus: metadata.verificationStatus,
    compilerVersion: metadata.compilerVersion || null,
    optimizationUsed: metadata.optimizationUsed ?? null,
    runs: metadata.runs ?? null,
    evmVersion: metadata.evmVersion || null,
    licenseType: metadata.licenseType || null,
    abiAvailable: Boolean(metadata.abiAvailable),
    abiFunctionCount: Array.isArray(metadata.abi)
      ? metadata.abi.filter((i) => i && i.type === 'function').length
      : 0,
    bytecodeSizeBytes: metadata.bytecodeSizeBytes || 0,
    isProxy: Boolean(metadata.isProxy),
    proxyType: metadata.proxyType || null,
    implementationAddress: metadata.implementationAddress || null,
    proxyAdminAddress: metadata.proxyAdminAddress || null,
    isMultiFile: Boolean(metadata.isMultiFile),
    sourceFileCount: sourceFiles.length,
    sourceFilePaths: sourceFiles.slice(0, 30).map((f) => f.path),
    sourceBytes: metadata.sourceBytes || 0,
    sourceTruncated: Boolean(metadata.sourceTruncated),
    sourceHash,
    sourceLimitations: metadata.sourceLimitations || {},
    implementationSummary: metadata.implementationDetails
      ? {
          address: metadata.implementationDetails.address,
          contractName: metadata.implementationDetails.contractName,
          compilerVersion: metadata.implementationDetails.compilerVersion,
          verificationStatus: metadata.implementationDetails.verificationStatus,
          abiAvailable: metadata.implementationDetails.abiAvailable,
        }
      : null,
  };
}

function buildContractMlFeatureVector({ metadata, staticResult, activityResult, scoringResult }) {
  const counts = staticResult.opcodeSummary?.opcodeCounts || {};
  return {
    bytecode_size_bytes: metadata.bytecodeSizeBytes || 0,
    is_verified_source: metadata.verificationStatus === 'Verified Source Code' ? 1 : 0,
    is_proxy: metadata.isProxy ? 1 : 0,
    abi_function_count: Array.isArray(metadata.abi)
      ? metadata.abi.filter((i) => i && i.type === 'function').length
      : 0,
    opcode_delegatecall_count: counts.DELEGATECALL || 0,
    opcode_selfdestruct_count: counts.SELFDESTRUCT || 0,
    opcode_call_count: counts.CALL || 0,
    opcode_timestamp_count: counts.TIMESTAMP || 0,
    critical_findings: scoringResult.severityCounts.Critical || 0,
    high_findings: scoringResult.severityCounts.High || 0,
    medium_findings: scoringResult.severityCounts.Medium || 0,
    low_findings: scoringResult.severityCounts.Low || 0,
    privileged_functions_count:
      staticResult.ownershipAndPermissions?.privilegedFunctions?.length || 0,
    total_observed_tx: activityResult.totalObservedTx || 0,
    failed_tx_count: activityResult.failedTxCount || 0,
  };
}

function formatContractAnalysisResponse(doc) {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const analysisId = plain._id ? plain._id.toString() : plain.analysisId;

  return {
    success: true,
    analysisId,
    contractAddress: plain.contractAddress,
    normalizedAddress: plain.normalizedAddress,
    blockchain: plain.blockchain,
    analysisType: plain.analysisType || 'comprehensive',
    contractMetadata: plain.contractMetadata || {},
    verificationStatus: plain.verificationStatus,
    compilerVersion: plain.compilerVersion || null,
    contractType: plain.contractType || 'Unknown Contract',
    ownershipDetails: plain.ownershipDetails || {},
    permissionDetails: plain.permissionDetails || [],
    vulnerabilityFindings: plain.vulnerabilityFindings || [],
    activityFindings: plain.activityFindings || [],
    activitySummary: plain.activitySummary || {},
    riskScore: plain.riskScore,
    riskLevel: plain.riskLevel,
    riskCategory: plain.riskCategory,
    severityCounts: plain.severityCounts || {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
      Informational: 0,
    },
    riskBreakdown: plain.riskBreakdown || [],
    majorFactors: plain.majorFactors || [],
    recommendedActions: plain.recommendedActions || [],
    analysisCoverage: plain.analysisCoverage || {},
    analysisEngine: plain.analysisEngine,
    analyzerVersion: plain.analyzerVersion,
    slitherStatus: plain.slitherStatus || 'disabled',
    slitherMessage: plain.slitherMessage || '',
    modelVersion: plain.modelVersion || 'unavailable',
    mlAnalysis: plain.mlAnalysis || { modelStatus: 'disabled', predictions: null },
    analysisStatus: plain.analysisStatus || 'completed',
    disclaimer: plain.disclaimer || CONTRACT_DISCLAIMER,
    generatedAt:
      plain.generatedAt instanceof Date
        ? plain.generatedAt.toISOString()
        : plain.generatedAt || new Date().toISOString(),
    updatedAt:
      plain.updatedAt instanceof Date
        ? plain.updatedAt.toISOString()
        : plain.updatedAt || new Date().toISOString(),
  };
}

async function executeContractAnalysisPipeline({
  contractAddress,
  blockchain = 'ethereum',
  contractName = '',
  analysisType = 'comprehensive',
  userId = null,
  options = {},
}) {
  const validation = validateContractInput(contractAddress, blockchain, analysisType);
  if (!validation.valid) {
    throw new AppError(validation.error, 400);
  }

  const sanitizedName = sanitizeContractName(contractName);

  // 1. Verify contract deployment and retrieve metadata/source/ABI/bytecode
  const metadataFetcher = options.metadataFetcher || fetchContractMetadata;
  const metadata = await metadataFetcher({
    contractAddress: validation.normalizedAddress,
    blockchain: validation.blockchain,
    contractNameHint: sanitizedName,
    analysisType: validation.analysisType,
  });

  // 2. Static vulnerability & permission/ownership analysis
  let staticResult;
  try {
    staticResult = await runContractStaticAnalysis(metadata, {
      analysisType: validation.analysisType,
      timeoutMs: options.timeoutMs,
      slitherRunner: options.slitherRunner,
    });
  } catch (err) {
    if (err.code === 'ANALYZER_TIMEOUT') {
      throw new AppError(err.message, 504);
    }
    throw new AppError(`Static analysis execution failed: ${err.message}`, 500);
  }

  // 3. On-chain contract behavior observations (for comprehensive & basic/activity-aware modes)
  const activityFetcher = options.activityFetcher || analyzeContractOnChainBehavior;
  let activityResult = {
    activityAvailable: false,
    provider: null,
    totalObservedTx: 0,
    failedTxCount: 0,
    uniqueInteractors: 0,
    tokenTransferCount: 0,
    timeline: [],
    observations: [],
    statusNote: 'On-chain behavioral screening skipped for this analysis type.',
  };

  if (validation.analysisType === 'comprehensive' || validation.analysisType === 'basic') {
    activityResult = await activityFetcher({
      contractAddress: metadata.normalizedAddress,
      blockchain: metadata.blockchain,
      ownershipDetails: staticResult.ownershipAndPermissions,
    });
  }

  // 4. Transparent risk scoring & recommendation generation
  const scoringResult = calculateContractRiskScore({
    vulnerabilityFindings: staticResult.findings,
    activityObservations: activityResult.observations || [],
    verificationStatus: metadata.verificationStatus,
    analysisType: validation.analysisType,
    weights: options.weights,
  });

  const recommendedActions = generateRecommendedActions({
    findings: scoringResult.deduplicatedFindings,
    ownershipDetails: staticResult.ownershipAndPermissions,
    metadata,
  });

  // 5. Optional isolated ML contract endpoint (never mandatory, never fabricated)
  const extractedFeatures = buildContractMlFeatureVector({
    metadata,
    staticResult,
    activityResult,
    scoringResult,
  });
  const mlAnalysis = await analyzeContractWithMl({
    contractAddress: metadata.normalizedAddress,
    blockchain: metadata.blockchain,
    extractedFeatures,
  });

  const safeMetadata = buildSafeMetadataSnapshot(metadata);
  const { privilegedFunctions = [], ...ownershipSummary } = staticResult.ownershipAndPermissions || {};

  const recordPayload = {
    userId,
    contractAddress: metadata.contractAddress,
    normalizedAddress: metadata.normalizedAddress,
    blockchain: metadata.blockchain,
    analysisType: validation.analysisType,
    contractMetadata: safeMetadata,
    verificationStatus: metadata.verificationStatus,
    compilerVersion: metadata.compilerVersion || null,
    contractType: metadata.contractType,
    ownershipDetails: ownershipSummary,
    permissionDetails: privilegedFunctions,
    vulnerabilityFindings: scoringResult.deduplicatedFindings,
    activityFindings: activityResult.observations || [],
    activitySummary: {
      activityAvailable: activityResult.activityAvailable,
      provider: activityResult.provider,
      totalObservedTx: activityResult.totalObservedTx,
      failedTxCount: activityResult.failedTxCount,
      uniqueInteractors: activityResult.uniqueInteractors,
      tokenTransferCount: activityResult.tokenTransferCount,
      timeline: activityResult.timeline || [],
      statusNote: activityResult.statusNote,
    },
    riskScore: scoringResult.riskScore,
    riskLevel: scoringResult.riskLevel,
    riskCategory: scoringResult.riskCategory,
    severityCounts: scoringResult.severityCounts,
    riskBreakdown: scoringResult.riskBreakdown,
    majorFactors: scoringResult.majorFactors,
    recommendedActions,
    analysisCoverage: {
      ...scoringResult.analysisCoverage,
      opcodeSummary: staticResult.opcodeSummary,
      scoringConfig: scoringResult.scoringConfig,
    },
    analysisEngine: staticResult.analysisEngine,
    analyzerVersion: staticResult.analyzerVersion,
    slitherStatus: staticResult.slitherStatus,
    slitherMessage: staticResult.slitherMessage,
    modelVersion: mlAnalysis.modelVersion || 'unavailable',
    mlAnalysis,
    analysisStatus: scoringResult.analysisCoverage.insufficientData ? 'partial' : 'completed',
    disclaimer: CONTRACT_DISCLAIMER,
    generatedAt: new Date(),
  };

  if (userId) {
    const previousAnalysis = await ContractAnalysis.findOne({
      userId,
      normalizedAddress: metadata.normalizedAddress,
      blockchain: metadata.blockchain,
    })
      .sort({ generatedAt: -1 })
      .lean();

    const saved = await ContractAnalysis.create(recordPayload);

    try {
      await handleContractAnalysisNotifications({
        userId,
        contractAnalysis: saved,
        previousAnalysis,
      });
    } catch {
      // Non-fatal notification error
    }

    return formatContractAnalysisResponse(saved);
  }

  const ephemeralId = `ephem-sc-${crypto.randomBytes(6).toString('hex')}`;
  return formatContractAnalysisResponse({
    ...recordPayload,
    analysisId: ephemeralId,
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Deduplicate in-flight identical analysis jobs while executing the contract pipeline.
 */
async function analyzeAndPersistContract(params) {
  const userKey = params.userId ? params.userId.toString() : 'anon';
  const addrKey = String(params.contractAddress || '').trim().toLowerCase();
  const chainKey = String(params.blockchain || 'ethereum').trim().toLowerCase();
  const typeKey = String(params.analysisType || 'comprehensive').trim().toLowerCase();
  const jobKey = `${userKey}:${addrKey}:${chainKey}:${typeKey}`;

  if (inFlightAnalyses.has(jobKey)) {
    return inFlightAnalyses.get(jobKey);
  }

  const jobPromise = executeContractAnalysisPipeline(params).finally(() => {
    inFlightAnalyses.delete(jobKey);
  });
  inFlightAnalyses.set(jobKey, jobPromise);
  return jobPromise;
}

/**
 * Compare two persisted or freshly analyzed contract analyses with explicit compatibility checks.
 */
function compareContractAnalyses(contractA, contractB) {
  const findingsA = contractA.vulnerabilityFindings || [];
  const findingsB = contractB.vulnerabilityFindings || [];

  const keyFor = (f) => `${f.category}::${f.vulnerabilityName}`;
  const mapA = new Map(findingsA.map((f) => [keyFor(f), f]));
  const mapB = new Map(findingsB.map((f) => [keyFor(f), f]));

  const commonFindings = [];
  const uniqueToA = [];
  const uniqueToB = [];

  for (const [k, f] of mapA.entries()) {
    if (mapB.has(k)) {
      commonFindings.push({
        vulnerabilityName: f.vulnerabilityName,
        category: f.category,
        severityA: f.severity,
        severityB: mapB.get(k).severity,
      });
    } else {
      uniqueToA.push(f);
    }
  }
  for (const [k, f] of mapB.entries()) {
    if (!mapA.has(k)) {
      uniqueToB.push(f);
    }
  }

  const permNamesA = new Set((contractA.permissionDetails || []).map((p) => p.functionName));
  const permNamesB = new Set((contractB.permissionDetails || []).map((p) => p.functionName));

  const compatibilityWarnings = [];
  if (contractA.blockchain !== contractB.blockchain) {
    compatibilityWarnings.push(
      `Contracts are on different networks (${contractA.blockchain} vs ${contractB.blockchain}); scores should not be treated as directly equivalent.`
    );
  }
  if (contractA.verificationStatus !== contractB.verificationStatus) {
    compatibilityWarnings.push(
      `Verification status differs ("${contractA.verificationStatus}" vs "${contractB.verificationStatus}"), causing unequal analysis coverage.`
    );
  }
  if (
    contractA.analysisEngine !== contractB.analysisEngine ||
    contractA.analyzerVersion !== contractB.analyzerVersion
  ) {
    compatibilityWarnings.push(
      'Analyzer engines or versions differ between the two assessments.'
    );
  }
  if (contractA.analysisType !== contractB.analysisType) {
    compatibilityWarnings.push(
      `Analysis types differ (${contractA.analysisType} vs ${contractB.analysisType}).`
    );
  }

  return {
    success: true,
    directlyComparable: compatibilityWarnings.length === 0,
    compatibilityWarnings,
    contractA,
    contractB,
    scoreComparison: {
      riskScoreA: contractA.riskScore,
      riskScoreB: contractB.riskScore,
      scoreDifference: Math.abs(contractA.riskScore - contractB.riskScore),
      riskCategoryA: contractA.riskCategory,
      riskCategoryB: contractB.riskCategory,
    },
    vulnerabilityComparison: {
      countA: findingsA.length,
      countB: findingsB.length,
      severityA: contractA.severityCounts,
      severityB: contractB.severityCounts,
      commonFindings,
      uniqueToA,
      uniqueToB,
    },
    permissionComparison: {
      controlA: contractA.ownershipDetails?.controlClassifications || [],
      controlB: contractB.ownershipDetails?.controlClassifications || [],
      ownerA: contractA.ownershipDetails?.ownerAddress || null,
      ownerB: contractB.ownershipDetails?.ownerAddress || null,
      upgradeableA: Boolean(contractA.ownershipDetails?.isUpgradeable),
      upgradeableB: Boolean(contractB.ownershipDetails?.isUpgradeable),
      pausableA: Boolean(contractA.ownershipDetails?.isPausable),
      pausableB: Boolean(contractB.ownershipDetails?.isPausable),
      onlyInA: [...permNamesA].filter((x) => !permNamesB.has(x)),
      onlyInB: [...permNamesB].filter((x) => !permNamesA.has(x)),
    },
    verificationComparison: {
      statusA: contractA.verificationStatus,
      statusB: contractB.verificationStatus,
      coverageA: contractA.analysisCoverage?.coveragePercentage ?? null,
      coverageB: contractB.analysisCoverage?.coveragePercentage ?? null,
    },
  };
}

module.exports = {
  CONTRACT_DISCLAIMER,
  analyzeAndPersistContract,
  executeContractAnalysisPipeline,
  formatContractAnalysisResponse,
  compareContractAnalyses,
  buildSafeMetadataSnapshot,
};
