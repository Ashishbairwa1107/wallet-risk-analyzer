const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const {
  normalizeAndDeduplicateTransactions,
  findMultiHopPaths,
  buildReachableSubgraph,
  detectUnusualMovements,
  buildFundFlowTraceResult,
} = require('../src/services/fundFlowService');

jest.mock('axios');

const WALLET_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const WALLET_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const WALLET_C = '0xcccccccccccccccccccccccccccccccccccccccc';
const WALLET_D = '0xdddddddddddddddddddddddddddddddddddddddd';
const WALLET_IN = '0x9999999999999999999999999999999999999999';

function makeTx({
  hash,
  from,
  to,
  valueWei = '1000000000000000000',
  tsSec,
  blockNumber = '19000001',
  isError = '0',
  txreceipt_status = '1',
}) {
  return {
    hash,
    from,
    to,
    value: valueWei,
    timeStamp: String(tsSec),
    blockNumber: String(blockNumber),
    isError,
    txreceipt_status,
    input: '0x',
  };
}

function makeTokenTx({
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
    timeStamp: String(tsSec),
    logIndex: String(logIndex),
    blockNumber: String(blockNumber),
  };
}

describe('Fund Flow Tracing Engine & API (/api/fund-flow)', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    jest.resetAllMocks();
  });

  test('deduplicates native and token transfers properly without collapsing distinct logIndex transfers', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { transactions, duplicatesSkipped } = normalizeAndDeduplicateTransactions(
      [
        {
          transactions: [
            {
              hash: '0xhash1',
              from: WALLET_A.toUpperCase(),
              to: WALLET_B,
              valueEth: 2.5,
              timestamp: new Date(nowSec * 1000).toISOString(),
              rawTimestamp: new Date(nowSec * 1000).toISOString(),
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
            // Duplicate of same native tx fetched from second wallet
            {
              hash: '0xhash1',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 2.5,
              timestamp: new Date(nowSec * 1000).toISOString(),
              rawTimestamp: new Date(nowSec * 1000).toISOString(),
              status: 'confirmed',
              assetType: 'native',
              tokenSymbol: 'ETH',
            },
          ],
          tokenTransfers: [
            {
              hash: '0xtok1',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 0,
              tokenValue: 100,
              tokenSymbol: 'USDC',
              tokenAddress: '0xusdc',
              logIndex: '10',
              timestamp: new Date(nowSec * 1000).toISOString(),
              rawTimestamp: new Date(nowSec * 1000).toISOString(),
              assetType: 'erc20',
            },
            // Same hash, different logIndex => must NOT be treated as duplicate
            {
              hash: '0xtok1',
              from: WALLET_B,
              to: WALLET_C,
              valueEth: 0,
              tokenValue: 90,
              tokenSymbol: 'USDC',
              tokenAddress: '0xusdc',
              logIndex: '11',
              timestamp: new Date(nowSec * 1000).toISOString(),
              rawTimestamp: new Date(nowSec * 1000).toISOString(),
              assetType: 'erc20',
            },
            // Exact duplicate of logIndex 10
            {
              hash: '0xtok1',
              from: WALLET_A,
              to: WALLET_B,
              valueEth: 0,
              tokenValue: 100,
              tokenSymbol: 'USDC',
              tokenAddress: '0xusdc',
              logIndex: '10',
              timestamp: new Date(nowSec * 1000).toISOString(),
              rawTimestamp: new Date(nowSec * 1000).toISOString(),
              assetType: 'erc20',
            },
          ],
        },
      ],
      'ETH'
    );

    expect(duplicatesSkipped).toBe(2);
    expect(transactions).toHaveLength(3);
  });

  test('enforces hop limits, chronological order, cycle prevention, and non-double-counting', () => {
    const baseMs = Date.UTC(2026, 5, 1, 10, 0, 0);
    const edges = [
      {
        id: 'e1',
        hash: '0x01',
        from: WALLET_A,
        to: WALLET_B,
        amount: 10,
        assetSymbol: 'ETH',
        assetType: 'native',
        timestamp: new Date(baseMs).toISOString(),
        timestampMs: baseMs,
        blockNumber: 1,
        status: 'confirmed',
      },
      {
        id: 'e2',
        hash: '0x02',
        from: WALLET_B,
        to: WALLET_C,
        amount: 8,
        assetSymbol: 'ETH',
        assetType: 'native',
        timestamp: new Date(baseMs + 10 * 60000).toISOString(),
        timestampMs: baseMs + 10 * 60000,
        blockNumber: 2,
        status: 'confirmed',
      },
      {
        id: 'e3',
        hash: '0x03',
        from: WALLET_C,
        to: WALLET_D,
        amount: 7.5,
        assetSymbol: 'ETH',
        assetType: 'native',
        timestamp: new Date(baseMs + 20 * 60000).toISOString(),
        timestampMs: baseMs + 20 * 60000,
        blockNumber: 3,
        status: 'confirmed',
      },
      // Cycle back to WALLET_A (must be prevented)
      {
        id: 'e4',
        hash: '0x04',
        from: WALLET_C,
        to: WALLET_A,
        amount: 1,
        assetSymbol: 'ETH',
        assetType: 'native',
        timestamp: new Date(baseMs + 25 * 60000).toISOString(),
        timestampMs: baseMs + 25 * 60000,
        blockNumber: 4,
        status: 'confirmed',
      },
      // Backwards-in-time transfer B -> D (happened BEFORE A -> B, must not form valid forward path)
      {
        id: 'e5',
        hash: '0x05',
        from: WALLET_B,
        to: WALLET_D,
        amount: 5,
        assetSymbol: 'ETH',
        assetType: 'native',
        timestamp: new Date(baseMs - 30 * 60000).toISOString(),
        timestampMs: baseMs - 30 * 60000,
        blockNumber: 0,
        status: 'confirmed',
      },
    ];

    // maxHops = 2 must NOT reach WALLET_D via A -> B -> C -> D (3 hops)
    const subgraph2 = buildReachableSubgraph(edges, {
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_D,
      maxHops: 2,
      traceDirection: 'outgoing',
    });
    const paths2 = findMultiHopPaths(subgraph2.reachableEdges, {
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_D,
      maxHops: 2,
      traceDirection: 'outgoing',
    });
    expect(paths2).toHaveLength(0);

    // maxHops = 3 finds A -> B -> C -> D (and ignores backwards-in-time B -> D)
    const subgraph3 = buildReachableSubgraph(edges, {
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_D,
      maxHops: 3,
      traceDirection: 'outgoing',
    });
    const paths3 = findMultiHopPaths(subgraph3.reachableEdges, {
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_D,
      maxHops: 3,
      traceDirection: 'outgoing',
    });

    expect(paths3).toHaveLength(1);
    expect(paths3[0].totalHops).toBe(3);
    expect(paths3[0].wallets).toEqual([WALLET_A, WALLET_B, WALLET_C, WALLET_D]);
    // Must NOT sum 10 + 8 + 7.5 = 25.5; boundedObservedValue is min = 7.5
    expect(paths3[0].observedValueSummary[0].initialHopAmount).toBe(10);
    expect(paths3[0].observedValueSummary[0].terminalHopAmount).toBe(7.5);
    expect(paths3[0].observedValueSummary[0].boundedObservedValue).toBe(7.5);
  });

  test('detects unusual movements transparently and reports insufficient baseline notices instead of fake alerts', () => {
    const baseMs = Date.UTC(2026, 5, 2, 12, 0, 0);
    const smallTxs = [
      {
        id: 't1',
        hash: '0xa1',
        from: WALLET_IN,
        to: WALLET_A,
        assetType: 'native',
        assetSymbol: 'ETH',
        amount: 5,
        timestamp: new Date(baseMs).toISOString(),
        timestampMs: baseMs,
        blockNumber: 100,
        status: 'confirmed',
      },
      // Rapid passthrough within 10 minutes of 4.8 ETH (96%)
      {
        id: 't2',
        hash: '0xa2',
        from: WALLET_A,
        to: WALLET_B,
        assetType: 'native',
        assetSymbol: 'ETH',
        amount: 4.8,
        timestamp: new Date(baseMs + 10 * 60000).toISOString(),
        timestampMs: baseMs + 10 * 60000,
        blockNumber: 101,
        status: 'confirmed',
      },
    ];

    const result = detectUnusualMovements({
      sourceWallet: WALLET_A,
      allSourceHistoryTxs: smallTxs,
      filteredConfirmedTxs: smallTxs,
      paths: [],
      riskAssessmentsByWallet: {
        [WALLET_B]: {
          analysisId: 'anl-1',
          riskScore: 85,
          riskCategory: 'Critical',
          riskLevel: 'CRITICAL',
          analyzedAt: new Date(baseMs).toISOString(),
        },
      },
    });

    const patternTypes = result.findings.map((f) => f.patternType);
    expect(patternTypes).toContain('rapid_passthrough');
    expect(patternTypes).toContain('high_risk_wallet_involved');
    // Insufficient history notices must be present instead of fake baseline/frequency alerts
    expect(result.insufficientDataNotices.length).toBeGreaterThanOrEqual(2);
    expect(patternTypes).not.toContain('sudden_high_value');
    expect(patternTypes).not.toContain('high_frequency_burst');
  });

  test('handles incomplete provider data cleanly without fabricating missing records', () => {
    const result = buildFundFlowTraceResult({
      config: {
        sourceWallet: WALLET_A,
        destinationWallet: null,
        blockchain: 'ethereum',
        nativeSymbol: 'ETH',
        maxHops: 2,
        minimumValue: 0,
        traceDirection: 'both',
        startMs: null,
        endMs: null,
        normalizedStart: null,
        normalizedEnd: null,
      },
      allNormalized: {
        transactions: [],
        duplicatesSkipped: 0,
        missingTimestampCount: 0,
        failedTransactionsCount: 0,
      },
      providerMeta: {
        providerName: 'etherscan',
        queriedWallets: [WALLET_A],
        failedFetches: [{ address: WALLET_B, reason: 'Etherscan rate limit reached' }],
        anyTruncated: true,
        anyTokenTruncated: false,
        tokenStatusSummary: 'rate_limited',
        frontierSkippedCount: 3,
      },
      riskAssessmentsByWallet: {},
    });

    expect(result.nodes).toHaveLength(1);
    expect(result.edges).toHaveLength(0);
    expect(result.paths).toHaveLength(0);
    expect(result.dataCoverage.partialHistory).toBe(true);
    expect(result.dataCoverage.reasons.length).toBeGreaterThanOrEqual(3);
  });

  test('validates inputs and executes end-to-end trace with MongoDB persistence and strict ownership', async () => {
    env.ETHERSCAN_API_KEY = 'dummy-key';

    // Validation tests
    const badSrc = await request(app)
      .post('/api/fund-flow/trace')
      .send({ sourceWallet: 'not-an-address', blockchain: 'ethereum' });
    expect(badSrc.statusCode).toBe(400);

    const sameDst = await request(app)
      .post('/api/fund-flow/trace')
      .send({ sourceWallet: WALLET_A, destinationWallet: WALLET_A, blockchain: 'ethereum' });
    expect(sameDst.statusCode).toBe(400);

    const badHops = await request(app)
      .post('/api/fund-flow/trace')
      .send({ sourceWallet: WALLET_A, blockchain: 'ethereum', maxHops: 9 });
    expect(badHops.statusCode).toBe(400);

    const userA = await request(app).post('/api/auth/register').send({
      fullName: 'Investigator A',
      email: 'investigatorA@example.com',
      password: 'Password123',
    });
    const userB = await request(app).post('/api/auth/register').send({
      fullName: 'Investigator B',
      email: 'investigatorB@example.com',
      password: 'Password123',
    });

    // Seed an existing WalletAnalysis for WALLET_C owned by userA
    await WalletAnalysis.create({
      userId: userA.body.user.id,
      walletAddress: WALLET_C,
      blockchain: 'ethereum',
      riskScore: 78,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      analysisSource: 'live',
      totalTransactions: 10,
      incomingTransactions: 5,
      outgoingTransactions: 5,
      incomingValue: 20,
      outgoingValue: 18,
      averageTransactionValue: 3.8,
      uniqueCounterparties: 4,
    });

    const nowSec = Math.floor(Date.now() / 1000);

    // Mock Etherscan responses by address (txlist & tokentx)
    axios.get.mockImplementation(async (_url, { params }) => {
      const addr = String(params.address || '').toLowerCase();
      const action = params.action;

      if (addr === WALLET_A && action === 'txlist') {
        return {
          data: {
            status: '1',
            result: [
              makeTx({
                hash: '0x1111111111111111111111111111111111111111111111111111111111111111',
                from: WALLET_IN,
                to: WALLET_A,
                valueWei: '5000000000000000000', // 5 ETH
                tsSec: nowSec - 3600,
              }),
              makeTx({
                hash: '0x2222222222222222222222222222222222222222222222222222222222222222',
                from: WALLET_A,
                to: WALLET_B,
                valueWei: '4500000000000000000', // 4.5 ETH
                tsSec: nowSec - 3000,
              }),
              // Failed tx (must NOT count in volume or paths)
              makeTx({
                hash: '0x3333333333333333333333333333333333333333333333333333333333333333',
                from: WALLET_A,
                to: WALLET_B,
                valueWei: '99000000000000000000',
                tsSec: nowSec - 2800,
                isError: '1',
                txreceipt_status: '0',
              }),
            ],
          },
        };
      }

      if (addr === WALLET_A && action === 'tokentx') {
        return {
          data: {
            status: '1',
            result: [
              makeTokenTx({
                hash: '0x4444444444444444444444444444444444444444444444444444444444444444',
                from: WALLET_A,
                to: WALLET_B,
                valueRaw: '250000000', // 250 USDC (must NOT add to ETH)
                tsSec: nowSec - 2500,
              }),
            ],
          },
        };
      }

      if (addr === WALLET_B && action === 'txlist') {
        return {
          data: {
            status: '1',
            result: [
              makeTx({
                hash: '0x5555555555555555555555555555555555555555555555555555555555555555',
                from: WALLET_B,
                to: WALLET_C,
                valueWei: '4000000000000000000', // 4 ETH
                tsSec: nowSec - 2000,
              }),
            ],
          },
        };
      }

      if (addr === WALLET_C && action === 'txlist') {
        return {
          data: {
            status: '1',
            result: [
              makeTx({
                hash: '0x5555555555555555555555555555555555555555555555555555555555555555',
                from: WALLET_B,
                to: WALLET_C,
                valueWei: '4000000000000000000',
                tsSec: nowSec - 2000,
              }),
            ],
          },
        };
      }

      return { data: { status: '0', message: 'No transactions found', result: [] } };
    });

    const traceRes = await request(app)
      .post('/api/fund-flow/trace')
      .set('Authorization', `Bearer ${userA.body.token}`)
      .send({
        sourceWallet: `0x${WALLET_A.slice(2).toUpperCase()}`,
        destinationWallet: WALLET_C,
        blockchain: 'ethereum',
        maxHops: 3,
      });

    expect(traceRes.statusCode).toBe(200);
    expect(traceRes.body.success).toBe(true);
    expect(traceRes.body.sourceWallet).toBe(WALLET_A);
    expect(traceRes.body.destinationWallet).toBe(WALLET_C);

    // Multi-hop paths A -> B -> C found (one via 4.5 ETH -> 4 ETH, one via 250 USDC -> 4 ETH)
    expect(traceRes.body.paths).toHaveLength(2);
    expect(traceRes.body.paths[0].totalHops).toBe(2);
    expect(traceRes.body.paths[0].wallets).toEqual([WALLET_A, WALLET_B, WALLET_C]);
    expect(traceRes.body.paths[1].wallets).toEqual([WALLET_A, WALLET_B, WALLET_C]);

    // ETH and USDC kept strictly separate in outgoingSummary
    const ethOut = traceRes.body.outgoingSummary.volumeByAsset.find((a) => a.symbol === 'ETH');
    const usdcOut = traceRes.body.outgoingSummary.volumeByAsset.find((a) => a.symbol === 'USDC');
    expect(ethOut.totalVolume).toBe(4.5); // 99 ETH failed tx excluded!
    expect(usdcOut.totalVolume).toBe(250);

    // Risk assessment attached ONLY to WALLET_C which has an actual WalletAnalysis
    const nodeC = traceRes.body.nodes.find((n) => n.id === WALLET_C);
    const nodeB = traceRes.body.nodes.find((n) => n.id === WALLET_B);
    expect(nodeC.riskAssessment).toBeTruthy();
    expect(nodeC.riskAssessment.riskCategory).toBe('High');
    expect(nodeB.riskAssessment).toBeNull();

    // Unusual movement detected: rapid passthrough + high-risk wallet involved
    const findingTypes = traceRes.body.unusualMovements.findings.map((f) => f.patternType);
    expect(findingTypes).toContain('rapid_passthrough');
    expect(findingTypes).toContain('high_risk_wallet_involved');

    // Persisted in MongoDB
    expect(await FundFlowTrace.countDocuments()).toBe(1);

    // History & ownership checks
    const unauthHist = await request(app).get('/api/fund-flow/history');
    expect(unauthHist.statusCode).toBe(401);

    const histRes = await request(app)
      .get('/api/fund-flow/history')
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(histRes.statusCode).toBe(200);
    expect(histRes.body.items).toHaveLength(1);

    const traceId = traceRes.body.traceId;
    const ownerGet = await request(app)
      .get(`/api/fund-flow/${traceId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(ownerGet.statusCode).toBe(200);
    expect(ownerGet.body.traceId).toBe(traceId);

    const otherGet = await request(app)
      .get(`/api/fund-flow/${traceId}`)
      .set('Authorization', `Bearer ${userB.body.token}`);
    expect(otherGet.statusCode).toBe(403);

    const otherDel = await request(app)
      .delete(`/api/fund-flow/${traceId}`)
      .set('Authorization', `Bearer ${userB.body.token}`);
    expect(otherDel.statusCode).toBe(403);

    const ownerDel = await request(app)
      .delete(`/api/fund-flow/${traceId}`)
      .set('Authorization', `Bearer ${userA.body.token}`);
    expect(ownerDel.statusCode).toBe(200);
    expect(await FundFlowTrace.countDocuments()).toBe(0);
  });
});
