const request = require('supertest');
const app = require('../src/app');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const Watchlist = require('../src/models/Watchlist');
const InvestigationCase = require('../src/models/InvestigationCase');

const WALLET_1 = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_2 = '0x1f8e7d6c5b4a392817263544536271809abcdef1';
const WALLET_OTHER_USER = '0x9999999999999999999999999999999999999999';
const TX_HASH_1 = '0xabcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234';
const TX_HASH_2 = '0xdef05678def05678def05678def05678def05678def05678def05678def05678';
const TX_HASH_OTHER = '0x7777777777777777777777777777777777777777777777777777777777777777';

async function registerUser(email, fullName = 'Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return res.body;
}

describe('Global Search API (/api/search)', () => {
  it('requires authentication and returns 401 when unauthenticated', async () => {
    const res = await request(app).get('/api/search').query({ q: '0x7a3d' });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('validates query length, search type, chain, and safely handles special characters', async () => {
    const user = await registerUser('search-val@example.com');

    const emptyRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: '' });
    expect(emptyRes.status).toBe(400);

    const shortRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'a' });
    expect(shortRes.status).toBe(400);

    const badTypeRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: '0x7a3d', type: 'invalid_type' });
    expect(badTypeRes.status).toBe(400);

    const badChainRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: '0x7a3d', chain: 'solana' });
    expect(badChainRes.status).toBe(400);

    const specialRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: '.*+?^${}()|[]\\' });
    expect(specialRes.status).toBe(200);
    expect(specialRes.body.totalResults).toBe(0);
  });

  it('searches across wallets, transactions, cases, and analyses for the authenticated user', async () => {
    const user = await registerUser('search-full@example.com', 'Alice Researcher');

    const analysis1 = await WalletAnalysis.create({
      userId: user.user.id,
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      riskScore: 76,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      totalTransactions: 12,
      incomingTransactions: 5,
      outgoingTransactions: 7,
      incomingValue: 4.5,
      outgoingValue: 4.1,
      averageTransactionValue: 0.72,
      uniqueCounterparties: 6,
      analysisSource: 'live',
    });

    const analysis2 = await WalletAnalysis.create({
      userId: user.user.id,
      walletAddress: WALLET_2,
      blockchain: 'polygon',
      riskScore: 22,
      riskLevel: 'LOW',
      riskCategory: 'Low',
      totalTransactions: 4,
      incomingTransactions: 2,
      outgoingTransactions: 2,
      incomingValue: 1.2,
      outgoingValue: 0.8,
      averageTransactionValue: 0.5,
      uniqueCounterparties: 3,
      analysisSource: 'live',
    });

    await Watchlist.create({
      userId: user.user.id,
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      label: 'Treasury Mixer Relay',
    });

    await Transaction.create({
      analysisId: analysis1._id,
      transactionHash: TX_HASH_1,
      fromAddress: WALLET_1,
      toAddress: WALLET_2,
      value: 1.25,
      timestamp: new Date('2026-11-15T10:00:00Z'),
      blockNumber: 21000001,
      direction: 'outgoing',
      status: 'confirmed',
    });

    await InvestigationCase.create({
      caseId: 'WRA-2026-0001',
      userId: user.user.id,
      createdByName: user.user.fullName,
      title: 'Suspicious Bridge Mixer Investigation',
      description: 'Tracing anomalous bridge hops linked to Treasury relay.',
      investigationObjective: 'Identify connected relay addresses',
      blockchainNetworks: ['ethereum'],
      priority: 'High',
      status: 'In Progress',
      wallets: [
        {
          walletAddress: WALLET_1,
          blockchain: 'ethereum',
          investigationLabel: 'Suspicious Wallet',
          linkedAnalysisId: analysis1._id,
          addedBy: user.user.id,
        },
      ],
      transactions: [
        {
          transactionHash: TX_HASH_2,
          blockchain: 'ethereum',
          description: 'Secondary bridge exit tx',
          status: 'confirmed',
          addedBy: user.user.id,
        },
      ],
    });

    // Soft-deleted case must NEVER appear
    await InvestigationCase.create({
      caseId: 'WRA-2026-0099',
      userId: user.user.id,
      createdByName: user.user.fullName,
      title: 'Deleted Bridge Investigation',
      description: 'Should not appear in search results.',
      investigationObjective: 'Deleted',
      blockchainNetworks: ['ethereum'],
      isDeleted: true,
      deletedAt: new Date(),
    });

    // 1. Partial wallet address search matches wallet, case (via linked wallet), and analysis
    const walletRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: '7a3d91b4' });
    expect(walletRes.status).toBe(200);
    expect(walletRes.body.results.wallets).toHaveLength(1);
    expect(walletRes.body.results.wallets[0]).toMatchObject({
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      label: 'Treasury Mixer Relay',
      riskScore: 76,
      riskCategory: 'High',
    });
    expect(walletRes.body.results.cases).toHaveLength(1);
    expect(walletRes.body.results.cases[0].caseId).toBe('WRA-2026-0001');
    expect(walletRes.body.results.analyses).toHaveLength(1);
    expect(walletRes.body.results.analyses[0].analysisId).toBe(analysis1._id.toString());

    // 2. Watchlist label search (case-insensitive)
    const labelRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'treasury mixer', type: 'wallet' });
    expect(labelRes.status).toBe(200);
    expect(labelRes.body.results.wallets).toHaveLength(1);
    expect(labelRes.body.results.wallets[0].walletAddress).toBe(WALLET_1);

    // 3. Transaction hash search (full and partial, analysis tx and case tx)
    const txRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'abcd1234', type: 'transaction' });
    expect(txRes.status).toBe(200);
    expect(txRes.body.results.transactions).toHaveLength(1);
    expect(txRes.body.results.transactions[0]).toMatchObject({
      transactionHash: TX_HASH_1,
      blockchain: 'ethereum',
      status: 'confirmed',
      source: 'analysis',
    });

    const caseTxRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: TX_HASH_2, type: 'transaction' });
    expect(caseTxRes.status).toBe(200);
    expect(caseTxRes.body.results.transactions).toHaveLength(1);
    expect(caseTxRes.body.results.transactions[0]).toMatchObject({
      transactionHash: TX_HASH_2,
      caseId: 'WRA-2026-0001',
      source: 'investigation',
    });

    // 4. Case title search (excludes soft-deleted case)
    const caseRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'Bridge', type: 'case' });
    expect(caseRes.status).toBe(200);
    expect(caseRes.body.results.cases).toHaveLength(1);
    expect(caseRes.body.results.cases[0]).toMatchObject({
      caseId: 'WRA-2026-0001',
      status: 'In Progress',
      linkedWalletsCount: 1,
    });

    // 5. Analysis ID and blockchain network search
    const analysisByIdRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: analysis2._id.toString(), type: 'analysis' });
    expect(analysisByIdRes.status).toBe(200);
    expect(analysisByIdRes.body.results.analyses).toHaveLength(1);
    expect(analysisByIdRes.body.results.analyses[0].walletAddress).toBe(WALLET_2);

    const analysisByChainRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'polygon', type: 'analysis' });
    expect(analysisByChainRes.status).toBe(200);
    expect(analysisByChainRes.body.results.analyses).toHaveLength(1);

    // 6. Nonexistent record
    const noneRes = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'nonexistent_query_xyz_999' });
    expect(noneRes.status).toBe(200);
    expect(noneRes.body.totalResults).toBe(0);
    expect(noneRes.body.results).toEqual({
      wallets: [],
      transactions: [],
      cases: [],
      analyses: [],
    });
  });

  it('prevents users from accessing another user private wallets, transactions, cases, and analyses', async () => {
    const userA = await registerUser('owner-a@example.com', 'User A');
    const userB = await registerUser('other-b@example.com', 'User B');

    const analysisA = await WalletAnalysis.create({
      userId: userA.user.id,
      walletAddress: WALLET_OTHER_USER,
      blockchain: 'ethereum',
      riskScore: 91,
      riskLevel: 'CRITICAL',
      riskCategory: 'Critical',
      totalTransactions: 8,
      incomingTransactions: 4,
      outgoingTransactions: 4,
      incomingValue: 10,
      outgoingValue: 10,
      averageTransactionValue: 2.5,
      uniqueCounterparties: 4,
      analysisSource: 'live',
    });

    await Watchlist.create({
      userId: userA.user.id,
      walletAddress: WALLET_OTHER_USER,
      blockchain: 'ethereum',
      label: 'Confidential Target Alpha',
    });

    await Transaction.create({
      analysisId: analysisA._id,
      transactionHash: TX_HASH_OTHER,
      fromAddress: WALLET_OTHER_USER,
      toAddress: WALLET_1,
      value: 5.0,
      timestamp: new Date('2026-11-16T10:00:00Z'),
      blockNumber: 21000055,
      direction: 'outgoing',
      status: 'confirmed',
    });

    await InvestigationCase.create({
      caseId: 'WRA-2026-0777',
      userId: userA.user.id,
      createdByName: userA.user.fullName,
      title: 'Confidential Fraud Case Alpha',
      description: 'Private case belonging only to User A.',
      investigationObjective: 'Private objective',
      blockchainNetworks: ['ethereum'],
      wallets: [
        {
          walletAddress: WALLET_OTHER_USER,
          blockchain: 'ethereum',
          investigationLabel: 'Primary Wallet',
          addedBy: userA.user.id,
        },
      ],
    });

    // User B searches for User A's wallet, label, tx hash, case title, and analysis ID
    for (const term of [
      WALLET_OTHER_USER,
      'Confidential Target Alpha',
      TX_HASH_OTHER,
      'Confidential Fraud Case Alpha',
      'WRA-2026-0777',
      analysisA._id.toString(),
    ]) {
      const res = await request(app)
        .get('/api/search')
        .set('Authorization', `Bearer ${userB.token}`)
        .query({ q: term });
      expect(res.status).toBe(200);
      expect(res.body.totalResults).toBe(0);
      expect(res.body.results.wallets).toHaveLength(0);
      expect(res.body.results.transactions).toHaveLength(0);
      expect(res.body.results.cases).toHaveLength(0);
      expect(res.body.results.analyses).toHaveLength(0);
    }
  });

  it('supports pagination and category filters on dedicated search queries', async () => {
    const user = await registerUser('search-page@example.com');

    for (let i = 1; i <= 7; i += 1) {
      await InvestigationCase.create({
        caseId: `WRA-2026-100${i}`,
        userId: user.user.id,
        createdByName: user.user.fullName,
        title: `Phishing Cluster Case ${i}`,
        description: 'Paginated investigation search test.',
        investigationObjective: 'Verify pagination',
        blockchainNetworks: ['ethereum'],
        status: i % 2 === 0 ? 'Closed' : 'Open',
      });
    }

    const page1 = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'Phishing Cluster', type: 'case', page: 1, limit: 5 });
    expect(page1.status).toBe(200);
    expect(page1.body.results.cases).toHaveLength(5);
    expect(page1.body.counts.cases).toBe(7);
    expect(page1.body.pagination).toMatchObject({
      page: 1,
      limit: 5,
      totalItems: 7,
      totalPages: 2,
      hasMore: true,
    });

    const page2 = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'Phishing Cluster', type: 'case', page: 2, limit: 5 });
    expect(page2.status).toBe(200);
    expect(page2.body.results.cases).toHaveLength(2);
    expect(page2.body.pagination.hasMore).toBe(false);

    const statusFiltered = await request(app)
      .get('/api/search')
      .set('Authorization', `Bearer ${user.token}`)
      .query({ q: 'Phishing Cluster', type: 'case', status: 'Closed' });
    expect(statusFiltered.status).toBe(200);
    expect(statusFiltered.body.results.cases).toHaveLength(3);
  });
});
