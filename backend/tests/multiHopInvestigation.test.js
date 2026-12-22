const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const InvestigationCase = require('../src/models/InvestigationCase');
const {
  discoverMultiHopPaths,
  compareSelectedPaths,
  validateInvestigationParams,
} = require('../src/services/multiHopInvestigationService');

jest.mock('axios');

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const C = '0xcccccccccccccccccccccccccccccccccccccccc';
const D = '0xdddddddddddddddddddddddddddddddddddddddd';
const E = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
const F = '0xffffffffffffffffffffffffffffffffffffffff';
const G = '0x1111111111111111111111111111111111111111';

function makeNormalizedTx({
  id,
  hash,
  from,
  to,
  amount = 1.5,
  assetSymbol = 'ETH',
  assetType = 'native',
  tsIso = '2026-01-10T10:00:00.000Z',
  blockNumber = 20000001,
  status = 'confirmed',
  timestampMissing = false,
}) {
  const paddedHash =
    hash ||
    `0x${String(id || '1')
      .replace(/[^a-f0-9]/gi, '')
      .padStart(64, '0')
      .slice(-64)}`;
  return {
    id: id || `${assetType}:${paddedHash}`,
    hash: paddedHash,
    from: from.toLowerCase(),
    to: to.toLowerCase(),
    amount,
    assetSymbol,
    assetType,
    tokenAddress: assetType === 'erc20' ? '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' : null,
    timestamp: timestampMissing ? null : tsIso,
    timestampMs: timestampMissing ? null : Date.parse(tsIso),
    timestampMissing,
    blockNumber,
    status,
  };
}

function makeEtherscanRow({
  hash,
  from,
  to,
  valueWei = '1000000000000000000',
  tsSec,
  blockNumber = '20000001',
}) {
  return {
    hash,
    from,
    to,
    value: valueWei,
    timeStamp: String(tsSec),
    blockNumber: String(blockNumber),
    isError: '0',
    txreceipt_status: '1',
    input: '0x',
  };
}

async function registerAndLogin(email, name = 'Test Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName: name,
    email,
    password: 'StrongPassword123!',
  });
  return { token: res.body.token, userId: res.body.user.id || res.body.user._id };
}

describe('Multi-Hop Investigation Engine (Pure Graph Algorithm)', () => {
  test('1-hop, 2-hop, 3-hop, 4-hop, and 5-hop discovery works accurately', () => {
    // Chain: A -> B -> C -> D -> E -> F (5 hops total)
    const txs = [
      makeNormalizedTx({ id: 't1', from: A, to: B, tsIso: '2026-01-01T10:00:00Z' }),
      makeNormalizedTx({ id: 't2', from: B, to: C, tsIso: '2026-01-01T11:00:00Z' }),
      makeNormalizedTx({ id: 't3', from: C, to: D, tsIso: '2026-01-01T12:00:00Z' }),
      makeNormalizedTx({ id: 't4', from: D, to: E, tsIso: '2026-01-01T13:00:00Z' }),
      makeNormalizedTx({ id: 't5', from: E, to: F, tsIso: '2026-01-01T14:00:00Z' }),
    ];

    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: B, maxHops: 1 }).paths
    ).toHaveLength(1);
    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: C, maxHops: 2 }).paths
    ).toHaveLength(1);
    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: D, maxHops: 3 }).paths
    ).toHaveLength(1);
    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: E, maxHops: 4 }).paths
    ).toHaveLength(1);
    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: F, maxHops: 5 }).paths
    ).toHaveLength(1);
    // Depth 4 cannot reach 5-hop target
    expect(
      discoverMultiHopPaths({ transactions: txs, sourceWallet: A, destinationWallet: F, maxHops: 4 }).paths
    ).toHaveLength(0);
  });

  test('discovers multiple paths and detects shared intermediary Wallet C accurately', () => {
    // Path 1: A -> B -> C -> D
    // Path 2: A -> E -> C -> D
    const txs = [
      makeNormalizedTx({ id: '1', from: A, to: B, amount: 2, tsIso: '2026-01-01T10:00:00Z' }),
      makeNormalizedTx({ id: '2', from: B, to: C, amount: 1.9, tsIso: '2026-01-01T10:15:00Z' }),
      makeNormalizedTx({ id: '3', from: C, to: D, amount: 1.8, tsIso: '2026-01-01T10:45:00Z' }),
      makeNormalizedTx({ id: '4', from: A, to: E, amount: 500, assetSymbol: 'USDC', assetType: 'erc20', tsIso: '2026-01-01T09:00:00Z' }),
      makeNormalizedTx({ id: '5', from: E, to: C, amount: 500, assetSymbol: 'USDC', assetType: 'erc20', tsIso: '2026-01-01T09:30:00Z' }),
    ];

    const res = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: D,
      maxHops: 3,
      providerName: 'etherscan',
    });

    expect(res.paths).toHaveLength(2);
    expect(res.sharedIntermediaries).toHaveLength(1);
    expect(res.sharedIntermediaries[0].address).toBe(C);
    expect(res.sharedIntermediaries[0].pathCount).toBe(2);
    expect(res.investigationSummary.sharedIntermediaryCount).toBe(1);
    expect(res.investigationSummary.totalSupportingTransactions).toBe(5);
    expect(res.investigationSummary.narrative).toContain('2 distinct paths were discovered');
    expect(res.investigationSummary.narrative).toContain('One intermediary wallet appears in multiple paths.');

    // Verify chronological alignment and UTC inter-hop gaps
    const p1 = res.paths.find((p) => p.wallets.includes(B));
    expect(p1.isChronologicallyOrdered).toBe(true);
    expect(p1.chronology.timezone).toBe('UTC');
    expect(p1.chronology.interHopGaps[0].gapSeconds).toBe(900); // 15m
    expect(p1.chronology.interHopGaps[1].gapSeconds).toBe(1800); // 30m

    // Path comparison keeps ETH and USDC strictly separate
    const comparison = compareSelectedPaths(res.paths, [res.paths[0].pathId, res.paths[1].pathId]);
    expect(comparison.comparedCount).toBe(2);
    expect(comparison.sharedAcrossAllIntermediaries).toContain(C);
    expect(comparison.pairwiseOverlap[0].sharedCount).toBe(1);
    const assetSymbols = comparison.assetDenominations.map((a) => a.assetSymbol);
    expect(assetSymbols).toContain('ETH');
    expect(assetSymbols).toContain('USDC');
  });

  test('preserves multiple transactions on the same wallet-pair edge with distinct evidence IDs', () => {
    const txs = [
      makeNormalizedTx({ id: 'a1', from: A, to: B, amount: 1.0, tsIso: '2026-01-01T10:00:00Z' }),
      makeNormalizedTx({ id: 'a2', from: A, to: B, amount: 2.0, tsIso: '2026-01-01T10:05:00Z' }),
      makeNormalizedTx({ id: 'b1', from: B, to: D, amount: 2.9, tsIso: '2026-01-01T10:15:00Z' }),
    ];

    const res = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: D,
      maxHops: 2,
      providerName: 'etherscan',
    });

    expect(res.paths).toHaveLength(1);
    expect(res.paths[0].hops[0].txCount).toBe(2);
    expect(res.paths[0].transactionCount).toBe(3);
    expect(res.evidenceReferences).toHaveLength(3);
    expect(res.edges.find((e) => e.source === A && e.target === B).txCount).toBe(2);
  });

  test('handles cyclic graphs cleanly without infinite loops or duplicate paths', () => {
    const txs = [
      makeNormalizedTx({ id: '1', from: A, to: B }),
      makeNormalizedTx({ id: '2', from: B, to: A }), // cycle back to source
      makeNormalizedTx({ id: '3', from: B, to: C }),
      makeNormalizedTx({ id: '4', from: C, to: B }), // cycle B<->C
      makeNormalizedTx({ id: '5', from: C, to: D }),
      makeNormalizedTx({ id: '6', from: D, to: A }), // cycle back from destination
    ];

    const res = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: D,
      maxHops: 5,
    });

    expect(res.paths).toHaveLength(1);
    expect(res.paths[0].wallets).toEqual([A, B, C, D]);
    expect(res.graphMetrics.cyclesAvoided).toBeGreaterThan(0);
  });

  test('marks missing timestamps as incomplete evidence and handles no-path-found cleanly', () => {
    const txs = [
      makeNormalizedTx({ id: '1', from: A, to: B, timestampMissing: true, blockNumber: 0 }),
      makeNormalizedTx({ id: '2', from: C, to: D, tsIso: '2026-01-01T10:00:00Z' }),
    ];

    const noPath = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: D,
      maxHops: 3,
    });

    expect(noPath.paths).toHaveLength(0);
    expect(noPath.investigationSummary.narrative).toContain('No transaction path was found');
    expect(noPath.nodes).toHaveLength(2); // source + dest always present

    const incomplete = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: B,
      maxHops: 1,
    });
    expect(incomplete.paths[0].evidenceComplete).toBe(false);
    expect(incomplete.paths[0].dataCoverageStatus).toBe('incomplete');
    expect(incomplete.paths[0].chronology.hasIncompleteTimestamps).toBe(true);
  });

  test('enforces bounding limits on large synthetic graphs without freezing', () => {
    // Generate a dense layered graph of 30 intermediate wallets
    const nodes = [];
    for (let i = 0; i < 30; i += 1) {
      nodes.push(`0x${(i + 100).toString(16).padStart(40, '0')}`);
    }
    const txs = [];
    let counter = 1;
    for (let i = 0; i < 15; i += 1) {
      txs.push(makeNormalizedTx({ id: `${counter++}`, from: A, to: nodes[i] }));
      for (let j = 15; j < 30; j += 1) {
        txs.push(makeNormalizedTx({ id: `${counter++}`, from: nodes[i], to: nodes[j] }));
      }
    }
    for (let j = 15; j < 30; j += 1) {
      txs.push(makeNormalizedTx({ id: `${counter++}`, from: nodes[j], to: D }));
    }

    const res = discoverMultiHopPaths({
      transactions: txs,
      sourceWallet: A,
      destinationWallet: D,
      maxHops: 4,
      maxPaths: 20,
      timeoutMs: 5000,
    });

    expect(res.paths.length).toBeLessThanOrEqual(20);
    expect(res.performanceWarnings.length).toBeGreaterThan(0);
    expect(res.graphMetrics.elapsedMs).toBeLessThan(5000);
  });

  test('validation rejects invalid addresses, identical wallets, unsupported chains, and bad hop depths', () => {
    expect(() =>
      validateInvestigationParams({ sourceWallet: 'invalid', destinationWallet: D, maxHops: 2 })
    ).toThrow(/Source wallet error/);
    expect(() =>
      validateInvestigationParams({ sourceWallet: A, destinationWallet: A, maxHops: 2 })
    ).toThrow(/must be different/);
    expect(() =>
      validateInvestigationParams({ sourceWallet: A, destinationWallet: D, network: 'solana', maxHops: 2 })
    ).toThrow(/Unsupported blockchain network/);
    expect(() =>
      validateInvestigationParams({ sourceWallet: A, destinationWallet: D, network: 'polygon', maxHops: 2 })
    ).toThrow(/active blockchain provider/);
    expect(() =>
      validateInvestigationParams({ sourceWallet: A, destinationWallet: D, maxHops: 6 })
    ).toThrow(/between 1 and 5/);
  });
});

describe('Multi-Hop Investigation API (/api/multi-hop-investigation)', () => {
  const originalEtherscanKey = env.ETHERSCAN_API_KEY;
  const originalAlchemyKey = env.ALCHEMY_API_KEY;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'test-etherscan-key';
    env.ALCHEMY_API_KEY = '';
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscanKey;
    env.ALCHEMY_API_KEY = originalAlchemyKey;
    jest.resetAllMocks();
  });

  test('enforces authentication (401) and user privacy isolation (403)', async () => {
    const unauth = await request(app)
      .post('/api/multi-hop-investigation/search')
      .send({ sourceWallet: A, destinationWallet: D, maxHops: 3 });
    expect(unauth.status).toBe(401);

    const user1 = await registerAndLogin('inv1@example.com', 'User One');
    const user2 = await registerAndLogin('inv2@example.com', 'User Two');

    const baseSec = Math.floor(Date.parse('2026-01-10T10:00:00Z') / 1000);
    axios.get.mockImplementation((url, opts) => {
      const action = opts?.params?.action;
      const addr = (opts?.params?.address || '').toLowerCase();
      if (action === 'tokentx') return Promise.resolve({ data: { status: '0', message: 'No transactions found', result: [] } });
      if (addr === A) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [
              makeEtherscanRow({ hash: '0x' + '1'.repeat(64), from: A, to: B, tsSec: baseSec }),
              makeEtherscanRow({ hash: '0x' + '4'.repeat(64), from: A, to: E, tsSec: baseSec + 10 }),
            ],
          },
        });
      }
      if (addr === B) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [makeEtherscanRow({ hash: '0x' + '2'.repeat(64), from: B, to: C, tsSec: baseSec + 60 })],
          },
        });
      }
      if (addr === E) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [makeEtherscanRow({ hash: '0x' + '5'.repeat(64), from: E, to: C, tsSec: baseSec + 80 })],
          },
        });
      }
      if (addr === C) {
        return Promise.resolve({
          data: {
            status: '1',
            result: [makeEtherscanRow({ hash: '0x' + '3'.repeat(64), from: C, to: D, tsSec: baseSec + 120 })],
          },
        });
      }
      return Promise.resolve({ data: { status: '0', message: 'No transactions found', result: [] } });
    });

    // Seed existing wallet risk assessment for shared intermediary C owned by user1
    await WalletAnalysis.create({
      userId: user1.userId,
      walletAddress: C,
      blockchain: 'ethereum',
      riskScore: 82,
      riskCategory: 'Critical',
      riskLevel: 'CRITICAL',
      analysisSource: 'live',
      totalTransactions: 12,
      incomingTransactions: 6,
      outgoingTransactions: 6,
      incomingValue: 10,
      outgoingValue: 9.5,
      uniqueCounterparties: 5,
      summaryNote: 'Existing assessment fixture',
      firstTransactionDate: new Date('2025-12-01T00:00:00Z'),
      lastTransactionDate: new Date('2026-01-10T10:00:00Z'),
    });

    // Run search as user1
    const searchRes = await request(app)
      .post('/api/multi-hop-investigation/search')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({
        sourceWallet: A,
        destinationWallet: D,
        network: 'ethereum',
        maxHops: 3,
        filters: { startDate: null, endDate: null },
      });

    expect(searchRes.status).toBe(200);
    expect(searchRes.body.success).toBe(true);
    expect(searchRes.body.paths).toHaveLength(2);
    expect(searchRes.body.sharedIntermediaries).toHaveLength(1);
    expect(searchRes.body.sharedIntermediaries[0].address).toBe(C);
    expect(searchRes.body.sharedIntermediaries[0].riskCategory).toBe('Critical');

    const invId = searchRes.body.investigationId;

    // User2 MUST be denied access (403)
    const forbidRes = await request(app)
      .get(`/api/multi-hop-investigation/${invId}`)
      .set('Authorization', `Bearer ${user2.token}`);
    expect(forbidRes.status).toBe(403);

    // Pagination & path detail
    const pathsRes = await request(app)
      .get(`/api/multi-hop-investigation/${invId}/paths?page=1&limit=1`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(pathsRes.status).toBe(200);
    expect(pathsRes.body.items).toHaveLength(1);
    expect(pathsRes.body.total).toBe(2);

    const detailRes = await request(app)
      .get(`/api/multi-hop-investigation/${invId}/paths/PATH-001`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.evidence.length).toBeGreaterThan(0);

    // Shared intermediaries endpoint
    const sharedRes = await request(app)
      .get(`/api/multi-hop-investigation/${invId}/shared-intermediaries`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(sharedRes.status).toBe(200);
    expect(sharedRes.body.total).toBe(1);

    // Compare endpoint
    const compareRes = await request(app)
      .get(`/api/multi-hop-investigation/${invId}/compare?pathIds=PATH-001,PATH-002`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(compareRes.status).toBe(200);
    expect(compareRes.body.comparedCount).toBe(2);

    // Save investigation with title & notes
    const saveRes = await request(app)
      .patch(`/api/multi-hop-investigation/${invId}/save`)
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ title: 'Test Multi-Hop Case', notes: 'Observed shared wallet C.' });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.investigation.saved).toBe(true);
    expect(saveRes.body.investigation.title).toBe('Test Multi-Hop Case');

    // History lists it
    const histRes = await request(app)
      .get('/api/multi-hop-investigation/history?saved=true')
      .set('Authorization', `Bearer ${user1.token}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.items.some((i) => i.investigationId === invId)).toBe(true);

    // Link to Investigation Case
    const caseRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({
        title: 'Multi-Hop Linked Case',
        description: 'Testing integration between multi-hop investigation and case management.',
        investigationObjective: 'Verify shared intermediary C paths.',
        blockchainNetworks: ['ethereum'],
        priority: 'High',
      });
    expect(caseRes.status).toBe(201);
    const caseId = caseRes.body.case.caseId;

    const linkRes = await request(app)
      .post(`/api/multi-hop-investigation/${invId}/link-case`)
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ caseId });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.caseId).toBe(caseId);

    const updatedCase = await InvestigationCase.findOne({ caseId }).lean();
    expect(updatedCase.fundFlowReferences.some((r) => r.traceId.toString() === invId)).toBe(true);

    // Report Center PDF integration (reusing existing fund_flow report type)
    const pdfRes = await request(app)
      .post('/api/reports/generate')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ reportType: 'fund_flow', sourceId: invId, customTitle: 'Multi-Hop PDF Report' });
    expect(pdfRes.status).toBe(201);
    expect(pdfRes.body.report.reportType).toBe('fund_flow');

    // Clean up saved trace
    const delRes = await request(app)
      .delete(`/api/multi-hop-investigation/${invId}`)
      .set('Authorization', `Bearer ${user1.token}`);
    expect(delRes.status).toBe(200);
    expect(await FundFlowTrace.findById(invId)).toBeNull();
  });
});
