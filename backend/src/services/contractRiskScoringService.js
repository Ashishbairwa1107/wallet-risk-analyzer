const env = require('../config/environment');

const DEFAULT_SEVERITY_WEIGHTS = {
  Critical: env.CONTRACT_SEVERITY_WEIGHTS?.critical ?? 25,
  High: env.CONTRACT_SEVERITY_WEIGHTS?.high ?? 15,
  Medium: env.CONTRACT_SEVERITY_WEIGHTS?.medium ?? 8,
  Low: env.CONTRACT_SEVERITY_WEIGHTS?.low ?? 3,
  Informational: env.CONTRACT_SEVERITY_WEIGHTS?.informational ?? 0,
};

/**
 * Classify 0-100 risk score according to the Smart Contract Risk Analysis scale:
 * 0-19: Low Risk
 * 20-39: Moderate Risk
 * 40-59: Medium Risk
 * 60-79: High Risk
 * 80-100: Critical Risk
 */
function classifyContractRiskScore(score) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  if (clamped <= 19) return { riskCategory: 'Low Risk', riskLevel: 'LOW' };
  if (clamped <= 39) return { riskCategory: 'Moderate Risk', riskLevel: 'MODERATE' };
  if (clamped <= 59) return { riskCategory: 'Medium Risk', riskLevel: 'MEDIUM' };
  if (clamped <= 79) return { riskCategory: 'High Risk', riskLevel: 'HIGH' };
  return { riskCategory: 'Critical Risk', riskLevel: 'CRITICAL' };
}

function mapCategoryToBreakdownBucket(category = '') {
  const c = String(category).toLowerCase();
  if (c.includes('reentrancy')) return 'Reentrancy';
  if (c.includes('access control') || c.includes('initialization')) return 'Access Control';
  if (c.includes('arithmetic')) return 'Arithmetic';
  if (c.includes('external call') || c.includes('delegatecall')) return 'External Calls';
  if (c.includes('centralization') || c.includes('ownership') || c.includes('proxy')) return 'Ownership';
  return 'Other Risks';
}

const BREAKDOWN_BUCKETS = [
  'Reentrancy',
  'Access Control',
  'Arithmetic',
  'External Calls',
  'Ownership',
  'Other Risks',
];

/**
 * Deduplicate findings and compute a transparent, bounded (0-100) heuristic risk score.
 * Never automatically assigns a Low Risk score when verified source code is unavailable.
 */
function calculateContractRiskScore({
  vulnerabilityFindings = [],
  activityObservations = [],
  verificationStatus = 'Verified Source Code',
  analysisType = 'comprehensive',
  weights = DEFAULT_SEVERITY_WEIGHTS,
}) {
  // 1. Deduplicate vulnerability findings so repeated patterns don't artificially inflate score
  const uniqueVulnsMap = new Map();
  for (const f of vulnerabilityFindings) {
    const key =
      f.dedupKey ||
      `${String(f.category || '').toLowerCase()}::${String(f.vulnerabilityName || '').toLowerCase()}::${String(f.affectedFunction || '').toLowerCase()}`;
    if (!uniqueVulnsMap.has(key)) {
      uniqueVulnsMap.set(key, f);
    }
  }
  const deduplicatedVulns = Array.from(uniqueVulnsMap.values());

  const severityCounts = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
    Informational: 0,
  };

  const bucketStats = {};
  for (const bucket of BREAKDOWN_BUCKETS) {
    bucketStats[bucket] = { category: bucket, findings: 0, riskContribution: 0 };
  }

  // Track repeat damping per severity/category so multiple medium/low findings scale sensibly
  const bucketRepeatCount = {};

  for (const finding of deduplicatedVulns) {
    const sev = severityCounts[finding.severity] !== undefined ? finding.severity : 'Informational';
    severityCounts[sev] += 1;

    const baseWeight = Number(weights[sev] ?? 0);
    const bucket = mapCategoryToBreakdownBucket(finding.category);
    bucketRepeatCount[bucket] = (bucketRepeatCount[bucket] || 0) + 1;

    // Diminishing weight after 2nd finding in the same bucket (1.0, 1.0, 0.7, 0.5...)
    const rep = bucketRepeatCount[bucket];
    const dampingFactor = rep <= 2 ? 1 : rep === 3 ? 0.7 : 0.5;
    const contribution = Math.round(baseWeight * dampingFactor);

    bucketStats[bucket].findings += 1;
    bucketStats[bucket].riskContribution += contribution;
  }

  // Factor in bounded on-chain behavioral observations (never more than 12 points total)
  let behavioralContribution = 0;
  for (const obs of activityObservations) {
    const sev = obs.severity || 'Informational';
    if (sev === 'Critical') behavioralContribution += 8;
    else if (sev === 'High') behavioralContribution += 5;
    else if (sev === 'Medium') behavioralContribution += 3;
    else if (sev === 'Low') behavioralContribution += 1;
  }
  behavioralContribution = Math.min(12, behavioralContribution);
  if (behavioralContribution > 0) {
    bucketStats['Other Risks'].findings += activityObservations.filter(
      (o) => o.severity && o.severity !== 'Informational'
    ).length;
    bucketStats['Other Risks'].riskContribution += behavioralContribution;
  }

  const rawVulnSum = BREAKDOWN_BUCKETS.reduce((sum, b) => sum + bucketStats[b].riskContribution, 0);

  // Coverage & verification awareness:
  // Do NOT automatically assign a low-risk score to contracts with unavailable source code.
  const sourceUnavailable =
    verificationStatus === 'Unverified Source Code' ||
    verificationStatus === 'Source Code Unavailable';
  const partialSource = verificationStatus === 'Partially Available Source Code';

  let coveragePenalty = 0;
  let insufficientData = false;
  let coveragePercentage = 100;

  if (sourceUnavailable) {
    // Unverified bytecode contracts lack source-level visibility -> minimum Moderate Risk baseline (35)
    insufficientData = true;
    coveragePercentage = 38;
    coveragePenalty = Math.max(0, 35 - rawVulnSum);
    bucketStats['Other Risks'].riskContribution += coveragePenalty;
  } else if (partialSource) {
    coveragePercentage = 70;
    coveragePenalty = Math.max(0, 20 - rawVulnSum);
    bucketStats['Other Risks'].riskContribution += coveragePenalty;
  } else if (analysisType === 'basic') {
    coveragePercentage = 75;
  } else if (analysisType === 'permissions') {
    coveragePercentage = 60;
  }

  const finalScore = Math.max(0, Math.min(100, rawVulnSum + coveragePenalty));
  const { riskCategory, riskLevel } = classifyContractRiskScore(finalScore);

  const riskBreakdown = BREAKDOWN_BUCKETS.map((b) => ({
    category: bucketStats[b].category,
    findings: bucketStats[b].findings,
    riskContribution: bucketStats[b].riskContribution,
  }));

  const majorFactors = [];
  if (severityCounts.Critical > 0) {
    majorFactors.push(`${severityCounts.Critical} Critical-severity finding(s) contributed heavily to the score.`);
  }
  if (severityCounts.High > 0) {
    majorFactors.push(`${severityCounts.High} High-severity finding(s) detected.`);
  }
  if (severityCounts.Medium > 0) {
    majorFactors.push(`${severityCounts.Medium} Medium-severity finding(s) flagged.`);
  }
  if (sourceUnavailable) {
    majorFactors.push(
      'Verified source code is unavailable; a baseline uncertainty floor (35/100) was applied so unverified contracts are not falsely scored as Low Risk.'
    );
  }
  if (behavioralContribution > 0) {
    majorFactors.push(`On-chain contract behavior contributed ${behavioralContribution} heuristic point(s).`);
  }
  if (majorFactors.length === 0) {
    majorFactors.push(
      'No Critical, High, or Medium vulnerabilities were detected by the automated screening rules.'
    );
  }

  return {
    riskScore: finalScore,
    riskCategory,
    riskLevel,
    severityCounts,
    totalFindings: deduplicatedVulns.length,
    riskBreakdown,
    majorFactors,
    analysisCoverage: {
      coveragePercentage,
      insufficientData,
      verificationStatus,
      sourceAnalyzed: !sourceUnavailable,
      bytecodeAnalyzed: true,
      onChainBehaviorAnalyzed: activityObservations.length > 0 || !insufficientData,
      summary: sourceUnavailable
        ? 'Limited coverage: verified source code unavailable; only bytecode & on-chain screening ran.'
        : partialSource
          ? 'Partial coverage: partial source/ABI inspected alongside bytecode and on-chain checks.'
          : 'Full automated screening coverage across verified source code, ABI, bytecode, and on-chain activity.',
    },
    scoringConfig: {
      weights,
      method: 'Deduplicated severity-weighted heuristic aggregation with diminishing same-category damping, capped at 100.',
      disclaimer:
        'Risk score weights are an initial heuristic configuration for defensive screening, not validated exploitation probabilities.',
    },
    deduplicatedFindings: deduplicatedVulns,
  };
}

/**
 * Generate deduplicated remediation recommendations directly from actual findings & metadata.
 */
function generateRecommendedActions({ findings = [], ownershipDetails = {}, metadata = {} }) {
  const recommendations = [];
  const seen = new Set();

  for (const f of findings) {
    if (f.severity === 'Informational' && recommendations.length >= 6) continue;
    const key = f.recommendedMitigation;
    if (key && !seen.has(key)) {
      seen.add(key);
      recommendations.push({
        priority: f.severity === 'Critical' || f.severity === 'High' ? 'Immediate' : f.severity === 'Medium' ? 'Recommended' : 'Advisory',
        relatedFinding: f.vulnerabilityName,
        category: f.category,
        action: f.recommendedMitigation,
      });
    }
  }

  if (
    metadata.verificationStatus === 'Unverified Source Code' ||
    metadata.verificationStatus === 'Source Code Unavailable'
  ) {
    recommendations.unshift({
      priority: 'Immediate',
      relatedFinding: 'Source Code Unavailable',
      category: 'Transparency & Verification',
      action:
        'Verify and publish matching Solidity source code and compiler metadata on the block explorer before trusting or integrating this contract.',
    });
  }

  if (ownershipDetails.isUpgradeable && !seen.has('proxy-timelock')) {
    recommendations.push({
      priority: 'Recommended',
      relatedFinding: 'Upgradeable Proxy Architecture',
      category: 'Governance',
      action:
        'Ensure proxy upgrade authority is held by a multi-signature wallet behind a public TimelockController delay, and verify the implementation contract independently.',
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'Advisory',
      relatedFinding: 'Automated Screening Complete',
      category: 'Defense in Depth',
      action:
        'Automated checks did not detect high-severity patterns; before production value custody, commission a manual professional security audit and invariant/fuzz testing.',
    });
  }

  return recommendations;
}

module.exports = {
  DEFAULT_SEVERITY_WEIGHTS,
  classifyContractRiskScore,
  calculateContractRiskScore,
  generateRecommendedActions,
  mapCategoryToBreakdownBucket,
};
