const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const env = require('../config/environment');
const Report = require('../models/Report');

function ensureReportsDir() {
  if (!fs.existsSync(env.REPORTS_STORAGE_DIR)) {
    fs.mkdirSync(env.REPORTS_STORAGE_DIR, { recursive: true });
  }
}

/**
 * Generate a genuine multi-section PDF risk assessment report on disk using PDFKit,
 * and persist a lightweight reference record in the Reports collection.
 */
async function generateWalletPdfReport({ analysis, transactions, userId }) {
  ensureReportsDir();

  const analysisId = analysis._id.toString();
  const safeFileName = `wallet-risk-report-${analysisId}.pdf`;
  const filePath = path.join(env.REPORTS_STORAGE_DIR, safeFileName);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const stream = fs.createWriteStream(filePath);

    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    // Header
    doc
      .fontSize(18)
      .fillColor('#0F172A')
      .text('Wallet Risk Analyzer', { align: 'left' });
    doc
      .fontSize(10)
      .fillColor('#475569')
      .text('Blockchain-Based Suspicious Wallet Detection Using Machine Learning', {
        align: 'left',
      });
    doc.moveDown(0.5);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.8);

    // Metadata & Wallet Overview
    doc.fontSize(13).fillColor('#0F172A').text('1. Assessment Overview');
    doc.moveDown(0.3);
    doc.fontSize(9.5).fillColor('#1E293B');
    doc.text(`Analysis ID: ${analysisId}`);
    doc.text(`Wallet Address: ${analysis.walletAddress}`);
    doc.text(`Blockchain Network: ${analysis.blockchain.toUpperCase()}`);
    doc.text(`Analysis Date: ${new Date(analysis.createdAt).toISOString()}`);
    doc.text(`Analysis Source: ${analysis.analysisSource}`);
    doc.moveDown(0.8);

    // Risk Score & Category
    doc.fontSize(13).fillColor('#0F172A').text('2. Risk Assessment');
    doc.moveDown(0.3);
    doc.fontSize(11).fillColor('#0284C7').text(
      `Risk Score: ${analysis.riskScore} / 100   |   Category: ${analysis.riskCategory} (${analysis.riskLevel})`
    );
    doc.moveDown(0.3);
    doc.fontSize(9.5).fillColor('#334155').text(analysis.summaryNote || 'N/A');
    doc.moveDown(0.8);

    // Wallet Transaction Statistics
    doc.fontSize(13).fillColor('#0F172A').text('3. Wallet Transaction Statistics');
    doc.moveDown(0.3);
    doc.fontSize(9.5).fillColor('#1E293B');
    doc.text(`Total Transactions: ${analysis.totalTransactions}`);
    doc.text(`Incoming Transactions: ${analysis.incomingTransactions} (${analysis.incomingValue} ETH)`);
    doc.text(`Outgoing Transactions: ${analysis.outgoingTransactions} (${analysis.outgoingValue} ETH)`);
    doc.text(`Average Transaction Value: ${analysis.averageTransactionValue} ETH`);
    doc.text(`Unique Counterparties: ${analysis.uniqueCounterparties}`);
    doc.text(
      `Observed Activity Window: ${analysis.analysisPeriod?.firstTransactionDate || 'N/A'} to ${analysis.analysisPeriod?.lastTransactionDate || 'N/A'}`
    );
    doc.moveDown(0.8);

    // Suspicious Activity Indicators
    doc.fontSize(13).fillColor('#0F172A').text('4. Suspicious Activity Indicators');
    doc.moveDown(0.3);
    const indicators = analysis.suspiciousIndicators || [];
    if (indicators.length === 0) {
      doc.fontSize(9.5).fillColor('#475569').text('No suspicious activity indicators flagged.');
    } else {
      indicators.forEach((ind, index) => {
        doc
          .fontSize(10)
          .fillColor('#0F172A')
          .text(`${index + 1}. ${ind.title} [${String(ind.severity || 'low').toUpperCase()}]`);
        doc.fontSize(9).fillColor('#334155').text(`   Summary: ${ind.description}`);
        doc.fontSize(9).fillColor('#475569').text(`   Evidence: ${ind.evidence}`);
        doc.moveDown(0.3);
      });
    }
    doc.moveDown(0.5);

    // Transaction Timeline Summary
    doc.fontSize(13).fillColor('#0F172A').text('5. Transaction Timeline Summary');
    doc.moveDown(0.3);
    const timeline = (analysis.timeline || []).slice(0, 10);
    if (timeline.length === 0) {
      doc.fontSize(9.5).fillColor('#475569').text('No daily timeline entries recorded.');
    } else {
      timeline.forEach((pt) => {
        doc
          .fontSize(9)
          .fillColor('#1E293B')
          .text(
            `${pt.date}: ${pt.txCount} txs (In: ${pt.incomingCount}, Out: ${pt.outgoingCount}) — Volume: ${pt.volumeEth} ETH`
          );
      });
    }
    doc.moveDown(0.8);

    // Risk Explanation / Breakdown
    doc.fontSize(13).fillColor('#0F172A').text('6. Risk Explanation & Behavioral Factors');
    doc.moveDown(0.3);
    const breakdown = analysis.riskBreakdown || [];
    if (breakdown.length === 0) {
      doc.fontSize(9.5).fillColor('#475569').text('No breakdown items recorded.');
    } else {
      breakdown.forEach((item) => {
        doc
          .fontSize(9.5)
          .fillColor('#0F172A')
          .text(`• ${item.factor} (${item.category}) — Status: ${item.status}`);
        doc.fontSize(9).fillColor('#334155').text(`  Observed: ${item.observation}`);
        doc.fontSize(9).fillColor('#475569').text(`  Explanation: ${item.explanation}`);
        doc.moveDown(0.2);
      });
    }
    doc.moveDown(0.5);

    // Recent Transactions Sample
    doc.fontSize(13).fillColor('#0F172A').text('7. Recent Normalized Transactions (Sample)');
    doc.moveDown(0.3);
    const recentTxs = (transactions || []).slice(0, 10);
    if (recentTxs.length === 0) {
      doc.fontSize(9.5).fillColor('#475569').text('No transaction rows stored for this analysis.');
    } else {
      recentTxs.forEach((tx) => {
        doc
          .fontSize(8.5)
          .fillColor('#1E293B')
          .text(
            `${new Date(tx.timestamp).toISOString().slice(0, 19)} | ${tx.direction.toUpperCase()} | ${tx.value} ETH | ${tx.transactionHash.slice(0, 18)}...`
          );
      });
    }
    doc.moveDown(0.8);

    // Model Information & Disclaimer
    doc.fontSize(13).fillColor('#0F172A').text('8. Model Information & Limitations');
    doc.moveDown(0.3);
    doc.fontSize(9.5).fillColor('#1E293B');
    doc.text(`Model / Baseline Version: ${analysis.modelVersion}`);
    doc.text(`ML Service Status: ${analysis.mlStatus}`);
    doc.text(
      `Calibrated Confidence: ${analysis.confidence !== null && analysis.confidence !== undefined ? analysis.confidence : 'Not applicable (uncalibrated / baseline)'}`
    );
    doc.moveDown(0.4);
    doc
      .fontSize(9)
      .fillColor('#64748B')
      .text(
        `Disclaimer: ${analysis.disclaimer || 'This automated risk assessment is an indicator, not proof of wrongdoing.'}`
      );

    doc.end();
  });

  const reportName = `Risk Assessment — ${analysis.walletAddress.slice(0, 8)}...${analysis.walletAddress.slice(-4)}`;
  const reportDoc = await Report.findOneAndUpdate(
    { userId, analysisId: analysis._id },
    {
      userId,
      analysisId: analysis._id,
      reportName,
      reportType: 'pdf',
      filePath,
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return {
    report: reportDoc,
    filePath,
    fileName: safeFileName,
  };
}

/**
 * Generate a formatted Smart Contract Security Analysis PDF Report using PDFKit,
 * including vector bar charts for severity distribution and category risk contribution.
 */
async function generateContractPdfReport({ analysis }) {
  ensureReportsDir();

  const analysisId = analysis._id ? analysis._id.toString() : analysis.analysisId;
  const safeFileName = `contract-security-report-${analysisId}.pdf`;
  const filePath = path.join(env.REPORTS_STORAGE_DIR, safeFileName);
  const meta = analysis.contractMetadata || {};
  const sevCounts = analysis.severityCounts || {};
  const breakdown = analysis.riskBreakdown || [];
  const findings = analysis.vulnerabilityFindings || [];
  const permissions = analysis.permissionDetails || [];
  const ownership = analysis.ownershipDetails || {};
  const activity = analysis.activityFindings || [];
  const recommendations = analysis.recommendedActions || [];
  const coverage = analysis.analysisCoverage || {};

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 46, bufferPages: true });
    const stream = fs.createWriteStream(filePath);

    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
    doc.pipe(stream);

    const ensureSpace = (needed = 90) => {
      if (doc.y + needed > doc.page.height - 55) {
        doc.addPage();
      }
    };

    // Header
    doc.fontSize(18).fillColor('#0F172A').text('Wallet Risk Analyzer');
    doc
      .fontSize(12)
      .fillColor('#0284C7')
      .text('Smart Contract Security Analysis Report');
    doc
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(`Report Generated: ${new Date().toISOString()}  |  Analysis ID: ${analysisId}`);
    doc.moveDown(0.5);
    doc.moveTo(46, doc.y).lineTo(549, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.8);

    // 1. Contract Metadata & Verification Status
    doc.fontSize(12.5).fillColor('#0F172A').text('1. Contract Metadata & Verification Status');
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor('#1E293B');
    doc.text(`Contract Address: ${analysis.normalizedAddress || analysis.contractAddress}`);
    doc.text(`Contract Name: ${meta.contractName || 'Unavailable'}`);
    doc.text(`Blockchain Network: ${String(analysis.blockchain || 'ethereum').toUpperCase()}`);
    doc.text(`Contract Type: ${analysis.contractType || 'Unknown Contract'}`);
    doc.text(`Verification Status: ${analysis.verificationStatus}`);
    doc.text(`Compiler Version: ${analysis.compilerVersion || 'Unavailable'}`);
    doc.text(`ABI Available: ${meta.abiAvailable ? 'Yes' : 'No'}`);
    doc.text(`Contract Creator: ${meta.contractCreator || 'Unavailable'}`);
    doc.text(`Deployment Tx: ${meta.deploymentTxHash || 'Unavailable'}`);
    doc.text(`Deployment Block: ${meta.deploymentBlock ?? 'Unavailable'}`);
    doc.text(`Deployment Timestamp: ${meta.deploymentTimestamp || 'Unavailable'}`);
    doc.text(
      `Contract Balance: ${meta.contractBalanceEth !== null && meta.contractBalanceEth !== undefined ? `${meta.contractBalanceEth} ETH` : 'Unavailable'}`
    );
    doc.text(`Proxy Contract: ${meta.isProxy ? `Yes (${meta.proxyType || 'Proxy'})` : 'No'}`);
    if (meta.implementationAddress) {
      doc.text(`Implementation Address: ${meta.implementationAddress}`);
    }
    doc.moveDown(0.7);

    // 2. Overall Risk Assessment
    ensureSpace(120);
    doc.fontSize(12.5).fillColor('#0F172A').text('2. Overall Risk Assessment');
    doc.moveDown(0.3);
    const scoreColor =
      analysis.riskScore >= 80
        ? '#DC2626'
        : analysis.riskScore >= 60
          ? '#EA580C'
          : analysis.riskScore >= 40
            ? '#D97706'
            : '#0284C7';
    doc
      .fontSize(13)
      .fillColor(scoreColor)
      .text(`Overall Risk Score: ${analysis.riskScore} / 100   (${analysis.riskCategory})`);
    doc.moveDown(0.2);
    // Vector Risk Bar
    const barY = doc.y;
    doc.rect(46, barY, 320, 8).fillColor('#E2E8F0').fill();
    doc
      .rect(46, barY, Math.max(4, (Math.min(100, Math.max(0, analysis.riskScore)) / 100) * 320), 8)
      .fillColor(scoreColor)
      .fill();
    doc.y = barY + 14;

    doc.fontSize(8.5).fillColor('#475569').text(
      'Note: Risk score is a heuristic screening indicator (0–100), not a validated probability of exploitation.'
    );
    doc.moveDown(0.4);
    (analysis.majorFactors || []).forEach((factor) => {
      doc.fontSize(9).fillColor('#1E293B').text(`• ${factor}`);
    });
    doc.moveDown(0.7);

    // 3. Severity Distribution & Risk Contribution Chart
    ensureSpace(130);
    doc.fontSize(12.5).fillColor('#0F172A').text('3. Severity Distribution & Category Breakdown');
    doc.moveDown(0.4);
    const sevOrder = [
      { label: 'Critical', color: '#DC2626', count: sevCounts.Critical || 0 },
      { label: 'High', color: '#EA580C', count: sevCounts.High || 0 },
      { label: 'Medium', color: '#D97706', count: sevCounts.Medium || 0 },
      { label: 'Low', color: '#0284C7', count: sevCounts.Low || 0 },
      { label: 'Informational', color: '#64748B', count: sevCounts.Informational || 0 },
    ];
    const maxSev = Math.max(1, ...sevOrder.map((s) => s.count));
    sevOrder.forEach((s) => {
      const rowY = doc.y;
      doc.fontSize(8.5).fillColor('#1E293B').text(`${s.label}:`, 46, rowY, { width: 85 });
      doc.rect(135, rowY + 2, 180, 7).fillColor('#F1F5F9').fill();
      if (s.count > 0) {
        doc.rect(135, rowY + 2, Math.max(4, (s.count / maxSev) * 180), 7).fillColor(s.color).fill();
      }
      doc.fontSize(8.5).fillColor('#0F172A').text(String(s.count), 325, rowY);
      doc.y = rowY + 14;
    });
    doc.moveDown(0.4);

    if (breakdown.length > 0) {
      doc.fontSize(9.5).fillColor('#0F172A').text('Category Risk Contribution:');
      doc.moveDown(0.2);
      breakdown.forEach((b) => {
        doc
          .fontSize(8.5)
          .fillColor('#334155')
          .text(`  - ${b.category}: ${b.findings} finding(s), ${b.riskContribution} risk point(s)`);
      });
    }
    doc.moveDown(0.7);

    // 4. Vulnerability Findings
    ensureSpace(90);
    doc.fontSize(12.5).fillColor('#0F172A').text(`4. Vulnerability Findings (${findings.length})`);
    doc.moveDown(0.3);
    if (findings.length === 0) {
      doc
        .fontSize(9)
        .fillColor('#475569')
        .text('No vulnerability patterns flagged by the executed analyzers.');
    } else {
      findings.slice(0, 30).forEach((f, idx) => {
        ensureSpace(75);
        doc
          .fontSize(9.5)
          .fillColor('#0F172A')
          .text(`${idx + 1}. ${f.vulnerabilityName} [${String(f.severity || 'Informational').toUpperCase()}]`);
        doc
          .fontSize(8.5)
          .fillColor('#475569')
          .text(
            `   Category: ${f.category} | Origin: ${f.findingOrigin || 'Static Analysis Finding'} | Function: ${f.affectedFunction || 'Contract-level'}`
          );
        if (f.sourceLocation?.file) {
          doc
            .fontSize(8.5)
            .fillColor('#475569')
            .text(
              `   Location: ${f.sourceLocation.file}:${f.sourceLocation.startLine || '?'}-${f.sourceLocation.endLine || '?'}`
            );
        }
        doc.fontSize(8.5).fillColor('#1E293B').text(`   Explanation: ${f.explanation}`);
        if (f.evidence) {
          doc.fontSize(8).fillColor('#475569').text(`   Evidence: ${f.evidence}`);
        }
        if (f.recommendedMitigation) {
          doc.fontSize(8.5).fillColor('#0F766E').text(`   Mitigation: ${f.recommendedMitigation}`);
        }
        doc.moveDown(0.35);
      });
    }
    doc.moveDown(0.5);

    // 5. Contract Permissions & Ownership
    ensureSpace(85);
    doc.fontSize(12.5).fillColor('#0F172A').text('5. Contract Permissions & Ownership Analysis');
    doc.moveDown(0.3);
    doc.fontSize(9).fillColor('#1E293B');
    doc.text(
      `Control Posture: ${(ownership.controlClassifications || ['Unknown / Insufficient Data']).join(', ')}`
    );
    doc.text(`Detected Owner Address: ${ownership.ownerAddress || 'Unavailable / Not Detected'}`);
    if (ownership.proxyAdminAddress) {
      doc.text(`Proxy Admin Address: ${ownership.proxyAdminAddress}`);
    }
    if (permissions.length === 0) {
      doc.fontSize(8.5).fillColor('#475569').text('No privileged administrative functions identified from available ABI/source.');
    } else {
      permissions.slice(0, 20).forEach((p) => {
        ensureSpace(36);
        doc
          .fontSize(8.5)
          .fillColor('#1E293B')
          .text(
            `• ${p.functionName} [${p.severity}] — Access: ${p.accessModifierOrRole} | Holder: ${p.permissionHolder}`
          );
        doc.fontSize(8).fillColor('#475569').text(`  ${p.functionDescription}`);
      });
    }
    doc.moveDown(0.6);

    // 6. On-Chain Behavioral Observations
    ensureSpace(75);
    doc.fontSize(12.5).fillColor('#0F172A').text('6. On-Chain Behavior Observations');
    doc.moveDown(0.3);
    if (activity.length === 0) {
      doc.fontSize(8.5).fillColor('#475569').text('No unusual on-chain behavioral observations recorded.');
    } else {
      activity.slice(0, 15).forEach((obs) => {
        ensureSpace(40);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .text(`• ${obs.activityName} [${obs.severity}]`);
        doc.fontSize(8.5).fillColor('#334155').text(`  ${obs.explanation}`);
        if (obs.transactionHash) {
          doc.fontSize(8).fillColor('#475569').text(`  Tx: ${obs.transactionHash} (${obs.timestamp || 'N/A'})`);
        }
      });
    }
    doc.moveDown(0.6);

    // 7. Recommended Mitigations
    ensureSpace(70);
    doc.fontSize(12.5).fillColor('#0F172A').text('7. Recommended Security Actions');
    doc.moveDown(0.3);
    recommendations.slice(0, 15).forEach((rec, i) => {
      ensureSpace(32);
      doc
        .fontSize(8.5)
        .fillColor('#1E293B')
        .text(`${i + 1}. [${rec.priority}] (${rec.category}) ${rec.action}`);
    });
    doc.moveDown(0.7);

    // 8. Analysis Coverage, Versions & Audit Disclaimer
    ensureSpace(95);
    doc.fontSize(12.5).fillColor('#0F172A').text('8. Analysis Coverage, Versions & Limitations');
    doc.moveDown(0.3);
    doc.fontSize(8.5).fillColor('#1E293B');
    doc.text(`Analysis Engine: ${analysis.analysisEngine}`);
    doc.text(`Analyzer Version: ${analysis.analyzerVersion}`);
    doc.text(`ML Model Version: ${analysis.modelVersion || 'unavailable'}`);
    doc.text(`Coverage: ${coverage.coveragePercentage ?? 'N/A'}% — ${coverage.summary || ''}`);
    if (Array.isArray(meta.sourceLimitations?.unavailableChecks) && meta.sourceLimitations.unavailableChecks.length > 0) {
      doc.text(`Unavailable Checks: ${meta.sourceLimitations.unavailableChecks.join('; ')}`);
    }
    doc.moveDown(0.4);
    doc
      .fontSize(8.5)
      .fillColor('#64748B')
      .text(
        'Important Audit Disclaimer: Automated smart contract security screening does NOT replace a professional manual smart contract security audit. Absence of findings does not prove a contract is safe.'
      );

    doc.end();
  });

  return {
    filePath,
    fileName: safeFileName,
  };
}

module.exports = {
  generateWalletPdfReport,
  generateContractPdfReport,
  ensureReportsDir,
};
