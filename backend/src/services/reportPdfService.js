const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const env = require('../config/environment');
const { formatReadableDate } = require('./reportDataService');

// Design Palette (matching Wallet Risk Analyzer Report Center yellow/amber accent theme)
const COLORS = {
  brandYellow: '#FFC400',
  brandAmber: '#FFBF00',
  brandAmberDark: '#B45309',
  brandYellowSoft: '#FFFBEB',
  brandYellowBorder: '#FCD34D',
  ink: '#0F172A',
  body: '#334155',
  muted: '#64748B',
  surface: '#F8FAFC',
  border: '#CBD5E1',
  borderLight: '#E2E8F0',
  white: '#FFFFFF',
  blue: '#2563EB',
  cyan: '#0891B2',
  green: '#16A34A',
  orange: '#EA580C',
  red: '#DC2626',
  purple: '#7C3AED',
};

const PAGE_MARGIN = 44;
const CONTENT_WIDTH = 595.28 - PAGE_MARGIN * 2; // A4 width = 595.28pt
const FOOTER_SAFE_Y = 782; // A4 height = 841.89pt

function ensureReportCenterDir() {
  const dir = path.resolve(env.REPORTS_STORAGE_DIR, 'center');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function assertPathInsideStorage(targetPath) {
  const base = path.resolve(env.REPORTS_STORAGE_DIR);
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    throw new Error('Unsafe report storage path detected.');
  }
  return resolved;
}

function sanitizePdfText(value, fallback = 'Unavailable') {
  if (value === null || value === undefined || value === '') return fallback;
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u024F\u2010-\u2027\u2030-\u205E\u2190-\u2193]/g, ' ');
}

function shortAddr(addr, start = 6, end = 4) {
  if (!addr) return 'Unavailable';
  const s = String(addr);
  if (s.length <= start + end + 3) return s;
  return `${s.slice(0, start)}...${s.slice(-end)}`;
}

function getRiskColor(categoryOrScore) {
  if (typeof categoryOrScore === 'number') {
    if (categoryOrScore >= 80) return COLORS.red;
    if (categoryOrScore >= 60) return COLORS.orange;
    if (categoryOrScore >= 30) return COLORS.brandAmberDark;
    return COLORS.green;
  }
  const c = String(categoryOrScore || '').toLowerCase();
  if (c === 'critical') return COLORS.red;
  if (c === 'high') return COLORS.orange;
  if (c === 'medium') return COLORS.brandAmberDark;
  if (c === 'low') return COLORS.green;
  return COLORS.muted;
}

function getSeverityColor(sev) {
  const s = String(sev || '').toLowerCase();
  if (s === 'critical') return COLORS.red;
  if (s === 'high') return COLORS.orange;
  if (s === 'medium') return COLORS.brandAmberDark;
  return COLORS.blue;
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function ensureSpace(doc, needed = 72) {
  if (doc.y + needed > FOOTER_SAFE_Y) {
    doc.addPage();
    return true;
  }
  return false;
}

function drawSectionHeading(doc, numberLabel, title, tocEntries) {
  if (doc.y > FOOTER_SAFE_Y - 95) {
    doc.addPage();
  }
  const range = doc.bufferedPageRange();
  const currentPageNum = range.count;
  tocEntries.push({ label: `${numberLabel} ${title}`, page: currentPageNum });

  doc.moveDown(0.5);
  const startY = doc.y;
  doc.rect(PAGE_MARGIN, startY + 2, 4, 15).fillColor(COLORS.brandYellow).fill();
  doc
    .font('Helvetica-Bold')
    .fontSize(12.5)
    .fillColor(COLORS.ink)
    .text(`${numberLabel}  ${sanitizePdfText(title)}`, PAGE_MARGIN + 11, startY + 1, {
      width: CONTENT_WIDTH - 11,
    });
  const lineY = Math.max(doc.y + 4, startY + 21);
  doc
    .moveTo(PAGE_MARGIN, lineY)
    .lineTo(PAGE_MARGIN + CONTENT_WIDTH, lineY)
    .strokeColor(COLORS.border)
    .lineWidth(0.75)
    .stroke();
  doc.y = lineY + 10;
  doc.font('Helvetica');
}

function drawKeyValueGrid(doc, pairs, cols = 2) {
  const colWidth = CONTENT_WIDTH / cols;
  const rowGap = 6;
  for (let i = 0; i < pairs.length; i += cols) {
    ensureSpace(doc, 38);
    const topY = doc.y;
    let maxRowBottom = topY;
    for (let c = 0; c < cols; c += 1) {
      const pair = pairs[i + c];
      if (!pair) continue;
      const x = PAGE_MARGIN + c * colWidth;
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(sanitizePdfText(pair.label).toUpperCase(), x, topY, {
          width: colWidth - 12,
        });
      const valY = doc.y + 1;
      doc
        .font('Helvetica')
        .fontSize(8.8)
        .fillColor(pair.link ? COLORS.blue : COLORS.ink)
        .text(sanitizePdfText(pair.value), x, valY, {
          width: colWidth - 12,
          link: pair.link || undefined,
          underline: Boolean(pair.link),
        });
      if (doc.y > maxRowBottom) maxRowBottom = doc.y;
    }
    doc.y = maxRowBottom + rowGap;
  }
}

function drawCalloutBox(doc, title, text, { bg = COLORS.brandYellowSoft, border = COLORS.brandYellowBorder, titleColor = COLORS.brandAmberDark } = {}) {
  const safeBody = sanitizePdfText(text, '');
  doc.font('Helvetica').fontSize(8.5);
  const textHeight = doc.heightOfString(safeBody, { width: CONTENT_WIDTH - 24 });
  const boxHeight = textHeight + 30;
  ensureSpace(doc, boxHeight + 10);
  const topY = doc.y;
  doc.roundedRect(PAGE_MARGIN, topY, CONTENT_WIDTH, boxHeight, 5).fillColor(bg).fill();
  doc.roundedRect(PAGE_MARGIN, topY, CONTENT_WIDTH, boxHeight, 5).strokeColor(border).lineWidth(0.75).stroke();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(titleColor).text(sanitizePdfText(title), PAGE_MARGIN + 12, topY + 8, { width: CONTENT_WIDTH - 24 });
  doc.font('Helvetica').fontSize(8.3).fillColor(COLORS.body).text(safeBody, PAGE_MARGIN + 12, topY + 21, { width: CONTENT_WIDTH - 24 });
  doc.y = topY + boxHeight + 10;
}

/**
 * Draw a table with repeating headers across automatic page breaks.
 */
function drawTable(doc, columns, rows, { emptyText = 'No records available.' } = {}) {
  if (!rows || rows.length === 0) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLORS.muted).text(emptyText, PAGE_MARGIN, doc.y);
    doc.moveDown(0.5);
    return;
  }

  const drawHeader = () => {
    const headerY = doc.y;
    doc.rect(PAGE_MARGIN, headerY, CONTENT_WIDTH, 20).fillColor(COLORS.ink).fill();
    doc.rect(PAGE_MARGIN, headerY + 18, CONTENT_WIDTH, 2).fillColor(COLORS.brandYellow).fill();
    let x = PAGE_MARGIN;
    columns.forEach((col) => {
      doc
        .font('Helvetica-Bold')
        .fontSize(7.4)
        .fillColor(COLORS.white)
        .text(sanitizePdfText(col.label), x + 5, headerY + 6, {
          width: col.width - 10,
          align: col.align || 'left',
          lineBreak: false,
          ellipsis: true,
        });
      x += col.width;
    });
    doc.y = headerY + 20;
  };

  ensureSpace(doc, 48);
  drawHeader();

  rows.forEach((row, idx) => {
    // Measure row height accurately
    let maxH = 18;
    columns.forEach((col) => {
      const raw = row[col.key];
      const text = sanitizePdfText(typeof raw === 'object' && raw !== null ? raw.text : raw, '—');
      doc.font(col.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.3);
      const h = doc.heightOfString(text, { width: col.width - 10 }) + 8;
      if (h > maxH) maxH = h;
    });
    maxH = Math.min(maxH, 90);

    if (doc.y + maxH > FOOTER_SAFE_Y) {
      doc.addPage();
      drawHeader();
    }

    const rowY = doc.y;
    if (idx % 2 === 1) {
      doc.rect(PAGE_MARGIN, rowY, CONTENT_WIDTH, maxH).fillColor(COLORS.surface).fill();
    }
    doc
      .moveTo(PAGE_MARGIN, rowY + maxH)
      .lineTo(PAGE_MARGIN + CONTENT_WIDTH, rowY + maxH)
      .strokeColor(COLORS.borderLight)
      .lineWidth(0.5)
      .stroke();

    let x = PAGE_MARGIN;
    columns.forEach((col) => {
      const raw = row[col.key];
      const isObj = typeof raw === 'object' && raw !== null;
      const text = sanitizePdfText(isObj ? raw.text : raw, '—');
      const link = isObj && raw.link ? raw.link : undefined;
      const textColor = isObj && raw.color ? raw.color : link ? COLORS.blue : COLORS.body;
      doc
        .font(col.bold || (isObj && raw.bold) ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(7.3)
        .fillColor(textColor)
        .text(text, x + 5, rowY + 4, {
          width: col.width - 10,
          align: col.align || 'left',
          link,
          underline: Boolean(link),
          height: maxH - 4,
          ellipsis: true,
        });
      x += col.width;
    });

    doc.y = rowY + maxH;
  });

  doc.moveDown(0.5);
}

// ============================================================
// VECTOR CHART HELPERS (guaranteed crisp PDF rendering)
// ============================================================

function drawChartFrame(doc, title, subtitle, height, drawFn, interpretation) {
  const totalHeight = height + (interpretation ? 26 : 6) + 28;
  ensureSpace(doc, totalHeight);
  const topY = doc.y;

  doc
    .roundedRect(PAGE_MARGIN, topY, CONTENT_WIDTH, height + 26, 6)
    .fillColor(COLORS.white)
    .fill();
  doc
    .roundedRect(PAGE_MARGIN, topY, CONTENT_WIDTH, height + 26, 6)
    .strokeColor(COLORS.border)
    .lineWidth(0.6)
    .stroke();

  doc
    .font('Helvetica-Bold')
    .fontSize(8.8)
    .fillColor(COLORS.ink)
    .text(sanitizePdfText(title), PAGE_MARGIN + 12, topY + 8, {
      width: CONTENT_WIDTH - 24,
      lineBreak: false,
      ellipsis: true,
    });
  if (subtitle) {
    doc
      .font('Helvetica')
      .fontSize(7.2)
      .fillColor(COLORS.muted)
      .text(sanitizePdfText(subtitle), PAGE_MARGIN + 12, topY + 19, {
        width: CONTENT_WIDTH - 24,
        lineBreak: false,
        ellipsis: true,
      });
  }

  drawFn(PAGE_MARGIN + 12, topY + 32, CONTENT_WIDTH - 24, height - 14);

  doc.y = topY + height + 30;
  if (interpretation) {
    doc
      .font('Helvetica-Oblique')
      .fontSize(7.6)
      .fillColor(COLORS.muted)
      .text(`Interpretation: ${sanitizePdfText(interpretation)}`, PAGE_MARGIN + 2, doc.y, {
        width: CONTENT_WIDTH - 4,
      });
    doc.moveDown(0.5);
  }
}

function drawRiskScoreChart(doc, score, category, subtitle) {
  const clamped = Math.max(0, Math.min(100, Number(score || 0)));
  const color = getRiskColor(category || clamped);
  drawChartFrame(
    doc,
    'Risk Score Assessment Gauge (0–100)',
    subtitle || 'Scale: Low (0–29) · Medium (30–59) · High (60–79) · Critical (80–100)',
    74,
    (x, y, w) => {
      const barY = y + 16;
      const barH = 18;
      // Threshold bands
      doc.rect(x, barY, w * 0.3, barH).fillColor('#DCFCE7').fill();
      doc.rect(x + w * 0.3, barY, w * 0.3, barH).fillColor('#FEF3C7').fill();
      doc.rect(x + w * 0.6, barY, w * 0.2, barH).fillColor('#FFEDD5').fill();
      doc.rect(x + w * 0.8, barY, w * 0.2, barH).fillColor('#FEE2E2').fill();
      doc.rect(x, barY, w, barH).strokeColor(COLORS.border).lineWidth(0.5).stroke();

      // Active score marker
      const markerX = x + (clamped / 100) * w;
      doc.rect(x, barY + 4, Math.max(3, (clamped / 100) * w), 10).fillColor(color).fill();
      doc.circle(markerX, barY + barH / 2, 7).fillColor(COLORS.ink).fill();
      doc.circle(markerX, barY + barH / 2, 4).fillColor(COLORS.brandYellow).fill();

      // Score callout
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(color)
        .text(`${clamped} / 100  (${sanitizePdfText(category)})`, x, y - 2, { width: w });

      // Scale labels
      [0, 30, 60, 80, 100].forEach((tick) => {
        const tx = x + (tick / 100) * w;
        doc
          .font('Helvetica')
          .fontSize(6.8)
          .fillColor(COLORS.muted)
          .text(String(tick), Math.min(x + w - 16, Math.max(x, tx - 6)), barY + barH + 4, {
            width: 20,
            lineBreak: false,
          });
      });
    },
    `Automated risk score of ${clamped}/100 falls in the ${category} category. This score is a statistical indicator, not proof of wrongdoing.`
  );
}

function drawInOutChart(doc, stats) {
  const inCount = Number(stats.incomingTransactions || 0);
  const outCount = Number(stats.outgoingTransactions || 0);
  const inVol = Number(stats.incomingVolume || 0);
  const outVol = Number(stats.outgoingVolume || 0);
  const sym = stats.nativeSymbol || 'ETH';
  const maxCount = Math.max(1, inCount, outCount);
  const maxVol = Math.max(0.0001, inVol, outVol);

  drawChartFrame(
    doc,
    'Incoming vs Outgoing Distribution (Counts & Recorded Volume)',
    `Native asset: ${sym}`,
    102,
    (x, y, w) => {
      const half = (w - 28) / 2;
      // Left: Transaction Counts
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(COLORS.ink).text('Transaction Count', x, y);
      const countRows = [
        { label: 'Incoming', value: inCount, color: COLORS.green, ratio: inCount / maxCount },
        { label: 'Outgoing', value: outCount, color: COLORS.orange, ratio: outCount / maxCount },
      ];
      countRows.forEach((r, idx) => {
        const ry = y + 18 + idx * 28;
        doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.body).text(r.label, x, ry);
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.ink).text(String(r.value), x + half - 48, ry, { width: 48, align: 'right' });
        doc.roundedRect(x, ry + 11, half, 9, 3).fillColor('#F1F5F9').fill();
        if (r.value > 0) {
          doc.roundedRect(x, ry + 11, Math.max(4, r.ratio * half), 9, 3).fillColor(r.color).fill();
        }
      });

      // Right: Volume
      const rx = x + half + 28;
      doc.font('Helvetica-Bold').fontSize(7.6).fillColor(COLORS.ink).text(`Recorded Volume (${sym})`, rx, y);
      const volRows = [
        { label: 'Incoming', value: inVol, color: COLORS.cyan, ratio: inVol / maxVol },
        { label: 'Outgoing', value: outVol, color: COLORS.purple, ratio: outVol / maxVol },
      ];
      volRows.forEach((r, idx) => {
        const ry = y + 18 + idx * 28;
        doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.body).text(r.label, rx, ry);
        doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.ink).text(`${r.value.toFixed(4)} ${sym}`, rx + half - 90, ry, { width: 90, align: 'right' });
        doc.roundedRect(rx, ry + 11, half, 9, 3).fillColor('#F1F5F9').fill();
        if (r.value > 0) {
          doc.roundedRect(rx, ry + 11, Math.max(4, r.ratio * half), 9, 3).fillColor(r.color).fill();
        }
      });
    },
    inCount + outCount === 0
      ? 'No incoming or outgoing transactions were present in the selected scope.'
      : `Incoming activity accounts for ${((inCount / Math.max(1, inCount + outCount)) * 100).toFixed(1)}% of transaction count and ${inVol + outVol > 0 ? ((inVol / (inVol + outVol)) * 100).toFixed(1) : '0.0'}% of recorded volume.`
  );
}

function drawTimelineBarChart(doc, timeline, title, subtitle) {
  if (!timeline || timeline.length === 0) return;
  const pts = timeline.slice(-24);
  const maxTx = Math.max(1, ...pts.map((p) => Number(p.txCount || 0)));

  drawChartFrame(
    doc,
    title || 'Transaction Activity Timeline',
    subtitle || `${pts[0].date} to ${pts[pts.length - 1].date} (${pts.length} active day(s))`,
    122,
    (x, y, w, h) => {
      const plotX = x + 28;
      const plotW = w - 34;
      const plotH = h - 28;
      const plotY = y + 6;

      // Grid lines
      [0, 0.5, 1].forEach((f) => {
        const gy = plotY + plotH * (1 - f);
        doc.moveTo(plotX, gy).lineTo(plotX + plotW, gy).strokeColor(COLORS.borderLight).lineWidth(0.5).stroke();
        doc.font('Helvetica').fontSize(6.5).fillColor(COLORS.muted).text(String(Math.round(maxTx * f)), x, gy - 4, { width: 22, align: 'right', lineBreak: false });
      });

      const slotW = plotW / pts.length;
      const barW = Math.max(4, Math.min(18, slotW * 0.65));
      pts.forEach((p, idx) => {
        const inC = Number(p.incomingCount || 0);
        const outC = Number(p.outgoingCount || 0);
        const total = Number(p.txCount || inC + outC);
        const barH = (total / maxTx) * plotH;
        const bx = plotX + idx * slotW + (slotW - barW) / 2;
        const by = plotY + plotH - barH;
        if (inC > 0 && outC > 0) {
          const inH = (inC / total) * barH;
          doc.rect(bx, plotY + plotH - inH, barW, inH).fillColor(COLORS.green).fill();
          doc.rect(bx, by, barW, Math.max(1, barH - inH)).fillColor(COLORS.blue).fill();
        } else {
          doc.rect(bx, by, barW, Math.max(1, barH)).fillColor(inC >= outC ? COLORS.green : COLORS.blue).fill();
        }

        // sparse x labels
        const step = Math.max(1, Math.ceil(pts.length / 7));
        if (idx % step === 0 || idx === pts.length - 1) {
          doc.font('Helvetica').fontSize(6.2).fillColor(COLORS.muted).text(String(p.date).slice(5), bx - 8, plotY + plotH + 4, { width: 28, align: 'center', lineBreak: false });
        }
      });

      // Legend
      const legY = plotY + plotH + 16;
      doc.rect(plotX, legY, 7, 7).fillColor(COLORS.green).fill();
      doc.font('Helvetica').fontSize(6.8).fillColor(COLORS.body).text('Incoming', plotX + 10, legY);
      doc.rect(plotX + 62, legY, 7, 7).fillColor(COLORS.blue).fill();
      doc.text('Outgoing / Mixed', plotX + 72, legY);
    },
    `Displays daily transaction frequency across ${pts.length} recorded date bucket(s). Peak day recorded ${maxTx} transaction(s).`
  );
}

function drawVolumeDistributionChart(doc, distribution, symbol) {
  if (!distribution || distribution.every((b) => b.count === 0)) return;
  const maxCount = Math.max(1, ...distribution.map((b) => b.count));

  drawChartFrame(
    doc,
    `Transaction Volume Distribution (${symbol || 'ETH'})`,
    'Frequency of stored transactions across recorded value buckets',
    102,
    (x, y, w, h) => {
      const plotX = x + 28;
      const plotW = w - 34;
      const plotH = h - 22;
      const plotY = y + 4;
      const slotW = plotW / distribution.length;
      const barW = Math.min(48, slotW * 0.55);

      doc.moveTo(plotX, plotY + plotH).lineTo(plotX + plotW, plotY + plotH).strokeColor(COLORS.border).lineWidth(0.6).stroke();
      distribution.forEach((b, idx) => {
        const bh = (b.count / maxCount) * plotH;
        const bx = plotX + idx * slotW + (slotW - barW) / 2;
        const by = plotY + plotH - bh;
        if (b.count > 0) {
          doc.roundedRect(bx, by, barW, Math.max(2, bh), 2).fillColor(COLORS.brandAmber).fill();
          doc.font('Helvetica-Bold').fontSize(7).fillColor(COLORS.ink).text(String(b.count), bx, Math.max(plotY - 1, by - 10), { width: barW, align: 'center', lineBreak: false });
        }
        doc.font('Helvetica').fontSize(6.8).fillColor(COLORS.muted).text(b.label, bx - 8, plotY + plotH + 4, { width: barW + 16, align: 'center', lineBreak: false });
      });
    },
    'Shows how transaction values cluster across magnitude ranges within the analyzed snapshot.'
  );
}

function drawXaiContributionsChart(doc, modelExplanations) {
  const items = (modelExplanations?.topContributions || []).slice(0, 8);
  if (items.length === 0) return;
  const maxAbs = Math.max(0.0001, ...items.map((i) => Math.abs(Number(i.contribution || 0))));

  drawChartFrame(
    doc,
    'Feature Contribution Attribution (XAI)',
    `Method: ${modelExplanations.explanationMethod} | Status: ${modelExplanations.explanationStatus}`,
    Math.max(100, items.length * 18 + 24),
    (x, y, w) => {
      const labelW = 165;
      const barAreaW = w - labelW - 60;
      const zeroX = x + labelW + barAreaW / 2;
      doc.moveTo(zeroX, y).lineTo(zeroX, y + items.length * 18).strokeColor(COLORS.border).lineWidth(0.75).stroke();
      items.forEach((item, idx) => {
        const ry = y + idx * 18 + 2;
        const val = Number(item.contribution || 0);
        const bw = (Math.abs(val) / maxAbs) * (barAreaW / 2 - 4);
        doc.font('Helvetica').fontSize(7.1).fillColor(COLORS.body).text(sanitizePdfText(item.feature), x, ry + 1, { width: labelW - 8, lineBreak: false, ellipsis: true });
        if (val >= 0) {
          doc.rect(zeroX, ry + 1, Math.max(2, bw), 9).fillColor(COLORS.red).fill();
        } else {
          doc.rect(zeroX - Math.max(2, bw), ry + 1, Math.max(2, bw), 9).fillColor(COLORS.green).fill();
        }
        doc.font('Helvetica-Bold').fontSize(6.9).fillColor(val >= 0 ? COLORS.red : COLORS.green).text((val >= 0 ? '+' : '') + val.toFixed(3), x + w - 52, ry + 1, { width: 52, align: 'right', lineBreak: false });
      });
    },
    'Positive values (red) increase predicted risk; negative values (green) decrease predicted risk. Loaded from actual persisted XAIExplanation record.'
  );
}

function drawTransactionFlowDiagram(doc, txDetails, associated) {
  drawChartFrame(
    doc,
    'Transaction Flow Diagram (Sender → Receiver)',
    `Tx Hash: ${shortAddr(txDetails.transactionHash, 12, 10)}  |  Status: ${String(txDetails.status || 'unavailable').toUpperCase()}`,
    96,
    (x, y, w) => {
      const boxW = 165;
      const boxH = 56;
      const leftX = x + 4;
      const rightX = x + w - boxW - 4;
      const boxY = y + 10;

      // Sender box
      const sRisk = associated?.sender?.riskCategory;
      const sBorder = sRisk ? getRiskColor(sRisk) : COLORS.border;
      doc.roundedRect(leftX, boxY, boxW, boxH, 6).fillColor(COLORS.surface).fill();
      doc.roundedRect(leftX, boxY, boxW, boxH, 6).strokeColor(sBorder).lineWidth(1.5).stroke();
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor(COLORS.muted).text('SENDER WALLET', leftX + 10, boxY + 8);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.ink).text(shortAddr(txDetails.fromAddress, 10, 6), leftX + 10, boxY + 21);
      doc.font('Helvetica').fontSize(7).fillColor(sRisk ? sBorder : COLORS.muted).text(sRisk ? `Risk: ${associated.sender.riskScore}/100 (${sRisk})` : 'No wallet analysis stored', leftX + 10, boxY + 37);

      // Receiver box
      const rRisk = associated?.receiver?.riskCategory;
      const rBorder = rRisk ? getRiskColor(rRisk) : COLORS.border;
      doc.roundedRect(rightX, boxY, boxW, boxH, 6).fillColor(COLORS.surface).fill();
      doc.roundedRect(rightX, boxY, boxW, boxH, 6).strokeColor(rBorder).lineWidth(1.5).stroke();
      doc.font('Helvetica-Bold').fontSize(7.2).fillColor(COLORS.muted).text('RECEIVER WALLET', rightX + 10, boxY + 8);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.ink).text(shortAddr(txDetails.toAddress, 10, 6), rightX + 10, boxY + 21);
      doc.font('Helvetica').fontSize(7).fillColor(rRisk ? rBorder : COLORS.muted).text(rRisk ? `Risk: ${associated.receiver.riskScore}/100 (${rRisk})` : 'No wallet analysis stored', rightX + 10, boxY + 37);

      // Arrow in middle
      const arrowStart = leftX + boxW + 6;
      const arrowEnd = rightX - 8;
      const arrowY = boxY + boxH / 2;
      doc.moveTo(arrowStart, arrowY).lineTo(arrowEnd, arrowY).strokeColor(COLORS.brandAmberDark).lineWidth(2).stroke();
      doc.polygon([arrowEnd + 4, arrowY], [arrowEnd - 4, arrowY - 4], [arrowEnd - 4, arrowY + 4]).fillColor(COLORS.brandAmberDark).fill();
      const valText = txDetails.value !== null && txDetails.value !== undefined
        ? `${txDetails.value} ${txDetails.nativeSymbol || 'ETH'}`
        : 'Value Unavailable';
      doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.ink).text(valText, arrowStart, arrowY - 15, { width: arrowEnd - arrowStart, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(6.6).fillColor(COLORS.muted).text(txDetails.blockNumber ? `Block #${txDetails.blockNumber}` : 'Block N/A', arrowStart, arrowY + 6, { width: arrowEnd - arrowStart, align: 'center', lineBreak: false });
    },
    'Shows the direct recorded transfer between sender and receiver addresses. Wallet-level risk badges reflect independent analyses and do not prove this transaction is illicit.'
  );
}

function drawNetworkGraph(doc, graph, title, subtitle) {
  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length < 2) return;
  const nodes = graph.nodes.slice(0, 14);
  const edges = (graph.edges || []).slice(0, 28);

  drawChartFrame(
    doc,
    title || 'Wallet Relationship Graph',
    subtitle || `${nodes.length} node(s) displayed · ${edges.length} connection(s)`,
    188,
    (x, y, w, h) => {
      const cx = x + w / 2;
      const cy = y + h / 2 - 4;
      const rx = Math.min(w * 0.37, 175);
      const ry = Math.min(h * 0.37, 64);

      const posMap = new Map();
      const rootNode = nodes.find((n) => n.type === 'root' || n.role === 'source') || nodes[0];
      const others = nodes.filter((n) => n !== rootNode);
      posMap.set(String(rootNode.id).toLowerCase(), { x: cx, y: cy, node: rootNode });

      others.forEach((n, idx) => {
        const angle = (idx / Math.max(1, others.length)) * Math.PI * 2 - Math.PI / 2;
        posMap.set(String(n.id).toLowerCase(), {
          x: cx + Math.cos(angle) * rx,
          y: cy + Math.sin(angle) * ry,
          node: n,
        });
      });

      // Edges
      edges.forEach((e) => {
        const p1 = posMap.get(String(e.from || '').toLowerCase());
        const p2 = posMap.get(String(e.to || '').toLowerCase());
        if (!p1 || !p2) return;
        doc.moveTo(p1.x, p1.y).lineTo(p2.x, p2.y).strokeColor('#94A3B8').lineWidth(0.9).stroke();
        // small midpoint direction dot toward target
        const mx = p1.x + (p2.x - p1.x) * 0.68;
        const my = p1.y + (p2.y - p1.y) * 0.68;
        doc.circle(mx, my, 1.8).fillColor(COLORS.blue).fill();
      });

      // Nodes
      posMap.forEach(({ x: nx, y: ny, node }) => {
        const isRoot = node === rootNode;
        const fill = isRoot
          ? COLORS.brandYellow
          : node.type === 'flagged' || node.role === 'destination'
            ? COLORS.orange
            : node.riskCategory
              ? getRiskColor(node.riskCategory)
              : COLORS.cyan;
        const radius = isRoot ? 13 : 9;
        doc.circle(nx, ny, radius).fillColor(fill).fill();
        doc.circle(nx, ny, radius).strokeColor(COLORS.ink).lineWidth(isRoot ? 1.5 : 0.8).stroke();
        doc.font('Helvetica-Bold').fontSize(6).fillColor(COLORS.ink).text(shortAddr(node.id, 4, 3), nx - 28, ny + radius + 2, { width: 56, align: 'center', lineBreak: false });
      });

      // Legend
      const legY = y + h - 10;
      doc.circle(x + 6, legY + 3, 4).fillColor(COLORS.brandYellow).fill();
      doc.font('Helvetica').fontSize(6.8).fillColor(COLORS.body).text('Primary / Source', x + 14, legY);
      doc.circle(x + 92, legY + 3, 4).fillColor(COLORS.cyan).fill();
      doc.text('Connected Wallet', x + 100, legY);
      doc.circle(x + 186, legY + 3, 4).fillColor(COLORS.orange).fill();
      doc.text('Flagged / Destination', x + 194, legY);
    },
    'Radial graph summarizes observed connections in available records. Edge dots indicate flow direction toward the receiving wallet.'
  );
}

function drawFundFlowDiagram(doc, flowGraph, title, subtitle) {
  if (!flowGraph || !Array.isArray(flowGraph.nodes) || flowGraph.nodes.length === 0) return;
  const nodes = flowGraph.nodes.slice(0, 16);
  const edges = (flowGraph.edges || []).slice(0, 32);
  const highlighted = new Set((flowGraph.highlightedPath || []).map((a) => String(a).toLowerCase()));

  // Group nodes by hop layer
  const layers = new Map();
  nodes.forEach((n) => {
    const hop = typeof n.hop === 'number' && n.hop >= 0
      ? Math.min(4, n.hop)
      : n.role === 'source'
        ? 0
        : n.role === 'destination'
          ? 2
          : 1;
    if (!layers.has(hop)) layers.set(hop, []);
    layers.get(hop).push(n);
  });
  const sortedLayerKeys = Array.from(layers.keys()).sort((a, b) => a - b);

  drawChartFrame(
    doc,
    title || 'Multi-Hop Fund Flow Visualization',
    subtitle || `${nodes.length} node(s) across ${sortedLayerKeys.length} layer(s) · Highlighted primary path in amber`,
    176,
    (x, y, w, h) => {
      const posMap = new Map();
      const usableH = h - 22;
      const layerCount = Math.max(1, sortedLayerKeys.length);
      sortedLayerKeys.forEach((layerKey, lIdx) => {
        const list = layers.get(layerKey);
        const lx = layerCount === 1 ? x + w / 2 : x + 42 + (lIdx / (layerCount - 1)) * (w - 84);
        list.forEach((node, nIdx) => {
          const ly = list.length === 1
            ? y + usableH / 2
            : y + 18 + (nIdx / (list.length - 1)) * (usableH - 36);
          posMap.set(String(node.id).toLowerCase(), { x: lx, y: ly, node });
        });
      });

      // Draw edges
      edges.forEach((e) => {
        const p1 = posMap.get(String(e.from || '').toLowerCase());
        const p2 = posMap.get(String(e.to || '').toLowerCase());
        if (!p1 || !p2) return;
        const isHi = highlighted.has(String(e.from).toLowerCase()) && highlighted.has(String(e.to).toLowerCase());
        doc
          .moveTo(p1.x, p1.y)
          .lineTo(p2.x, p2.y)
          .strokeColor(isHi ? COLORS.brandAmberDark : '#94A3B8')
          .lineWidth(isHi ? 1.8 : 0.8)
          .stroke();
        const mx = p1.x + (p2.x - p1.x) * 0.72;
        const my = p1.y + (p2.y - p1.y) * 0.72;
        doc.circle(mx, my, isHi ? 2.5 : 1.6).fillColor(isHi ? COLORS.brandAmberDark : COLORS.blue).fill();
      });

      // Draw nodes
      posMap.forEach(({ x: nx, y: ny, node }) => {
        const color = node.role === 'source'
          ? COLORS.brandYellow
          : node.role === 'destination'
            ? COLORS.red
            : COLORS.cyan;
        doc.roundedRect(nx - 28, ny - 10, 56, 20, 4).fillColor(color).fill();
        doc.roundedRect(nx - 28, ny - 10, 56, 20, 4).strokeColor(COLORS.ink).lineWidth(0.9).stroke();
        doc.font('Helvetica-Bold').fontSize(6.1).fillColor(node.role === 'destination' ? COLORS.white : COLORS.ink).text(shortAddr(node.id, 4, 3), nx - 26, ny - 3, { width: 52, align: 'center', lineBreak: false });
      });

      // Legend
      const legY = y + h - 9;
      doc.rect(x + 4, legY, 8, 7).fillColor(COLORS.brandYellow).fill();
      doc.font('Helvetica').fontSize(6.8).fillColor(COLORS.body).text('Source', x + 15, legY);
      doc.rect(x + 56, legY, 8, 7).fillColor(COLORS.cyan).fill();
      doc.text('Intermediate', x + 67, legY);
      doc.rect(x + 126, legY, 8, 7).fillColor(COLORS.red).fill();
      doc.text('Destination', x + 137, legY);
      doc.moveTo(x + 196, legY + 3).lineTo(x + 212, legY + 3).strokeColor(COLORS.brandAmberDark).lineWidth(1.8).stroke();
      doc.text('Selected Path', x + 216, legY);
    },
    'Layered directional graph displays discovered connections by hop depth. Graph paths do not prove identical funds moved across every hop.'
  );
}

function drawWalletRiskComparisonChart(doc, wallets) {
  const scored = (wallets || []).filter((w) => typeof w.riskScore === 'number').slice(0, 10);
  if (scored.length === 0) return;

  drawChartFrame(
    doc,
    'Wallet Risk Score Comparison',
    `Scores (0–100) for ${scored.length} analyzed wallet(s) attached to this case`,
    Math.max(82, scored.length * 18 + 20),
    (x, y, w) => {
      const labelW = 128;
      const barMaxW = w - labelW - 55;
      scored.forEach((wal, idx) => {
        const ry = y + idx * 18 + 2;
        const score = Math.max(0, Math.min(100, wal.riskScore));
        const color = getRiskColor(wal.riskCategory || score);
        doc.font('Helvetica').fontSize(7.1).fillColor(COLORS.body).text(shortAddr(wal.walletAddress, 8, 5), x, ry + 1, { width: labelW - 6, lineBreak: false });
        doc.roundedRect(x + labelW, ry + 1, barMaxW, 9, 2).fillColor('#F1F5F9').fill();
        doc.roundedRect(x + labelW, ry + 1, Math.max(3, (score / 100) * barMaxW), 9, 2).fillColor(color).fill();
        doc.font('Helvetica-Bold').fontSize(7.1).fillColor(color).text(`${score} (${wal.riskCategory || ''})`, x + labelW + barMaxW + 6, ry + 1, { width: 49, lineBreak: false });
      });
    },
    'Compares risk scores from independently executed WalletAnalysis records. Unanalyzed wallets are omitted from this chart.'
  );
}

// ============================================================
// COVER PAGE, TOC & FOOTERS
// ============================================================

function renderCoverPage(doc, { reportId, version, payload }) {
  // Top Yellow Brand Banner
  doc.rect(0, 0, 595.28, 12).fillColor(COLORS.brandYellow).fill();
  doc.rect(0, 12, 595.28, 4).fillColor(COLORS.ink).fill();

  doc.y = 58;
  // Brand pill
  doc.roundedRect(PAGE_MARGIN, doc.y, 178, 22, 4).fillColor(COLORS.brandYellow).fill();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink).text('WALLET RISK ANALYZER', PAGE_MARGIN + 10, doc.y + 7, { width: 160, lineBreak: false });

  doc.y = 104;
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.brandAmberDark).text(sanitizePdfText(payload.reportTypeLabel).toUpperCase(), PAGE_MARGIN, doc.y);
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(23).fillColor(COLORS.ink).text(sanitizePdfText(payload.title), PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.5);
  doc.font('Helvetica').fontSize(10.5).fillColor(COLORS.muted).text(
    'Evidence-Based Blockchain Investigation Prototype Report  •  Academic Research Output',
    PAGE_MARGIN,
    doc.y,
    { width: CONTENT_WIDTH }
  );

  doc.moveDown(2);
  // Cover metadata card
  const metaY = doc.y;
  const metaH = 192;
  doc.roundedRect(PAGE_MARGIN, metaY, CONTENT_WIDTH, metaH, 8).fillColor(COLORS.surface).fill();
  doc.roundedRect(PAGE_MARGIN, metaY, CONTENT_WIDTH, metaH, 8).strokeColor(COLORS.border).lineWidth(0.8).stroke();
  doc.rect(PAGE_MARGIN, metaY, 6, metaH).fillColor(COLORS.brandYellow).fill();

  doc.x = PAGE_MARGIN + 22;
  doc.y = metaY + 18;
  const coverPairs = [
    { label: 'Report ID', value: reportId },
    { label: 'Report Version', value: `v${version}` },
    { label: 'Report Type', value: payload.reportTypeLabel },
    { label: 'Generated Date & Time', value: formatReadableDate(payload.generatedAt) },
    { label: 'Blockchain Network', value: String(payload.blockchain || 'N/A').toUpperCase() },
    { label: 'Confidentiality Label', value: 'INTERNAL / ACADEMIC RESEARCH' },
  ];
  if (payload.caseId) {
    coverPairs.push({ label: 'Investigation Case ID', value: payload.caseId });
    coverPairs.push({ label: 'Case Title', value: payload.caseOverview?.title || 'Unavailable' });
  } else if (payload.walletAddress) {
    coverPairs.push({ label: 'Primary Wallet Address', value: shortAddr(payload.walletAddress, 12, 10) });
    coverPairs.push({ label: 'Source Record ID', value: payload.sourceId || 'Unavailable' });
  } else if (payload.transactionHash) {
    coverPairs.push({ label: 'Transaction Hash', value: shortAddr(payload.transactionHash, 14, 10) });
    coverPairs.push({ label: 'Source Record ID', value: payload.sourceId || 'Unavailable' });
  }

  // Render pairs manually inside cover card padding
  const halfW = (CONTENT_WIDTH - 40) / 2;
  for (let i = 0; i < coverPairs.length; i += 2) {
    const ry = doc.y;
    for (let c = 0; c < 2; c += 1) {
      const p = coverPairs[i + c];
      if (!p) continue;
      const px = PAGE_MARGIN + 22 + c * halfW;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLORS.muted).text(p.label.toUpperCase(), px, ry, { width: halfW - 10 });
      doc.font('Helvetica-Bold').fontSize(9.2).fillColor(COLORS.ink).text(sanitizePdfText(p.value), px, ry + 11, { width: halfW - 10, lineBreak: false, ellipsis: true });
    }
    doc.y = ry + 38;
  }

  doc.y = metaY + metaH + 34;

  // Evidence Snapshot Strip
  const ev = payload.evidenceSummary || {};
  const stripY = doc.y;
  const cardW = (CONTENT_WIDTH - 24) / 4;
  const stripStats = [
    { label: 'Total Evidence Items', val: ev.totalEvidenceItems ?? 0, color: COLORS.ink },
    { label: 'Blockchain Records', val: ev.verifiedBlockchainRecords ?? 0, color: COLORS.blue },
    { label: 'Analytical Outputs', val: ev.analyticalItems ?? 0, color: COLORS.brandAmberDark },
    { label: 'Included Sections', val: payload.selectedSections?.length ?? 0, color: COLORS.green },
  ];
  stripStats.forEach((st, idx) => {
    const sx = PAGE_MARGIN + idx * (cardW + 8);
    doc.roundedRect(sx, stripY, cardW, 52, 6).fillColor(COLORS.white).fill();
    doc.roundedRect(sx, stripY, cardW, 52, 6).strokeColor(COLORS.borderLight).lineWidth(0.75).stroke();
    doc.rect(sx, stripY, cardW, 3).fillColor(st.color).fill();
    doc.font('Helvetica-Bold').fontSize(15).fillColor(st.color).text(String(st.val), sx + 10, stripY + 12, { width: cardW - 20 });
    doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted).text(st.label, sx + 10, stripY + 33, { width: cardW - 20 });
  });

  doc.y = 665;
  drawCalloutBox(
    doc,
    'EVIDENCE INTEGRITY & NON-ATTRIBUTION NOTICE',
    'This document is generated from persisted blockchain analysis records within Wallet Risk Analyzer. A SHA-256 digest is recorded upon file creation to detect subsequent file modification; however, a file hash does not independently verify the authenticity of upstream data. Risk scores, graph paths, and behavioral indicators are statistical aids and do not establish legal guilt, ownership, or fraud. This prototype report is not legally certified or court-admissible.'
  );
}

// ============================================================
// SECTION RENDERERS BY REPORT TYPE
// ============================================================

function renderExecutiveSummary(doc, num, payload, toc) {
  drawSectionHeading(doc, num, 'Executive Summary', toc);
  if (payload.executiveSummary?.headline) {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COLORS.ink).text(sanitizePdfText(payload.executiveSummary.headline), PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });
    doc.moveDown(0.5);
  }
  (payload.executiveSummary?.highlights || []).forEach((h) => {
    ensureSpace(doc, 18);
    doc.font('Helvetica').fontSize(8.7).fillColor(COLORS.body).text(`•  ${sanitizePdfText(h)}`, PAGE_MARGIN + 6, doc.y, { width: CONTENT_WIDTH - 10 });
    doc.moveDown(0.2);
  });
}

function renderEvidenceTable(doc, num, evidenceItems, toc) {
  drawSectionHeading(doc, num, 'Evidence and Transaction References', toc);
  const cols = [
    { key: 'evidenceId', label: 'Evidence ID', width: 62, bold: true },
    { key: 'evidenceType', label: 'Type', width: 72 },
    { key: 'category', label: 'Origin Class', width: 74 },
    { key: 'ref', label: 'Tx Hash / Wallet Ref', width: 132 },
    { key: 'source', label: 'Source', width: 88 },
    { key: 'timestamp', label: 'Recorded UTC', width: 79 },
  ];
  const rows = (evidenceItems || []).slice(0, 60).map((item) => {
    const catLabel =
      item.verificationCategory === 'blockchain_record'
        ? { text: 'Blockchain Record', color: COLORS.blue, bold: true }
        : item.verificationCategory === 'analytical_output'
          ? { text: 'Analytical Output', color: COLORS.brandAmberDark, bold: true }
          : item.verificationCategory === 'investigator_note'
            ? { text: 'Investigator Note', color: COLORS.purple, bold: true }
            : { text: 'Unavailable Ref', color: COLORS.muted };
    const refText = item.transactionHash
      ? shortAddr(item.transactionHash, 9, 7)
      : item.relatedWallet
        ? shortAddr(item.relatedWallet, 8, 6)
        : item.sourceRecordId || 'N/A';
    return {
      evidenceId: item.evidenceId,
      evidenceType: item.evidenceType,
      category: catLabel,
      ref: item.explorerUrl ? { text: refText, link: item.explorerUrl } : refText,
      source: item.originalSource || 'Unavailable',
      timestamp: item.recordedTimestamp ? item.recordedTimestamp.slice(0, 16).replace('T', ' ') : 'Unavailable',
    };
  });
  drawTable(doc, cols, rows, { emptyText: 'No evidence records attached.' });
  if (evidenceItems && evidenceItems.length > 60) {
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor(COLORS.muted).text(`Showing first 60 of ${evidenceItems.length} traceable evidence entries.`);
    doc.moveDown(0.3);
  }
}

function renderMethodologyAndSources(doc, sectionCounter, payload, toc, hasSection) {
  if (hasSection('methodology')) {
    drawSectionHeading(doc, `${sectionCounter.next()}.`, 'Methodology', toc);
    (payload.methodology || []).forEach((m) => {
      ensureSpace(doc, 22);
      doc.font('Helvetica').fontSize(8.6).fillColor(COLORS.body).text(`•  ${sanitizePdfText(m)}`, PAGE_MARGIN + 6, doc.y, { width: CONTENT_WIDTH - 10 });
      doc.moveDown(0.22);
    });
  }

  if (hasSection('data_sources')) {
    drawSectionHeading(doc, `${sectionCounter.next()}.`, 'Data Sources', toc);
    drawTable(
      doc,
      [
        { key: 'name', label: 'Source Name', width: 138, bold: true },
        { key: 'recordId', label: 'Source Record ID', width: 120 },
        { key: 'sourceType', label: 'Origin Type', width: 82 },
        { key: 'recordedAt', label: 'Timestamp', width: 80 },
        { key: 'details', label: 'Coverage Details', width: 87 },
      ],
      (payload.dataSources || []).map((ds) => ({
        name: ds.name,
        recordId: shortAddr(ds.recordId, 10, 6),
        sourceType: ds.sourceType,
        recordedAt: ds.recordedAt ? String(ds.recordedAt).slice(0, 16).replace('T', ' ') : 'Unavailable',
        details: ds.details,
      })),
      { emptyText: 'No data sources recorded.' }
    );
  }

  if (hasSection('limitations')) {
    drawSectionHeading(doc, `${sectionCounter.next()}.`, 'Limitations and Disclaimer', toc);
    drawCalloutBox(
      doc,
      'IMPORTANT ANALYTICAL LIMITATIONS & ACADEMIC DISCLAIMER',
      (payload.limitations || []).map((l, i) => `${i + 1}. ${l}`).join('\n')
    );
  }
}

function renderReportBody(doc, payload, tocEntries) {
  const sections = new Set(payload.selectedSections || []);
  const has = (k) => sections.has(k);
  let num = 0;
  const counter = { next: () => (num += 1) };

  if (has('executive_summary')) {
    renderExecutiveSummary(doc, `${counter.next()}.`, payload, tocEntries);
  }

  // ============ WALLET ANALYSIS ============
  if (payload.reportType === 'wallet_analysis') {
    if (has('wallet_profile')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Wallet Overview & Profile', tocEntries);
      const ov = payload.walletOverview || {};
      drawKeyValueGrid(doc, [
        { label: 'Full Wallet Address', value: ov.walletAddress, link: ov.explorerUrl },
        { label: 'Blockchain Network', value: String(ov.blockchain || '').toUpperCase() },
        { label: 'First Transaction Date', value: formatReadableDate(ov.firstTransactionDate) },
        { label: 'Last Transaction Date', value: formatReadableDate(ov.lastTransactionDate) },
        { label: 'Analysis Date & Time', value: formatReadableDate(ov.analysisTimestamp) },
        { label: 'Analysis ID / Source', value: `${ov.analysisId || 'N/A'} (${ov.analysisSource || 'N/A'})` },
      ]);
    }

    if (has('risk_assessment')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Risk Assessment', tocEntries);
      const ra = payload.riskAssessment || {};
      drawRiskScoreChart(doc, ra.riskScore, ra.riskCategory);
      drawKeyValueGrid(doc, [
        { label: 'Assessment Method', value: ra.method || 'Unavailable' },
        { label: 'Model / Baseline Version', value: ra.modelVersion || 'Unavailable' },
        { label: 'ML Service Status', value: ra.mlStatus || 'Unavailable' },
        {
          label: 'Calibrated Confidence',
          value: ra.confidence !== null && ra.confidence !== undefined ? `${(ra.confidence * 100).toFixed(1)}%` : 'Not Applicable / Unavailable',
        },
      ]);
      if (ra.summaryNote) {
        drawCalloutBox(doc, 'ASSESSMENT SUMMARY NOTE', ra.summaryNote, {
          bg: COLORS.surface,
          border: COLORS.border,
          titleColor: COLORS.ink,
        });
      }
      if (ra.modelExplanations && ra.modelExplanations.topContributions?.length > 0) {
        drawXaiContributionsChart(doc, ra.modelExplanations);
      }
    }

    if (has('transaction_statistics')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Transaction Statistics', tocEntries);
      const st = payload.transactionStats || {};
      const sym = st.nativeSymbol || 'ETH';
      drawKeyValueGrid(doc, [
        { label: 'Total Transactions', value: st.totalTransactions ?? 'Unavailable' },
        { label: 'Unique Counterparties', value: st.uniqueCounterparties ?? 'Unavailable' },
        { label: 'Incoming Transactions', value: st.incomingTransactions ?? 'Unavailable' },
        { label: 'Outgoing Transactions', value: st.outgoingTransactions ?? 'Unavailable' },
        { label: 'Incoming Volume', value: st.incomingVolume !== null ? `${st.incomingVolume} ${sym}` : 'Unavailable' },
        { label: 'Outgoing Volume', value: st.outgoingVolume !== null ? `${st.outgoingVolume} ${sym}` : 'Unavailable' },
        { label: 'Average Transaction Value', value: st.averageTransactionValue !== null ? `${st.averageTransactionValue} ${sym}` : 'Unavailable' },
        { label: 'Activity Frequency', value: st.transactionFrequencyPerDay !== null ? `${st.transactionFrequencyPerDay} tx/day` : 'Unavailable' },
      ]);
      if (st.dateFilterApplied) {
        doc.font('Helvetica-Oblique').fontSize(7.8).fillColor(COLORS.brandAmberDark).text(`Date range filter applied: ${payload.dateRange.startDate || 'start'} to ${payload.dateRange.endDate || 'present'} (${st.filteredRecordsCount} of ${st.storedRecordsTotal} stored records).`);
        doc.moveDown(0.3);
      }
    }

    if (has('incoming_outgoing_analysis')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Incoming/Outgoing & Behavioral Analysis', tocEntries);
      drawInOutChart(doc, payload.transactionStats || {});
      drawTimelineBarChart(doc, payload.behavioralAnalysis?.timeline || [], 'Transaction Activity Timeline');
      drawVolumeDistributionChart(doc, payload.behavioralAnalysis?.volumeDistribution || [], payload.nativeSymbol);
      const obs = payload.behavioralAnalysis?.observations || [];
      if (obs.length > 0) {
        doc.font('Helvetica-Bold').fontSize(8.6).fillColor(COLORS.ink).text('Behavioral Observations:');
        doc.moveDown(0.15);
        obs.forEach((o) => {
          ensureSpace(doc, 16);
          doc.font('Helvetica').fontSize(8.2).fillColor(COLORS.body).text(`•  ${sanitizePdfText(o)}`, PAGE_MARGIN + 6, doc.y, { width: CONTENT_WIDTH - 10 });
          doc.moveDown(0.15);
        });
      }
    }

    if (has('counterparty_analysis')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Counterparty Analysis', tocEntries);
      drawTable(
        doc,
        [
          { key: 'address', label: 'Counterparty Address', width: 158 },
          { key: 'direction', label: 'Direction', width: 88 },
          { key: 'count', label: 'Tx Count', width: 52, align: 'right' },
          { key: 'volume', label: `Volume (${payload.nativeSymbol})`, width: 78, align: 'right' },
          { key: 'sampleTx', label: 'Sample Tx Ref', width: 131 },
        ],
        (payload.counterparties || []).map((cp) => ({
          address: cp.explorerUrl ? { text: shortAddr(cp.address, 10, 7), link: cp.explorerUrl } : shortAddr(cp.address, 10, 7),
          direction: cp.direction,
          count: String(cp.interactionCount),
          volume: String(cp.totalVolume),
          sampleTx: cp.sampleTxHashes?.[0] ? shortAddr(cp.sampleTxHashes[0], 10, 6) : 'Unavailable',
        })),
        { emptyText: 'No counterparties recorded.' }
      );
    }

    if (has('network_relationship_graph') && payload.relationshipGraph) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Wallet Relationship Graph', tocEntries);
      drawNetworkGraph(
        doc,
        payload.relationshipGraph,
        'Counterparty & Wallet Relationship Network',
        `Source: ${payload.relationshipGraph.source}`
      );
    }

    if (has('suspicious_activity_indicators')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Suspicious Activity Indicators', tocEntries);
      drawTable(
        doc,
        [
          { key: 'title', label: 'Indicator', width: 120, bold: true },
          { key: 'severity', label: 'Severity', width: 56 },
          { key: 'description', label: 'Description', width: 175 },
          { key: 'evidence', label: 'Supporting Evidence', width: 156 },
        ],
        (payload.riskAssessment?.indicators || []).map((ind) => ({
          title: ind.title,
          severity: { text: String(ind.severity || 'low').toUpperCase(), color: getSeverityColor(ind.severity), bold: true },
          description: ind.description || '—',
          evidence: ind.evidence || '—',
        })),
        { emptyText: 'No suspicious activity indicators flagged.' }
      );
    }

    if (has('evidence_references')) {
      renderEvidenceTable(doc, `${counter.next()}.`, payload.evidenceItems, tocEntries);
    }
  }

  // ============ TRANSACTION ANALYSIS ============
  if (payload.reportType === 'transaction_analysis') {
    const td = payload.transactionDetails || {};
    const assoc = payload.associatedWallets || {};

    drawSectionHeading(doc, `${counter.next()}.`, 'Transaction Details & Flow Diagram', tocEntries);
    drawTransactionFlowDiagram(doc, td, assoc);
    drawKeyValueGrid(doc, [
      { label: 'Transaction Hash', value: shortAddr(td.transactionHash, 18, 12), link: td.explorerUrl },
      { label: 'Blockchain Network', value: String(td.blockchain || '').toUpperCase() },
      { label: 'Sender Address', value: shortAddr(td.fromAddress, 14, 10), link: td.senderExplorerUrl },
      { label: 'Receiver Address', value: shortAddr(td.toAddress, 14, 10), link: td.receiverExplorerUrl },
      { label: 'Recorded Value', value: td.value !== null && td.value !== undefined ? `${td.value} ${td.nativeSymbol}` : 'Unavailable' },
      { label: 'Transaction Status', value: String(td.status || 'unavailable').toUpperCase() },
      { label: 'Block Number', value: td.blockNumber ?? 'Unavailable' },
      { label: 'Timestamp', value: formatReadableDate(td.timestamp) },
      { label: 'Gas Used / Limit', value: td.gasUsed !== null ? `${td.gasUsed} / ${td.gasLimit ?? 'N/A'}` : 'Unavailable' },
      { label: 'Fee / Gas Price', value: td.transactionFeeEth !== null ? `${td.transactionFeeEth} ${td.nativeSymbol} (${td.gasPriceGwei ?? 'N/A'} Gwei)` : 'Unavailable' },
    ]);

    if (has('risk_assessment')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Associated Wallet Risk Assessments', tocEntries);
      drawTable(
        doc,
        [
          { key: 'role', label: 'Role', width: 65, bold: true },
          { key: 'address', label: 'Wallet Address', width: 155 },
          { key: 'score', label: 'Risk Score', width: 85 },
          { key: 'model', label: 'Model Version', width: 112 },
          { key: 'analyzedAt', label: 'Analyzed UTC', width: 90 },
        ],
        [
          {
            role: 'Sender',
            address: assoc.sender?.explorerUrl ? { text: shortAddr(td.fromAddress, 10, 7), link: assoc.sender.explorerUrl } : shortAddr(td.fromAddress, 10, 7),
            score: assoc.sender ? { text: `${assoc.sender.riskScore}/100 (${assoc.sender.riskCategory})`, color: getRiskColor(assoc.sender.riskCategory), bold: true } : 'Not Analyzed',
            model: assoc.sender?.modelVersion || 'Unavailable',
            analyzedAt: assoc.sender?.analyzedAt ? assoc.sender.analyzedAt.slice(0, 16).replace('T', ' ') : 'Unavailable',
          },
          {
            role: 'Receiver',
            address: assoc.receiver?.explorerUrl ? { text: shortAddr(td.toAddress, 10, 7), link: assoc.receiver.explorerUrl } : shortAddr(td.toAddress, 10, 7),
            score: assoc.receiver ? { text: `${assoc.receiver.riskScore}/100 (${assoc.receiver.riskCategory})`, color: getRiskColor(assoc.receiver.riskCategory), bold: true } : 'Not Analyzed',
            model: assoc.receiver?.modelVersion || 'Unavailable',
            analyzedAt: assoc.receiver?.analyzedAt ? assoc.receiver.analyzedAt.slice(0, 16).replace('T', ' ') : 'Unavailable',
          },
        ]
      );
      (payload.observations || []).forEach((o) => {
        ensureSpace(doc, 18);
        doc.font('Helvetica').fontSize(8.3).fillColor(COLORS.body).text(`•  ${sanitizePdfText(o)}`, PAGE_MARGIN + 6, doc.y, { width: CONTENT_WIDTH - 10 });
        doc.moveDown(0.18);
      });
    }

    if (has('counterparty_analysis') && payload.surroundingTransactions?.length > 0) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Surrounding Activity (Stored Records)', tocEntries);
      drawTable(
        doc,
        [
          { key: 'hash', label: 'Transaction Hash', width: 128 },
          { key: 'from', label: 'Sender', width: 98 },
          { key: 'to', label: 'Receiver', width: 98 },
          { key: 'value', label: 'Value', width: 70, align: 'right' },
          { key: 'status', label: 'Status', width: 52 },
          { key: 'date', label: 'Timestamp', width: 61 },
        ],
        payload.surroundingTransactions.map((s) => ({
          hash: s.explorerUrl ? { text: shortAddr(s.transactionHash, 8, 6), link: s.explorerUrl } : shortAddr(s.transactionHash, 8, 6),
          from: shortAddr(s.fromAddress, 6, 4),
          to: shortAddr(s.toAddress, 6, 4),
          value: s.value !== null ? `${s.value} ${s.assetSymbol}` : 'N/A',
          status: s.status,
          date: s.timestamp ? s.timestamp.slice(0, 10) : 'N/A',
        }))
      );
    }

    if (has('evidence_references')) {
      renderEvidenceTable(doc, `${counter.next()}.`, payload.evidenceItems, tocEntries);
    }
  }

  // ============ FUND FLOW INVESTIGATION ============
  if (payload.reportType === 'fund_flow') {
    const fo = payload.flowOverview || {};
    drawSectionHeading(doc, `${counter.next()}.`, 'Fund Flow Overview', tocEntries);
    drawKeyValueGrid(doc, [
      { label: 'Source Wallet', value: fo.sourceWallet },
      { label: 'Destination Wallet', value: fo.destinationWallet || 'Open-ended trace' },
      { label: 'Blockchain Network', value: String(fo.blockchain || '').toUpperCase() },
      { label: 'Search Depth (Max Hops)', value: fo.searchDepth ?? 'Unavailable' },
      { label: 'Analysis Timestamp', value: formatReadableDate(fo.analysisTimestamp) },
      { label: 'Discovered Paths', value: String(fo.discoveredPathsCount ?? 0) },
      { label: 'Unique Nodes / Edges', value: `${fo.uniqueNodesCount ?? 0} nodes / ${fo.uniqueEdgesCount ?? 0} unique edges` },
      { label: 'Unique Edge Total Volume', value: `${fo.uniqueEdgesTotalVolume ?? 0} ${fo.nativeSymbol || 'ETH'}` },
    ]);

    if (has('fund_flow_visualization')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Fund Flow Visualization & Discovered Paths', tocEntries);
      drawFundFlowDiagram(
        doc,
        payload.flowGraph,
        'Multi-Hop Fund Flow Graph',
        `Trace ID: ${fo.traceId} · Direction: ${fo.traceDirection}`
      );

      const paths = payload.paths || [];
      if (paths.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLORS.muted).text('No multi-hop paths discovered matching the configured trace filters.');
        doc.moveDown(0.4);
      } else {
        paths.slice(0, 15).forEach((p) => {
          ensureSpace(doc, 60);
          doc.font('Helvetica-Bold').fontSize(8.8).fillColor(COLORS.ink).text(`Path #${p.pathIndex}  (Depth: ${p.depth} hop(s))`);
          const chainStr = p.addresses.map((a) => shortAddr(a, 6, 4)).join('  ->  ');
          doc.font('Helvetica').fontSize(8).fillColor(COLORS.brandAmberDark).text(sanitizePdfText(chainStr || 'Path addresses unavailable'), PAGE_MARGIN + 8, doc.y, { width: CONTENT_WIDTH - 12 });
          if (p.transfers?.length > 0) {
            drawTable(
              doc,
              [
                { key: 'from', label: 'From', width: 92 },
                { key: 'to', label: 'To', width: 92 },
                { key: 'txHash', label: 'Tx Hash', width: 120 },
                { key: 'amount', label: 'Amount', width: 82, align: 'right' },
                { key: 'timestamp', label: 'Timestamp UTC', width: 121 },
              ],
              p.transfers.map((tr) => ({
                from: shortAddr(tr.from, 6, 4),
                to: shortAddr(tr.to, 6, 4),
                txHash: tr.explorerUrl ? { text: shortAddr(tr.txHash, 8, 6), link: tr.explorerUrl } : shortAddr(tr.txHash, 8, 6),
                amount: tr.value !== null ? `${tr.value} ${tr.assetSymbol}` : 'Unavailable',
                timestamp: tr.timestamp ? tr.timestamp.slice(0, 16).replace('T', ' ') : 'Unavailable',
              }))
            );
          } else if (p.transactionHashes?.length > 0) {
            doc.font('Helvetica').fontSize(7.4).fillColor(COLORS.muted).text(`Tx Refs: ${p.transactionHashes.map((h) => shortAddr(h, 8, 6)).join(', ')}`, PAGE_MARGIN + 8);
            doc.moveDown(0.35);
          }
        });
      }
    }

    if (has('network_relationship_graph') && payload.networkGraph && payload.networkGraph.nodes?.length > 0) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Network Relationship Graph', tocEntries);
      drawNetworkGraph(
        doc,
        payload.networkGraph,
        'Observed Connected Wallets & Intermediary Relationships',
        'Graph edges show observed transaction connectivity only; not proof of common ownership.'
      );
    }

    if (has('suspicious_activity_indicators')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Investigation Observations', tocEntries);
      const obs = payload.observations || {};
      drawKeyValueGrid(doc, [
        { label: 'Intermediate Wallets', value: String(obs.intermediateWalletCount ?? 0) },
        { label: 'Multiple Paths Discovered', value: obs.multiplePathsDetected ? 'Yes' : 'No' },
        { label: 'Repeated Counterparties', value: String(obs.repeatedCounterparties?.length ?? 0) },
        { label: 'Unusual Movement Indicators', value: String(obs.unusualFindings?.length ?? 0) },
      ]);
      if (obs.unusualFindings?.length > 0) {
        drawTable(
          doc,
          [
            { key: 'title', label: 'Pattern / Indicator', width: 145, bold: true },
            { key: 'severity', label: 'Severity', width: 62 },
            { key: 'description', label: 'Observation', width: 300 },
          ],
          obs.unusualFindings.map((f) => ({
            title: f.title,
            severity: { text: String(f.severity).toUpperCase(), color: getSeverityColor(f.severity), bold: true },
            description: f.description || f.evidence || '—',
          }))
        );
      }
    }

    if (has('evidence_references')) {
      renderEvidenceTable(doc, `${counter.next()}.`, payload.evidenceItems, tocEntries);
    }
  }

  // ============ COMPLETE INVESTIGATION REPORT ============
  if (payload.reportType === 'complete_investigation') {
    const co = payload.caseOverview || {};
    if (has('investigation_overview')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Investigation Overview', tocEntries);
      drawKeyValueGrid(doc, [
        { label: 'Case ID', value: co.caseId },
        { label: 'Case Status / Priority', value: `${co.status}  |  ${co.priority}` },
        { label: 'Lead Investigator', value: co.createdByName || 'Investigator' },
        { label: 'Networks', value: (co.blockchainNetworks || []).join(', ').toUpperCase() },
        { label: 'Created Date', value: formatReadableDate(co.createdAt) },
        { label: 'Last Updated', value: formatReadableDate(co.updatedAt) },
      ]);
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(COLORS.muted).text('CASE DESCRIPTION');
      doc.font('Helvetica').fontSize(8.6).fillColor(COLORS.body).text(sanitizePdfText(co.description), PAGE_MARGIN, doc.y + 2, { width: CONTENT_WIDTH });
      doc.moveDown(0.4);
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(COLORS.muted).text('INVESTIGATION OBJECTIVE');
      doc.font('Helvetica').fontSize(8.6).fillColor(COLORS.body).text(sanitizePdfText(co.investigationObjective), PAGE_MARGIN, doc.y + 2, { width: CONTENT_WIDTH });
      doc.moveDown(0.4);
    }

    if (has('wallet_profile') || has('risk_assessment')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Wallet Analysis & Risk Comparison', tocEntries);
      drawWalletRiskComparisonChart(doc, payload.wallets || []);
      drawTable(
        doc,
        [
          { key: 'address', label: 'Wallet Address', width: 138 },
          { key: 'chain', label: 'Net', width: 48 },
          { key: 'label', label: 'Case Label', width: 88 },
          { key: 'risk', label: 'Risk Score', width: 82 },
          { key: 'txCount', label: 'Txs', width: 42, align: 'right' },
          { key: 'indicators', label: 'Indicators', width: 109 },
        ],
        (payload.wallets || []).map((w) => ({
          address: w.explorerUrl ? { text: shortAddr(w.walletAddress, 9, 6), link: w.explorerUrl } : shortAddr(w.walletAddress, 9, 6),
          chain: String(w.blockchain || '').toUpperCase().slice(0, 5),
          label: w.investigationLabel || 'Wallet',
          risk: w.riskScore !== null ? { text: `${w.riskScore}/100 (${w.riskCategory})`, color: getRiskColor(w.riskCategory), bold: true } : 'Not Analyzed',
          txCount: w.totalTransactions !== null ? String(w.totalTransactions) : 'N/A',
          indicators: w.indicators?.length ? w.indicators.slice(0, 2).map((i) => i.title).join(', ') : 'None flagged',
        })),
        { emptyText: 'No wallets attached to this case.' }
      );
    }

    if (has('evidence_references')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Transaction Evidence', tocEntries);
      drawTable(
        doc,
        [
          { key: 'evId', label: 'Ev ID', width: 52, bold: true },
          { key: 'hash', label: 'Transaction Hash', width: 96 },
          { key: 'chain', label: 'Net', width: 38 },
          { key: 'from', label: 'Sender', width: 72 },
          { key: 'to', label: 'Receiver', width: 72 },
          { key: 'value', label: 'Value', width: 62, align: 'right' },
          { key: 'date', label: 'Timestamp', width: 60 },
          { key: 'source', label: 'Source', width: 55 },
        ],
        (payload.transactions || []).map((tx) => ({
          evId: tx.evidenceId,
          hash: tx.explorerUrl ? { text: shortAddr(tx.transactionHash, 6, 4), link: tx.explorerUrl } : shortAddr(tx.transactionHash, 6, 4),
          chain: String(tx.blockchain || '').toUpperCase().slice(0, 4),
          from: shortAddr(tx.fromAddress, 5, 3),
          to: shortAddr(tx.toAddress, 5, 3),
          value: tx.value !== null ? `${tx.value} ${tx.assetSymbol}` : 'N/A',
          date: tx.timestamp ? tx.timestamp.slice(0, 10) : 'N/A',
          source: tx.detailsAvailable ? 'Retrieved' : 'Ref Only',
        })),
        { emptyText: 'No transaction evidence attached to this case.' }
      );
      if (Array.isArray(payload.evidenceItems) && payload.evidenceItems.length > 0) {
        renderEvidenceTable(doc, `${counter.next()}.`, payload.evidenceItems, tocEntries);
      }
    }

    if (has('fund_flow_visualization')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Fund Flow Analysis', tocEntries);
      if (payload.primaryFlowGraph) {
        drawFundFlowDiagram(
          doc,
          payload.primaryFlowGraph,
          'Primary Linked Fund Flow Trace',
          `Trace Ref: ${payload.primaryFlowGraph.traceId}`
        );
      }
      drawTable(
        doc,
        [
          { key: 'traceId', label: 'Trace ID', width: 105, bold: true },
          { key: 'source', label: 'Source Wallet', width: 112 },
          { key: 'dest', label: 'Destination', width: 112 },
          { key: 'hops', label: 'Depth', width: 42, align: 'center' },
          { key: 'paths', label: 'Paths', width: 42, align: 'right' },
          { key: 'nodes', label: 'Nodes', width: 42, align: 'right' },
          { key: 'date', label: 'Date', width: 52 },
        ],
        (payload.fundFlows || []).map((ff) => ({
          traceId: shortAddr(ff.traceId, 8, 5),
          source: shortAddr(ff.sourceWallet, 7, 5),
          dest: ff.destinationWallet ? shortAddr(ff.destinationWallet, 7, 5) : 'Open-ended',
          hops: String(ff.maxHops ?? 'N/A'),
          paths: String(ff.pathCount),
          nodes: String(ff.nodeCount),
          date: ff.generatedAt ? ff.generatedAt.slice(0, 10) : 'N/A',
        })),
        { emptyText: 'No fund flow traces linked to this case.' }
      );
    }

    if (has('network_relationship_graph')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Network Relationship Analysis', tocEntries);
      if (payload.networkGraph) {
        drawNetworkGraph(
          doc,
          payload.networkGraph,
          'Investigation Network Relationship Graph',
          payload.networkGraph.source
        );
      }
      drawTable(
        doc,
        [
          { key: 'root', label: 'Root Wallet', width: 145 },
          { key: 'depth', label: 'Depth', width: 50, align: 'center' },
          { key: 'connected', label: 'Connected', width: 70, align: 'right' },
          { key: 'shared', label: 'Shared CPs', width: 75, align: 'right' },
          { key: 'repeated', label: 'Repeated', width: 72, align: 'right' },
          { key: 'patterns', label: 'Patterns', width: 95, align: 'right' },
        ],
        (payload.relationshipSummary || []).map((r) => ({
          root: shortAddr(r.rootWalletAddress, 10, 6),
          depth: String(r.analysisDepth),
          connected: String(r.connectedWallets),
          shared: String(r.sharedCounterparties),
          repeated: String(r.repeatedRelationships),
          patterns: String(r.detectedPatterns),
        })),
        { emptyText: 'No relationship analyses linked to this case.' }
      );
    }

    if (has('suspicious_activity_indicators')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Risk Indicator Summary [Automated Findings]', tocEntries);
      drawTable(
        doc,
        [
          { key: 'name', label: 'Indicator Name', width: 120, bold: true },
          { key: 'wallet', label: 'Associated Wallet', width: 100 },
          { key: 'severity', label: 'Severity', width: 55 },
          { key: 'ref', label: 'Evidence Ref', width: 76 },
          { key: 'exp', label: 'Explanation', width: 156 },
        ],
        (payload.riskIndicatorSummary || []).map((ri) => ({
          name: ri.indicatorName,
          wallet: shortAddr(ri.walletAddress, 6, 4),
          severity: { text: String(ri.severity || 'low').toUpperCase(), color: getSeverityColor(ri.severity), bold: true },
          ref: shortAddr(ri.evidenceReference, 6, 4),
          exp: ri.explanation || '—',
        })),
        { emptyText: 'No risk indicators surfaced across attached wallets.' }
      );
    }

    if (has('investigator_notes')) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Investigator Notes [User-Entered Observations]', tocEntries);
      const notes = payload.notes || [];
      if (notes.length === 0) {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(COLORS.muted).text('No active notes recorded.');
      } else {
        notes.forEach((n) => {
          const isSystem = n.authorType === 'system';
          drawCalloutBox(
            doc,
            `${n.noteId}  |  ${n.category}  |  [${isSystem ? 'AUTOMATED SYSTEM FINDING' : 'USER-ENTERED INVESTIGATOR NOTE'}]  —  ${n.createdByName} (${formatReadableDate(n.createdAt)})`,
            n.content,
            isSystem
              ? { bg: '#EFF6FF', border: '#93C5FD', titleColor: COLORS.blue }
              : { bg: COLORS.brandYellowSoft, border: COLORS.brandYellowBorder, titleColor: COLORS.brandAmberDark }
          );
        });
      }
    }

    if (Array.isArray(payload.activityLog) && payload.activityLog.length > 0) {
      drawSectionHeading(doc, `${counter.next()}.`, 'Investigation Activity Timeline', tocEntries);
      drawTable(
        doc,
        [
          { key: 'time', label: 'Timestamp UTC', width: 105 },
          { key: 'event', label: 'Event', width: 115, bold: true },
          { key: 'actor', label: 'Actor', width: 85 },
          { key: 'desc', label: 'Details', width: 202 },
        ],
        payload.activityLog.slice(0, 40).map((a) => ({
          time: formatReadableDate(a.timestamp || a.createdAt),
          event: a.eventType || a.action || 'Event',
          actor: a.actorName || 'Investigator',
          desc: a.description || '—',
        }))
      );
    }
  }

  renderMethodologyAndSources(doc, counter, payload, tocEntries, has);
}

/**
 * Render a complete multi-page PDF report to disk atomically and return its metadata + SHA-256 hash.
 */
async function renderReportPdf({ reportId, version, payload }) {
  const dir = ensureReportCenterDir();
  const safeId = String(reportId).replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${safeId}.pdf`;
  const finalPath = assertPathInsideStorage(path.join(dir, fileName));
  const tempPath = assertPathInsideStorage(path.join(dir, `.${safeId}-${Date.now()}.tmp`));

  const tocEntries = [];
  const includeToc = (payload.selectedSections || []).length >= 5;

  try {
    await new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: PAGE_MARGIN,
        bufferPages: true,
        info: {
          Title: sanitizePdfText(payload.title),
          Author: 'Wallet Risk Analyzer',
          Subject: sanitizePdfText(payload.reportTypeLabel),
          Keywords: 'blockchain, wallet risk, investigation, evidence-based',
          Creator: 'Wallet Risk Analyzer Advanced Report Center',
        },
      });

      const stream = fs.createWriteStream(tempPath);
      stream.on('finish', resolve);
      stream.on('error', reject);
      doc.on('error', reject);
      doc.pipe(stream);

      // Page 1: Cover Page
      renderCoverPage(doc, { reportId, version, payload });

      // Page 2 (optional): Table of Contents placeholder page
      let tocPageIndex = null;
      if (includeToc) {
        doc.addPage();
        tocPageIndex = doc.bufferedPageRange().count - 1;
        doc.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink).text('Table of Contents', PAGE_MARGIN, 60);
        doc.moveTo(PAGE_MARGIN, 84).lineTo(PAGE_MARGIN + CONTENT_WIDTH, 84).strokeColor(COLORS.brandYellow).lineWidth(2).stroke();
      }

      // Body sections
      doc.addPage();
      renderReportBody(doc, payload, tocEntries);

      // Backfill Table of Contents with accurate page numbers
      const range = doc.bufferedPageRange();
      if (tocPageIndex !== null) {
        doc.switchToPage(range.start + tocPageIndex);
        let ty = 104;
        tocEntries.forEach((entry) => {
          if (ty > FOOTER_SAFE_Y - 24) return;
          doc.font('Helvetica').fontSize(10).fillColor(COLORS.body).text(sanitizePdfText(entry.label), PAGE_MARGIN + 4, ty, { width: CONTENT_WIDTH - 60, lineBreak: false, ellipsis: true });
          doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.ink).text(`Page ${entry.page}`, PAGE_MARGIN + CONTENT_WIDTH - 52, ty, { width: 52, align: 'right', lineBreak: false });
          doc.moveTo(PAGE_MARGIN + 4, ty + 16).lineTo(PAGE_MARGIN + CONTENT_WIDTH, ty + 16).strokeColor(COLORS.borderLight).lineWidth(0.5).stroke();
          ty += 24;
        });
      }

      // Add Running Headers (pages 2+) and Footers (all pages)
      for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        // Subtle top bar on inner pages
        if (i > range.start) {
          doc.rect(0, 0, 595.28, 4).fillColor(COLORS.brandYellow).fill();
          doc
            .font('Helvetica')
            .fontSize(7)
            .fillColor(COLORS.muted)
            .text(`${sanitizePdfText(payload.reportTypeLabel)}  |  ${reportId} (v${version})`, PAGE_MARGIN, 18, {
              width: CONTENT_WIDTH,
              align: 'right',
              lineBreak: false,
            });
        }

        // Footer divider & page numbers
        const footY = 804;
        doc
          .moveTo(PAGE_MARGIN, footY - 6)
          .lineTo(PAGE_MARGIN + CONTENT_WIDTH, footY - 6)
          .strokeColor(COLORS.borderLight)
          .lineWidth(0.5)
          .stroke();
        doc
          .font('Helvetica')
          .fontSize(7.2)
          .fillColor(COLORS.muted)
          .text(
            `Wallet Risk Analyzer  •  Academic Prototype  •  ${reportId} v${version}  •  Generated ${formatReadableDate(payload.generatedAt)}`,
            PAGE_MARGIN,
            footY,
            { width: CONTENT_WIDTH - 80, align: 'left', lineBreak: false }
          );
        doc
          .font('Helvetica-Bold')
          .fontSize(7.2)
          .fillColor(COLORS.ink)
          .text(`Page ${i - range.start + 1} of ${range.count}`, PAGE_MARGIN + CONTENT_WIDTH - 75, footY, {
            width: 75,
            align: 'right',
            lineBreak: false,
          });
      }

      doc.end();
    });

    // Atomically move temp file into final destination
    fs.renameSync(tempPath, finalPath);

    const stats = fs.statSync(finalPath);
    const sha256Hash = await computeFileSha256(finalPath);

    return {
      fileName,
      filePath: finalPath,
      fileSizeBytes: stats.size,
      sha256Hash,
    };
  } catch (err) {
    // Clean up any incomplete temp or partial file
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

module.exports = {
  renderReportPdf,
  computeFileSha256,
  assertPathInsideStorage,
  ensureReportCenterDir,
};
