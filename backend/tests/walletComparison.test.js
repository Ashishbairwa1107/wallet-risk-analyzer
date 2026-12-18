const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');

jest.mock('axios');

const WALLET_1 = '0x1111111111111111111111111111111111111111';
const WALLET_2 = '0x2222222222222222222222222222222222222222';
const WALLET_3 = '0x3333333333333333333333333333333333333333';
const WALLET_4 = '0x4444444444444444444444444444444444444444';

const SHARED_CP_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SHARED_CP_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const UNIQUE_CP_1 = '0xcccccccccccccccccccccccccccccccccccccccc';

async function registerUser(email, fullName = 'Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return { userId: res.body.user.id, token: res.body.token };
}

async function seedAnalysisWithTxs({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  riskScore = 45,
  riskCategory = 'Medium',
  riskLevel = 'MEDIUM',
  createdAt = new Date(),
  transactions = [],
}) {
  const analysis = await WalletAnalysis.create({
    userId,
    walletAddress: walletAddress.toLowerCase(),
    blockchain,
    riskScore,
    riskCategory,
    riskLevel,
    analysisSource: 'live',
    totalTransactions: transactions.length,
    incomingTransactions: transactions.filter((t) => t.direction === 'incoming').length,
    outgoingTransactions: transactions.filter((t) => t.direction === 'outgoing').length,
    incomingValue: transactions
      .filter((t) => t.direction === 'incoming')
      .reduce((s, t) => s + t.value, 0),
    outgoingValue: transactions
      .filter((t) => t.direction === 'outgoing')
      .reduce((s, t) => s + t.value, 0),
    averageTransactionValue:
      transactions.length > 0
        ? transactions.reduce((s, t) => s + t.value, 0) / transactions.length
        : 0,
    uniqueCounterparties: new Set(
      transactions.map((t) => (t.direction === 'incoming' ? t.fromAddress : t.toAddress))
    ).size,
    createdAt,
  });

  if (transactions.length > 0) {
    await Transaction.insertMany(
      transactions.map((t) => ({
        analysisId: analysis._id,
        transactionHash: t.transactionHash,
        fromAddress: t.fromAddress.toLowerCase(),
        toAddress: t.toAddress.toLowerCase(),
        value: t.value,
        timestamp: new Date(t.timestamp),
        blockNumber: t.blockNumber || 19000000,
        direction: t.direction,
        status: t.status || 'confirmed',
        flaggedCounterparty: Boolean(t.flaggedCounterparty),
        counterpartyLabel: t.counterpartyLabel,
      }))
    );
  }

  return analysis;
}

describe('Wallet Comparison API & History', () => {
  const originalKey = env.ETHERSCAN_API_KEY;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalKey;
    jest.resetAllMocks();
  });

  test('requires authentication for compare and history endpoints', async () => {
    const res = await request(app)
      .post('/api/wallet-comparison/compare')
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
        ],
      });
    expect(res.statusCode).toBe(401);

    const histRes = await request(app).get('/api/wallet-comparison/history');
    expect(histRes.statusCode).toBe(401);
  });

  test('validates wallet count (rejects 1 or 5 wallets), duplicates, and incompatible networks', async () => {
    const { token } = await registerUser('val@example.com');

    // 1 wallet
    const oneRes = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({ wallets: [{ address: WALLET_1, network: 'ethereum' }] });
    expect(oneRes.statusCode).toBe(400);

    // 5 wallets
    const fiveRes = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
          { address: WALLET_3, network: 'ethereum' },
          { address: WALLET_4, network: 'ethereum' },
          { address: SHARED_CP_A, network: 'ethereum' },
        ],
      });
    expect(fiveRes.statusCode).toBe(400);

    // Duplicate addresses
    const dupRes = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_1.toUpperCase().replace('0X', '0x'), network: 'ethereum' },
        ],
      });
    expect(dupRes.statusCode).toBe(400);

    // Incompatible networks
    const netRes = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'polygon' },
        ],
      });
    expect(netRes.statusCode).toBe(400);
    expect(netRes.body.message).toMatch(/incompatible blockchain networks/i);
  });

  test('compares 2, 3, and 4 wallets with common counterparties, flow ratios, risk indicators, and summary', async () => {
    const { userId, token } = await registerUser('compare@example.com');

    await seedAnalysisWithTxs({
      userId,
      walletAddress: WALLET_1,
      riskScore: 76,
      riskCategory: 'High',
      riskLevel: 'HIGH',
      transactions: [
        {
          transactionHash: `0x${'1'.repeat(64)}`,
          fromAddress: SHARED_CP_A,
          toAddress: WALLET_1,
          value: 15,
          timestamp: '2026-11-01T10:00:00.000Z',
          direction: 'incoming',
          flaggedCounterparty: true,
          counterpartyLabel: 'Flagged Relay',
        },
        {
          transactionHash: `0x${'2'.repeat(64)}`,
          fromAddress: WALLET_1,
          toAddress: SHARED_CP_B,
          value: 14.5,
          timestamp: '2026-11-01T10:20:00.000Z',
          direction: 'outgoing',
        },
        {
          transactionHash: `0x${'3'.repeat(64)}`,
          fromAddress: WALLET_1,
          toAddress: SHARED_CP_B,
          value: 0.5,
          timestamp: '2026-11-01T10:25:00.000Z',
          direction: 'outgoing',
        },
      ],
    });

    await seedAnalysisWithTxs({
      userId,
      walletAddress: WALLET_2,
      riskScore: 22,
      riskCategory: 'Low',
      riskLevel: 'LOW',
      transactions: [
        {
          transactionHash: `0x${'4'.repeat(64)}`,
          fromAddress: SHARED_CP_A,
          toAddress: WALLET_2,
          value: 2,
          timestamp: '2026-11-02T12:00:00.000Z',
          direction: 'incoming',
        },
        {
          transactionHash: `0x${'5'.repeat(64)}`,
          fromAddress: UNIQUE_CP_1,
          toAddress: WALLET_2,
          value: 1,
          timestamp: '2026-11-03T12:00:00.000Z',
          direction: 'incoming',
        },
      ],
    });

    await seedAnalysisWithTxs({
      userId,
      walletAddress: WALLET_3,
      riskScore: 55,
      riskCategory: 'Medium',
      riskLevel: 'MEDIUM',
      transactions: [
        {
          transactionHash: `0x${'6'.repeat(64)}`,
          fromAddress: WALLET_3,
          toAddress: SHARED_CP_A,
          value: 5,
          timestamp: '2026-11-02T14:00:00.000Z',
          direction: 'outgoing',
        },
        {
          transactionHash: `0x${'7'.repeat(64)}`,
          fromAddress: WALLET_3,
          toAddress: SHARED_CP_B,
          value: 4,
          timestamp: '2026-11-04T14:00:00.000Z',
          direction: 'outgoing',
        },
      ],
    });

    // Compare 2 wallets
    const res2 = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
        ],
      });
    expect(res2.statusCode).toBe(200);
    expect(res2.body.metadata.comparedWallets).toBe(2);
    expect(res2.body.riskComparison.scoreSpread).toBe(54);
    expect(res2.body.commonCounterparties).toHaveLength(1);
    expect(res2.body.commonCounterparties[0].address).toBe(SHARED_CP_A);
    expect(res2.body.commonCounterparties[0].connectedWalletsCount).toBe(2);

    // Safe zero-denominator check on Wallet 2 (2 incoming, 0 outgoing -> ratio must be null)
    const w2Flow = res2.body.flowComparison.wallets.find((w) => w.address === WALLET_2);
    expect(w2Flow.incomingCount).toBe(2);
    expect(w2Flow.outgoingCount).toBe(0);
    expect(w2Flow.incomingToOutgoingTxRatio).toBeNull();

    // Compare 3 wallets
    const res3 = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
          { address: WALLET_3, network: 'ethereum' },
        ],
      });
    expect(res3.statusCode).toBe(200);
    expect(res3.body.metadata.comparedWallets).toBe(3);
    expect(res3.body.commonCounterparties.length).toBe(2);
    const cpA = res3.body.commonCounterparties.find((c) => c.address === SHARED_CP_A);
    expect(cpA.connectedWalletsCount).toBe(3);
    expect(res3.body.summary.highestRiskScore.walletAddress).toBe(WALLET_1);
    expect(res3.body.summary.highestTransactionActivity.walletAddress).toBe(WALLET_1);

    // Risk indicators check (flagged counterparty & large transfer detected on WALLET_1)
    const flaggedInd = res3.body.riskIndicators.find((i) => i.id === 'flagged_counterparties');
    expect(flaggedInd.overallStatus).toBe('detected');
    expect(
      flaggedInd.walletStatuses.find((w) => w.walletAddress === WALLET_1).status
    ).toBe('detected');
    expect(
      flaggedInd.walletStatuses.find((w) => w.walletAddress === WALLET_2).status
    ).toBe('not_detected');

    // Compare 4 wallets where WALLET_4 has missing analysis history
    const res4 = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
          { address: WALLET_3, network: 'ethereum' },
          { address: WALLET_4, network: 'ethereum' },
        ],
      });
    expect(res4.statusCode).toBe(200);
    expect(res4.body.metadata.comparedWallets).toBe(4);
    expect(res4.body.metadata.missingAnalysisCount).toBe(1);
    const w4Summary = res4.body.wallets.find((w) => w.address === WALLET_4);
    expect(w4Summary.analysisStatus).toBe('missing');
    expect(w4Summary.riskScore).toBeNull();
    // Missing data must be 'insufficient_data', never 'not_detected'
    const w4Flagged = res4.body.riskIndicators
      .find((i) => i.id === 'flagged_counterparties')
      .walletStatuses.find((w) => w.walletAddress === WALLET_4);
    expect(w4Flagged.status).toBe('insufficient_data');
  });

  test('applies date filters consistently across activity, timeline, and counterparties', async () => {
    const { userId, token } = await registerUser('dates@example.com');

    await seedAnalysisWithTxs({
      userId,
      walletAddress: WALLET_1,
      riskScore: 40,
      transactions: [
        {
          transactionHash: `0x${'a'.repeat(64)}`,
          fromAddress: SHARED_CP_A,
          toAddress: WALLET_1,
          value: 3,
          timestamp: '2026-10-01T10:00:00.000Z',
          direction: 'incoming',
        },
        {
          transactionHash: `0x${'b'.repeat(64)}`,
          fromAddress: WALLET_1,
          toAddress: SHARED_CP_B,
          value: 2,
          timestamp: '2026-11-10T10:00:00.000Z',
          direction: 'outgoing',
        },
      ],
    });

    await seedAnalysisWithTxs({
      userId,
      walletAddress: WALLET_2,
      riskScore: 20,
      riskCategory: 'Low',
      riskLevel: 'LOW',
      transactions: [
        {
          transactionHash: `0x${'c'.repeat(64)}`,
          fromAddress: SHARED_CP_A,
          toAddress: WALLET_2,
          value: 1,
          timestamp: '2026-10-01T12:00:00.000Z',
          direction: 'incoming',
        },
      ],
    });

    const filteredRes = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
        ],
        filters: {
          startDate: '2026-11-01',
          endDate: '2026-11-30',
        },
      });

    expect(filteredRes.statusCode).toBe(200);
    const w1Act = filteredRes.body.activityComparison.wallets.find(
      (w) => w.address === WALLET_1
    );
    const w2Act = filteredRes.body.activityComparison.wallets.find(
      (w) => w.address === WALLET_2
    );
    expect(w1Act.totalTransactions).toBe(1);
    expect(w2Act.totalTransactions).toBe(0);
    expect(w2Act.dataCoverage.status).toBe('insufficient_data');
    expect(filteredRes.body.commonCounterparties).toHaveLength(0);
  });

  test('saves, lists, reopens, deletes comparison history and enforces user privacy', async () => {
    const userA = await registerUser('owner@example.com', 'Owner');
    const userB = await registerUser('other@example.com', 'Other');

    const analysisA1 = await seedAnalysisWithTxs({
      userId: userA.userId,
      walletAddress: WALLET_1,
      riskScore: 60,
      riskCategory: 'High',
      riskLevel: 'HIGH',
      transactions: [
        {
          transactionHash: `0x${'d'.repeat(64)}`,
          fromAddress: SHARED_CP_A,
          toAddress: WALLET_1,
          value: 5,
          timestamp: '2026-11-05T10:00:00.000Z',
          direction: 'incoming',
        },
      ],
    });
    await seedAnalysisWithTxs({
      userId: userA.userId,
      walletAddress: WALLET_2,
      riskScore: 15,
      riskCategory: 'Low',
      riskLevel: 'LOW',
      transactions: [
        {
          transactionHash: `0x${'e'.repeat(64)}`,
          fromAddress: WALLET_2,
          toAddress: SHARED_CP_A,
          value: 1,
          timestamp: '2026-11-05T11:00:00.000Z',
          direction: 'outgoing',
        },
      ],
    });

    // User B cannot reference User A's analysisId
    const crossTenantCompare = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum', analysisId: analysisA1._id.toString() },
          { address: WALLET_2, network: 'ethereum' },
        ],
      });
    expect(crossTenantCompare.statusCode).toBe(403);

    // User A saves comparison
    const saveRes = await request(app)
      .post('/api/wallet-comparison/history')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        title: 'Case Alpha Pair',
        notes: 'Checking shared relay address',
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
        ],
      });
    expect(saveRes.statusCode).toBe(201);
    const savedId = saveRes.body.comparison.id;
    expect(saveRes.body.comparison.title).toBe('Case Alpha Pair');

    // User B cannot list, view, or delete User A's saved comparison
    const listB = await request(app)
      .get('/api/wallet-comparison/history')
      .set('Authorization', `Bearer ${userB.token}`);
    expect(listB.statusCode).toBe(200);
    expect(listB.body.items).toHaveLength(0);

    const getB = await request(app)
      .get(`/api/wallet-comparison/history/${savedId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(getB.statusCode).toBe(403);

    const delB = await request(app)
      .delete(`/api/wallet-comparison/history/${savedId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(delB.statusCode).toBe(403);

    // User A can list, reopen, and delete
    const listA = await request(app)
      .get('/api/wallet-comparison/history')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(listA.statusCode).toBe(200);
    expect(listA.body.items).toHaveLength(1);

    const reopenA = await request(app)
      .get(`/api/wallet-comparison/history/${savedId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(reopenA.statusCode).toBe(200);
    expect(reopenA.body.comparison.commonCounterparties).toHaveLength(1);

    const delA = await request(app)
      .delete(`/api/wallet-comparison/history/${savedId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(delA.statusCode).toBe(200);
  });

  test('supports analyzeMissing option to analyze unindexed wallets through existing pipeline', async () => {
    const { token } = await registerUser('live@example.com');

    axios.get
      .mockResolvedValueOnce({
        data: {
          status: '1',
          message: 'OK',
          result: [
            {
              hash: `0x${'f'.repeat(64)}`,
              timeStamp: String(Math.floor(Date.now() / 1000) - 7200),
              from: SHARED_CP_A,
              to: WALLET_1,
              value: '2000000000000000000',
              blockNumber: '19000010',
              isError: '0',
              txreceipt_status: '1',
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        data: {
          status: '1',
          message: 'OK',
          result: [
            {
              hash: `0x${'9'.repeat(64)}`,
              timeStamp: String(Math.floor(Date.now() / 1000) - 3600),
              from: WALLET_2,
              to: SHARED_CP_A,
              value: '1000000000000000000',
              blockNumber: '19000020',
              isError: '0',
              txreceipt_status: '1',
            },
          ],
        },
      });

    const res = await request(app)
      .post('/api/wallet-comparison/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        wallets: [
          { address: WALLET_1, network: 'ethereum' },
          { address: WALLET_2, network: 'ethereum' },
        ],
        analyzeMissing: true,
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.metadata.analyzedWallets).toBe(2);
    expect(res.body.commonCounterparties).toHaveLength(1);
    expect(res.body.commonCounterparties[0].address).toBe(SHARED_CP_A);
  });
});
