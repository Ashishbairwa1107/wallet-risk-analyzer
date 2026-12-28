const request = require('supertest');
const axios = require('axios');
const mongoose = require('mongoose');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const InvestigationCase = require('../src/models/InvestigationCase');
const Notification = require('../src/models/Notification');
const {
  formatUnitsToNumber,
  normalizeEtherscanNativeTx,
  normalizeEtherscanErc20Tx,
  deduplicateTransactions,
  validateNormalizedTransaction,
} = require('../src/utils/transactionNormalizer');
const {
  extractBehavioralFeatures,
  calculateBehavioralRiskAssessment,
} = require('../src/utils/riskCalculator');
const { sanitizeDiagnosticText } = require('../src/services/blockchainService');

jest.mock('axios');

const WALLET_A = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_B = '0x1111111111111111111111111111111111111111';
const WALLET_C = '0x2222222222222222222222222222222222222222';

function makeTx(hash, from, to, valueWei, tsSeconds, extras = {}) {
  return {
    hash,
    timeStamp: String(tsSeconds),
    from,
    to,
    value: valueWei,
    blockNumber: String(19000000 + (tsSeconds % 10000)),
    isError: '0',
    txreceipt_status: '1',
    gasUsed: '21000',
    gasPrice: '20000000000',
    ...extras,
  };
}

async function registerUser(email, fullName = 'Test Analyst') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123!',
  });
  return res.body;
}

describe('Phase 3 — Transaction Normalization Pipeline', () => {
  test('converts huge wei values precisely using BigInt without IEEE-754 drift', () => {
    // 12345.67890123 ETH in wei (exceeds Number.MAX_SAFE_INTEGER by 1e7x)
    const wei = '12345678901230000000000';
    expect(formatUnitsToNumber(wei, 18, 8)).toBe(12345.67890123);
    expect(formatUnitsToNumber('0xde0b6b3a7640000', 18, 8)).toBe(1);
    expect(formatUnitsToNumber('2500000', 6, 8)).toBe(2.5); // USDC 6 decimals
  });

  test('normalizes native ETH and ERC-20 transfers while keeping asset units strictly separated', () => {
    const nowSec = Math.floor(Date.now() / 1000) - 3600;
    const nativeTx = normalizeEtherscanNativeTx(
      makeTx('0x' + 'a'.repeat(64), WALLET_B, WALLET_A, '1500000000000000000', nowSec),
      WALLET_A,
      'ethereum'
    );
    const tokenTx = normalizeEtherscanErc20Tx(
      {
        hash: '0x' + 'b'.repeat(64),
        timeStamp: String(nowSec),
        from: WALLET_B,
        to: WALLET_A,
        value: '500000000',
        tokenDecimal: '6',
        tokenSymbol: 'USDC',
        tokenName: 'USD Coin',
        contractAddress: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        blockNumber: '19000100',
        logIndex: '3',
      },
      WALLET_A,
      'ethereum'
    );

    expect(nativeTx.transactionHash).toBe('0x' + 'a'.repeat(64));
    expect(nativeTx.network).toBe('ethereum');
    expect(nativeTx.value).toBe(1.5);
    expect(nativeTx.asset).toBe('ETH');
    expect(nativeTx.gasUsed).toBe(21000);
    expect(nativeTx.transactionDirection).toBe('incoming');
    expect(nativeTx.transactionStatus).toBe('confirmed');
    expect(validateNormalizedTransaction(nativeTx).valid).toBe(true);

    // ERC-20 transfer must NEVER contribute to native ETH value
    expect(tokenTx.value).toBe(0);
    expect(tokenTx.valueEth).toBe(0);
    expect(tokenTx.tokenValue).toBe(500);
    expect(tokenTx.asset).toBe('USDC');
    expect(tokenTx.assetType).toBe('erc20');
    expect(validateNormalizedTransaction(tokenTx).valid).toBe(true);
  });

  test('deduplicates native transactions and skips invalid records', () => {
    const nowSec = Math.floor(Date.now() / 1000) - 3600;
    const tx1 = normalizeEtherscanNativeTx(
      makeTx('0x' + 'c'.repeat(64), WALLET_B, WALLET_A, '1000000000000000000', nowSec),
      WALLET_A,
      'ethereum'
    );
    const txDup = { ...tx1 };
    const txInvalid = { hash: '', value: -5, direction: 'sideways', status: 'weird' };

    const result = deduplicateTransactions([tx1, txDup, txInvalid]);
    expect(result.transactions).toHaveLength(1);
    expect(result.duplicatesRemoved).toBe(1);
    expect(result.invalidSkipped).toBe(1);
  });
});

describe('Phase 4 — Wallet Behavioral Feature Extraction', () => {
  test('handles empty transaction datasets safely without division by zero', () => {
    const features = extractBehavioralFeatures(WALLET_A, []);
    expect(features.totalTransactions).toBe(0);
    expect(features.medianTransactionValue).toBe(0);
    expect(features.volumeStdDev).toBe(0);
    expect(features.volumeCoefficientOfVariation).toBe(0);
    expect(features.repeatedCounterpartiesCount).toBe(0);
    expect(features.firstTransactionDate).toBe('');
    expect(features.lastTransactionDate).toBe('');
    expect(features.hourlyActivityDistribution).toHaveLength(24);
  });

  test('calculates all 14 behavioral features accurately and excludes ERC-20 transfers', () => {
    const baseSec = Math.floor(Date.UTC(2026, 0, 1, 10, 0, 0) / 1000);
    const txs = [
      normalizeEtherscanNativeTx(makeTx('0x' + '1'.repeat(64), WALLET_B, WALLET_A, '1000000000000000000', baseSec), WALLET_A),
      normalizeEtherscanNativeTx(makeTx('0x' + '2'.repeat(64), WALLET_B, WALLET_A, '3000000000000000000', baseSec + 1800), WALLET_A),
      normalizeEtherscanNativeTx(makeTx('0x' + '3'.repeat(64), WALLET_A, WALLET_C, '5000000000000000000', baseSec + 86400), WALLET_A),
      // ERC-20 transfer must be excluded from native ETH metrics
      normalizeEtherscanErc20Tx(
        {
          hash: '0x' + '4'.repeat(64),
          timeStamp: String(baseSec + 90000),
          from: WALLET_B,
          to: WALLET_A,
          value: '999999000000',
          tokenDecimal: '6',
          tokenSymbol: 'USDT',
          contractAddress: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        },
        WALLET_A
      ),
    ];

    const features = extractBehavioralFeatures(WALLET_A, txs);
    expect(features.sampleSize).toBe(3);
    expect(features.excludedNonNativeCount).toBe(1);
    expect(features.totalTransactions).toBe(3);
    expect(features.incomingTransactions).toBe(2);
    expect(features.outgoingTransactions).toBe(1);
    expect(features.incomingValue).toBe(4);
    expect(features.outgoingValue).toBe(5);
    expect(features.averageTransactionValue).toBe(3);
    expect(features.medianTransactionValue).toBe(3);
    expect(features.minTransactionValue).toBe(1);
    expect(features.maxTransactionValue).toBe(5);
    expect(features.volumeStdDev).toBeCloseTo(1.632993, 4);
    expect(features.volumeCoefficientOfVariation).toBeCloseTo(0.5443, 3);
    expect(features.uniqueCounterparties).toBe(2);
    expect(features.repeatedCounterpartiesCount).toBe(1);
    expect(features.repeatedCounterpartyInteractions[0].address).toBe(WALLET_B);
    expect(features.repeatedCounterpartyInteractions[0].count).toBe(2);
    expect(features.activeDaysCount).toBe(2);
    expect(features.dailyActivityDistribution).toHaveLength(2);
    expect(features.hourlyActivityDistribution[10]).toBe(3); // All 3 txs are in UTC hour 10 (two on day 1, one on day 2)
    expect(features.firstTransactionDate).toBe(new Date(baseSec * 1000).toISOString());
    expect(features.lastTransactionDate).toBe(new Date((baseSec + 86400) * 1000).toISOString());
  });

  test('includes explicit methodology and non-calibration caveat', () => {
    const assessment = calculateBehavioralRiskAssessment(WALLET_A, []);
    expect(assessment.riskMethodology.isCalibratedProbability).toBe(false);
    expect(assessment.riskMethodology.type).toBe('rule_based_behavioral_baseline');
    expect(Array.isArray(assessment.dataLimitations)).toBe(true);
    expect(assessment.dataLimitations.length).toBeGreaterThan(0);
  });
});

describe('Phase 1, 2, 5–9 — End-to-End API, Error Handling & Access Control', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;
  const originalMlEnabled = env.ML_SERVICE_ENABLED;

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    env.ML_SERVICE_ENABLED = originalMlEnabled;
    jest.resetAllMocks();
  });

  test('scrubs API keys from diagnostic error strings', () => {
    env.ETHERSCAN_API_KEY = 'secret-eth-key-12345';
    env.ALCHEMY_API_KEY = 'secret-alchemy-key-67890';
    const leaked =
      'GET https://api.etherscan.io/v2/api?apikey=secret-eth-key-12345 & https://eth-mainnet.g.alchemy.com/v2/secret-alchemy-key-67890 failed';
    const cleaned = sanitizeDiagnosticText(leaked);
    expect(cleaned).not.toContain('secret-eth-key-12345');
    expect(cleaned).not.toContain('secret-alchemy-key-67890');
    expect(cleaned).toContain('[REDACTED]');
  });

  test('Scenario 1: valid wallet address with available transactions succeeds and persists normalized fields', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
    const baseSec = Math.floor(Date.now() / 1000) - 7200;
    axios.get.mockResolvedValueOnce({
      data: {
        status: '1',
        message: 'OK',
        result: [
          makeTx('0x' + 'a'.repeat(64), WALLET_B, WALLET_A, '2000000000000000000', baseSec),
          makeTx('0x' + 'a'.repeat(64), WALLET_B, WALLET_A, '2000000000000000000', baseSec), // duplicate across page boundary
          makeTx('0x' + 'b'.repeat(64), WALLET_A, WALLET_C, '500000000000000000', baseSec + 1800),
        ],
      },
    });

    const auth = await registerUser('owner1@example.com');
    const res = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${auth.token}`)
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });

    expect(res.statusCode).toBe(200);
    expect(res.body.totalTransactions).toBe(2);
    expect(res.body.dataCoverage.duplicatesRemoved).toBe(1);
    expect(res.body.mlAssessment.modelAvailable).toBe(false);
    expect(res.body.ruleBasedBaseline.isMachineLearning).toBe(false);
    expect(res.body.riskMethodology.isCalibratedProbability).toBe(false);

    const savedTxs = await Transaction.find({ analysisId: res.body.analysisId }).lean();
    expect(savedTxs).toHaveLength(2);
    expect(savedTxs[0].asset).toBe('ETH');
    expect(savedTxs[0].gasUsed).toBe(21000);
  });

  test('Scenario 2: valid wallet address with no transaction history returns honest empty-history assessment', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = false;
    axios.get.mockResolvedValueOnce({
      data: {
        status: '0',
        message: 'No transactions found',
        result: [],
      },
    });

    const res = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });

    expect(res.statusCode).toBe(200);
    expect(res.body.totalTransactions).toBe(0);
    expect(res.body.riskCategory).toBe('Low');
    expect(res.body.insights[0].id).toBe('ind-no-activity');
    expect(res.body.dataCoverage.sampleSize).toBe(0);
  });

  test('Scenario 3: invalid wallet address rejected with 400', async () => {
    const res = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: '0xINVALID', chain: 'ethereum' });
    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('Scenario 4: unsupported network rejected with 400', async () => {
    const res1 = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'solana' });
    expect(res1.statusCode).toBe(400);

    env.ETHERSCAN_API_KEY = 'dummy-key';
    const res2 = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'polygon' });
    expect(res2.statusCode).toBe(400);
    expect(res2.body.message).toMatch(/Ethereum Mainnet only/i);
  });

  test('Scenario 5: blockchain provider timeout, invalid API key, and network failures handled safely', async () => {
    env.ETHERSCAN_API_KEY = 'super-secret-etherscan-key';

    // Timeout -> 504
    const timeoutErr = new Error('timeout of 12000ms exceeded');
    timeoutErr.code = 'ECONNABORTED';
    axios.get.mockRejectedValueOnce(timeoutErr);
    const timeoutRes = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(timeoutRes.statusCode).toBe(504);
    expect(timeoutRes.body.message).toMatch(/timed out/i);

    // Invalid API key -> 502 without leaking key
    axios.get.mockResolvedValueOnce({
      data: { status: '0', message: 'NOTOK', result: 'Invalid API Key' },
    });
    const keyRes = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(keyRes.statusCode).toBe(502);
    expect(keyRes.body.message).not.toContain('super-secret-etherscan-key');
  });

  test('Scenario 6: blockchain provider rate limiting returns 429', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';

    axios.get.mockRejectedValueOnce({
      message: 'Request failed with status code 429',
      response: { status: 429 },
    });
    const res1 = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(res1.statusCode).toBe(429);

    axios.get.mockResolvedValueOnce({
      data: { status: '0', message: 'NOTOK', result: 'Max rate limit reached' },
    });
    const res2 = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(res2.statusCode).toBe(429);
  });

  test('Scenario 7 & 8: ML service unavailable and missing trained model degrade honestly', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ML_SERVICE_ENABLED = true;
    const baseSec = Math.floor(Date.now() / 1000) - 3600;

    // Missing trained model
    axios.get.mockResolvedValueOnce({
      data: {
        status: '1',
        message: 'OK',
        result: [makeTx('0x' + 'd'.repeat(64), WALLET_B, WALLET_A, '1000000000000000000', baseSec)],
      },
    });
    axios.post.mockResolvedValueOnce({
      data: {
        ml_status: 'ML model unavailable',
        model_available: false,
        prediction: null,
        risk_score: null,
        model_version: 'unavailable',
        message: 'No trained Ethereum wallet model loaded.',
      },
    });

    const missingModelRes = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(missingModelRes.statusCode).toBe(200);
    expect(missingModelRes.body.mlStatus).toBe('unavailable');
    expect(missingModelRes.body.modelVersion).toBe('rule-based-baseline-v1');

    // Malformed ML payload -> rejected by Node validator
    axios.get.mockResolvedValueOnce({
      data: {
        status: '1',
        message: 'OK',
        result: [makeTx('0x' + 'e'.repeat(64), WALLET_B, WALLET_A, '1000000000000000000', baseSec)],
      },
    });
    axios.post.mockResolvedValueOnce({
      data: {
        ml_status: 'trained_model',
        model_available: true,
        risk_score: 999, // invalid out-of-range score!
      },
    });
    const invalidMlRes = await request(app)
      .post('/api/wallet/analyze')
      .send({ wallet_address: WALLET_A, chain: 'ethereum' });
    expect(invalidMlRes.statusCode).toBe(200);
    expect(invalidMlRes.body.mlStatus).toBe('error');
    expect(invalidMlRes.body.mlAssessment.errorCode).toBe('INVALID_ML_RESPONSE');
    expect(invalidMlRes.body.riskScore).toBeLessThanOrEqual(100);
  });

  test('Scenario 10: dashboard returns 503 when MongoDB connection is unavailable', async () => {
    const auth = await registerUser('dbdown@example.com');
    const netErr = new Error('connect ECONNREFUSED 127.0.0.1:27017');
    netErr.name = 'MongoServerSelectionError';
    const aggSpy = jest.spyOn(WalletAnalysis, 'aggregate').mockRejectedValueOnce(netErr);

    try {
      const res = await request(app)
        .get('/api/dashboard/metrics')
        .set('Authorization', `Bearer ${auth.token}`);
      expect(res.statusCode).toBe(503);
      expect(res.body.success).toBe(false);
    } finally {
      aggSpy.mockRestore();
    }
  });

  test('Scenario 11: empty dashboard database returns clean zeros and empty series', async () => {
    const auth = await registerUser('empty@example.com');
    const res = await request(app)
      .get('/api/dashboard/metrics')
      .set('Authorization', `Bearer ${auth.token}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.totalWalletsAnalyzed).toBe(0);
    expect(res.body.lowRiskWallets).toBe(0);
    expect(res.body.mediumRiskWallets).toBe(0);
    expect(res.body.highRiskWallets).toBe(0);
    expect(res.body.totalTransactions).toBe(0);
    expect(res.body.completedMlAnalyses).toBe(0);
    expect(res.body.activeInvestigations).toBe(0);
    expect(res.body.unreadNotifications).toBe(0);
    expect(res.body.activityTrend).toEqual([]);
    expect(res.body.volumeByDay).toEqual([]);
  });

  test('Dashboard aggregation deduplicates re-analyzed wallets, excludes demo records, and applies date filters', async () => {
    const auth = await registerUser('agg@example.com');
    const now = new Date();
    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);

    await WalletAnalysis.create([
      {
        userId: auth.user.id,
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        riskScore: 72,
        riskLevel: 'HIGH',
        riskCategory: 'High',
        analysisSource: 'live',
        mlStatus: 'trained_model',
        totalTransactions: 10,
        suspiciousIndicators: [{ id: 'ind-1', title: 'High freq', severity: 'high' }],
        createdAt: now,
      },
      {
        // Older run of the SAME wallet — should NOT double-count wallet tier KPIs!
        userId: auth.user.id,
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        riskScore: 68,
        riskLevel: 'HIGH',
        riskCategory: 'High',
        analysisSource: 'live',
        mlStatus: 'unavailable',
        totalTransactions: 8,
        suspiciousIndicators: [{ id: 'ind-1', title: 'High freq', severity: 'high' }],
        createdAt: oldDate,
      },
      {
        // Demo record — MUST be excluded from Live dashboard metrics!
        userId: auth.user.id,
        walletAddress: WALLET_C,
        blockchain: 'ethereum',
        riskScore: 95,
        riskLevel: 'CRITICAL',
        riskCategory: 'Critical',
        analysisSource: 'demo',
        mlStatus: 'disabled',
        totalTransactions: 99,
      },
    ]);

    await InvestigationCase.create({
      userId: auth.user.id,
      createdBy: auth.user.id,
      caseId: 'CASE-2026-0001',
      title: 'Open Case',
      description: 'Investigating repeated high-velocity pass-through transfers.',
      investigationObjective: 'Determine whether observed outflows link to flagged relays.',
      status: 'Open',
      priority: 'High',
    });

    await Notification.create({
      userId: auth.user.id,
      type: 'high_risk',
      title: 'Alert',
      message: 'High risk detected',
      isRead: false,
    });

    const allRes = await request(app)
      .get('/api/dashboard/metrics?range=all')
      .set('Authorization', `Bearer ${auth.token}`);
    expect(allRes.statusCode).toBe(200);
    expect(allRes.body.totalWalletsAnalyzed).toBe(1);
    expect(allRes.body.highRiskWallets).toBe(1);
    expect(allRes.body.criticalRiskWallets).toBe(0);
    expect(allRes.body.totalTransactions).toBe(10);
    expect(allRes.body.totalAnalyses).toBe(2);
    expect(allRes.body.completedMlAnalyses).toBe(1);
    expect(allRes.body.activeInvestigations).toBe(1);
    expect(allRes.body.unreadNotifications).toBe(1);

    const last30Res = await request(app)
      .get('/api/dashboard/metrics?range=30d')
      .set('Authorization', `Bearer ${auth.token}`);
    expect(last30Res.statusCode).toBe(200);
    expect(last30Res.body.totalAnalyses).toBe(1);
  });

  test('Scenario 12 & 13: owner accesses own analysis (200), another user is denied (403)', async () => {
    const owner = await registerUser('owner-acl@example.com');
    const intruder = await registerUser('intruder@example.com');

    const record = await WalletAnalysis.create({
      userId: owner.user.id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 40,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium',
      analysisSource: 'live',
      totalTransactions: 1,
    });

    const ownerRes = await request(app)
      .get(`/api/wallet/${record._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerRes.statusCode).toBe(200);
    expect(ownerRes.body.analysisId).toBe(record._id.toString());

    const intruderRes = await request(app)
      .get(`/api/wallet/${record._id}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderRes.statusCode).toBe(403);
    expect(intruderRes.body.success).toBe(false);
  });
});
