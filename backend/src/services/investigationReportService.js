const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const env = require('../config/environment');
const InvestigationReport = require('../models/InvestigationReport');
const { AppError } = require('../middleware/errorMiddleware');
const {
  findOwnedCase,
  enrichCaseDocument,
  getCaseActivity,
  recordActivity,
} = require('./investigationService');
const { computeFileSha256 } = require('../utils/evidenceCrypto');
const { registerFromExistingFile } = require('./evidenceIntegrityService');

function ensureInvestigationReportsDir() {
  const dir = path.join(env.REPORTS_STORAGE_DIR, 'investigations');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function formatDateIso(value) {
  if (!value) return 'Not Recorded';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function renderSectionHeader(doc, title) {
  if (doc.y > doc.page.height - 110) {
    doc.addPage();
  }
  doc.moveDown(0.5);
  doc.fontSize(13).fillColor('#0F172A').font('Helvetica-Bold').text(title);
  doc.moveDown(0.2);
  doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#CBD5E1').stroke();
  doc.moveDown(0.45);
  doc.font('Helvetica');
}

function ensureSpace(doc, needed = 70) {
  if (doc.y + needed > doc.page.height - 65) {
    doc.addPage();
  }
}

function renderKeyValue(doc, label, value) {
  ensureSpace(doc, 22);
  doc.fontSize(9.5).fillColor('#475569').font('Helvetica-Bold').text(`${label}: `, { continued: true });
  doc.fillColor('#0F172A').font('Helvetica').text(value ?? 'Unavailable');
}

async function generateInvestigationPdfReport(caseIdParam, user) {
  const caseDoc = await findOwnedCase(caseIdParam, user._id);
  const enriched = await enrichCaseDocument(caseDoc, user._id);
  const activity = await getCaseActivity(caseIdParam, user._id, { limit: 200 });

  const latestReport = await InvestigationReport.findOne({
    caseObjectId: caseDoc._id,
    userId: user._id,
  })
    .sort({ reportVersion: -1 })
    .lean();

  const reportVersion = latestReport ? latestReport.reportVersion + 1 : 1;
  const reportId = `REP-${enriched.caseId}-V${reportVersion}`;
  const generatedAt = new Date();
  const dir = ensureInvestigationReportsDir();
  const fileName = `investigation-report-${enriched.caseId}-v${reportVersion}.pdf`;
  const filePath = path.join(dir, fileName);

  const investigatorConclusions = (enriched.notes || []).filter(
    (n) => n.category === 'Investigation Conclusion'
  );

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      bufferPages: true,
      info: {
        Title: `Investigation Report ${enriched.caseId}`,
        Author: enriched.createdByName || 'Wallet Risk Analyzer',
        Subject: enriched.title,
      },
    });

    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
    doc.pipe(stream);

    // 1. Report Cover Page
    doc.rect(48, 48, 499, 6).fillColor('#0284C7').fill();
    doc.y = 82;
    doc
      .fontSize(10)
      .fillColor('#0284C7')
      .font('Helvetica-Bold')
      .text('WALLET RISK ANALYZER — BLOCKCHAIN INVESTIGATION REPORT');
    doc.moveDown(0.5);
    doc
      .fontSize(11)
      .fillColor('#475569')
      .font('Helvetica')
      .text('Academic Project: Blockchain-Based Suspicious Wallet Detection Using Machine Learning');
    doc.moveDown(1.8);

    doc.fontSize(22).fillColor('#0F172A').font('Helvetica-Bold').text(enriched.title);
    doc.moveDown(0.6);
    doc
      .fontSize(12)
      .fillColor('#334155')
      .font('Helvetica')
      .text(`Case Identifier: ${enriched.caseId}`);
    doc.text(`Report Identifier: ${reportId} (Version ${reportVersion})`);
    doc.moveDown(1.4);

    // Cover metadata box
    const boxTop = doc.y;
    doc.roundedRect(48, boxTop, 499, 138, 6).fillColor('#F8FAFC').fill();
    doc.roundedRect(48, boxTop, 499, 138, 6).strokeColor('#CBD5E1').stroke();
    doc.y = boxTop + 14;
    doc.x = 64;
    renderKeyValue(doc, 'Case Status', enriched.status);
    renderKeyValue(doc, 'Priority', enriched.priority);
    renderKeyValue(doc, 'Blockchain Networks', (enriched.blockchainNetworks || []).join(', ').toUpperCase());
    renderKeyValue(doc, 'Lead Investigator', enriched.createdByName || 'Investigator');
    renderKeyValue(doc, 'Case Created At', formatDateIso(enriched.createdAt));
    renderKeyValue(doc, 'Report Generated At', formatDateIso(generatedAt.toISOString()));
    doc.x = 48;
    doc.y = boxTop + 160;

    doc
      .fontSize(9)
      .fillColor('#64748B')
      .text(
        'EVIDENCE & ATTRIBUTION NOTICE: This report separates automated system findings from investigator notes and unverified observations. Automated scores, behavioral indicators, graph paths, and smart contract screening results are analytical indicators only and do not constitute legal proof, confirmed fraud, or verified wallet ownership.',
        { align: 'left' }
      );

    // Start Body Sections on Page 2
    doc.addPage();

    // 2. Case Information
    renderSectionHeader(doc, '2. Case Information');
    renderKeyValue(doc, 'Case ID', enriched.caseId);
    renderKeyValue(doc, 'Case Title', enriched.title);
    renderKeyValue(doc, 'Created By', enriched.createdByName);
    renderKeyValue(doc, 'Created Date', formatDateIso(enriched.createdAt));
    renderKeyValue(doc, 'Last Updated Date', formatDateIso(enriched.updatedAt));
    renderKeyValue(doc, 'Blockchain Networks', (enriched.blockchainNetworks || []).join(', ').toUpperCase());
    doc.moveDown(0.3);
    doc.fontSize(9.5).fillColor('#475569').font('Helvetica-Bold').text('Case Description:');
    doc.font('Helvetica').fillColor('#1E293B').text(enriched.description);

    // 3. Investigation Objective
    renderSectionHeader(doc, '3. Investigation Objective');
    doc.fontSize(9.5).fillColor('#1E293B').text(enriched.investigationObjective);

    // 4. Case Status and Priority
    renderSectionHeader(doc, '4. Case Status and Priority');
    renderKeyValue(doc, 'Current Status', enriched.status);
    renderKeyValue(doc, 'Current Priority', enriched.priority);
    if (enriched.archivedAt) {
      renderKeyValue(doc, 'Archived At', formatDateIso(enriched.archivedAt));
    }

    // 5. Investigation Summary
    renderSectionHeader(doc, '5. Investigation Summary');
    renderKeyValue(doc, 'Attached Wallets', String(enriched.counts.wallets));
    renderKeyValue(doc, 'Transaction References', String(enriched.counts.transactions));
    renderKeyValue(doc, 'Linked Fund Flow Traces', String(enriched.counts.fundFlows));
    renderKeyValue(doc, 'Linked Relationship Analyses', String(enriched.counts.relationships));
    renderKeyValue(doc, 'Linked Smart Contract Analyses', String(enriched.counts.contracts));
    renderKeyValue(doc, 'Centralized Evidence Links', String(enriched.counts.evidence));
    renderKeyValue(doc, 'Active Investigation Notes', String(enriched.counts.notes));

    // 6. Attached Wallets (Investigator Records)
    renderSectionHeader(doc, '6. Attached Wallets (Case Scope)');
    if (enriched.wallets.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No blockchain wallets attached to this case.');
    } else {
      enriched.wallets.forEach((w, idx) => {
        ensureSpace(doc, 60);
        doc
          .fontSize(9.5)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. ${w.walletAddress}`);
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('#334155')
          .text(
            `   Blockchain: ${w.blockchain.toUpperCase()}  |  Label: ${w.investigationLabel}  |  Added: ${formatDateIso(w.addedAt)}`
          );
        if (w.description) {
          doc.fillColor('#475569').text(`   Investigator Note: ${w.description}`);
        }
        doc.moveDown(0.25);
      });
    }

    // 7. Existing Wallet Risk Assessments (Automated System Findings)
    renderSectionHeader(doc, '7. Existing Wallet Risk Assessments [Automated System Findings]');
    if (enriched.wallets.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No wallets available for risk assessment lookup.');
    } else {
      enriched.wallets.forEach((w, idx) => {
        ensureSpace(doc, 48);
        const scoreText =
          w.existingRiskScore !== null && w.existingRiskScore !== undefined
            ? `${w.existingRiskScore} / 100 (${w.existingRiskCategory})`
            : 'Not Analyzed';
        const txText =
          w.totalTransactions !== null && w.totalTransactions !== undefined
            ? String(w.totalTransactions)
            : 'Unavailable';
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. ${w.walletAddress} (${w.blockchain.toUpperCase()})`);
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('#334155')
          .text(
            `   Existing Risk Score: ${scoreText}  |  Observed Transactions: ${txText}  |  Analysis Ref: ${w.linkedAnalysisId || 'None'}`
          );
        doc.moveDown(0.2);
      });
    }

    // 8. Transaction Evidence
    renderSectionHeader(doc, '8. Transaction Evidence');
    if (enriched.transactions.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No transaction hashes attached to this case.');
    } else {
      enriched.transactions.forEach((tx, idx) => {
        ensureSpace(doc, 65);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. ${tx.transactionHash} (${tx.blockchain.toUpperCase()})`);
        doc.fontSize(8.5).font('Helvetica').fillColor('#334155');
        if (!tx.detailsAvailable) {
          doc.fillColor('#B45309').text('   Status: Transaction Details Unavailable – Reference Only');
        } else {
          const valText =
            tx.value !== null && tx.value !== undefined
              ? `${tx.value} ${tx.assetSymbol || 'ETH'}`
              : 'Unavailable';
          doc.text(
            `   From: ${tx.fromAddress || 'Unavailable'} -> To: ${tx.toAddress || 'Unavailable'}`
          );
          doc.text(
            `   Value: ${valText}  |  Status: ${tx.status}  |  Block: ${tx.blockNumber ?? 'Unavailable'}  |  Timestamp: ${formatDateIso(tx.timestamp)}`
          );
        }
        if (tx.description) {
          doc.fillColor('#475569').text(`   Investigation Notes: ${tx.description}`);
        }
        doc.moveDown(0.25);
      });
    }

    // 9. Fund Flow Analysis [Automated System Findings]
    renderSectionHeader(doc, '9. Fund Flow Analysis [Automated System Findings]');
    if (enriched.fundFlowReferences.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No fund flow analyses linked to this case.');
    } else {
      enriched.fundFlowReferences.forEach((ff, idx) => {
        ensureSpace(doc, 68);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. Trace Ref: ${ff.traceId}`);
        doc.fontSize(8.5).font('Helvetica').fillColor('#334155');
        if (!ff.referenceAvailable) {
          doc.fillColor('#B45309').text(`   ${ff.unavailableReason}`);
        } else {
          doc.text(
            `   Source: ${ff.sourceWallet}  |  Destination: ${ff.destinationWallet || 'Open-ended trace'}`
          );
          doc.text(
            `   Hops: ${ff.numberOfHops}  |  Intermediate Wallets: ${ff.intermediateWalletCount}  |  Edges/Txs: ${ff.transactionCount}  |  Date: ${formatDateIso(ff.analysisDate)}`
          );
          doc.fillColor('#64748B').text(`   Limitation: ${ff.limitationNote}`);
        }
        doc.moveDown(0.25);
      });
    }

    // 10. Wallet Relationship Findings [Automated System Findings]
    renderSectionHeader(doc, '10. Wallet Relationship Findings [Automated System Findings]');
    if (enriched.relationshipAnalysisReferences.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No wallet relationship analyses linked to this case.');
    } else {
      enriched.relationshipAnalysisReferences.forEach((rel, idx) => {
        ensureSpace(doc, 62);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. Relationship Ref: ${rel.relationshipAnalysisId}`);
        doc.fontSize(8.5).font('Helvetica').fillColor('#334155');
        if (!rel.referenceAvailable) {
          doc.fillColor('#B45309').text(`   ${rel.unavailableReason}`);
        } else {
          const m = rel.overviewMetrics || {};
          doc.text(
            `   Root Wallet: ${rel.rootWalletAddress} (${rel.blockchain.toUpperCase()})  |  Depth: ${rel.analysisDepth}  |  Date: ${formatDateIso(rel.analysisDate)}`
          );
          doc.text(
            `   Connected Wallets: ${m.connectedWallets ?? 'Unavailable'}  |  Shared Counterparties: ${m.sharedCounterparties ?? 'Unavailable'}  |  Repeated Relationships: ${m.repeatedRelationships ?? 'Unavailable'}  |  Detected Patterns: ${m.detectedRelationshipPatterns ?? 'Unavailable'}`
          );
        }
        doc.moveDown(0.25);
      });
    }

    // 11. Smart Contract Findings [Automated System Findings]
    renderSectionHeader(doc, '11. Smart Contract Findings [Automated System Findings]');
    if (enriched.contractAnalysisReferences.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No smart contract analyses linked to this case.');
    } else {
      enriched.contractAnalysisReferences.forEach((ca, idx) => {
        ensureSpace(doc, 58);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${idx + 1}. Contract Ref: ${ca.contractAnalysisId}`);
        doc.fontSize(8.5).font('Helvetica').fillColor('#334155');
        if (!ca.referenceAvailable) {
          doc.fillColor('#B45309').text(`   ${ca.unavailableReason}`);
        } else {
          doc.text(
            `   Address: ${ca.contractAddress} (${ca.blockchain.toUpperCase()})  |  Verification: ${ca.verificationStatus}`
          );
          doc.text(
            `   Risk Score: ${ca.riskScore} / 100 (${ca.riskCategory})  |  Findings: ${ca.detectedFindingsCount}  |  Date: ${formatDateIso(ca.analysisDate)}`
          );
        }
        doc.moveDown(0.25);
      });
    }

    // 12. Investigation Notes [Investigator Notes vs Unverified Observations]
    renderSectionHeader(doc, '12. Investigation Notes [Investigator Observations]');
    if (enriched.notes.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No active investigation notes recorded.');
    } else {
      enriched.notes.forEach((n) => {
        ensureSpace(doc, 60);
        const tag = n.authorType === 'system' ? 'Automated System Finding' : 'Investigator Note';
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${n.noteId} [${n.category}] — ${tag}`);
        doc
          .fontSize(8)
          .font('Helvetica')
          .fillColor('#475569')
          .text(
            `Author: ${n.createdByName}  |  Created: ${formatDateIso(n.createdAt)}  |  Updated: ${formatDateIso(n.updatedAt)}  |  Revisions: ${n.history.length}`
          );
        doc.fontSize(9).fillColor('#1E293B').text(n.content);
        doc.moveDown(0.3);
      });
    }

    // 13. Activity Timeline
    renderSectionHeader(doc, '13. Investigation Activity Timeline');
    if (activity.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No activity events recorded.');
    } else {
      activity.slice(-40).forEach((ev) => {
        ensureSpace(doc, 30);
        doc
          .fontSize(8.5)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${formatDateIso(ev.timestamp)}  |  ${ev.eventType} (${ev.user})`);
        doc.font('Helvetica').fillColor('#334155').text(`   ${ev.description}`);
      });
    }

    // 14. Data Coverage and Limitations
    renderSectionHeader(doc, '14. Data Coverage and Limitations');
    const limitations = [
      'Automated System Findings: Risk scores, XAI attributions, fund-flow paths, relationship graphs, and smart contract checks are automated screening outputs based on retrieved on-chain data and configured models.',
      'Investigator Notes & Unverified Observations: Notes authored by investigators represent qualitative observations or hypotheses recorded during review and are distinct from automated detections.',
      'No Legal Proof or Attribution: Nothing in this report establishes legal proof, confirmed illicit activity, criminal liability, or real-world entity ownership without independently verified supporting evidence.',
      'Missing Data Policy: Unavailable on-chain transaction details, unanalyzed wallets, or deleted external analyses are explicitly marked as Unavailable or Not Analyzed and are never represented as zero.',
    ];
    limitations.forEach((item) => {
      ensureSpace(doc, 34);
      doc.fontSize(8.5).fillColor('#334155').text(`• ${item}`);
      doc.moveDown(0.2);
    });

    // 15. Final Investigator Observations
    renderSectionHeader(doc, '15. Final Investigator Observations');
    if (investigatorConclusions.length === 0) {
      doc
        .fontSize(9)
        .fillColor('#64748B')
        .text(
          'No formal "Investigation Conclusion" note has been recorded yet. Add a note categorized as "Investigation Conclusion" to populate final investigator remarks.'
        );
    } else {
      investigatorConclusions.forEach((c) => {
        ensureSpace(doc, 48);
        doc
          .fontSize(9)
          .fillColor('#0F172A')
          .font('Helvetica-Bold')
          .text(`${c.noteId} — ${c.createdByName} (${formatDateIso(c.updatedAt || c.createdAt)})`);
        doc.fontSize(9).font('Helvetica').fillColor('#1E293B').text(c.content);
        doc.moveDown(0.25);
      });
    }

    // Add consistent page numbers across all pages
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 34;
      doc
        .fontSize(8)
        .fillColor('#64748B')
        .text(
          `Wallet Risk Analyzer  |  Case ${enriched.caseId}  |  ${reportId}  |  Page ${i + 1} of ${range.count}`,
          48,
          footerY,
          { align: 'center', width: doc.page.width - 96 }
        );
    }

    doc.end();
  });

  const fileStats = fs.statSync(filePath);
  const sha256Hash = await computeFileSha256(filePath);

  const reportDoc = await InvestigationReport.create({
    caseObjectId: caseDoc._id,
    caseId: enriched.caseId,
    userId: user._id,
    reportId,
    fileName,
    filePath,
    fileSizeBytes: fileStats.size,
    sha256Hash,
    hashAlgorithm: 'SHA-256',
    reportVersion,
    generatedAt,
    generatedBy: user._id,
    generatedByName: user.fullName || user.email || 'Investigator',
    reportStatus: 'generated',
    summarySnapshot: enriched.counts,
  });

  try {
    const evRecord = await registerFromExistingFile({
      user,
      filePath,
      fileName,
      title: `Investigation Report ${enriched.caseId} (v${reportVersion})`,
      description: `Auto-registered investigation case report for ${enriched.caseId}: ${enriched.title}`,
      category: 'Investigation Report',
      caseId: enriched.caseId,
      investigationCaseId: caseDoc._id,
      reportId,
      reportVersion,
      previousEvidenceId: latestReport?.evidenceId || null,
      source: 'investigation_report',
    });
    reportDoc.evidenceId = evRecord.evidenceId;
    await reportDoc.save();
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Evidence Integrity] Failed to auto-register investigation report:', err.message);
    }
  }

  await recordActivity({
    caseDoc,
    user,
    eventType: 'Report Generated',
    description: `Generated PDF investigation report ${reportId} (v${reportVersion}).`,
    relatedEntityType: 'InvestigationReport',
    relatedEntityId: reportId,
    metadata: { reportId, reportVersion },
  });

  try {
    const { notifyCenterReportGenerated } = require('./notificationService');
    await notifyCenterReportGenerated({
      userId: user._id,
      reportDoc,
      reportTitle: `Investigation Report ${enriched.caseId} (v${reportVersion})`,
      reportType: 'complete_investigation',
      caseId: enriched.caseId,
    });
  } catch (notifErr) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('[Notification Error] Case report notification failed:', notifErr.message);
    }
  }

  return formatReportRecord(reportDoc);
}

function formatReportRecord(doc) {
  return {
    id: doc._id.toString(),
    reportId: doc.reportId,
    caseId: doc.caseId,
    fileName: doc.fileName,
    reportVersion: doc.reportVersion,
    fileSizeBytes: doc.fileSizeBytes ?? null,
    sha256Hash: doc.sha256Hash || null,
    hashAlgorithm: doc.hashAlgorithm || 'SHA-256',
    evidenceId: doc.evidenceId || null,
    generatedAt: new Date(doc.generatedAt).toISOString(),
    generatedBy: doc.generatedBy.toString(),
    generatedByName: doc.generatedByName || 'Investigator',
    reportStatus: doc.reportStatus,
    summarySnapshot: doc.summarySnapshot || {},
  };
}

async function listCaseReports(caseIdParam, userId) {
  const caseDoc = await findOwnedCase(caseIdParam, userId);
  const docs = await InvestigationReport.find({
    caseObjectId: caseDoc._id,
    userId,
  })
    .sort({ reportVersion: -1 })
    .lean();

  return docs.map(formatReportRecord);
}

async function getCaseReport(caseIdParam, reportIdParam, userId) {
  const caseDoc = await findOwnedCase(caseIdParam, userId);
  const query = {
    caseObjectId: caseDoc._id,
    ...(require('../utils/investigationValidation').isValidObjectId(reportIdParam)
      ? { _id: reportIdParam }
      : { reportId: reportIdParam }),
  };

  const report = await InvestigationReport.findOne(query).lean();
  if (!report) {
    throw new AppError('Investigation report not found.', 404);
  }
  if (report.userId.toString() !== userId.toString()) {
    throw new AppError('You do not have permission to access this investigation report.', 403);
  }
  return report;
}

module.exports = {
  generateInvestigationPdfReport,
  listCaseReports,
  getCaseReport,
  formatReportRecord,
};
