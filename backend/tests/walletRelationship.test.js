const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');
const Notification = require('../src/models/Notification');
const { normalizeAndDeduplicateTransactions } = require('../src/services/fundFlowService');
const {
  buildWalletRelationshipResult,
} = require('../src/services/walletRelationshipService');
const {
  resolveThresholds,
} = require('../src/utils/walletRelationshipValidation');

jest.mock('axios');

const WALLET_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const WALLET_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const WALLET_C = '0xcccccccccccccccccccccccccccccccccccccccc';
const WALLET_D = '0xdddddddddddddddddddddddddddddddddddddddd';
const CONTRACT_X = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';

function makeEtherscanTx({
  hash,
  from,
  to,
  valueWei = '1000000000000000000',
  tsSec,
  blockNumber = '19000001',
  isError = '0',
  txreceipt_status = '1',
  input = '0x',
}) {
  return {
    hash,
    from,
    to,
    value: valueWei,
    timeStamp: tsSec !== undefined && tsSec !== null ? String(tsSec) : '',
    blockNumber: String(blockNumber),
    isError,
    txreceipt_status,
    input,
  };
}

function makeEtherscanTokenTx({
  hash,
  from,
  to,
  valueRaw = '500000000',
  decimals = '6',
  symbol = 'USDC',
  contractAddress = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  tsSec,
  logIndex = '0',
  blockNumber = '19000010',
}) {
  return {
    hash,
    from,
    to,
    value: valueRaw,
    tokenDecimal: decimals,
    tokenSymbol: symbol,
    tokenName: symbol,
    contractAddress,
    timeStamp: tsSec !== undefined && tsSec !== null ? String(tsSec) : '',
    logIndex: String(logIndex),
    blockNumber: String(blockNumber),
  };
}

function buildNorm(nativeTxs = [], tokenTxs = []) {
  return normalizeAndDeduplicateTransactions(
    [{ transactions: nativeTxs, tokenTransfers: tokenTxs }],
    'ETH'
  );
}

describe('Suspicious Wallet Relationship Detection (/api/wallet-relationships)', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    jest.resetAllMocks();
  });

  test('detects shared counterparties between wallets without assuming common ownership', () => {
    const baseMs = Date.UTC(2026, 6, 1, 12, 0, 0);
    const norm = buildNorm([
      {
        hash: '0x101',
        from: WALLET_A,
        to: WALLET_C,
        valueEth: 2.0,
        timestamp: new Date(baseMs).toISOString(),
        rawTimestamp: new Date(baseMs).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x102',
        from: WALLET_A,
        to: WALLET_B,
        valueEth: 1.0,
        timestamp: new Date(baseMs + 60000).toISOString(),
        rawTimestamp: new Date(baseMs + 60000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x103',
        from: WALLET_B,
        to: WALLET_C,
        valueEth: 3.5,
        timestamp: new Date(baseMs + 120000).toISOString(),
        rawTimestamp: new Date(baseMs + 120000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
    ]);

    const result = buildWalletRelationshipResult({
      config: {
        rootWalletAddress: WALLET_A,
        blockchain: 'ethereum',
        depth: 2,
        thresholds: resolveThresholds(),
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A, WALLET_B, WALLET_C],
        failedFetches: [],
        frontierSkippedCount: 0,
      },
      allNormalized: norm,
      riskAssessmentsByWallet: {
        [WALLET_C]: {
          analysisId: '507f1f77bcf86cd799439011',
          riskScore: 82,
          riskCategory: 'Critical',
          riskLevel: 'CRITICAL',
          analyzedAt: new Date(baseMs).toISOString(),
        },
      },
    });

    const shared = result.sharedCounterparties.find(
      (s) =>
        s.sharedCounterparty === WALLET_C &&
        ((s.walletA === WALLET_A && s.walletB === WALLET_B) ||
          (s.walletA === WALLET_B && s.walletB === WALLET_A))
    );

    expect(shared).toBeDefined();
    expect(shared.interactionCount).toBe(2);
    expect(shared.existingRiskCategory).toBe('Critical');
    expect(shared.direction).toBe('Both Outgoing to Counterparty');
    expect(result.networkSummary.narrativeSummary).toContain('shared third-party counterparty');
    expect(result.networkSummary.disclaimer).toMatch(/do not prove common ownership/i);
  });

  test('detects repeated and reciprocal interactions using configurable thresholds without mislabeling normal repeats', () => {
    const baseMs = Date.UTC(2026, 6, 2, 10, 0, 0);
    const txs = [
      // Burst + small-value + reciprocal between A and B
      {
        hash: '0x201',
        from: WALLET_A,
        to: WALLET_B,
        valueEth: 0.005,
        timestamp: new Date(baseMs).toISOString(),
        rawTimestamp: new Date(baseMs).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x202',
        from: WALLET_A,
        to: WALLET_B,
        valueEth: 0.004,
        timestamp: new Date(baseMs + 5 * 60000).toISOString(),
        rawTimestamp: new Date(baseMs + 5 * 60000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x203',
        from: WALLET_B,
        to: WALLET_A,
        valueEth: 0.003,
        timestamp: new Date(baseMs + 10 * 60000).toISOString(),
        rawTimestamp: new Date(baseMs + 10 * 60000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      // Spaced-apart normal repeated transfers between A and D (40 days apart, 5 ETH each)
      {
        hash: '0x204',
        from: WALLET_A,
        to: WALLET_D,
        valueEth: 5,
        timestamp: new Date(baseMs - 80 * 86400000).toISOString(),
        rawTimestamp: new Date(baseMs - 80 * 86400000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x205',
        from: WALLET_A,
        to: WALLET_D,
        valueEth: 5,
        timestamp: new Date(baseMs - 40 * 86400000).toISOString(),
        rawTimestamp: new Date(baseMs - 40 * 86400000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x206',
        from: WALLET_A,
        to: WALLET_D,
        valueEth: 5,
        timestamp: new Date(baseMs).toISOString(),
        rawTimestamp: new Date(baseMs).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
    ];

    const norm = buildNorm(txs);
    const result = buildWalletRelationshipResult({
      config: {
        rootWalletAddress: WALLET_A,
        blockchain: 'ethereum',
        depth: 1,
        thresholds: resolveThresholds({ repeatedMinCount: 3, shortIntervalMinutes: 30 }),
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A],
        failedFetches: [],
        frontierSkippedCount: 0,
      },
      allNormalized: norm,
    });

    const abPair = result.repeatedRelationships.find(
      (r) =>
        (r.walletA === WALLET_A && r.walletB === WALLET_B) ||
        (r.walletA === WALLET_B && r.walletB === WALLET_A)
    );
    expect(abPair).toBeDefined();
    expect(abPair.isReciprocal).toBe(true);
    expect(abPair.indicatorFlags).toEqual(
      expect.arrayContaining([
        'High-Frequency Interactions',
        'Repeated Small-Value Transfers',
        'Reciprocal Transaction Pattern',
        'Short-Period Repeated Burst',
      ])
    );

    const adPair = result.repeatedRelationships.find(
      (r) =>
        (r.walletA === WALLET_A && r.walletB === WALLET_D) ||
        (r.walletA === WALLET_D && r.walletB === WALLET_A)
    );
    expect(adPair).toBeDefined();
    expect(adPair.indicatorFlags).toEqual([]);
    expect(adPair.evidenceSummary).toMatch(/Normal repeated transfer volume/i);
  });

  test('enforces multi-hop depth limits, handles cycles, excludes failed txs, handles missing timestamps, and separates token units', () => {
    const baseMs = Date.UTC(2026, 6, 3, 9, 0, 0);
    const norm = normalizeAndDeduplicateTransactions(
      [
        {
          transactions: [
            // Hop 1: A -> B (native ETH)
            {
              hash: '0x301',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 1.25,
              timestamp: new Date(baseMs).toISOString(),
              rawTimestamp: new Date(baseMs).toISOString(),
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
            // Duplicate of 0x301 from B's fetch
            {
              hash: '0x301',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 1.25,
              timestamp: new Date(baseMs).toISOString(),
              rawTimestamp: new Date(baseMs).toISOString(),
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
            // Failed tx A -> C (must be excluded from confirmed edges/metrics)
            {
              hash: '0x302',
              from: WALLET_A,
              to: WALLET_C,
              valueEth: 99,
              timestamp: new Date(baseMs + 60000).toISOString(),
              rawTimestamp: new Date(baseMs + 60000).toISOString(),
              status: 'failed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
            // Hop 2: B -> C (missing timestamp!)
            {
              hash: '0x303',
              from: WALLET_B,
              to: WALLET_C,
              valueEth: 0.75,
              timestamp: new Date().toISOString(),
              rawTimestamp: null,
              timestampMissing: true,
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
            // Hop 3: C -> D (beyond depth=2, should be excluded when depth=2)
            {
              hash: '0x304',
              from: WALLET_C,
              to: WALLET_D,
              valueEth: 0.5,
              timestamp: new Date(baseMs + 120000).toISOString(),
              rawTimestamp: new Date(baseMs + 120000).toISOString(),
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
          ],
          tokenTransfers: [
            // Separate ERC-20 USDC transfer A -> B (must not mix with ETH)
            {
              hash: '0x305',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 0,
              tokenValue: 500,
              tokenSymbol: 'USDC',
              tokenAddress: CONTRACT_X,
              logIndex: '4',
              timestamp: new Date(baseMs + 30000).toISOString(),
              rawTimestamp: new Date(baseMs + 30000).toISOString(),
              assetType: 'erc20',
            },
          ],
        },
      ],
      'ETH'
    );

    expect(norm.duplicatesSkipped).toBe(1);
    expect(norm.failedTransactionsCount).toBe(1);
    expect(norm.missingTimestampCount).toBe(1);

    const resultDepth2 = buildWalletRelationshipResult({
      config: {
        rootWalletAddress: WALLET_A,
        blockchain: 'ethereum',
        depth: 2,
        thresholds: resolveThresholds(),
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A, WALLET_B, WALLET_C],
        failedFetches: [{ address: WALLET_D, reason: 'Rate limit' }],
        anyTruncated: true,
        frontierSkippedCount: 1,
      },
      allNormalized: norm,
    });

    // Depth 2: WALLET_D is at hop 3 so excluded; failed tx A->C excluded so C is hop 2 via B->C
    const nodeIds = resultDepth2.connectedWallets.map((n) => n.id);
    expect(nodeIds).toContain(WALLET_A);
    expect(nodeIds).toContain(WALLET_B);
    expect(nodeIds).toContain(WALLET_C);
    expect(nodeIds).not.toContain(WALLET_D);

    // Check ETH and USDC kept strictly separate on A->B edge
    const edgeAB = resultDepth2.relationshipEdges.find(
      (e) => e.source === WALLET_A && e.target === WALLET_B
    );
    expect(edgeAB).toBeDefined();
    expect(edgeAB.txCount).toBe(2);
    const ethVol = edgeAB.volumeByAsset.find((v) => v.symbol === 'ETH');
    const usdcVol = edgeAB.volumeByAsset.find((v) => v.symbol === 'USDC');
    expect(ethVol.totalVolume).toBe(1.25);
    expect(usdcVol.totalVolume).toBe(500);

    // Unanalyzed connected wallets must be "Not Analyzed" (never Low Risk)
    const walletBIndicator = resultDepth2.riskIndicators.find(
      (r) => r.walletAddress === WALLET_B
    );
    expect(walletBIndicator.analysisStatus).toBe('Not Analyzed');
    expect(walletBIndicator.existingRiskCategory).toBe('Not Analyzed');
    expect(walletBIndicator.existingRiskScore).toBeNull();

    // Partial provider data coverage flags
    expect(resultDepth2.dataCoverage.partialHistory).toBe(true);
    expect(resultDepth2.dataCoverage.failedTransactionsCount).toBe(1);
    expect(resultDepth2.dataCoverage.missingTimestampCount).toBe(1);
    expect(resultDepth2.dataCoverage.reasons.length).toBeGreaterThanOrEqual(3);
  });

  test('detects common smart contract interactions, sequential paths, and handles empty history honestly', () => {
    const baseMs = Date.UTC(2026, 6, 4, 15, 0, 0);
    const norm = buildNorm([
      {
        hash: '0x401',
        from: WALLET_A,
        to: WALLET_B,
        valueEth: 2,
        timestamp: new Date(baseMs).toISOString(),
        rawTimestamp: new Date(baseMs).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
      },
      {
        hash: '0x402',
        from: WALLET_B,
        to: CONTRACT_X,
        valueEth: 1.5,
        timestamp: new Date(baseMs + 5 * 60000).toISOString(),
        rawTimestamp: new Date(baseMs + 5 * 60000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
        isContractInteraction: true,
      },
      {
        hash: '0x403',
        from: WALLET_A,
        to: CONTRACT_X,
        valueEth: 0.5,
        timestamp: new Date(baseMs + 10 * 60000).toISOString(),
        rawTimestamp: new Date(baseMs + 10 * 60000).toISOString(),
        status: 'confirmed',
        assetType: 'native',
        tokenSymbol: 'ETH',
        isContractInteraction: true,
      },
    ]);

    const res = buildWalletRelationshipResult({
      config: {
        rootWalletAddress: WALLET_A,
        blockchain: 'ethereum',
        depth: 2,
        thresholds: resolveThresholds(),
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A, WALLET_B],
        failedFetches: [],
        frontierSkippedCount: 0,
      },
      allNormalized: norm,
    });

    const patternTypes = res.detectedPatterns.map((p) => p.patternType);
    expect(patternTypes).toContain('common_smart_contract_interaction');
    expect(patternTypes).toContain('sequential_transaction_path');

    // Empty history
    const emptyRes = buildWalletRelationshipResult({
      config: {
        rootWalletAddress: WALLET_A,
        blockchain: 'ethereum',
        depth: 2,
        thresholds: resolveThresholds(),
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A],
        failedFetches: [],
        frontierSkippedCount: 0,
      },
      allNormalized: buildNorm([]),
    });

    expect(emptyRes.dataCoverage.insufficientData).toBe(true);
    expect(emptyRes.networkSummary.insufficientData).toBe(true);
    expect(emptyRes.networkSummary.narrativeSummary).toMatch(/Insufficient Data/i);
    expect(emptyRes.relationshipEdges).toHaveLength(0);
    expect(emptyRes.overviewMetrics.connectedWallets).toBe(0);
  });

  test('enforces authentication, validates addresses, persists end-to-end, triggers alerts once, and enforces ownership', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';
    env.ALCHEMY_API_KEY = '';

    // 1. Unauthenticated requests rejected
    const unauth = await request(app)
      .post('/api/wallet-relationships/analyze')
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', depth: 2 });
    expect(unauth.statusCode).toBe(401);

    const unauthHistory = await request(app).get('/api/wallet-relationships/history');
    expect(unauthHistory.statusCode).toBe(401);

    // Register two users
    const user1Res = await request(app).post('/api/auth/register').send({
      fullName: 'Investigator One',
      email: 'rel1@example.com',
      password: 'Password123',
    });
    const token1 = user1Res.body.token;
    const user1Id = user1Res.body.user.id;

    const user2Res = await request(app).post('/api/auth/register').send({
      fullName: 'Investigator Two',
      email: 'rel2@example.com',
      password: 'Password123',
    });
    const token2 = user2Res.body.token;

    // 2. Invalid wallet address returns 400
    const badAddr = await request(app)
      .post('/api/wallet-relationships/analyze')
      .set('Authorization', `Bearer ${token1}`)
      .send({ walletAddress: 'invalid-wallet', blockchain: 'ethereum', depth: 2 });
    expect(badAddr.statusCode).toBe(400);

    // Seed an existing High Risk WalletAnalysis for WALLET_C owned by user1
    await WalletAnalysis.create({
      userId: user1Id,
      walletAddress: WALLET_C,
      blockchain: 'ethereum',
      riskScore: 76,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      totalTransactions: 12,
      incomingTransactions: 6,
      outgoingTransactions: 6,
      incomingValue: 4,
      outgoingValue: 4,
      averageTransactionValue: 0.66,
      uniqueCounterparties: 3,
      modelVersion: 'rule-based-baseline-v1',
    });

    const nowSec = Math.floor(Date.now() / 1000) - 3600;
    // Mock Etherscan responses for root WALLET_A, then neighbor WALLET_B and WALLET_C
    axios.get.mockImplementation((url, opts) => {
      const action = opts?.params?.action;
      const addr = String(opts?.params?.address || '').toLowerCase();

      if (action === 'tokentx') {
        if (addr === WALLET_A) {
          return Promise.resolve({
            data: {
              status: '1',
              result: [
                makeEtherscanTokenTx({
                  hash: '0xabc1',
                  from: WALLET_A,
                  to: WALLET_C,
                  tsSec: nowSec + 100,
                }),
              ],
            },
          });
        }
        return Promise.resolve({
          data: { status: '0', message: 'No transactions found', result: [] },
        });
      }

      if (addr === WALLET_A) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [
              makeEtherscanTx({
                hash: '0x11',
                from: WALLET_A,
                to: WALLET_B,
                tsSec: nowSec,
              }),
              makeEtherscanTx({
                hash: '0x12',
                from: WALLET_A,
                to: WALLET_C,
                tsSec: nowSec + 50,
              }),
            ],
          },
        });
      }
      if (addr === WALLET_B) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [
              makeEtherscanTx({
                hash: '0x11',
                from: WALLET_A,
                to: WALLET_B,
                tsSec: nowSec,
              }),
              makeEtherscanTx({
                hash: '0x13',
                from: WALLET_B,
                to: WALLET_C,
                tsSec: nowSec + 120,
              }),
            ],
          },
        });
      }
      return Promise.resolve({
        data: { status: '0', message: 'No transactions found', result: [] },
      });
    });

    const analyzeRes = await request(app)
      .post('/api/wallet-relationships/analyze')
      .set('Authorization', `Bearer ${token1}`)
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', depth: 2 });

    expect(analyzeRes.statusCode).toBe(200);
    expect(analyzeRes.body.success).toBe(true);
    expect(analyzeRes.body.analysisId).toBeDefined();
    expect(analyzeRes.body.overviewMetrics.highRiskConnectedWallets).toBe(1);
    expect(analyzeRes.body.overviewMetrics.sharedCounterparties).toBeGreaterThanOrEqual(1);

    const analysisId = analyzeRes.body.analysisId;

    // Duplicate identical run updates existing doc instead of inserting a duplicate
    const analyzeDupRes = await request(app)
      .post('/api/wallet-relationships/analyze')
      .set('Authorization', `Bearer ${token1}`)
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', depth: 2 });
    expect(analyzeDupRes.statusCode).toBe(200);
    expect(analyzeDupRes.body.analysisId).toBe(analysisId);

    const totalSaved = await WalletRelationshipAnalysis.countDocuments({ userId: user1Id });
    expect(totalSaved).toBe(1);

    // Notification created once (deduplicated)
    const alerts = await Notification.find({ userId: user1Id, type: 'relationship_alert' });
    expect(alerts).toHaveLength(1);

    // Sub-endpoints work for owner
    const [graphRes, cpRes, patRes, histRes] = await Promise.all([
      request(app)
        .get(`/api/wallet-relationships/${analysisId}/graph`)
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get(`/api/wallet-relationships/${analysisId}/counterparties`)
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get(`/api/wallet-relationships/${analysisId}/patterns`)
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get('/api/wallet-relationships/history')
        .set('Authorization', `Bearer ${token1}`),
    ]);

    expect(graphRes.statusCode).toBe(200);
    expect(graphRes.body.nodes.length).toBeGreaterThanOrEqual(3);
    expect(cpRes.statusCode).toBe(200);
    expect(cpRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(patRes.statusCode).toBe(200);
    expect(histRes.statusCode).toBe(200);
    expect(histRes.body.items).toHaveLength(1);

    // User 2 cannot read or delete User 1's analysis
    const forbiddenGet = await request(app)
      .get(`/api/wallet-relationships/${analysisId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(forbiddenGet.statusCode).toBe(403);

    const forbiddenDel = await request(app)
      .delete(`/api/wallet-relationships/${analysisId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(forbiddenDel.statusCode).toBe(403);

    // Owner can delete
    const delRes = await request(app)
      .delete(`/api/wallet-relationships/${analysisId}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(delRes.statusCode).toBe(200);
    expect(await WalletRelationshipAnalysis.findById(analysisId)).toBeNull();
  });
});
