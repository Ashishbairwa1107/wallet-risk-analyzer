const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const { clearTimelineCache } = require('../src/services/transactionTimelineService');

jest.mock('axios');

const WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const CP_1 = '0x1111111111111111111111111111111111111111';
const CP_2 = '0x2222222222222222222222222222222222222222';
const TOKEN_ADDR = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';

const NOW_SEC = Math.floor(Date.now() / 1000);
const DAY_SEC = 86400;

function makeHash(seed) {
  return `0x${String(seed).padStart(64, 'a')}`;
}

function buildEtherscanNativeMock(txs) {
  return {
    data: {
      status: '1',
      message: 'OK',
      result: txs,
    },
  };
}

function buildEtherscanTokenMock(txs = []) {
  if (txs.length === 0) {
    return {
      data: {
        status: '0',
        message: 'No transactions found',
        result: [],
      },
    };
  }
  return {
    data: {
      status: '1',
      message: 'OK',
      result: txs,
    },
  };
}

async function registerUser(email) {
  const res = await request(app).post('/api/auth/register').send({
    fullName: email.split('@')[0],
    email,
    password: 'Password123',
  });
  return { token: res.body.token, userId: res.body.user.id };
}

describe('Advanced Transaction Timeline API', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;

  beforeEach(() => {
    clearTimelineCache();
    env.ETHERSCAN_API_KEY = 'dummy-etherscan-key';
    env.ALCHEMY_API_KEY = '';
    env.ML_SERVICE_ENABLED = false;
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    jest.resetAllMocks();
  });

  test('requires authentication on all timeline endpoints', async () => {
    const r1 = await request(app).get(`/api/transaction-timeline/${WALLET}`);
    expect(r1.statusCode).toBe(401);

    const r2 = await request(app).get(`/api/transaction-timeline/${WALLET}/anomalies`);
    expect(r2.statusCode).toBe(401);

    const r3 = await request(app).get(`/api/transaction-timeline/${WALLET}/tx/${makeHash(1)}`);
    expect(r3.statusCode).toBe(401);
  });

  test('validates wallet address and query parameters', async () => {
    const { token } = await registerUser('validator@example.com');

    const badAddr = await request(app)
      .get('/api/transaction-timeline/not-an-address')
      .set('Authorization', `Bearer ${token}`);
    expect(badAddr.statusCode).toBe(400);

    const badDateRange = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?startDate=2026-12-20&endDate=2026-12-01`)
      .set('Authorization', `Bearer ${token}`);
    expect(badDateRange.statusCode).toBe(400);

    const badAmounts = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?minAmount=10&maxAmount=2`)
      .set('Authorization', `Bearer ${token}`);
    expect(badAmounts.statusCode).toBe(400);

    const badSort = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?sortOrder=random`)
      .set('Authorization', `Bearer ${token}`);
    expect(badSort.statusCode).toBe(400);

    const badLimit = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?limit=500`)
      .set('Authorization', `Bearer ${token}`);
    expect(badLimit.statusCode).toBe(400);
  });

  test('returns deduplicated incoming/outgoing txs with strictly separated native & token volumes', async () => {
    const { token } = await registerUser('separation@example.com');

    const nativeTxs = [
      {
        hash: makeHash(1),
        timeStamp: String(NOW_SEC - 10 * DAY_SEC),
        from: CP_1,
        to: WALLET,
        value: '2000000000000000000', // 2 ETH in
        blockNumber: '19000001',
        isError: '0',
        txreceipt_status: '1',
      },
      // Duplicate hash should be deduplicated
      {
        hash: makeHash(1),
        timeStamp: String(NOW_SEC - 10 * DAY_SEC),
        from: CP_1,
        to: WALLET,
        value: '2000000000000000000',
        blockNumber: '19000001',
        isError: '0',
        txreceipt_status: '1',
      },
      {
        hash: makeHash(2),
        timeStamp: String(NOW_SEC - 5 * DAY_SEC),
        from: WALLET,
        to: CP_2,
        value: '500000000000000000', // 0.5 ETH out
        blockNumber: '19000010',
        isError: '1', // failed
        txreceipt_status: '0',
      },
    ];

    const tokenTxs = [
      {
        hash: makeHash(3),
        timeStamp: String(NOW_SEC - 2 * DAY_SEC),
        from: CP_1,
        to: WALLET,
        value: '500000000', // 500 USDC (6 decimals)
        tokenSymbol: 'USDC',
        tokenName: 'USD Coin',
        tokenDecimal: '6',
        contractAddress: TOKEN_ADDR,
        blockNumber: '19000020',
        logIndex: '12',
      },
    ];

    axios.get
      .mockResolvedValueOnce(buildEtherscanNativeMock(nativeTxs))
      .mockResolvedValueOnce(buildEtherscanTokenMock(tokenTxs));

    const res = await request(app)
      .get(`/api/transaction-timeline/${WALLET}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.headers['x-total-count']).toBe('3');
    expect(res.body.summary.totalTransactions).toBe(3);
    expect(res.body.summary.incomingCount).toBe(2); // 1 ETH in + 1 USDC in
    expect(res.body.summary.outgoingCount).toBe(1); // 1 ETH out
    // Native volume MUST exclude the 500 USDC transfer
    expect(res.body.summary.nativeIncomingVolume).toBe(2);
    expect(res.body.summary.nativeOutgoingVolume).toBe(0.5);
    expect(res.body.summary.nativeTotalVolume).toBe(2.5);
    expect(res.body.summary.nativeAverageValue).toBe(1.25);
    expect(res.body.summary.statusBreakdown.confirmed).toBe(2);
    expect(res.body.summary.statusBreakdown.failed).toBe(1);
    expect(res.body.summary.tokenVolumes).toHaveLength(1);
    expect(res.body.summary.tokenVolumes[0].symbol).toBe('USDC');
    expect(res.body.summary.tokenVolumes[0].incomingVolume).toBe(500);
    expect(res.body.availableAssets.map((a) => a.symbol)).toEqual(['ETH', 'USDC']);
  });

  test('supports direction, asset, amount, status, sortOrder, and pagination filters', async () => {
    const { token } = await registerUser('filters@example.com');

    const nativeTxs = Array.from({ length: 6 }, (_, i) => ({
      hash: makeHash(10 + i),
      timeStamp: String(NOW_SEC - (6 - i) * DAY_SEC),
      from: i % 2 === 0 ? CP_1 : WALLET,
      to: i % 2 === 0 ? WALLET : CP_2,
      value: String((i + 1) * 1e18), // 1,2,3,4,5,6 ETH
      blockNumber: String(19000100 + i),
      isError: i === 5 ? '1' : '0',
      txreceipt_status: i === 5 ? '0' : '1',
    }));

    // Ascending chronological sort + pagination
    axios.get
      .mockResolvedValueOnce(buildEtherscanNativeMock(nativeTxs))
      .mockResolvedValueOnce(buildEtherscanTokenMock([]));

    const pageRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?sortOrder=asc&page=2&limit=2`)
      .set('Authorization', `Bearer ${token}`);

    expect(pageRes.statusCode).toBe(200);
    expect(pageRes.body.pagination.total).toBe(6);
    expect(pageRes.body.pagination.totalPages).toBe(3);
    expect(pageRes.body.transactions).toHaveLength(2);
    expect(pageRes.body.transactions[0].amount).toBe(3);
    expect(pageRes.body.transactions[1].amount).toBe(4);

    // Direction + amount filter
    axios.get
      .mockResolvedValueOnce(buildEtherscanNativeMock(nativeTxs))
      .mockResolvedValueOnce(buildEtherscanTokenMock([]));

    const filteredRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?direction=incoming&minAmount=2&maxAmount=5`)
      .set('Authorization', `Bearer ${token}`);

    expect(filteredRes.statusCode).toBe(200);
    expect(filteredRes.body.transactions.every((t) => t.direction === 'incoming')).toBe(true);
    expect(filteredRes.body.transactions.every((t) => t.amount >= 2 && t.amount <= 5)).toBe(true);
    expect(filteredRes.body.transactions.map((t) => t.amount)).toEqual([5, 3]);

    // Status filter
    axios.get
      .mockResolvedValueOnce(buildEtherscanNativeMock(nativeTxs))
      .mockResolvedValueOnce(buildEtherscanTokenMock([]));

    const failedRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}?status=failed`)
      .set('Authorization', `Bearer ${token}`);

    expect(failedRes.statusCode).toBe(200);
    expect(failedRes.body.transactions).toHaveLength(1);
    expect(failedRes.body.transactions[0].status).toBe('failed');
  });

  test('detects documented rule-based anomalies and exposes methodology', async () => {
    const { token } = await registerUser('anomalies@example.com');

    const baseTime = NOW_SEC - 10 * DAY_SEC;
    const nativeTxs = [
      // Typical ~1 ETH baseline transactions
      { hash: makeHash(20), timeStamp: String(baseTime), from: CP_1, to: WALLET, value: String(1e18), blockNumber: '19000001', isError: '0', txreceipt_status: '1' },
      { hash: makeHash(21), timeStamp: String(baseTime + DAY_SEC), from: CP_1, to: WALLET, value: String(1e18), blockNumber: '19000002', isError: '0', txreceipt_status: '1' },
      { hash: makeHash(22), timeStamp: String(baseTime + 2 * DAY_SEC), from: CP_1, to: WALLET, value: String(1.1e18), blockNumber: '19000003', isError: '0', txreceipt_status: '1' },
      { hash: makeHash(23), timeStamp: String(baseTime + 3 * DAY_SEC), from: CP_1, to: WALLET, value: String(0.9e18), blockNumber: '19000004', isError: '0', txreceipt_status: '1' },
      // Sudden rapid outgoing cluster with unusually large transfer
      { hash: makeHash(24), timeStamp: String(baseTime + 6 * DAY_SEC), from: WALLET, to: CP_2, value: String(25e18), blockNumber: '19000050', isError: '0', txreceipt_status: '1' },
      { hash: makeHash(25), timeStamp: String(baseTime + 6 * DAY_SEC + 120), from: WALLET, to: CP_2, value: String(1e18), blockNumber: '19000051', isError: '0', txreceipt_status: '1' },
      { hash: makeHash(26), timeStamp: String(baseTime + 6 * DAY_SEC + 240), from: WALLET, to: CP_2, value: String(1e18), blockNumber: '19000052', isError: '0', txreceipt_status: '1' },
    ];

    axios.get
      .mockResolvedValueOnce(buildEtherscanNativeMock(nativeTxs))
      .mockResolvedValueOnce(buildEtherscanTokenMock([]));

    const res = await request(app)
      .get(`/api/transaction-timeline/${WALLET}/anomalies`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.anomalyCount).toBeGreaterThan(0);
    expect(Array.isArray(res.body.detectionMethodology)).toBe(true);
    expect(res.body.detectionMethodology.length).toBeGreaterThanOrEqual(5);

    const categories = res.body.anomalies.map((a) => a.category);
    expect(categories).toContain('large_transaction');
    expect(categories).toContain('rapid_transfer');
    expect(categories).toContain('repeated_counterparty');
    expect(categories).toContain('direction_pattern_shift');
    expect(res.body.anomalies.every((a) => a.detectionMethod !== 'ml_based')).toBe(true);
  });

  test('falls back to owning user persisted MongoDB transactions and enforces cross-user isolation', async () => {
    const userA = await registerUser('owner@example.com');
    const userB = await registerUser('other@example.com');

    const analysis = await WalletAnalysis.create({
      userId: userA.userId,
      walletAddress: WALLET,
      blockchain: 'ethereum',
      riskScore: 72,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      analysisSource: 'live',
      totalTransactions: 1,
      incomingTransactions: 1,
      outgoingTransactions: 0,
      incomingValue: 3.5,
      outgoingValue: 0,
      averageTransactionValue: 3.5,
      uniqueCounterparties: 1,
    });

    await Transaction.create({
      analysisId: analysis._id,
      transactionHash: makeHash(99),
      fromAddress: CP_1,
      toAddress: WALLET,
      value: 3.5,
      timestamp: new Date(Date.now() - 2 * DAY_SEC * 1000),
      blockNumber: 19000999,
      direction: 'incoming',
      status: 'confirmed',
      flaggedCounterparty: true,
      counterpartyLabel: 'Reported Phishing Sink',
    });

    // Simulate provider failure (429)
    const rateErr = new Error('Too Many Requests');
    rateErr.response = { status: 429 };
    axios.get.mockRejectedValueOnce(rateErr);

    // Owner receives persisted fallback with partialData warning
    const ownerRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}`)
      .set('Authorization', `Bearer ${userA.token}`);

    expect(ownerRes.statusCode).toBe(200);
    expect(ownerRes.body.dataCoverage.source).toBe('stored_analysis');
    expect(ownerRes.body.dataCoverage.partialData).toBe(true);
    expect(ownerRes.body.transactions).toHaveLength(1);
    expect(ownerRes.body.transactions[0].flaggedCounterparty).toBe(true);
    expect(ownerRes.body.mlContext.available).toBe(true);
    expect(ownerRes.body.mlContext.riskScore).toBe(72);

    // Other user has no persisted data, so provider error propagates cleanly
    axios.get.mockRejectedValueOnce(rateErr);
    const otherRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}`)
      .set('Authorization', `Bearer ${userB.token}`);

    expect(otherRes.statusCode).toBe(429);
  });

  test('returns honest empty state with null native averages and dates when wallet has no txs', async () => {
    const { token } = await registerUser('empty@example.com');

    axios.get
      .mockResolvedValueOnce({
        data: { status: '0', message: 'No transactions found', result: [] },
      })
      .mockResolvedValueOnce(buildEtherscanTokenMock([]));

    const res = await request(app)
      .get(`/api/transaction-timeline/${WALLET}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.summary.totalTransactions).toBe(0);
    expect(res.body.summary.nativeAverageValue).toBeNull();
    expect(res.body.summary.nativeTotalVolume).toBeNull();
    expect(res.body.summary.firstTransactionDate).toBeNull();
    expect(res.body.summary.lastTransactionDate).toBeNull();
    expect(res.body.transactions).toEqual([]);
  });

  test('returns 503 when no live provider is configured and no stored analysis exists', async () => {
    env.ETHERSCAN_API_KEY = '';
    env.ALCHEMY_API_KEY = '';
    const { token } = await registerUser('noconfig@example.com');

    const res = await request(app)
      .get(`/api/transaction-timeline/${WALLET}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.statusCode).toBe(503);
  });

  test('validates tx hash and returns on-chain fee/gas details on /tx/:txHash', async () => {
    const { token } = await registerUser('txdetail@example.com');

    const badHash = await request(app)
      .get(`/api/transaction-timeline/${WALLET}/tx/0x123`)
      .set('Authorization', `Bearer ${token}`);
    expect(badHash.statusCode).toBe(400);

    const txHash = makeHash(55);
    axios.get
      .mockResolvedValueOnce({
        data: {
          result: {
            hash: txHash,
            from: CP_1,
            to: WALLET,
            value: '0xde0b6b3a7640000', // 1 ETH
            gas: '0x5208',
            gasPrice: '0x4a817c800', // 20 Gwei
            blockNumber: '0x121eac0',
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          result: {
            status: '0x1',
            gasUsed: '0x5208',
            effectiveGasPrice: '0x4a817c800',
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          result: {
            timestamp: '0x65a00000',
          },
        },
      });

    const okRes = await request(app)
      .get(`/api/transaction-timeline/${WALLET}/tx/${txHash}`)
      .set('Authorization', `Bearer ${token}`);

    expect(okRes.statusCode).toBe(200);
    expect(okRes.body.available).toBe(true);
    expect(okRes.body.transaction.gasUsed).toBe(21000);
    expect(okRes.body.transaction.gasPriceGwei).toBe(20);
    expect(okRes.body.transaction.transactionFeeEth).toBe(0.00042);
    expect(okRes.body.explorerUrl).toContain('https://etherscan.io/tx/');
  });
});
