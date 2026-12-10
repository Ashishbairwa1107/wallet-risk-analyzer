import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ContractAnalysisResult,
  FundFlowTraceResult,
  WalletAnalysisResult,
  WalletIntelligenceProfileResult,
} from '@/types/wallet';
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

/**
 * Generates a formatted PDF Investigation Report for a FundFlowTraceResult.
 */
export function generateFundFlowPdfReport(trace: FundFlowTraceResult): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const network = getNetworkMeta(trace.blockchain);
  const pageWidth = doc.internal.pageSize.getWidth();
  const reportGeneratedIso = new Date().toISOString();
  let y = 16;

  // Header Banner
  doc.setFillColor(11, 17, 32);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(56, 189, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('FUND FLOW INVESTIGATION REPORT', 14, 14);

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Wallet Risk Analyzer — Multi-Hop On-Chain Fund Flow Trace', 14, 21);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8.5);
  doc.text(
    `Trace ID: ${trace.traceId}  |  Trace Run: ${formatDateTime(trace.generatedAt)}  |  PDF Exported: ${formatDateTime(reportGeneratedIso)}`,
    14,
    28
  );

  y = 42;

  // 1. Investigation Scope & Filters
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('1. Investigation Parameters & Scope', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.3, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 } },
    body: [
      ['Source Wallet', trace.sourceWallet],
      ['Destination Wallet', trace.destinationWallet || 'All connected counterparties (not restricted)'],
      ['Blockchain Network', `${network.name} (${network.symbol})`],
      ['Max Hop Depth', String(trace.filters.maxHops)],
      ['Trace Direction', trace.filters.traceDirection.toUpperCase()],
      [
        'Date Filter',
        trace.filters.startDate || trace.filters.endDate
          ? `${trace.filters.startDate ? formatDateTime(trace.filters.startDate) : 'Earliest'} to ${trace.filters.endDate ? formatDateTime(trace.filters.endDate) : 'Latest'}`
          : 'All retrieved history',
      ],
      ['Minimum Value Filter', trace.filters.minimumValue > 0 ? String(trace.filters.minimumValue) : 'None (0)'],
      ['Graph Summary', `${trace.nodes.length} wallet node(s), ${trace.edges.length} directed transfer edge(s), ${trace.paths.length} traced path(s)`],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 2. Incoming & Outgoing Statistics (Per Asset)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Incoming vs. Outgoing Flow Summary (Separated by Asset)', 14, y);
  y += 4;

  const assetRows = (trace.incomingSummary.assetComparison || []).map((row) => [
    row.symbol,
    row.assetType.toUpperCase(),
    String(row.incomingCount),
    `${formatEth(row.incomingVolume, 4)} ${row.symbol}`,
    String(row.outgoingCount),
    `${formatEth(row.outgoingVolume, 4)} ${row.symbol}`,
    `${row.netFlow >= 0 ? '+' : ''}${formatEth(row.netFlow, 4)} ${row.symbol}`,
  ]);

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Asset', 'Type', 'In Txs', 'Incoming Volume', 'Out Txs', 'Outgoing Volume', 'Net Flow']],
    body:
      assetRows.length > 0
        ? assetRows
        : [['—', '—', String(trace.incomingSummary.totalTransactions || 0), '0', String(trace.outgoingSummary.totalTransactions || 0), '0', '0']],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 3. Multi-Hop Connected Paths
  if (y > 215) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Multi-Hop Connected Transaction Paths', 14, y);
  y += 4;

  if (trace.paths.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('No multi-hop paths matched the selected source, destination, and filter criteria.', 14, y + 4);
    y += 12;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Path', 'Hops', 'Wallets Sequence', 'Bounded Observed Value', 'Window']],
      body: trace.paths.slice(0, 15).map((p) => [
        p.pathId,
        String(p.totalHops),
        p.wallets.map((w) => shortenAddress(w, 5, 4)).join(' -> '),
        p.observedValueSummary
          .map((v) => `${formatEth(v.boundedObservedValue, 4)} ${v.assetSymbol} (init ${formatEth(v.initialHopAmount, 4)})`)
          .join('; '),
        `${p.firstTransactionTimestamp ? formatDateTime(p.firstTransactionTimestamp) : 'N/A'} - ${p.lastTransactionTimestamp ? formatDateTime(p.lastTransactionTimestamp) : 'N/A'}`,
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // 4. Unusual Fund Movement Findings
  if (y > 215) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Unusual Fund Movement Detection', 14, y);
  y += 4;

  const findings = trace.unusualMovements?.findings || [];
  if (findings.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('No unusual movement patterns flagged under the active rule set.', 14, y + 4);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 2.2 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Pattern', 'Severity', 'Wallets', 'Explanation']],
      body: findings.map((f) => [
        f.patternName,
        f.severity.toUpperCase(),
        f.relevantWallets.map((w) => shortenAddress(w, 5, 4)).join(', '),
        f.explanation,
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // 5. Transaction Timeline (Sample up to 25)
  if (y > 210) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('5. Chronological Transaction Timeline', 14, y);
  y += 4;

  if (trace.timeline.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('No transactions recorded in the timeline for the active filters.', 14, y + 4);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      styles: { fontSize: 7, cellPadding: 1.8 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Timestamp', 'Hop', 'From', 'To', 'Amount', 'Status', 'Tx Hash']],
      body: trace.timeline.slice(0, 25).map((item) => [
        item.timestamp ? formatDateTime(item.timestamp) : 'Missing',
        item.hopNumber !== null ? `Hop ${item.hopNumber}` : '—',
        shortenAddress(item.from, 5, 4),
        shortenAddress(item.to, 5, 4),
        `${formatEth(item.amount, 4)} ${item.assetSymbol}`,
        item.status.toUpperCase(),
        shortenAddress(item.txHash, 7, 5),
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // 6. Data Coverage, Limitations & Attribution Notice
  if (y > 225) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('6. Data Coverage & Attribution Limitations', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 50 } },
    body: [
      ['Data Provider', trace.dataCoverage.provider],
      ['Coverage Status', trace.dataCoverage.partialHistory ? 'Partial History / Bounded Expansion' : 'Complete Retrieved Window'],
      ['Wallets Queried', String(trace.dataCoverage.walletsQueriedCount)],
      ['Confirmed / Failed Txs', `${trace.dataCoverage.confirmedTransactionsCount} confirmed / ${trace.dataCoverage.failedTransactionsCount} failed`],
      ['Duplicates Skipped', String(trace.dataCoverage.duplicatesSkipped)],
      [
        'Limitations',
        trace.dataCoverage.reasons.length > 0
          ? trace.dataCoverage.reasons.join(' ')
          : 'No truncation or provider errors reported for the retrieved window.',
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (y > 250) {
    doc.addPage();
    y = 18;
  }

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(14, y, pageWidth - 28, 26, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Fund Attribution & Analytical Disclaimer', 18, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    doc.splitTextToSize(
      'Connected multi-hop paths show observed sequential transfers on public ledgers. Without internal transaction-level attribution, incoming and outgoing transfers at an intermediate wallet do not prove the exact same funds were forwarded, nor do unusual movement alerts establish fraud.',
      pageWidth - 36
    ),
    18,
    y + 13
  );

  doc.save(`fund-flow-report-${shortenAddress(trace.sourceWallet, 6, 4)}.pdf`);
}

/**
 * Generates a formatted Smart Contract Security Analysis PDF Report (client-side jsPDF)
 * for Demo Mode or immediate client export.
 */
export function generateSmartContractPdf(result: ContractAnalysisResult): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const network = getNetworkMeta(result.blockchain);
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 16;

  // Header Banner
  doc.setFillColor(11, 17, 32);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setTextColor(56, 189, 248);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('WALLET RISK ANALYZER', 14, 13);
  doc.setTextColor(248, 250, 252);
  doc.setFontSize(11);
  doc.text('Smart Contract Security Analysis Report', 14, 21);
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Analysis ID: ${result.analysisId}  |  Generated: ${formatDateTime(result.generatedAt)}`,
    14,
    28
  );

  y = 42;
  if (result.dataSource === 'demo') {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(14, y, pageWidth - 28, 11, 1.5, 1.5, 'FD');
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(
      'DEMO DATA — Illustrative sample smart contract report. Not live blockchain output.',
      18,
      y + 7
    );
    y += 16;
  }

  // 1. Contract Metadata
  const meta = result.contractMetadata;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('1. Contract Metadata & Verification Status', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 48 } },
    body: [
      ['Contract Address', result.normalizedAddress],
      ['Contract Name', meta.contractName || 'Unavailable'],
      ['Blockchain Network', `${network.name} (${network.symbol})`],
      ['Contract Type', result.contractType || 'Unknown'],
      ['Verification Status', result.verificationStatus],
      ['Compiler Version', result.compilerVersion || 'Unavailable'],
      ['ABI Available', meta.abiAvailable ? `Yes (${meta.abiFunctionCount} functions)` : 'No'],
      ['Contract Creator', meta.contractCreator || 'Unavailable'],
      ['Deployment Tx', meta.deploymentTxHash || 'Unavailable'],
      ['Deployment Block', meta.deploymentBlock !== null ? String(meta.deploymentBlock) : 'Unavailable'],
      [
        'Contract Balance',
        meta.contractBalanceEth !== null ? `${meta.contractBalanceEth} ${network.symbol}` : 'Unavailable',
      ],
      ['Proxy Status', meta.isProxy ? `${meta.proxyType || 'Proxy'} -> ${meta.implementationAddress || 'Unknown'}` : 'Not Detected'],
    ],
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 2. Overall Risk Assessment
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Overall Risk Assessment', 14, y);
  y += 5;

  const scoreColor: [number, number, number] =
    result.riskScore >= 80
      ? [220, 38, 38]
      : result.riskScore >= 60
        ? [234, 88, 12]
        : result.riskScore >= 40
          ? [217, 119, 6]
          : [2, 132, 199];

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, pageWidth - 28, 24, 2, 2, 'FD');
  doc.setTextColor(...scoreColor);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(`${result.riskScore} / 100`, 19, y + 10);
  doc.setFontSize(10);
  doc.text(`${result.riskCategory}  |  Coverage: ${result.analysisCoverage?.coveragePercentage ?? 0}%`, 60, y + 9);
  doc.setFillColor(226, 232, 240);
  doc.roundedRect(60, y + 13, 118, 3.5, 1, 1, 'F');
  doc.setFillColor(...scoreColor);
  doc.roundedRect(60, y + 13, Math.max(4, (result.riskScore / 100) * 118), 3.5, 1, 1, 'F');
  y += 30;

  // 3. Risk Breakdown Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Category Risk Breakdown', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Category', 'Findings', 'Risk Contribution']],
    body: (result.riskBreakdown || []).map((b) => [
      b.category,
      String(b.findings),
      `${b.riskContribution} pts`,
    ]),
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 4. Vulnerability Findings
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`4. Vulnerability Findings (${result.vulnerabilityFindings.length})`, 14, y);
  y += 4;

  if (result.vulnerabilityFindings.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text('No vulnerability findings flagged.', 14, y + 3);
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
      head: [['Severity', 'Finding', 'Function', 'Mitigation']],
      body: result.vulnerabilityFindings.slice(0, 25).map((f) => [
        f.severity,
        `${f.vulnerabilityName}\n(${f.category})`,
        f.affectedFunction,
        f.recommendedMitigation,
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // 5. Permissions & Ownership
  if (y > 240) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('5. Contract Permissions & Ownership', 14, y);
  y += 4;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [23, 32, 51], textColor: [248, 250, 252] },
    head: [['Function', 'Access Modifier / Role', 'Holder', 'Severity']],
    body:
      result.permissionDetails.length > 0
        ? result.permissionDetails.slice(0, 20).map((p) => [
            p.functionName,
            p.accessModifierOrRole,
            p.permissionHolder,
            p.severity,
          ])
        : [['None identified', '—', '—', 'Informational']],
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;

  // 6. Analyzer Version & Audit Disclaimer
  if (y > 245) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(14, y, pageWidth - 28, 28, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Engine: ${result.analysisEngine} (${result.analyzerVersion}) | ML: ${result.modelVersion}`,
    18,
    y + 7
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    doc.splitTextToSize(
      'Disclaimer: Automated smart contract security screening is for defensive triage only and does NOT replace a professional manual security audit.',
      pageWidth - 36
    ),
    18,
    y + 13
  );

  doc.save(`contract-security-report-${shortenAddress(result.normalizedAddress, 6, 4)}.pdf`);
}
