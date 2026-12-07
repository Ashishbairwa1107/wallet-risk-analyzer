import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WalletAnalysisResult, WalletIntelligenceProfileResult } from '@/types/wallet';
import { formatDateTime, formatEth, shortenAddress } from './formatters';
import { getNetworkMeta } from './validators';

/**
 * Generates a real, multi-section academic PDF report for a WalletAnalysisResult.
 */
export function generateWalletAnalysisPdf(result: WalletAnalysisResult): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const network = getNetworkMeta(result.chain);
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 16;

  // Header Banner
  doc.setFillColor(11, 17, 32);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(56, 189, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('WALLET RISK ANALYZER', 14, 14);

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Blockchain-Based Suspicious Wallet Detection Using Machine Learning', 14, 21);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(
    `Report ID: ${result.analysisId}  |  Generated: ${formatDateTime(new Date().toISOString())}`,
    14,
    28
  );

  y = 42;

  // Demo or Live Banner
  if (result.dataSource === 'demo') {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(14, y, pageWidth - 28, 11, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      'DEMO DATA — This report contains illustrative sample data and is not a live blockchain analysis.',
      18,
      y + 7
    );
    y += 17;
  }

  // Section 1: Wallet Overview
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Wallet Overview', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 48 } },
    body: [
      ['Wallet Address', result.walletAddress],
      ['Blockchain Network', `${network.name} (${network.symbol})`],
      ['Analysis Timestamp', formatDateTime(result.analyzedAt)],
      ['First Observed Tx', formatDateTime(result.firstTransactionDate)],
      ['Last Observed Tx', formatDateTime(result.lastTransactionDate)],
      ['Total Transactions', String(result.totalTransactions)],
      ['Unique Counterparties', String(result.uniqueCounterparties)],
      ['Model Version', result.modelVersion || 'Not specified'],
      ['Data Source', result.dataSource === 'demo' ? 'Illustrative Demo Dataset' : 'Backend ML API'],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  // Section 2: Risk Assessment
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Risk Assessment Summary', 14, y);
  y += 5;

  // Risk Score Box & Visual Bar
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, pageWidth - 28, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const scoreColor: [number, number, number] =
    result.riskCategory === 'Critical'
      ? [239, 68, 68]
      : result.riskCategory === 'High'
        ? [249, 115, 22]
        : result.riskCategory === 'Medium'
          ? [245, 158, 11]
          : [34, 197, 94];
  doc.setTextColor(...scoreColor);
  doc.text(`${result.riskScore} / 100`, 19, y + 11);

  doc.setFontSize(10.5);
  doc.text(`Risk Category: ${result.riskCategory} Potential Risk`, 62, y + 10);

  // Horizontal risk progress bar
  doc.setFillColor(226, 232, 240);
  doc.roundedRect(62, y + 14, 110, 4, 1, 1, 'F');
  doc.setFillColor(...scoreColor);
  doc.roundedRect(62, y + 14, Math.max(4, (result.riskScore / 100) * 110), 4, 1, 1, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const confidenceText =
    typeof result.modelConfidence === 'number'
      ? `Calibrated Model Confidence: ${(result.modelConfidence * 100).toFixed(1)}%`
      : 'Model Confidence: Not reported (only displayed when calibrated by backend)';
  doc.text(confidenceText, 19, y + 23);

  y += 35;

  // Section 3: Transaction Statistics
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Transaction Statistics', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      [
        'Incoming Transactions',
        String(result.statistics.totalIncomingTx),
        'Outgoing Transactions',
        String(result.statistics.totalOutgoingTx),
      ],
      [
        'Incoming Volume',
        `${formatEth(result.statistics.totalIncomingValueEth)} ${network.symbol}`,
        'Outgoing Volume',
        `${formatEth(result.statistics.totalOutgoingValueEth)} ${network.symbol}`,
      ],
      [
        'Average Tx Value',
        `${formatEth(result.statistics.averageTxValueEth)} ${network.symbol}`,
        'Unique Interactions',
        String(result.statistics.uniqueCounterparties),
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  // Section 4: Key Risk Insights
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Key Risk Indicators & Insights', 14, y);
  y += 4;

  if (result.insights.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Indicator', 'Severity', 'Observed Period', 'Supporting Evidence']],
      body: result.insights.map((ins) => [
        ins.title,
        ins.severity.toUpperCase(),
        ins.observedPeriod,
        `${ins.description} Evidence: ${ins.evidence}`,
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('No elevated suspicious activity indicators were flagged for this sample.', 14, y + 4);
    y += 12;
  }

  // Section 5: Timeline Activity Summary (Chart Data Table)
  if (y > 220) {
    doc.addPage();
    y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('5. Activity Timeline & Recent Transactions', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Tx Hash', 'Timestamp', 'Direction', 'Value', 'Counterparty', 'Status']],
    body: result.transactions.slice(0, 12).map((tx) => [
      shortenAddress(tx.hash, 8, 6),
      formatDateTime(tx.timestamp),
      tx.direction.toUpperCase(),
      `${formatEth(tx.valueEth)} ${network.symbol}`,
      shortenAddress(tx.direction === 'incoming' ? tx.from : tx.to, 6, 4),
      tx.status.toUpperCase(),
    ]),
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;

  // Section 6: Limitations and Responsible Use Disclaimer
  if (y > 245) {
    doc.addPage();
    y = 18;
  }

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(14, y, pageWidth - 28, 30, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Academic Research Limitations & Responsible Use Disclaimer', 18, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  const disclaimer =
    'This report is generated by Wallet Risk Analyzer, an academic machine learning project. ' +
    'An automated risk score or suspicious activity indicator reflects statistical and behavioral patterns ' +
    'in public transaction metadata and does NOT constitute proof of wrongdoing, illegal conduct, or criminal intent. ' +
    'Do not use this output for enforcement, attribution, or defamatory claims without independent verification.';
  doc.text(doc.splitTextToSize(disclaimer, pageWidth - 36), 18, y + 13);

  doc.save(`wallet-risk-report-${shortenAddress(result.walletAddress, 6, 4)}.pdf`);
}

/**
 * Generates a structured multi-section PDF report for a WalletIntelligenceProfileResult.
 */
export function generateWalletIntelligenceProfilePdf(
  profile: WalletIntelligenceProfileResult
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const network = getNetworkMeta(profile.blockchain);
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 16;

  // Header Banner
  doc.setFillColor(11, 17, 32);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(56, 189, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('WALLET INTELLIGENCE PROFILE', 14, 14);

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Behavioral Transaction Profile & Activity Classification Report', 14, 21);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(
    `Profile ID: ${profile.profileId}  |  Generated: ${formatDateTime(profile.generatedAt)}`,
    14,
    28
  );

  y = 42;

  if (profile.dataSource === 'demo') {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(14, y, pageWidth - 28, 11, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      'DEMO DATA — This intelligence profile uses illustrative sample data and is not live blockchain data.',
      18,
      y + 7
    );
    y += 17;
  }

  // 1. Wallet Overview
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Wallet Overview & Coverage', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.3, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 } },
    body: [
      ['Wallet Address', profile.walletAddress],
      ['Blockchain Network', `${network.name} (${profile.unit})`],
      ['First Observed Tx', profile.firstTransactionDate ? formatDateTime(profile.firstTransactionDate) : 'Unavailable'],
      ['Last Observed Tx', profile.lastTransactionDate ? formatDateTime(profile.lastTransactionDate) : 'Unavailable'],
      ['Activity Duration', profile.activityDuration.label],
      ['Confirmed Native Txs', `${profile.totalTransactions} (${profile.failedTransactions} failed excluded)`],
      ['Unique Counterparties', String(profile.totalCounterparties)],
      ['Total Volume / Net Flow', `${formatEth(profile.totalTransactionVolume, 4)} ${profile.unit} / ${profile.netFlow >= 0 ? '+' : ''}${formatEth(profile.netFlow, 4)} ${profile.unit}`],
      ['Data Coverage', profile.dataCoverage.partialHistory ? `Partial History (${profile.dataCoverage.provider})` : `Complete retrieved window (${profile.dataCoverage.provider})`],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 2. Flow & Value Statistics
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('2. Flow & Transaction Value Statistics', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.3 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Incoming Txs', String(profile.incomingTransactions), 'Outgoing Txs', String(profile.outgoingTransactions)],
      ['Incoming Volume', `${formatEth(profile.incomingVolume, 4)} ${profile.unit}`, 'Outgoing Volume', `${formatEth(profile.outgoingVolume, 4)} ${profile.unit}`],
      ['Avg Incoming Value', profile.valueStatistics.averageIncomingValue !== null ? `${formatEth(profile.valueStatistics.averageIncomingValue, 4)} ${profile.unit}` : 'N/A', 'Avg Outgoing Value', profile.valueStatistics.averageOutgoingValue !== null ? `${formatEth(profile.valueStatistics.averageOutgoingValue, 4)} ${profile.unit}` : 'N/A'],
      ['Overall Avg Value', profile.averageTransactionValue !== null ? `${formatEth(profile.averageTransactionValue, 4)} ${profile.unit}` : 'N/A', 'Median Tx Value', profile.medianTransactionValue !== null ? `${formatEth(profile.medianTransactionValue, 4)} ${profile.unit}` : 'N/A'],
      ['Min Tx Value', profile.valueStatistics.minTransactionValue !== null ? `${formatEth(profile.valueStatistics.minTransactionValue, 4)} ${profile.unit}` : 'N/A', 'Max Tx Value', profile.valueStatistics.maxTransactionValue !== null ? `${formatEth(profile.valueStatistics.maxTransactionValue, 4)} ${profile.unit}` : 'N/A'],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 3. Activity Classification
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('3. Wallet Behavior Classification', 14, y);
  y += 4;

  if (profile.activityClassification.classifications.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      styles: { fontSize: 8, cellPadding: 2.3 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Classification', 'Category', 'Rule Basis']],
      body: profile.activityClassification.classifications.map((c) => [
        c.label,
        c.category,
        c.reason,
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(profile.activityClassification.reason || 'Insufficient Data for Classification.', 14, y + 4);
    y += 12;
  }

  // 4. Key Behavioral Insights
  if (y > 225) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('4. Key Behavioral Insights', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2.3 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Insight', 'Metric', 'Statement & Basis']],
    body: profile.behavioralInsights.map((ins) => [
      ins.title,
      ins.metricValue || '—',
      `${ins.statement} (${ins.explanation})`,
    ]),
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 5. Top Interacted Wallets
  if (profile.topCounterparties.length > 0) {
    if (y > 220) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('5. Top Interacted Wallets', 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Counterparty Address', 'Tx Count', 'In', 'Out', `Volume (${profile.unit})`, 'Last Interaction']],
      body: profile.topCounterparties.slice(0, 12).map((cp) => [
        cp.shortAddress,
        String(cp.transactionCount),
        String(cp.incomingCount),
        String(cp.outgoingCount),
        formatEth(cp.totalInteractionVolume, 4),
        cp.lastInteractionDate ? formatDateTime(cp.lastInteractionDate) : 'Unavailable',
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // Disclaimer
  if (y > 248) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(14, y, pageWidth - 28, 26, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Behavioral Profile Interpretation Notice', 18, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    doc.splitTextToSize(
      'This profile summarizes historical on-chain transaction behavior and rule-based activity classifications. Blockchain addresses are pseudonymous; behavioral classifications and large transfer alerts are descriptive indicators, not ownership attribution or proof of fraud.',
      pageWidth - 36
    ),
    18,
    y + 13
  );

  doc.save(`wallet-intelligence-profile-${shortenAddress(profile.walletAddress, 6, 4)}.pdf`);
}
