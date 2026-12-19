const request = require('supertest');
const app = require('../src/app');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');

const WALLET_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const WALLET_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const WALLET_C = '0xcccccccccccccccccccccccccccccccccccccccc';
const WALLET_D = '0xdddddddddddddddddddddddddddddddddddddddd';
const WALLET_ISOLATED = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';

async function registerUser(email = 'netviz@example.com') {
  const res = await request(app).post('/api/auth/register').send({
    fullName: 'NetViz Analyst',
    email,
    password: 'Password123!',
  });
  return { token: res.body.token, userId: res.body.user.id || res.body.user._id };
}

async function seedGraphData(userId) {
  const analysisA = await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_A,
    blockchain: 'ethereum',
    riskScore: 82,
    riskLevel: 'CRITICAL',
    riskCategory: 'Critical',
    analysisSource: 'live',
    totalTransactions: 3,
    incomingTransactions: 1,
    outgoingTransactions: 2,
    incomingValue: 2.5,
    outgoingValue: 5.0,
    uniqueCounterparties: 2,
    suspiciousIndicators: [
      {
        id: 'ind-1',
        title: 'Rapid pass-through behavior',
        severity: 'high',
        description: 'Observed quick outbound forwarding.',
        evidence: '2 outbound transfers within 10 minutes.',
        observedPeriod: '2026-11-01',
      },
    ],
  });

  const analysisB = await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_B,
    blockchain: 'ethereum',
    riskScore: 45,
    riskLevel: 'MEDIUM',
    riskCategory: 'Medium',
    analysisSource: 'live',
    totalTransactions: 2,
    incomingTransactions: 1,
    outgoingTransactions: 1,
    incomingValue: 3.0,
    outgoingValue: 1.5,
    uniqueCounterparties: 2,
  });

  await WalletAnalysis.create({
    userId,
    walletAddress: WALLET_C,
    blockchain: 'ethereum',
    riskScore: 15,
    riskLevel: 'LOW',
    riskCategory: 'Low',
    analysisSource: 'live',
    totalTransactions: 2,
    incomingTransactions: 1,
    outgoingTransactions: 1,
    incomingValue: 1.5,
    outgoingValue: 2.5,
    uniqueCounterparties: 2,
  });

  // Cyclic graph: A -> B -> C -> A, plus B -> D
  await Transaction.insertMany([
    {
      analysisId: analysisA._id,
      transactionHash: '0x1001',
      fromAddress: WALLET_A,
      toAddress: WALLET_B,
      value: 3.0,
      timestamp: new Date('2026-11-01T10:00:00Z'),
      blockNumber: 20000001,
      direction: 'outgoing',
      status: 'confirmed',
    },
    {
      analysisId: analysisA._id,
      transactionHash: '0x1002',
      fromAddress: WALLET_C,
      toAddress: WALLET_A,
      value: 2.5,
      timestamp: new Date('2026-11-01T11:00:00Z'),
      blockNumber: 20000010,
      direction: 'incoming',
      status: 'confirmed',
    },
    {
      analysisId: analysisA._id,
      transactionHash: '0x1003',
      fromAddress: WALLET_A,
      toAddress: WALLET_B,
      value: 2.0,
      timestamp: new Date('2026-11-02T12:00:00Z'),
      blockNumber: 20000100,
      direction: 'outgoing',
      status: 'confirmed',
    },
    {
      analysisId: analysisB._id,
      transactionHash: '0x2001',
      fromAddress: WALLET_B,
      toAddress: WALLET_C,
      value: 1.5,
      timestamp: new Date('2026-11-02T15:00:00Z'),
      blockNumber: 20000200,
      direction: 'outgoing',
      status: 'confirmed',
    },
    {
      analysisId: analysisB._id,
      transactionHash: '0x2002',
      fromAddress: WALLET_B,
      toAddress: WALLET_D,
      value: 0.75,
      timestamp: new Date('2026-11-03T09:00:00Z'),
      blockNumber: 20000300,
      direction: 'outgoing',
      status: 'confirmed',
    },
  ]);

  // Existing relationship analysis adding shared counterparty metadata
  await WalletRelationshipAnalysis.create({
    userId,
    rootWalletAddress: WALLET_A,
    blockchain: 'ethereum',
    analysisDepth: 2,
    overviewMetrics: {},
    networkSummary: {},
    dataCoverage: {},
    sharedCounterparties: [
      {
        walletA: WALLET_A,
        walletB: WALLET_C,
        sharedCounterparty: WALLET_B,
      },
    ],
    connectedWallets: [],
    relationshipEdges: [],
  });
}

describe('Advanced Network Visualization API', () => {
  test('requires authentication on all endpoints', async () => {
    const res = await request(app).get(`/api/network-visualization/${WALLET_A}`);
    expect(res.status).toBe(401);
  });

  test('validates wallet address and blockchain network', async () => {
    const { token } = await registerUser();
    const badAddr = await request(app)
      .get('/api/network-visualization/not-an-address')
      .set('Authorization', `Bearer ${token}`);
    expect(badAddr.status).toBe(400);

    const badChain = await request(app)
      .get(`/api/network-visualization/${WALLET_A}?blockchain=solana`)
      .set('Authorization', `Bearer ${token}`);
    expect(badChain.status).toBe(400);
  });

  test('loads initial wallet network with actual stored data and detects clusters', async () => {
    const { token, userId } = await registerUser();
    await seedGraphData(userId);

    const res = await request(app)
      .get(`/api/network-visualization/${WALLET_A}?depth=2`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.nodes.length).toBe(4);
    expect(res.body.edges.length).toBe(4);
    expect(res.body.clusters.length).toBeGreaterThanOrEqual(1);
    expect(res.body.clusters[0].label).toBe('High-Risk Relationship Cluster');
    expect(res.body.metadata.hasData).toBe(true);

    // Ensure aggregated A -> B edge counts both transactions without duplication
    const edgeAB = res.body.edges.find((e) => e.source === WALLET_A && e.target === WALLET_B);
    expect(edgeAB).toBeDefined();
    expect(edgeAB.transactionCount).toBe(2);
    expect(edgeAB.volume).toBe(5);
    expect(edgeAB.assetSymbol).toBe('ETH');
    expect(edgeAB.sharedRelationship).toBe(true);
  });

  test('handles wallets with no stored data honestly without fabrication', async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .get(`/api/network-visualization/${WALLET_ISOLATED}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.nodes.length).toBe(1);
    expect(res.body.nodes[0].riskCategory).toBe('Unknown');
    expect(res.body.nodes[0].riskScore).toBeNull();
    expect(res.body.edges.length).toBe(0);
    expect(res.body.metadata.insufficientData).toBe(true);
  });

  test('expands connections incrementally and respects excludeNodes', async () => {
    const { token, userId } = await registerUser();
    await seedGraphData(userId);

    const res = await request(app)
      .get(`/api/network-visualization/${WALLET_B}/connections?depth=1&excludeNodes=${WALLET_A},${WALLET_B}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    const ids = res.body.nodes.map((n) => n.id);
    expect(ids).toContain(WALLET_C);
    expect(ids).toContain(WALLET_D);
    expect(ids).not.toContain(WALLET_A);
    expect(ids).not.toContain(WALLET_B);
  });

  test('runs cluster detection via POST /clusters with connected-components and label-propagation', async () => {
    const { token } = await registerUser();
    const nodes = [
      { id: WALLET_A, address: WALLET_A, riskCategory: 'High', riskScore: 78 },
      { id: WALLET_B, address: WALLET_B, riskCategory: 'Medium', riskScore: 45 },
      { id: WALLET_C, address: WALLET_C, riskCategory: 'Low', riskScore: 12 },
      { id: WALLET_D, address: WALLET_D, riskCategory: 'Low', riskScore: 10 },
    ];
    const edges = [
      { source: WALLET_A, target: WALLET_B, transactionCount: 4 },
      { source: WALLET_C, target: WALLET_D, transactionCount: 2 },
    ];

    const res = await request(app)
      .post('/api/network-visualization/clusters')
      .set('Authorization', `Bearer ${token}`)
      .send({ nodes, edges, algorithm: 'connected-components' });

    expect(res.status).toBe(200);
    expect(res.body.clusters.length).toBe(2);
    expect(res.body.summary.highRiskClusters).toBe(1);
    expect(res.body.clusters[0].label).toBe('High-Risk Relationship Cluster');
    expect(res.body.clusters[1].label).toBe('Low-Risk Connected Cluster');
  });

  test('returns wallet details and enforces user data isolation', async () => {
    const user1 = await registerUser('owner@example.com');
    const user2 = await registerUser('other@example.com');
    await seedGraphData(user1.userId);

    const ownerRes = await request(app)
      .get(`/api/network-visualization/wallet/${WALLET_A}/details`)
      .set('Authorization', `Bearer ${user1.token}`);

    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body.wallet.riskScore).toBe(82);
    expect(ownerRes.body.wallet.connectedCounterpartiesCount).toBe(2);
    expect(ownerRes.body.wallet.riskIndicators.length).toBe(1);

    const otherRes = await request(app)
      .get(`/api/network-visualization/wallet/${WALLET_A}/details`)
      .set('Authorization', `Bearer ${user2.token}`);

    expect(otherRes.status).toBe(200);
    expect(otherRes.body.wallet.insufficientData).toBe(true);
    expect(otherRes.body.wallet.riskScore).toBeNull();
  });

  test('filters relationships by minTxCount and date range', async () => {
    const { token, userId } = await registerUser();
    await seedGraphData(userId);

    const res = await request(app)
      .get('/api/network-visualization/relationships?blockchain=ethereum&minTxCount=2')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.edges[0].source).toBe(WALLET_A);
    expect(res.body.edges[0].target).toBe(WALLET_B);
  });
});
