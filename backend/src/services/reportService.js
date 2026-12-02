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

module.exports = {
  generateWalletPdfReport,
  ensureReportsDir,
};
