const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');

jest.mock('axios');

const WALLET_A = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_B = '0x1f8e7d6c5b4a392817263544536271809abcdef1';
const CP = '0x3333333333333333333333333333333333333333';

function mockEtherscanSingleTx(wallet) {
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        {
          hash: `0x${wallet.slice(2, 10).padEnd(64, 'a')}`,
          timeStamp: String(Math.floor(Date.now() / 1000) - 3600),
          from: CP,
          to: wallet,
          value: '1000000000000000000',
          blockNumber: '19000100',
          isError: '0',
          txreceipt_status: '1',
        },
      ],
    },
  };
}

describe('History, Access Restrictions, Compare & Dashboard Metrics', () => {
  const originalKey = env.ETHERSCAN_API_KEY;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalKey;
    jest.resetAllMocks();
  });

  test('enforces ownership checks on history detail and deletion', async () => {
    axios.get.mockResolvedValueOnce(mockEtherscanSingleTx(WALLET_A));

    const userA = await request(app).post('/api/auth/register').send({
      fullName: 'User A',
      email: 'usera@example.com',
      password: 'Password123',
    });
    const userB = await request(app).post('/api/auth/register').send({
      fullName: 'User B',
      email: 'userb@example.com',
      password: 'Password123',
    });

    const analyzeRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${userA.body.token}`)
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });

    const analysisId = analyzeRes.body.analysisId;

    // User B cannot view User A's analysis
    const forbiddenGet = await request(app)
      .get(`/api/wallet/${analysisId}`)
      .set('Authorization', `Bearer ${userB.body.token}`);
    expect(forbiddenGet.statusCode).toBe(403);

    // User B cannot delete User A's analysis
    const forbiddenDel = await request(app)
      .delete(`/api/wallet/${analysisId}`)
      .set('Authorization', `Bearer ${userB.body.token}`);
    expect(forbiddenDel.statusCode).toBe(403);

    // User A sees it in history and dashboard metrics
    const historyRes = await request(app)
      .get('/api/wallet/history')
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(historyRes.statusCode).toBe(200);
    expect(Array.isArray(historyRes.body)).toBe(true);
    expect(historyRes.body).toHaveLength(1);
    expect(historyRes.body[0].analysisId).toBe(analysisId);

    const metricsRes = await request(app)
      .get('/api/dashboard/metrics')
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(metricsRes.statusCode).toBe(200);
    expect(metricsRes.body.totalAnalyses).toBe(1);

    // User A can delete it
    const okDel = await request(app)
      .delete(`/api/wallet/${analysisId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(okDel.statusCode).toBe(200);
  });

  test('compares two distinct wallets and rejects identical addresses', async () => {
    const sameRes = await request(app).post('/api/wallet/compare').send({
      walletA: WALLET_A,
      walletB: WALLET_A,
      chain: 'ethereum',
    });
    expect(sameRes.statusCode).toBe(400);

    axios.get
      .mockResolvedValueOnce(mockEtherscanSingleTx(WALLET_A))
      .mockResolvedValueOnce(mockEtherscanSingleTx(WALLET_B));

    const compareRes = await request(app).post('/api/wallet/compare').send({
      wallet_a: WALLET_A,
      wallet_b: WALLET_B,
      chain: 'ethereum',
    });

    expect(compareRes.statusCode).toBe(200);
    expect(compareRes.body.success).toBe(true);
    expect(compareRes.body.walletA.walletAddress).toBe(WALLET_A.toLowerCase());
    expect(compareRes.body.walletB.walletAddress).toBe(WALLET_B.toLowerCase());
    expect(Array.isArray(compareRes.body.behavioralSummary)).toBe(true);
    expect(compareRes.body.comparison.compatibleSources).toBe(true);
  });
});
