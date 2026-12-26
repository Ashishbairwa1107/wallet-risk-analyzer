const request = require('supertest');
const fs = require('fs');
const app = require('../src/app');
const User = require('../src/models/User');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');
const XAIExplanation = require('../src/models/XAIExplanation');
const Report = require('../src/models/Report');
const EvidenceIntegrityRecord = require('../src/models/EvidenceIntegrityRecord');
const { clearRiskHeatmapCache, computeIntensityIndex } = require('../src/services/riskHeatmapService');

const WALLET_A = '0x1111111111111111111111111111111111111111';
const WALLET_B = '0x2222222222222222222222222222222222222222';
const WALLET_C = '0x3333333333333333333333333333333333333333';
const WALLET_POLY = '0x4444444444444444444444444444444444444444';
const HASH_SHARED = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const HASH_1 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const HASH_2 = '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
const HASH_3 = '0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';
const HASH_4 = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const HASH_POLY = '0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
const HASH_TZ = '0x1212121212121212121212121212121212121212121212121212121212121212';

async function registerAndLogin(email = 'heatmap@example.com', fullName = 'Heatmap Tester') {
  const regRes = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  expect(regRes.status).toBe(201);
  const user = await User.findOne({ email });
  return { token: regRes.body.token, user };
}

async function seedFixture(userId) {
  const analysisA = await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_A,
    blockchain: 'ethereum',
    riskScore: 82,
    riskLevel: 'CRITICAL',
    riskCategory: 'Critical',
    analysisSource: 'live',
    mlStatus: 'unavailable',
    totalTransactions: 5,
    incomingTransactions: 2,
    outgoingTransactions: 3,
    incomingValue: 4,
    outgoingValue: 18,
    averageTransactionValue: 4.4,
    uniqueCounterparties: 2,
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
  });

  const analysisB = await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_B,
    blockchain: 'ethereum',
    riskScore: 22,
    riskLevel: 'LOW',
    riskCategory: 'Low',
    analysisSource: 'live',
    mlStatus: 'trained_model',
    totalTransactions: 2,
    incomingTransactions: 1,
    outgoingTransactions: 1,
    incomingValue: 10,
    outgoingValue: 2,
    averageTransactionValue: 6,
    uniqueCounterparties: 2,
    createdAt: new Date('2026-12-02T12:00:00.000Z'),
  });

  const analysisPoly = await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_POLY,
    blockchain: 'polygon',
    riskScore: 45,
    riskLevel: 'MEDIUM',
    riskCategory: 'Medium',
    analysisSource: 'live',
    mlStatus: 'unavailable',
    totalTransactions: 1,
    incomingTransactions: 1,
    outgoingTransactions: 0,
    incomingValue: 500,
    outgoingValue: 0,
    averageTransactionValue: 500,
    uniqueCounterparties: 1,
    createdAt: new Date('2026-12-03T12:00:00.000Z'),
  });

  // Transactions for Wallet A (including HASH_SHARED sent to Wallet B + rapid transfers + large tx)
  await Transaction.create([
    {
      analysisId: analysisA._id,
      transactionHash: HASH_SHARED,
      fromAddress: WALLET_A,
      toAddress: WALLET_B,
      value: 10,
      timestamp: new Date('2026-12-01T10:00:00.000Z'),
      blockNumber: 100,
      direction: 'outgoing',
      status: 'confirmed',
      flaggedCounterparty: true,
      counterpartyLabel: 'Flagged Test Relay',
    },
    {
      analysisId: analysisA._id,
      transactionHash: HASH_1,
      fromAddress: WALLET_A,
      toAddress: WALLET_C,
      value: 1,
      timestamp: new Date('2026-12-01T10:05:00.000Z'),
      blockNumber: 101,
      direction: 'outgoing',
      status: 'confirmed',
    },
    {
      analysisId: analysisA._id,
      transactionHash: HASH_2,
      fromAddress: WALLET_A,
      toAddress: WALLET_C,
      value: 1,
      timestamp: new Date('2026-12-02T11:00:00.000Z'),
      blockNumber: 102,
      direction: 'outgoing',
      status: 'confirmed',
    },
    {
      analysisId: analysisA._id,
      transactionHash: HASH_3,
      fromAddress: WALLET_C,
      toAddress: WALLET_A,
      value: 2,
      timestamp: new Date('2026-12-03T09:00:00.000Z'),
      blockNumber: 103,
      direction: 'incoming',
      status: 'confirmed',
    },
    {
      analysisId: analysisA._id,
      transactionHash: HASH_4,
      fromAddress: WALLET_A,
      toAddress: WALLET_C,
      value: 25,
      timestamp: new Date('2026-12-04T15:00:00.000Z'),
      blockNumber: 104,
      direction: 'outgoing',
      status: 'confirmed',
    },
    // Duplicate cross-analysis transaction (HASH_SHARED viewed from Wallet B as incoming)
    {
      analysisId: analysisB._id,
      transactionHash: HASH_SHARED,
      fromAddress: WALLET_A,
      toAddress: WALLET_B,
      value: 10,
      timestamp: new Date('2026-12-01T10:00:00.000Z'),
      blockNumber: 100,
      direction: 'incoming',
      status: 'confirmed',
    },
    // Timezone boundary tx: 2026-12-05T21:00:00Z = 2026-12-06 02:30 IST (Asia/Kolkata)
    {
      analysisId: analysisB._id,
      transactionHash: HASH_TZ,
      fromAddress: WALLET_B,
      toAddress: WALLET_C,
      value: 2,
      timestamp: new Date('2026-12-05T21:00:00.000Z'),
      blockNumber: 105,
      direction: 'outgoing',
      status: 'confirmed',
    },
    // Polygon transaction (separate asset: POL, never mixed with ETH)
    {
      analysisId: analysisPoly._id,
      transactionHash: HASH_POLY,
      fromAddress: WALLET_C,
      toAddress: WALLET_POLY,
      value: 500,
      timestamp: new Date('2026-12-03T12:00:00.000Z'),
      blockNumber: 200,
      direction: 'incoming',
      status: 'confirmed',
    },
  ]);

  // Real ML-based XAIExplanation (for Wallet B only)
  await XAIExplanation.create({
    userId,
    walletAnalysisId: analysisB._id,
    walletAddress: WALLET_B,
    blockchain: 'ethereum',
    riskScore: 22,
    riskCategory: 'Low',
    riskLevel: 'LOW',
    modelName: 'elliptic-rf-test',
    modelVersion: '1.0.0',
    explanationMethod: 'SHAP TreeExplainer',
    explanationStatus: 'success',
    mlModelAvailable: true,
    isRuleBasedFallback: false,
    topRiskFactors: [{ feature: 'tx_count', featureLabel: 'Transaction Count' }],
    analysisTimestamp: new Date('2026-12-02T12:00:00.000Z'),
  });

  // Shared counterparty relationship record
  await WalletRelationshipAnalysis.create({
    userId,
    rootWalletAddress: WALLET_A,
    blockchain: 'ethereum',
    analysisDepth: 2,
    overviewMetrics: { connectedWalletsCount: 2 },
    sharedCounterparties: [{ sharedCounterparty: WALLET_C }],
    networkSummary: { summary: 'Test cluster fixture' },
    dataCoverage: { partial: false },
  });

  return { analysisA, analysisB, analysisPoly };
}

describe('Risk Heatmap & Suspicious Activity Intelligence API', () => {
  beforeEach(() => {
    clearRiskHeatmapCache();
  });

  it('requires authentication for all risk-heatmap endpoints', async () => {
    const endpoints = [
      '/api/risk-heatmap/overview',
      '/api/risk-heatmap/time',
      '/api/risk-heatmap/volume',
      '/api/risk-heatmap/wallets',
      '/api/risk-heatmap/clusters',
      '/api/risk-heatmap/anomalies',
      '/api/risk-heatmap/cell-details',
      '/api/risk-heatmap/export/csv',
    ];
    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
    }
    const pdfRes = await request(app).post('/api/risk-heatmap/export/pdf').send({});
    expect(pdfRes.status).toBe(401);
  });

  it('isolates data per user (user2 sees 0 wallets/txs from user1)', async () => {
    const u1 = await registerAndLogin('owner@example.com');
    const u2 = await registerAndLogin('other@example.com');
    await seedFixture(u1.user._id);

    const res1 = await request(app)
      .get('/api/risk-heatmap/overview')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(res1.status).toBe(200);
    expect(res1.body.stats.totalWalletsAnalyzed).toBe(3);

    const res2 = await request(app)
      .get('/api/risk-heatmap/overview')
      .set('Authorization', `Bearer ${u2.token}`);
    expect(res2.status).toBe(200);
    expect(res2.body.stats.totalWalletsAnalyzed).toBe(0);
    expect(res2.body.stats.totalTransactionsAnalyzed).toBe(0);
    expect(res2.body.dataCoverage.hasData).toBe(false);
  });

  it('deduplicates cross-analysis shared transactions and separates assets (ETH vs POL)', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/overview')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    // 8 inserted rows, 1 duplicate HASH_SHARED => 7 unique transactions
    expect(res.body.stats.totalTransactionsAnalyzed).toBe(7);
    expect(res.body.dataCoverage.duplicateTransactionsRemoved).toBe(1);
    expect(res.body.stats.highRiskWallets).toBe(1);
    expect(res.body.stats.criticalRiskWallets).toBe(1);
    expect(res.body.stats.highestObservedRiskScore).toBe(82);

    // Separate assets
    expect(res.body.volumeByAsset).toHaveProperty('ETH');
    expect(res.body.volumeByAsset).toHaveProperty('POL');
    expect(res.body.volumeByAsset.POL.total).toBe(500);
    // 10 (HASH_SHARED deduped once) + 1 + 1 + 2 + 25 + 2 = 41 ETH
    expect(res.body.volumeByAsset.ETH.total).toBe(41);
  });

  it('aggregates time-based heatmap accurately and respects timezone boundaries', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const utcRes = await request(app)
      .get('/api/risk-heatmap/time?interval=day&timezone=UTC')
      .set('Authorization', `Bearer ${token}`);
    expect(utcRes.status).toBe(200);
    const utcDec5 = utcRes.body.periods.find((p) => p.periodKey === '2026-12-05');
    expect(utcDec5).toBeDefined();
    expect(utcDec5.txCount).toBe(1);
    expect(utcRes.body.hourDayMatrix).toHaveLength(168);

    const istRes = await request(app)
      .get('/api/risk-heatmap/time?interval=day&timezone=Asia/Kolkata')
      .set('Authorization', `Bearer ${token}`);
    expect(istRes.status).toBe(200);
    // 2026-12-05T21:00Z becomes 2026-12-06 02:30 IST
    const istDec6 = istRes.body.periods.find((p) => p.periodKey === '2026-12-06');
    expect(istDec6).toBeDefined();
    expect(istDec6.txCount).toBe(1);
  });

  it('keeps assets separate in volume heatmap and applies baseline spike rules honestly', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/volume?interval=day')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const eth = res.body.assets.find((a) => a.assetSymbol === 'ETH');
    const pol = res.body.assets.find((a) => a.assetSymbol === 'POL');
    expect(eth).toBeDefined();
    expect(pol).toBeDefined();
    expect(eth.baseline.available).toBe(true);
    expect(eth.largeTxPeriodCount).toBeGreaterThanOrEqual(1);
    // POL has only 1 active bucket -> baseline MUST be unavailable
    expect(pol.baseline.available).toBe(false);
    expect(pol.spikeCount).toBe(0);
  });

  it('supports minAmount/maxAmount/direction/blockchain/date filters consistently', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/overview?blockchain=ethereum&direction=outgoing&minAmount=10')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    // HASH_SHARED (10 ETH out) and HASH_4 (25 ETH out)
    expect(res.body.stats.totalTransactionsAnalyzed).toBe(2);

    const badRange = await request(app)
      .get('/api/risk-heatmap/overview?minAmount=50&maxAmount=10')
      .set('Authorization', `Bearer ${token}`);
    expect(badRange.status).toBe(400);
  });

  it('returns individual wallet risk scores and keeps missing periods distinct from zero', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/wallets?metric=avgRiskScore&sortBy=riskScore&sortOrder=desc&limit=2&page=1')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.wallets).toHaveLength(2);
    expect(res.body.pagination.total).toBe(3);
    expect(res.body.wallets[0].walletAddress).toBe(WALLET_A);
    expect(res.body.wallets[0].latestRiskScore).toBe(82);

    const missingCell = res.body.wallets[0].cells.find((c) => c.periodKey === '2026-12-05');
    expect(missingCell).toBeDefined();
    expect(missingCell.hasData).toBe(false);
    expect(missingCell.value).toBeNull();
  });

  it('builds relationship clusters without double-counting transactions or sharing peer risk scores', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/clusters?blockchain=ethereum')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.clusters.length).toBeGreaterThanOrEqual(1);
    const cluster = res.body.clusters[0];
    // WALLET_C has no WalletAnalysis so its own riskScore MUST stay null (never inherited from A/B)
    const walletC = cluster.memberWallets.find((m) => m.address === WALLET_C);
    expect(walletC).toBeDefined();
    expect(walletC.hasOwnAssessment).toBe(false);
    expect(walletC.riskScore).toBeNull();
    // Deduplicated ETH tx count across cluster <= 6 unique ETH txs
    expect(cluster.uniqueTransactionCount).toBeLessThanOrEqual(6);
  });

  it('separates ML-based, rule-based, and persisted label anomaly categories', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/anomalies?interval=day')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.summaryByMethod.ml_based).toBe(1);
    expect(res.body.summaryByMethod.rule_based).toBeGreaterThanOrEqual(1);
    expect(res.body.summaryByMethod.persisted_risk_label).toBeGreaterThanOrEqual(1);
    const mlCat = res.body.categories.find((c) => c.id === 'ml_risk_indicator');
    expect(mlCat.supported).toBe(true);
    expect(mlCat.totalEvents).toBe(1);
  });

  it('supports cell drill-down with pagination and cross-module links', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const res = await request(app)
      .get('/api/risk-heatmap/cell-details?dimension=time&periodKey=2026-12-01&interval=day&page=1&limit=1')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(2);
    expect(res.body.transactions).toHaveLength(1);
    expect(res.body.transactions[0].links).toHaveProperty('walletProfile');
    expect(res.body.transactions[0].links).toHaveProperty('networkVisualization');
    expect(res.body.transactions[0].links).toHaveProperty('fundFlow');
    expect(res.body.transactions[0].links).toHaveProperty('transactionTimeline');
  });

  it('exports CSV and PDF with SHA-256 Evidence Integrity registration', async () => {
    const { token, user } = await registerAndLogin();
    await seedFixture(user._id);

    const csvRes = await request(app)
      .get('/api/risk-heatmap/export/csv?section=summary')
      .set('Authorization', `Bearer ${token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('TIME-BASED RISK HEATMAP');
    expect(csvRes.text).toContain('TRANSACTION VOLUME HEATMAP');

    const pdfRes = await request(app)
      .post('/api/risk-heatmap/export/pdf')
      .set('Authorization', `Bearer ${token}`)
      .send({ section: 'summary', registerIntegrity: true });
    expect(pdfRes.status).toBe(201);
    expect(pdfRes.body.sha256Hash).toMatch(/^[a-f0-9]{64}$/);
    expect(pdfRes.body.evidenceId).toMatch(/^EVID-/);

    const reportDoc = await Report.findOne({ reportId: pdfRes.body.report.reportId });
    expect(reportDoc).not.toBeNull();
    expect(reportDoc.reportType).toBe('risk_heatmap');
    expect(fs.existsSync(reportDoc.filePath)).toBe(true);

    const evidDoc = await EvidenceIntegrityRecord.findOne({ evidenceId: pdfRes.body.evidenceId });
    expect(evidDoc).not.toBeNull();
    expect(evidDoc.originalHash).toBe(pdfRes.body.sha256Hash);

    // Clean up generated test PDF
    fs.unlinkSync(reportDoc.filePath);
  });

  it('excludes missing risk score component rather than treating it as zero in composite index', () => {
    const withNullRisk = computeIntensityIndex({
      txCount: 10,
      maxTxCount: 10,
      avgRiskScore: null,
      anomalyCount: 0,
      maxAnomalyCount: 0,
      volumeRatio: null,
    });
    expect(withNullRisk.components.riskScore).toBeNull();
    expect(withNullRisk.usedWeights.riskScore).toBeUndefined();
    expect(withNullRisk.index).toBe(50);
  });
});
