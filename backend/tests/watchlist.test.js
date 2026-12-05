const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');

jest.mock('axios');

const WALLET_A = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_A_MIXED = '0x7A3D91b4c2e8f0519a6d33B8472e1c4095f1E28A';
const WALLET_B = '0x1f8e7d6c5b4a392817263544536271809abcdef1';
const CP = '0x3333333333333333333333333333333333333333';

function mockEtherscanSingleTx(wallet, valueWei = '1000000000000000000') {
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        {
          hash: `0x${wallet.slice(2, 10).padEnd(64, 'b')}`,
          timeStamp: String(Math.floor(Date.now() / 1000) - 3600),
          from: CP,
          to: wallet,
          value: valueWei,
          blockNumber: '19000200',
          isError: '0',
          txreceipt_status: '1',
        },
      ],
    },
  };
}

async function registerUser(email, fullName = 'Test Researcher') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return res.body;
}

describe('Wallet Watchlist API (/api/watchlist)', () => {
  const originalKey = env.ETHERSCAN_API_KEY;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalKey;
    jest.resetAllMocks();
  });

  test('requires authentication on all watchlist endpoints', async () => {
    const fakeId = '507f1f77bcf86cd799439011';
    const listRes = await request(app).get('/api/watchlist');
    const createRes = await request(app)
      .post('/api/watchlist')
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum' });
    const getRes = await request(app).get(`/api/watchlist/${fakeId}`);
    const putRes = await request(app).put(`/api/watchlist/${fakeId}`).send({ label: 'Test' });
    const delRes = await request(app).delete(`/api/watchlist/${fakeId}`);

    expect(listRes.statusCode).toBe(401);
    expect(createRes.statusCode).toBe(401);
    expect(getRes.statusCode).toBe(401);
    expect(putRes.statusCode).toBe(401);
    expect(delRes.statusCode).toBe(401);
  });

  test('validates wallet address and prevents duplicate entries per user and blockchain', async () => {
    const userA = await registerUser('wl-a@example.com', 'User A');
    const userB = await registerUser('wl-b@example.com', 'User B');

    // Invalid address rejected
    const badAddr = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ walletAddress: 'not-an-address', blockchain: 'ethereum' });
    expect(badAddr.statusCode).toBe(400);

    // Unsupported blockchain rejected
    const badChain = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ walletAddress: WALLET_A, blockchain: 'solana' });
    expect(badChain.statusCode).toBe(400);

    // Valid wallet saved without prior analysis
    const created = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        label: 'Treasury Watch',
        notes: 'Check manually each week',
      });
    expect(created.statusCode).toBe(201);
    expect(created.body.success).toBe(true);
    expect(created.body.item.walletAddress).toBe(WALLET_A.toLowerCase());
    expect(created.body.item.status).toBe('Not Analyzed');
    expect(created.body.item.latestRiskScore).toBeNull();
    expect(created.body.item.latestRiskCategory).toBeNull();
    expect(created.body.item.analysisCount).toBe(0);

    // Duplicate (mixed-case address, same user & network) returns 409
    const duplicate = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        walletAddress: WALLET_A_MIXED,
        blockchain: 'ethereum',
        label: 'Duplicate Attempt',
      });
    expect(duplicate.statusCode).toBe(409);

    // Different user CAN watch the same address and blockchain
    const otherUserCreate = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        label: 'User B Watch',
      });
    expect(otherUserCreate.statusCode).toBe(201);
  });

  test('integrates latest WalletAnalysis, updates after new manual analysis, and preserves history on delete', async () => {
    const userA = await registerUser('wl-analysis@example.com', 'Analyst A');
    const userB = await registerUser('wl-other@example.com', 'Analyst B');

    // Add wallet A before any analysis
    const addRes = await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        label: 'Target Alpha',
        notes: 'Initial note',
      });
    expect(addRes.statusCode).toBe(201);
    const entryId = addRes.body.item.id;

    // Run manual analysis for wallet A
    axios.get.mockResolvedValueOnce(mockEtherscanSingleTx(WALLET_A));
    const analyzeRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(analyzeRes.statusCode).toBe(200);
    const analysisId = analyzeRes.body.analysisId;

    // Also add an unanalyzed wallet B
    await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        walletAddress: WALLET_B,
        blockchain: 'ethereum',
        label: 'Unanalyzed Bravo',
      });

    // List watchlist reflects latest analysis for A and Not Analyzed for B
    const listRes = await request(app)
      .get('/api/watchlist')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.items).toHaveLength(2);
    expect(listRes.body.summary.totalSaved).toBe(2);
    expect(listRes.body.summary.notAnalyzed).toBe(1);

    const watchedA = listRes.body.items.find((i) => i.walletAddress === WALLET_A);
    expect(watchedA.status).toBe('Analyzed');
    expect(watchedA.analysisCount).toBe(1);
    expect(watchedA.latestAnalysisId).toBe(analysisId);
    expect(watchedA.latestRiskScore).toBe(analyzeRes.body.riskScore);
    expect(watchedA.latestRiskCategory).toBe(analyzeRes.body.riskCategory);

    // Search by label works
    const searchRes = await request(app)
      .get('/api/watchlist?search=Alpha')
      .set('Authorization', `Bearer ${userA.token}`);
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.body.items).toHaveLength(1);
    expect(searchRes.body.items[0].id).toBe(entryId);

    // Detail endpoint returns entry + recentAnalyses
    const detailRes = await request(app)
      .get(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.body.item.id).toBe(entryId);
    expect(detailRes.body.recentAnalyses).toHaveLength(1);
    expect(detailRes.body.recentAnalyses[0].analysisId).toBe(analysisId);

    // Ownership checks: User B cannot view, update, or delete User A's watchlist item
    const forbiddenGet = await request(app)
      .get(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(forbiddenGet.statusCode).toBe(403);

    const forbiddenPut = await request(app)
      .put(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ label: 'Hijacked' });
    expect(forbiddenPut.statusCode).toBe(403);

    const forbiddenDel = await request(app)
      .delete(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(forbiddenDel.statusCode).toBe(403);

    // Owner updates label and notes
    const updateRes = await request(app)
      .put(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ label: 'Updated Alpha', notes: 'Reviewed on Dec 5' });
    expect(updateRes.statusCode).toBe(200);
    expect(updateRes.body.item.label).toBe('Updated Alpha');
    expect(updateRes.body.item.notes).toBe('Reviewed on Dec 5');
    expect(updateRes.body.item.analysisCount).toBe(1);

    // Delete from watchlist
    const delRes = await request(app)
      .delete(`/api/watchlist/${entryId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(delRes.statusCode).toBe(200);

    // Historical WalletAnalysis record MUST still exist in MongoDB
    const persistedAnalysis = await WalletAnalysis.findById(analysisId);
    expect(persistedAnalysis).not.toBeNull();
  });

  test('supports filtering by riskCategory/blockchain, sorting, and handles 400/404 errors', async () => {
    const user = await registerUser('wl-filter@example.com', 'Filter Tester');

    // Add two wallets: one analyzed, one unanalyzed
    await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', label: 'Analyzed Wallet' });

    await request(app)
      .post('/api/watchlist')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ walletAddress: WALLET_B, blockchain: 'polygon', label: 'Polygon Unanalyzed' });

    axios.get.mockResolvedValueOnce(mockEtherscanSingleTx(WALLET_A));
    await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });

    // Filter by Not Analyzed
    const unanalyzedRes = await request(app)
      .get('/api/watchlist?riskCategory=Not%20Analyzed')
      .set('Authorization', `Bearer ${user.token}`);
    expect(unanalyzedRes.statusCode).toBe(200);
    expect(unanalyzedRes.body.items).toHaveLength(1);
    expect(unanalyzedRes.body.items[0].walletAddress).toBe(WALLET_B);

    // Filter by blockchain=ethereum
    const ethRes = await request(app)
      .get('/api/watchlist?blockchain=ethereum')
      .set('Authorization', `Bearer ${user.token}`);
    expect(ethRes.statusCode).toBe(200);
    expect(ethRes.body.items).toHaveLength(1);
    expect(ethRes.body.items[0].walletAddress).toBe(WALLET_A);

    // Sort by riskScore desc (analyzed wallet comes before unanalyzed)
    const sortedRes = await request(app)
      .get('/api/watchlist?sortBy=riskScore&order=desc')
      .set('Authorization', `Bearer ${user.token}`);
    expect(sortedRes.statusCode).toBe(200);
    expect(sortedRes.body.items[0].walletAddress).toBe(WALLET_A);
    expect(sortedRes.body.items[1].walletAddress).toBe(WALLET_B);

    // Invalid ID -> 400; non-existent ID -> 404
    const badIdRes = await request(app)
      .get('/api/watchlist/invalid-id')
      .set('Authorization', `Bearer ${user.token}`);
    expect(badIdRes.statusCode).toBe(400);

    const missingIdRes = await request(app)
      .get('/api/watchlist/507f1f77bcf86cd799439011')
      .set('Authorization', `Bearer ${user.token}`);
    expect(missingIdRes.statusCode).toBe(404);
  });
});
