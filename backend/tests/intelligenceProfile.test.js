const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletIntelligenceProfile = require('../src/models/WalletIntelligenceProfile');
const {
  buildWalletIntelligenceProfile,
} = require('../src/services/intelligenceProfileService');

jest.mock('axios');

const TARGET_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const CP_A = '0x1111111111111111111111111111111111111111';
const CP_B = '0x2222222222222222222222222222222222222222';
const CP_C = '0x3333333333333333333333333333333333333333';

function makeRichEtherscanNativeResponse() {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        // 1. Incoming 2 ETH from CP_A (uppercase hex to test normalization)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000001',
          timeStamp: String(nowSec - 5 * 86400),
          from: `0x${CP_A.slice(2).toUpperCase()}`,
          to: TARGET_WALLET,
          value: '2000000000000000000',
          blockNumber: '19000001',
          isError: '0',
          txreceipt_status: '1',
          input: '0x',
        },
        // 2. Incoming 4 ETH from CP_A
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000002',
          timeStamp: String(nowSec - 4 * 86400),
          from: CP_A,
          to: TARGET_WALLET,
          value: '4000000000000000000',
          blockNumber: '19000010',
          isError: '0',
          txreceipt_status: '1',
          input: '0x',
        },
        // 3. Outgoing 1 ETH to CP_B (contract call)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000003',
          timeStamp: String(nowSec - 3 * 86400),
          from: TARGET_WALLET,
          to: CP_B,
          value: '1000000000000000000',
          blockNumber: '19000020',
          isError: '0',
          txreceipt_status: '1',
          input: '0xa9059cbb000000',
        },
        // 4. Outgoing 3 ETH to CP_B (contract call)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000004',
          timeStamp: String(nowSec - 2 * 86400),
          from: TARGET_WALLET,
          to: CP_B,
          value: '3000000000000000000',
          blockNumber: '19000030',
          isError: '0',
          txreceipt_status: '1',
          input: '0x095ea7b3000000',
        },
        // 5. Large outgoing 120 ETH to CP_C (contract call)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000005',
          timeStamp: String(nowSec - 1 * 86400),
          from: TARGET_WALLET,
          to: CP_C,
          value: '120000000000000000000',
          blockNumber: '19000040',
          isError: '0',
          txreceipt_status: '1',
          input: '0x38ed1739000000',
        },
        // 6. Failed outgoing 50 ETH tx (must be excluded from volume/avg/median)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000006',
          timeStamp: String(nowSec - 12 * 3600),
          from: TARGET_WALLET,
          to: CP_C,
          value: '50000000000000000000',
          blockNumber: '19000045',
          isError: '1',
          txreceipt_status: '0',
          input: '0x',
        },
        // 7. Duplicate hash of #1 (must not double count)
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000001',
          timeStamp: String(nowSec - 5 * 86400),
          from: CP_A,
          to: TARGET_WALLET,
          value: '2000000000000000000',
          blockNumber: '19000001',
          isError: '0',
          txreceipt_status: '1',
          input: '0x',
        },
      ],
    },
  };
}

function makeEtherscanTokenResponse() {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    data: {
      status: '1',
      message: 'OK',
      result: [
        {
          hash: '0x0000000000000000000000000000000000000000000000000000000000000099',
          timeStamp: String(nowSec - 3600),
          from: CP_B,
          to: TARGET_WALLET,
          contractAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          tokenSymbol: 'USDC',
          tokenName: 'USD Coin',
          tokenDecimal: '6',
          value: '500000000', // 500 USDC - must NEVER be added to ETH totals!
          blockNumber: '19000050',
        },
      ],
    },
  };
}

describe('Wallet Intelligence Profile API & Calculation Engine', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    jest.resetAllMocks();
  });

  test('validates wallet address, chain, and custom dateRange', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';

    const badAddr = await request(app)
      .post('/api/wallet/intelligence-profile')
      .send({ walletAddress: 'invalid-wallet', blockchain: 'ethereum' });
    expect(badAddr.statusCode).toBe(400);

    const badDate = await request(app)
      .post('/api/wallet/intelligence-profile')
      .send({
        walletAddress: TARGET_WALLET,
        blockchain: 'ethereum',
        dateRange: { preset: 'custom', startDate: '2026-05-10', endDate: '2026-05-01' },
      });
    expect(badDate.statusCode).toBe(400);
    expect(badDate.body.message).toMatch(/cannot be after/i);
  });

  test('returns 503 when no live blockchain provider key is configured', async () => {
    env.ETHERSCAN_API_KEY = '';
    env.ALCHEMY_API_KEY = '';

    const res = await request(app)
      .post('/api/wallet/intelligence-profile')
      .send({ walletAddress: TARGET_WALLET, blockchain: 'ethereum' });

    expect(res.statusCode).toBe(503);
  });

  test('computes accurate metrics, separates ERC-20 & failed txs, persists to MongoDB, and enforces ownership', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';

    // First call = txlist, Second call = tokentx
    axios.get
      .mockResolvedValueOnce(makeRichEtherscanNativeResponse())
      .mockResolvedValueOnce(makeEtherscanTokenResponse());

    const userA = await request(app).post('/api/auth/register').send({
      fullName: 'Profile Owner',
      email: 'owner@example.com',
      password: 'Password123',
    });

    const userB = await request(app).post('/api/auth/register').send({
      fullName: 'Other Analyst',
      email: 'other@example.com',
      password: 'Password123',
    });

    const res = await request(app)
      .post('/api/wallet/intelligence-profile')
      .set('Authorization', `Bearer ${userA.body.token}`)
      .send({
        walletAddress: `0x${TARGET_WALLET.slice(2).toUpperCase()}`,
        blockchain: 'ethereum',
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.walletAddress).toBe(TARGET_WALLET);
    expect(res.body.unit).toBe('ETH');

    // 7 raw items -> 1 duplicate skipped, 1 failed excluded -> 5 confirmed native transactions
    expect(res.body.totalTransactions).toBe(5);
    expect(res.body.failedTransactions).toBe(1);
    expect(res.body.totalCounterparties).toBe(3);
    expect(res.body.incomingTransactions).toBe(2);
    expect(res.body.outgoingTransactions).toBe(3);

    // Incoming = 2 + 4 = 6 ETH; Outgoing = 1 + 3 + 120 = 124 ETH; Total = 130 ETH; Net = -118 ETH
    expect(res.body.incomingVolume).toBe(6);
    expect(res.body.outgoingVolume).toBe(124);
    expect(res.body.totalTransactionVolume).toBe(130);
    expect(res.body.netFlow).toBe(-118);

    // Average = 130 / 5 = 26 ETH; Median of [1, 2, 3, 4, 120] = 3 ETH
    expect(res.body.averageTransactionValue).toBe(26);
    expect(res.body.medianTransactionValue).toBe(3);
    expect(res.body.valueStatistics.averageIncomingValue).toBe(3);
    expect(res.body.valueStatistics.averageOutgoingValue).toBeCloseTo(41.333333, 5);
    expect(res.body.valueStatistics.minTransactionValue).toBe(1);
    expect(res.body.valueStatistics.maxTransactionValue).toBe(120);

    // First/last timestamps
    expect(new Date(res.body.firstTransactionDate).getTime()).toBeLessThan(
      new Date(res.body.lastTransactionDate).getTime()
    );

    // ERC-20 USDC must be tracked separately and NOT added to ETH volume
    expect(res.body.tokenActivity.totalTransfers).toBe(1);
    expect(res.body.tokenActivity.tokens[0].tokenSymbol).toBe('USDC');
    expect(res.body.tokenActivity.tokens[0].incomingAmount).toBe(500);

    // Classifications: High-Volume Wallet (130 >= 100 ETH) + Contract-Interacting Wallet (3/5 = 60%)
    const classIds = res.body.activityClassification.classifications.map((c) => c.id);
    expect(classIds).toContain('high_volume');
    expect(classIds).toContain('contract_interacting');

    // Behavioral insights generated dynamically
    expect(res.body.behavioralInsights.length).toBeGreaterThanOrEqual(4);

    // Persisted in MongoDB without raw transaction array bloat
    const count = await WalletIntelligenceProfile.countDocuments();
    expect(count).toBe(1);

    // History & retrieval endpoints
    const histRes = await request(app)
      .get('/api/wallet/intelligence-profile/history')
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(histRes.statusCode).toBe(200);
    expect(histRes.body.items).toHaveLength(1);

    const profileId = res.body.profileId;
    const getOwn = await request(app)
      .get(`/api/wallet/intelligence-profile/${profileId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(getOwn.statusCode).toBe(200);
    expect(getOwn.body.totalTransactions).toBe(5);

    // Ownership enforcement for User B
    const getOther = await request(app)
      .get(`/api/wallet/intelligence-profile/${profileId}`)
      .set('Authorization', `Bearer ${userB.body.token}`);
    expect(getOther.statusCode).toBe(403);

    // Delete by owner
    const delRes = await request(app)
      .delete(`/api/wallet/intelligence-profile/${profileId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(delRes.statusCode).toBe(200);
    expect(await WalletIntelligenceProfile.countDocuments()).toBe(0);
  });

  test('handles empty transaction history without division by zero or fake zeros', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';

    axios.get
      .mockResolvedValueOnce({
        data: { status: '0', message: 'No transactions found', result: [] },
      })
      .mockResolvedValueOnce({
        data: { status: '0', message: 'No transactions found', result: [] },
      });

    const res = await request(app)
      .post('/api/wallet/intelligence-profile')
      .send({ walletAddress: TARGET_WALLET, blockchain: 'ethereum' });

    expect(res.statusCode).toBe(200);
    expect(res.body.totalTransactions).toBe(0);
    expect(res.body.totalCounterparties).toBe(0);
    expect(res.body.averageTransactionValue).toBeNull();
    expect(res.body.medianTransactionValue).toBeNull();
    expect(res.body.firstTransactionDate).toBeNull();
    expect(res.body.lastTransactionDate).toBeNull();
    expect(res.body.flowAnalysis.txRatio).toBeNull();
    expect(res.body.flowAnalysis.txRatioLabel).toBe('N/A');
    expect(res.body.activityClassification.status).toBe('insufficient_data');
    expect(res.body.activityClassification.primaryLabel).toBe(
      'Insufficient Data for Classification'
    );
  });

  test('handles zero outgoing transactions, missing timestamps, and partial history', () => {
    const profile = buildWalletIntelligenceProfile({
      walletAddress: TARGET_WALLET,
      blockchain: 'ethereum',
      provider: 'etherscan',
      truncated: true,
      nativeTransactions: [
        {
          hash: '0x1',
          from: CP_A,
          to: TARGET_WALLET,
          direction: 'incoming',
          valueEth: 1.5,
          timestamp: new Date().toISOString(),
          rawTimestamp: new Date(Date.now() - 200 * 86400 * 1000).toISOString(),
          timestampMissing: false,
          status: 'confirmed',
        },
        {
          hash: '0x2',
          from: CP_B,
          to: TARGET_WALLET,
          direction: 'incoming',
          valueEth: 2.5,
          timestamp: new Date().toISOString(),
          rawTimestamp: null,
          timestampMissing: true,
          status: 'confirmed',
        },
        {
          hash: '0x3',
          from: CP_A,
          to: TARGET_WALLET,
          direction: 'incoming',
          valueEth: 3.5,
          timestamp: new Date(Date.now() - 180 * 86400 * 1000).toISOString(),
          rawTimestamp: new Date(Date.now() - 180 * 86400 * 1000).toISOString(),
          timestampMissing: false,
          status: 'confirmed',
        },
      ],
    });

    expect(profile.totalTransactions).toBe(3);
    expect(profile.outgoingTransactions).toBe(0);
    expect(profile.flowAnalysis.txRatio).toBeNull();
    expect(profile.flowAnalysis.txRatioLabel).toBe('All Incoming (0 outgoing)');
    expect(profile.dataCoverage.partialHistory).toBe(true);
    expect(profile.dataCoverage.missingTimestampCount).toBe(1);

    // 180 days since last valid timestamp -> Dormant Wallet
    const classIds = profile.activityClassification.classifications.map((c) => c.id);
    expect(classIds).toContain('dormant');
  });

  test('classifies Exchange-Like Activity and Highly Active Wallet when thresholds are met', () => {
    const now = Date.now();
    const txs = [];
    for (let i = 0; i < 60; i += 1) {
      const cp = `0x${String(i + 10).padStart(40, 'a')}`;
      const incoming = i % 2 === 0;
      txs.push({
        hash: `0x${String(i + 1).padStart(64, 'b')}`,
        from: incoming ? cp : TARGET_WALLET,
        to: incoming ? TARGET_WALLET : cp,
        direction: incoming ? 'incoming' : 'outgoing',
        valueEth: 0.5,
        timestamp: new Date(now - i * 3600 * 1000).toISOString(),
        rawTimestamp: new Date(now - i * 3600 * 1000).toISOString(),
        timestampMissing: false,
        status: 'confirmed',
      });
    }

    const profile = buildWalletIntelligenceProfile({
      walletAddress: TARGET_WALLET,
      blockchain: 'ethereum',
      nativeTransactions: txs,
    });

    const classIds = profile.activityClassification.classifications.map((c) => c.id);
    expect(classIds).toContain('highly_active');
    expect(classIds).toContain('exchange_like');
    expect(profile.totalCounterparties).toBe(60);
  });
});
