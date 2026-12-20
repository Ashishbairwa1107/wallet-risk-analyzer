const fs = require('fs');
const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const Report = require('../src/models/Report');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const InvestigationCase = require('../src/models/InvestigationCase');
const XAIExplanation = require('../src/models/XAIExplanation');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');

const WALLET_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const WALLET_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const WALLET_C = '0xcccccccccccccccccccccccccccccccccccccccc';
const WALLET_D = '0xdddddddddddddddddddddddddddddddddddddddd';
const TX_HASH_1 = '0x1111111111111111111111111111111111111111111111111111111111111111';
const TX_HASH_2 = '0x2222222222222222222222222222222222222222222222222222222222222222';

function binaryParser(res, cb) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('Advanced Report Center API', () => {
  const cleanupPaths = [];

  afterEach(() => {
    while (cleanupPaths.length > 0) {
      const p = cleanupPaths.pop();
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
    }
  });

  async function seedUserWithData(email = 'investigator@example.com') {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Lead Investigator',
      email,
      password: 'Password123',
    });
    const token = reg.body.token;
    const userId = reg.body.user.id || reg.body.user._id;

    // 1. Wallet Analysis A (with transactions, XAI explanation, relationship analysis)
    const wa = await WalletAnalysis.create({
      userId,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 72,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      confidence: null,
      analysisSource: 'live',
      totalTransactions: 3,
      incomingTransactions: 2,
      outgoingTransactions: 1,
      incomingValue: 4.5,
      outgoingValue: 2.1,
      averageTransactionValue: 2.2,
      uniqueCounterparties: 2,
      suspiciousIndicators: [
        {
          id: 'ind-burst',
          title: 'Rapid Outbound Burst',
          severity: 'high',
          description: 'Multiple transfers occurred within a short window.',
          evidence: '2 transfers within 15 minutes',
        },
      ],
      analysisPeriod: {
        firstTransactionDate: '2026-01-01T10:00:00.000Z',
        lastTransactionDate: '2026-01-10T10:00:00.000Z',
        windowDays: 9,
      },
      timeline: [
        { date: '2026-01-01', txCount: 1, incomingCount: 1, outgoingCount: 0, volumeEth: 2.0 },
        { date: '2026-01-05', txCount: 1, incomingCount: 1, outgoingCount: 0, volumeEth: 2.5 },
        { date: '2026-01-10', txCount: 1, incomingCount: 0, outgoingCount: 1, volumeEth: 2.1 },
      ],
      modelVersion: 'rule-based-baseline-v1',
      mlStatus: 'disabled',
    });

    await Transaction.insertMany([
      {
        analysisId: wa._id,
        transactionHash: TX_HASH_1,
        fromAddress: WALLET_B,
        toAddress: WALLET_A,
        value: 2.0,
        timestamp: new Date('2026-01-01T10:00:00.000Z'),
        blockNumber: 19000001,
        direction: 'incoming',
        status: 'confirmed',
      },
      {
        analysisId: wa._id,
        transactionHash: TX_HASH_2,
        fromAddress: WALLET_A,
        toAddress: WALLET_C,
        value: 2.1,
        timestamp: new Date('2026-01-10T10:00:00.000Z'),
        blockNumber: 19000500,
        direction: 'outgoing',
        status: 'confirmed',
      },
    ]);

    await XAIExplanation.create({
      userId,
      walletAnalysisId: wa._id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 72,
      riskCategory: 'High',
      riskLevel: 'HIGH',
      modelName: 'rule-based-behavioral-baseline',
      modelVersion: 'rule-based-baseline-v1',
      explanationMethod: 'rule-based-attribution',
      explanationStatus: 'rule_based_fallback',
      isRuleBasedFallback: true,
      featureContributions: [
        { featureName: 'outgoing_ratio', displayName: 'Outgoing Velocity Ratio', contribution: 0.31, value: 0.85 },
        { featureName: 'account_age', displayName: 'Account Age Score', contribution: -0.12, value: 120 },
      ],
    });

    const rel = await WalletRelationshipAnalysis.create({
      userId,
      rootWalletAddress: WALLET_A,
      blockchain: 'ethereum',
      analysisDepth: 2,
      overviewMetrics: {
        connectedWallets: 2,
        sharedCounterparties: 1,
        repeatedRelationships: 1,
        detectedRelationshipPatterns: 1,
      },
      connectedWallets: [
        { walletAddress: WALLET_B, riskScore: 25, riskCategory: 'Low' },
        { walletAddress: WALLET_C, riskScore: 68, riskCategory: 'High' },
      ],
      relationshipEdges: [
        { source: WALLET_B, target: WALLET_A, txCount: 1, totalValue: 2.0 },
        { source: WALLET_A, target: WALLET_C, txCount: 1, totalValue: 2.1 },
      ],
    });

    // 2. Fund Flow Trace
    const trace = await FundFlowTrace.create({
      userId,
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_D,
      blockchain: 'ethereum',
      filters: { maxHops: 3, minimumValue: 0, traceDirection: 'outgoing' },
      nodes: [
        { id: WALLET_A, label: WALLET_A, hop: 0, riskScore: 72 },
        { id: WALLET_C, label: WALLET_C, hop: 1, riskScore: 68 },
        { id: WALLET_D, label: WALLET_D, hop: 2, riskScore: 18 },
      ],
      edges: [
        { from: WALLET_A, to: WALLET_C, txHash: TX_HASH_2, value: 2.1, assetSymbol: 'ETH', timestamp: '2026-01-10T10:00:00.000Z', hop: 1 },
        { from: WALLET_C, to: WALLET_D, txHash: '0x3333333333333333333333333333333333333333333333333333333333333333', value: 1.9, assetSymbol: 'ETH', timestamp: '2026-01-11T10:00:00.000Z', hop: 2 },
      ],
      paths: [
        {
          wallets: [WALLET_A, WALLET_C, WALLET_D],
          hopCount: 2,
          transactions: [
            { from: WALLET_A, to: WALLET_C, txHash: TX_HASH_2, value: 2.1, assetSymbol: 'ETH', timestamp: '2026-01-10T10:00:00.000Z' },
            { from: WALLET_C, to: WALLET_D, txHash: '0x3333333333333333333333333333333333333333333333333333333333333333', value: 1.9, assetSymbol: 'ETH', timestamp: '2026-01-11T10:00:00.000Z' },
          ],
        },
      ],
      unusualMovements: {
        findings: [
          { title: 'Rapid Pass-Through', severity: 'medium', description: 'Sequential transfers within 24 hours.' },
        ],
        insufficientDataNotices: [],
      },
      dataCoverage: { partialHistory: false },
    });

    // 3. Investigation Case
    const invCase = await InvestigationCase.create({
      caseId: 'WRA-2026-0101',
      userId,
      createdByName: 'Lead Investigator',
      title: 'Multi-Hop Transfer Review',
      description: 'Reviewing rapid outbound transfers from Wallet A through intermediate addresses.',
      investigationObjective: 'Document transaction references and graph connectivity.',
      blockchainNetworks: ['ethereum'],
      priority: 'High',
      status: 'In Progress',
      wallets: [
        {
          walletAddress: WALLET_A,
          blockchain: 'ethereum',
          investigationLabel: 'Primary Wallet',
          linkedAnalysisId: wa._id,
          addedBy: userId,
        },
      ],
      transactions: [
        {
          transactionHash: TX_HASH_2,
          blockchain: 'ethereum',
          fromAddress: WALLET_A,
          toAddress: WALLET_C,
          value: 2.1,
          assetSymbol: 'ETH',
          timestamp: new Date('2026-01-10T10:00:00.000Z'),
          blockNumber: 19000500,
          status: 'confirmed',
          detailsAvailable: true,
          retrievalStatus: 'retrieved',
          providerSource: 'stored_test_record',
          addedBy: userId,
        },
      ],
      fundFlowReferences: [{ traceId: trace._id, addedBy: userId }],
      relationshipAnalysisReferences: [{ relationshipAnalysisId: rel._id, addedBy: userId }],
      notes: [
        {
          noteCode: 'NOTE-001',
          content: 'Analyst observation: verify counterparty C source funds manually.',
          category: 'Fund Flow Observation',
          authorType: 'investigator',
          createdBy: userId,
          createdByName: 'Lead Investigator',
        },
      ],
    });

    return { token, userId, wa, trace, rel, invCase };
  }

  test('lists real user-owned sources and enforces authentication', async () => {
    const unauth = await request(app).get('/api/reports/sources');
    expect(unauth.statusCode).toBe(401);

    const { token } = await seedUserWithData('sources@example.com');
    const res = await request(app)
      .get('/api/reports/sources')
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.walletAnalyses).toHaveLength(1);
    expect(res.body.transactions.length).toBeGreaterThanOrEqual(2);
    expect(res.body.fundFlowTraces).toHaveLength(1);
    expect(res.body.investigationCases).toHaveLength(1);
  });

  test('generates all four report types as valid multi-page PDFs with SHA-256 hashes', async () => {
    const { token, wa, trace, invCase } = await seedUserWithData('all4@example.com');

    const requests = [
      {
        reportType: 'wallet_analysis',
        sourceId: wa._id.toString(),
        dateRange: { startDate: '2026-01-01', endDate: '2026-01-31' },
      },
      {
        reportType: 'transaction_analysis',
        sourceId: TX_HASH_1,
        blockchain: 'ethereum',
      },
      {
        reportType: 'fund_flow',
        sourceId: trace._id.toString(),
      },
      {
        reportType: 'complete_investigation',
        sourceId: invCase.caseId,
      },
    ];

    for (const payload of requests) {
      // Preview succeeds without writing PDF
      const prevRes = await request(app)
        .post('/api/reports/preview')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(prevRes.statusCode).toBe(200);
      expect(prevRes.body.preview.reportType).toBe(payload.reportType);
      expect(prevRes.body.preview.evidenceItems.length).toBeGreaterThan(0);

      // Generate PDF
      const genRes = await request(app)
        .post('/api/reports/generate')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(genRes.statusCode).toBe(201);
      const report = genRes.body.report;
      expect(report.status).toBe('completed');
      expect(report.sha256Hash).toMatch(/^[a-f0-9]{64}$/);
      expect(report.fileSizeBytes).toBeGreaterThan(1000);
      // Must NEVER expose internal server filePath
      expect(report.filePath).toBeUndefined();

      const dbRecord = await Report.findById(report.id).lean();
      expect(dbRecord).not.toBeNull();
      cleanupPaths.push(dbRecord.filePath);

      // Download & validate %PDF- header + matching SHA-256
      const dlRes = await request(app)
        .get(`/api/reports/${report.id}/download`)
        .set('Authorization', `Bearer ${token}`)
        .buffer(true)
        .parse(binaryParser);
      expect(dlRes.statusCode).toBe(200);
      expect(dlRes.headers['content-type']).toContain('application/pdf');
      expect(dlRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
      const actualHash = crypto.createHash('sha256').update(dlRes.body).digest('hex');
      expect(actualHash).toBe(report.sha256Hash);

      // Integrity verification endpoint
      const verifyRes = await request(app)
        .get(`/api/reports/${report.id}/verify`)
        .set('Authorization', `Bearer ${token}`);
      expect(verifyRes.statusCode).toBe(200);
      expect(verifyRes.body.verification.verified).toBe(true);
      expect(verifyRes.body.verification.status).toBe('intact');
    }

    // History returns all 4 reports
    const listRes = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.total).toBe(4);
    expect(listRes.body.stats.completed).toBe(4);
  });

  test('detects tampered PDF during SHA-256 verification and preserves versions on regenerate', async () => {
    const { token, wa } = await seedUserWithData('version@example.com');

    const v1Res = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ reportType: 'wallet_analysis', sourceId: wa._id.toString() });
    const v1 = v1Res.body.report;
    expect(v1.version).toBe(1);

    const v1Db = await Report.findById(v1.id).lean();
    cleanupPaths.push(v1Db.filePath);

    // Regenerate creates v2 and keeps v1 intact
    const v2Res = await request(app)
      .post(`/api/reports/${v1.id}/regenerate`)
      .set('Authorization', `Bearer ${token}`);
    expect(v2Res.statusCode).toBe(201);
    const v2 = v2Res.body.report;
    expect(v2.version).toBe(2);
    expect(v2.previousReportId).toBe(v1.reportId);

    const v2Db = await Report.findById(v2.id).lean();
    cleanupPaths.push(v2Db.filePath);

    // Both v1 and v2 remain in DB
    const listRes = await request(app)
      .get('/api/reports')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.body.total).toBe(2);

    // Simulate tampering with v1 file
    fs.appendFileSync(v1Db.filePath, '\n%tampered');
    const tamperedVerify = await request(app)
      .get(`/api/reports/${v1.id}/verify`)
      .set('Authorization', `Bearer ${token}`);
    expect(tamperedVerify.statusCode).toBe(200);
    expect(tamperedVerify.body.verification.verified).toBe(false);
    expect(tamperedVerify.body.verification.status).toBe('hash_mismatch');
  });

  test('blocks unauthorized access across users and rejects invalid report types', async () => {
    const owner = await seedUserWithData('owner2@example.com');
    const otherReg = await request(app).post('/api/auth/register').send({
      fullName: 'Other User',
      email: 'attacker@example.com',
      password: 'Password123',
    });
    const otherToken = otherReg.body.token;

    // Invalid reportType
    const badType = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ reportType: 'nonexistent', sourceId: owner.wa._id.toString() });
    expect(badType.statusCode).toBe(400);

    // Other user cannot generate report from owner's analysis
    const crossGen = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ reportType: 'wallet_analysis', sourceId: owner.wa._id.toString() });
    expect(crossGen.statusCode).toBe(403);

    // Owner generates report
    const genRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ reportType: 'wallet_analysis', sourceId: owner.wa._id.toString() });
    const report = genRes.body.report;
    const dbRec = await Report.findById(report.id).lean();
    cleanupPaths.push(dbRec.filePath);

    // Other user cannot read, verify, download, regenerate, or delete
    expect(
      (await request(app).get(`/api/reports/${report.id}`).set('Authorization', `Bearer ${otherToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).get(`/api/reports/${report.id}/download`).set('Authorization', `Bearer ${otherToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).get(`/api/reports/${report.id}/verify`).set('Authorization', `Bearer ${otherToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).post(`/api/reports/${report.id}/regenerate`).set('Authorization', `Bearer ${otherToken}`)).statusCode
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/reports/${report.id}`).set('Authorization', `Bearer ${otherToken}`)).statusCode
    ).toBe(403);

    // Owner can delete cleanly
    const delRes = await request(app)
      .delete(`/api/reports/${report.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.statusCode).toBe(200);
    expect(fs.existsSync(dbRec.filePath)).toBe(false);
  });

  test('handles missing/large transaction sets safely in PDF generation', async () => {
    const { token, wa } = await seedUserWithData('large@example.com');

    // Add 90 more transactions to test multi-page table breaks & large layout
    const bulkTxs = [];
    for (let i = 0; i < 90; i += 1) {
      const hex = i.toString(16).padStart(64, 'a');
      bulkTxs.push({
        analysisId: wa._id,
        transactionHash: `0x${hex}`,
        fromAddress: i % 2 === 0 ? WALLET_B : WALLET_A,
        toAddress: i % 2 === 0 ? WALLET_A : WALLET_C,
        value: Number(((i + 1) * 0.15).toFixed(4)),
        timestamp: new Date(Date.UTC(2026, 0, 1 + (i % 25), i % 24, 0, 0)),
        blockNumber: 19001000 + i,
        direction: i % 2 === 0 ? 'incoming' : 'outgoing',
        status: i % 11 === 0 ? 'failed' : 'confirmed',
      });
    }
    await Transaction.insertMany(bulkTxs);

    const genRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ reportType: 'wallet_analysis', sourceId: wa._id.toString() });

    expect(genRes.statusCode).toBe(201);
    const dbRec = await Report.findById(genRes.body.report.id).lean();
    cleanupPaths.push(dbRec.filePath);
    expect(genRes.body.report.fileSizeBytes).toBeGreaterThan(5000);
  });
});
