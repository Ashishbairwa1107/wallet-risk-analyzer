const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const User = require('../src/models/User');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const WalletBehavioralFingerprint = require('../src/models/WalletBehavioralFingerprint');
const BehavioralDeviation = require('../src/models/BehavioralDeviation');
const InvestigationCase = require('../src/models/InvestigationCase');
const { generateToken } = require('../src/utils/generateToken');
const { retrieveInvestigationEvidence } = require('../src/services/aiEvidenceRetrievalService');
const {
  calcJensenShannonDivergence,
  calcPsi,
  calcZScore,
  computeDeviationScore,
} = require('../src/services/behavioralFingerprintingService');

const WALLET_A = '0x1111111111111111111111111111111111111111';
const CP_1 = '0x2222222222222222222222222222222222222222';
const CP_2 = '0x3333333333333333333333333333333333333333';
const CP_NEW_1 = '0x4444444444444444444444444444444444444444';
const CP_NEW_2 = '0x5555555555555555555555555555555555555555';
const CP_NEW_3 = '0x6666666666666666666666666666666666666666';
const CP_NEW_4 = '0x7777777777777777777777777777777777777777';

async function createUser(email = 'analyst@example.com') {
  const user = await User.create({
    fullName: 'Test Analyst',
    email,
    password: 'Password123!',
    role: 'analyst',
  });
  return { user, token: generateToken(user._id) };
}

function makeTxHash(n) {
  return `0x${n.toString(16).padStart(64, '0')}`;
}

async function seedWalletWithShift(userId, walletAddress = WALLET_A) {
  const analysis = await WalletAnalysis.create({
    userId,
    walletAddress,
    blockchain: 'ethereum',
    riskScore: 42,
    riskLevel: 'MEDIUM',
    riskCategory: 'Medium',
    analysisSource: 'live',
    totalTransactions: 28,
    incomingTransactions: 14,
    outgoingTransactions: 14,
    incomingValue: 50,
    outgoingValue: 20,
    averageTransactionValue: 2.5,
    uniqueCounterparties: 6,
  });

  const baseDate = Date.UTC(2025, 0, 1, 10, 0, 0); // Jan 1, 2025 10:00 UTC
  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;
  const txs = [];

  // Baseline: 16 steady incoming small transactions every 2 days at ~10:00 UTC with CP_1 / CP_2
  for (let i = 0; i < 16; i += 1) {
    txs.push({
      analysisId: analysis._id,
      transactionHash: makeTxHash(i + 1),
      fromAddress: i % 2 === 0 ? CP_1 : CP_2,
      toAddress: walletAddress,
      value: 1.0 + (i % 3) * 0.1,
      timestamp: new Date(baseDate + i * 2 * dayMs + (i % 2) * hourMs),
      blockNumber: 19000000 + i * 100,
      direction: 'incoming',
      status: 'confirmed',
    });
  }

  // Current shift: 12 rapid outgoing large transactions at 02:00 UTC with new counterparties
  const shiftStart = baseDate + 40 * dayMs;
  const newCps = [CP_NEW_1, CP_NEW_2, CP_NEW_3, CP_NEW_4];
  for (let i = 0; i < 12; i += 1) {
    txs.push({
      analysisId: analysis._id,
      transactionHash: makeTxHash(100 + i),
      fromAddress: walletAddress,
      toAddress: newCps[i % newCps.length],
      value: 8.5 + i * 0.5,
      timestamp: new Date(shiftStart + i * 5 * 60 * 1000 - 8 * hourMs), // 02:00 UTC, 5m apart
      blockNumber: 19010000 + i * 10,
      direction: 'outgoing',
      status: 'confirmed',
    });
  }

  await Transaction.insertMany(txs);
  return { analysis, txs };
}

describe('Wallet Behavioral Fingerprinting API & Analytics Engine', () => {
  it('enforces authentication on fingerprinting endpoints', async () => {
    const res = await request(app).get(`/api/behavioral-fingerprinting/${WALLET_A}`);
    expect(res.status).toBe(401);
  });

  it('validates wallet address and blockchain parameters', async () => {
    const { token } = await createUser();
    const res = await request(app)
      .post('/api/behavioral-fingerprinting/invalid-addr/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum' });
    expect(res.status).toBe(400);
  });

  it('generates a complete fingerprint from real stored transactions and detects behavioral deviations', async () => {
    const { user, token } = await createUser();
    await seedWalletWithShift(user._id);

    const res = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d', timezone: 'UTC' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.duplicatePrevented).toBe(false);
    expect(res.body.fingerprint).toBeTruthy();

    const fp = res.body.fingerprint;
    expect(fp.fingerprintVersion).toBe(1);
    expect(fp.totalTransactions).toBe(28);
    expect(fp.primaryAsset).toBe('ETH');
    expect(fp.frequencyMetrics.available).toBe(true);
    expect(fp.frequencyMetrics.txPerDay).toBeGreaterThan(0);
    expect(fp.frequencyMetrics.rapidBurstCount).toBeGreaterThanOrEqual(5);
    expect(fp.timingMetrics.available).toBe(true);
    expect(fp.timingMetrics.heatmapMatrix).toHaveLength(7);
    expect(fp.timingMetrics.heatmapMatrix[0]).toHaveLength(24);
    expect(fp.transactionSizeMetrics.available).toBe(true);
    expect(fp.transactionSizeMetrics.mean).toBeGreaterThan(1);
    expect(fp.directionalMetrics.incomingCount).toBe(16);
    expect(fp.directionalMetrics.outgoingCount).toBe(12);
    expect(fp.interactionMetrics.uniqueCounterparties).toBe(6);

    // Should detect multiple meaningful deviations
    expect(res.body.deviations.length).toBeGreaterThanOrEqual(3);
    const categories = res.body.deviations.map((d) => d.category);
    expect(categories).toEqual(
      expect.arrayContaining(['frequency_increase', 'directional_ratio_shift', 'new_counterparty_spike'])
    );
    expect(fp.deviationScore.score).toBeGreaterThanOrEqual(50);
    expect(fp.deviationScore.note).toMatch(/NOT a probability of fraud/i);
  });

  it('prevents duplicate fingerprint version creation when data is unchanged, and preserves history when forced', async () => {
    const { user, token } = await createUser();
    await seedWalletWithShift(user._id);

    const first = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d' });
    expect(first.body.fingerprint.fingerprintVersion).toBe(1);

    const dup = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d' });
    expect(dup.body.duplicatePrevented).toBe(true);
    expect(dup.body.fingerprint.fingerprintVersion).toBe(1);

    const forced = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d', force: true });
    expect(forced.body.duplicatePrevented).toBe(false);
    expect(forced.body.fingerprint.fingerprintVersion).toBe(2);

    const history = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}/history`)
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'ethereum' });
    expect(history.status).toBe(200);
    expect(history.body.total).toBe(2);
    expect(history.body.items[0].fingerprintVersion).toBe(2);
    expect(history.body.items[0].isLatest).toBe(true);
    expect(history.body.items[1].fingerprintVersion).toBe(1);
    expect(history.body.items[1].isLatest).toBe(false);
  });

  it('deduplicates identical transaction hashes stored across multiple WalletAnalysis records', async () => {
    const { user, token } = await createUser();
    const { txs } = await seedWalletWithShift(user._id);

    // Insert a second analysis duplicating the same transaction hashes
    const secondAnalysis = await WalletAnalysis.create({
      userId: user._id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 45,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium',
      analysisSource: 'live',
      totalTransactions: txs.length,
    });
    await Transaction.insertMany(
      txs.slice(0, 10).map((t) => ({ ...t, analysisId: secondAnalysis._id }))
    );

    const res = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum' });

    expect(res.body.fingerprint.totalTransactions).toBe(28);
    expect(res.body.fingerprint.duplicateTransactionsRemoved).toBeGreaterThanOrEqual(10);
  });

  it('enforces user-level authorization across separate accounts', async () => {
    const { user: user1, token: token1 } = await createUser('owner@example.com');
    const { token: token2 } = await createUser('other@example.com');
    await seedWalletWithShift(user1._id);

    const gen = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ blockchain: 'ethereum' });

    const recordId = gen.body.fingerprint._id;

    // Other user should not see owner's fingerprint
    const readOther = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}`)
      .set('Authorization', `Bearer ${token2}`)
      .query({ blockchain: 'ethereum' });
    expect(readOther.status).toBe(200);
    expect(readOther.body.found).toBe(false);

    // Direct record lookup should return 403 Forbidden
    const byIdOther = await request(app)
      .get(`/api/behavioral-fingerprinting/record/${recordId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(byIdOther.status).toBe(403);
  });

  it('returns explicit insufficient-data state for very small history', async () => {
    const { user, token } = await createUser();
    const analysis = await WalletAnalysis.create({
      userId: user._id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 15,
      riskLevel: 'LOW',
      riskCategory: 'Low',
      analysisSource: 'live',
      totalTransactions: 2,
    });
    await Transaction.insertMany([
      {
        analysisId: analysis._id,
        transactionHash: makeTxHash(901),
        fromAddress: CP_1,
        toAddress: WALLET_A,
        value: 0.5,
        timestamp: new Date('2025-02-01T12:00:00Z'),
        blockNumber: 19500001,
        direction: 'incoming',
        status: 'confirmed',
      },
      {
        analysisId: analysis._id,
        transactionHash: makeTxHash(902),
        fromAddress: WALLET_A,
        toAddress: CP_2,
        value: 0.25,
        timestamp: new Date('2025-02-02T12:00:00Z'),
        blockNumber: 19500100,
        direction: 'outgoing',
        status: 'confirmed',
      },
    ]);

    const res = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('insufficient_data');
    expect(res.body.fingerprint.deviationScore.score).toBeNull();
    expect(res.body.fingerprint.deviationScore.label).toBe('Insufficient Data');
  });

  it('supports paginated counterparty lookup, search, and direction filtering', async () => {
    const { user, token } = await createUser();
    await seedWalletWithShift(user._id);

    await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum' });

    const page1 = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}/counterparties`)
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'ethereum', page: 1, limit: 3 });

    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(6);
    expect(page1.body.items).toHaveLength(3);
    expect(page1.body.items[0].volumeByAsset[0].asset).toBe('ETH');

    const outgoingOnly = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}/counterparties`)
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'ethereum', direction: 'outgoing' });
    expect(outgoingOnly.body.total).toBe(4);
  });

  it('integrates with Investigation Case Management evidence and AI Investigation Assistant retrieval', async () => {
    const { user, token } = await createUser();
    await seedWalletWithShift(user._id);

    const gen = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d' });

    const fpId = gen.body.fingerprint._id;
    const firstDevId = gen.body.deviations[0].detectionId;

    // Create case & attach both Behavioral Fingerprint and Behavioral Deviation
    const caseDoc = await InvestigationCase.create({
      caseId: 'WRA-2026-9901',
      userId: user._id,
      title: 'Behavioral Shift Case',
      description: 'Investigating observed activity drift.',
      investigationObjective: 'Document baseline vs current changes.',
      blockchainNetworks: ['ethereum'],
    });

    const addFp = await request(app)
      .post(`/api/investigations/${caseDoc.caseId}/evidence`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        evidenceType: 'Behavioral Fingerprint',
        referenceId: fpId,
        title: 'Fingerprint v1',
        sourceModule: 'Wallet Behavioral Fingerprinting',
      });
    expect(addFp.status).toBe(201);

    const addDev = await request(app)
      .post(`/api/investigations/${caseDoc.caseId}/evidence`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        evidenceType: 'Behavioral Deviation',
        referenceId: firstDevId,
        title: `Deviation ${firstDevId}`,
        sourceModule: 'Wallet Behavioral Fingerprinting',
      });
    expect(addDev.status).toBe(201);

    const caseDetails = await request(app)
      .get(`/api/investigations/${caseDoc.caseId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(caseDetails.status).toBe(200);
    const resolvedFp = caseDetails.body.case.evidence.find((e) => e.evidenceType === 'Behavioral Fingerprint');
    expect(resolvedFp.referenceStatus).toBe('available');
    const resolvedDev = caseDetails.body.case.evidence.find((e) => e.evidenceType === 'Behavioral Deviation');
    expect(resolvedDev.referenceStatus).toBe('available');

    // AI Assistant retrieval picks up behavioral_fingerprint intent and records
    const retrieval = await retrieveInvestigationEvidence({
      userId: user._id,
      question: `Why did wallet ${WALLET_A}'s behavior change compared to its historical baseline?`,
      context: { walletAddress: WALLET_A, blockchain: 'ethereum' },
    });
    expect(retrieval.intent).toBe('behavioral_fingerprint');
    expect(retrieval.groundingFlags.hasBehavioralFingerprint).toBe(true);
    expect(retrieval.evidencePayload.behavioralFingerprint.deviations.length).toBeGreaterThan(0);
  });

  it('guards statistical helpers against small sample sizes', () => {
    expect(calcJensenShannonDivergence([1, 0], [0, 1])).toBeNull();
    expect(calcJensenShannonDivergence([10, 0, 0, 0], [0, 10, 0, 0])).toBeCloseTo(1, 2);
    expect(calcZScore(10, [1, 2, 3])).toBeNull();
    expect(calcPsi([1, 2, 3], [4, 5])).toBeNull();

    const lowDataScore = computeDeviationScore({
      frequencyShiftPct: 200,
      sizeShiftPct: 200,
      volumeShiftPct: 200,
      timingJsd: 0.6,
      directionalShiftPts: 40,
      newCounterpartyRate: 0.8,
      baselineTxCount: 2,
      currentTxCount: 1,
    });
    expect(lowDataScore.score).toBeNull();
    expect(lowDataScore.label).toBe('Insufficient Data');
  });

  it('returns consistent paginated empty and populated lists from GET /api/behavioral-fingerprinting', async () => {
    const { user, token } = await createUser('list@example.com');
    const { token: otherToken } = await createUser('other-list@example.com');

    // Empty database state for authenticated user
    const emptyRes = await request(app)
      .get('/api/behavioral-fingerprinting')
      .set('Authorization', `Bearer ${token}`)
      .query({ page: 1, limit: 12 });

    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.success).toBe(true);
    expect(Array.isArray(emptyRes.body.items)).toBe(true);
    expect(emptyRes.body.items).toHaveLength(0);
    expect(emptyRes.body.total).toBe(0);
    expect(emptyRes.body.page).toBe(1);
    expect(emptyRes.body.limit).toBe(12);
    expect(emptyRes.body.totalPages).toBe(1);
    expect(emptyRes.headers['x-total-count']).toBe('0');

    // Seed wallet & generate fingerprint
    await seedWalletWithShift(user._id);
    await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum', period: '7d' });

    const populatedRes = await request(app)
      .get('/api/behavioral-fingerprinting')
      .set('Authorization', `Bearer ${token}`)
      .query({ page: 1, limit: 12 });

    expect(populatedRes.status).toBe(200);
    expect(populatedRes.body.success).toBe(true);
    expect(populatedRes.body.total).toBe(1);
    expect(populatedRes.body.items).toHaveLength(1);
    expect(populatedRes.body.items[0].walletAddress).toBe(WALLET_A);
    expect(populatedRes.body.items[0].fingerprintVersion).toBe(1);
    expect(populatedRes.headers['x-total-count']).toBe('1');

    // Another authenticated user must not see the first user's records
    const otherRes = await request(app)
      .get('/api/behavioral-fingerprinting')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(otherRes.status).toBe(200);
    expect(otherRes.body.items).toHaveLength(0);
    expect(otherRes.body.total).toBe(0);

    // Unauthenticated access returns 401
    const unauthRes = await request(app).get('/api/behavioral-fingerprinting');
    expect(unauthRes.status).toBe(401);
  });

  it('handles zero transactions, missing wallet records, and invalid blockchain params cleanly', async () => {
    const { token } = await createUser('nodata@example.com');

    // Missing wallet fingerprint record
    const missingRes = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}`)
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'ethereum' });
    expect(missingRes.status).toBe(200);
    expect(missingRes.body.success).toBe(true);
    expect(missingRes.body.found).toBe(false);
    expect(missingRes.body.fingerprint).toBeNull();
    expect(missingRes.body.deviations).toEqual([]);

    // Generation with zero stored transactions
    const zeroGenRes = await request(app)
      .post(`/api/behavioral-fingerprinting/${WALLET_A}/generate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ blockchain: 'ethereum' });
    expect(zeroGenRes.status).toBe(200);
    expect(zeroGenRes.body.success).toBe(true);
    expect(zeroGenRes.body.status).toBe('no_data');
    expect(zeroGenRes.body.fingerprint).toBeNull();
    expect(zeroGenRes.body.deviations).toEqual([]);

    // Invalid blockchain network rejected with 400
    const badChainRes = await request(app)
      .get('/api/behavioral-fingerprinting')
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'solana_invalid' });
    expect(badChainRes.status).toBe(400);
  });

  it('tolerates malformed optional fields in stored fingerprint and deviation documents', async () => {
    const { user, token } = await createUser('malformed@example.com');
    const fp = await WalletBehavioralFingerprint.create({
      userId: user._id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      fingerprintVersion: 1,
      isLatest: true,
      contentHash: 'abc123',
      totalTransactions: 10,
      availableAssets: null,
      deviationSummary: { totalDeviations: 1, highOrCritical: 0, status: 'ok' },
      dataCoverage: { status: 'partial', message: 'Partial record' },
    });
    await BehavioralDeviation.create({
      detectionId: 'DEV-MALFORMED1',
      userId: user._id,
      fingerprintId: fp._id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      fingerprintVersion: 1,
      category: 'frequency_increase',
      title: 'Malformed refs test',
      methodology: 'rule_based',
      severity: 'medium',
      explanation: 'Tests sanitization.',
      supportingTxHashes: null,
    });

    const res = await request(app)
      .get(`/api/behavioral-fingerprinting/${WALLET_A}`)
      .set('Authorization', `Bearer ${token}`)
      .query({ blockchain: 'ethereum' });

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(Array.isArray(res.body.fingerprint.availableAssets)).toBe(true);
    expect(Array.isArray(res.body.deviations)).toBe(true);
    expect(Array.isArray(res.body.deviations[0].supportingTxHashes)).toBe(true);
  });
});
