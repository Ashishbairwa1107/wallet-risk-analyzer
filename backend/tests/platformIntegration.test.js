const request = require('supertest');
const axios = require('axios');
const fs = require('fs');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const WalletIntelligenceProfile = require('../src/models/WalletIntelligenceProfile');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');
const ContractAnalysis = require('../src/models/ContractAnalysis');
const InvestigationCase = require('../src/models/InvestigationCase');
const InvestigationConversation = require('../src/models/InvestigationConversation');
const InvestigationMessage = require('../src/models/InvestigationMessage');
const WalletBehavioralFingerprint = require('../src/models/WalletBehavioralFingerprint');
const BehavioralDeviation = require('../src/models/BehavioralDeviation');
const Notification = require('../src/models/Notification');
const { buildUserGraphIndex } = require('../src/services/networkVisualizationService');
const { generateReport } = require('../src/services/reportCenterService');
const { getEvidenceRecordById } = require('../src/services/aiInvestigationService');
const {
  handleAnalysisNotifications,
  notifyInvestigationUpdated,
} = require('../src/services/notificationService');

jest.mock('axios');

const WALLET_A = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_B = '0x1111111111111111111111111111111111111111';
const WALLET_C = '0x2222222222222222222222222222222222222222';
const CONTRACT_ADDR = '0x3333333333333333333333333333333333333333';

async function registerUser(email, fullName = 'Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);
  return { token: res.body.token, user: res.body.user };
}

function mockEtherscanTxs() {
  const nowSec = Math.floor(Date.now() / 1000);
  axios.get.mockImplementation((url, config) => {
    const action = config?.params?.action;
    if (action === 'tokentx') {
      return Promise.resolve({ data: { status: '0', message: 'No transactions found', result: [] } });
    }
    return Promise.resolve({
      data: {
        status: '1',
        message: 'OK',
        result: [
          {
            hash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            timeStamp: String(nowSec - 5 * 86400),
            from: WALLET_B,
            to: WALLET_A,
            value: '2500000000000000000',
            blockNumber: '19000001',
            isError: '0',
            txreceipt_status: '1',
            input: '0x',
          },
          {
            hash: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            timeStamp: String(nowSec - 2 * 86400),
            from: WALLET_A,
            to: WALLET_C,
            value: '1250000000000000000',
            blockNumber: '19000010',
            isError: '0',
            txreceipt_status: '1',
            input: '0x',
          },
        ],
      },
    });
  });
}

describe('Unified Platform Cross-Module Integrations (Tests A–G)', () => {
  const origEtherscanKey = env.ETHERSCAN_API_KEY;
  const origAiProvider = env.AI_PROVIDER;
  const origAiKey = env.AI_API_KEY;
  const origAiModel = env.AI_MODEL;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = 'test-etherscan-key';
    env.AI_PROVIDER = '';
    env.AI_API_KEY = '';
    env.AI_MODEL = '';
    jest.clearAllMocks();
    mockEtherscanTxs();
  });

  afterAll(() => {
    env.ETHERSCAN_API_KEY = origEtherscanKey;
    env.AI_PROVIDER = origAiProvider;
    env.AI_API_KEY = origAiKey;
    env.AI_MODEL = origAiModel;
  });

  test('Test A: Wallet Analysis links to Intelligence Profile with versioning, dedup, and auth checks', async () => {
    const owner = await registerUser('int-a-owner@example.com');
    const other = await registerUser('int-a-other@example.com');

    // Analyze wallet
    const analysisRes = await request(app)
      .post('/api/wallet/analyze')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ wallet_address: WALLET_A, blockchain: 'ethereum' });
    expect(analysisRes.status).toBe(200);
    const analysisId = analysisRes.body.analysisId;

    // Invalid analysisId -> 400
    const badRes = await request(app)
      .post('/api/wallet/intelligence-profile')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', analysisId: 'not-an-id' });
    expect(badRes.status).toBe(400);

    // Other user cannot access owner's analysisId -> 403
    const forbiddenRes = await request(app)
      .post('/api/wallet/intelligence-profile')
      .set('Authorization', `Bearer ${other.token}`)
      .send({ walletAddress: WALLET_A, blockchain: 'ethereum', analysisId });
    expect(forbiddenRes.status).toBe(403);

    // Owner generates profile using stored analysis
    const profRes1 = await request(app)
      .post('/api/wallet/intelligence-profile')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        analysisId,
        useStoredAnalysis: true,
      });
    expect(profRes1.status).toBe(200);
    expect(profRes1.body.analysisId).toBe(analysisId);
    expect(profRes1.body.riskSummary).toBeTruthy();
    expect(profRes1.body.riskSummary.riskScore).toBe(analysisRes.body.riskScore);
    expect(profRes1.body.version).toBe(1);
    expect(profRes1.body.totalTransactions).toBe(2);

    // Identical repeat request prevents duplicate profile doc
    const profRes2 = await request(app)
      .post('/api/wallet/intelligence-profile')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: WALLET_A,
        blockchain: 'ethereum',
        analysisId,
        useStoredAnalysis: true,
      });
    expect(profRes2.status).toBe(200);
    expect(profRes2.body.duplicatePrevented).toBe(true);
    expect(profRes2.body.profileId).toBe(profRes1.body.profileId);

    const count = await WalletIntelligenceProfile.countDocuments({ userId: owner.user.id });
    expect(count).toBe(1);
  });

  test('Test C: Multi-Hop Investigation attaches to Case with accurate intermediaries, tx counts, and two-way linkedCaseIds sync', async () => {
    const owner = await registerUser('int-c-owner@example.com');

    // Create investigation case
    const caseRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Multi-Hop Case Test',
        description: 'Testing multi-hop case evidence linkage',
        investigationObjective: 'Verify multi-hop connectivity evidence linkage.',
        priority: 'Medium',
        blockchainNetworks: ['ethereum'],
      });
    expect(caseRes.status).toBe(201);
    const caseId = caseRes.body.case.caseId;

    // Seed a multi-hop FundFlowTrace record with aggregated edge.transactions[] and intermediary roles
    const trace = await FundFlowTrace.create({
      userId: owner.user.id,
      mode: 'multi_hop_investigation',
      title: 'A -> B -> C Hop Trace',
      sourceWallet: WALLET_A,
      destinationWallet: WALLET_C,
      blockchain: 'ethereum',
      filters: { maxHops: 2, traceDirection: 'outgoing' },
      nodes: [
        { id: WALLET_A, address: WALLET_A, role: 'source' },
        { id: WALLET_B, address: WALLET_B, role: 'shared_intermediary' },
        { id: WALLET_C, address: WALLET_C, role: 'destination' },
      ],
      edges: [
        {
          id: `${WALLET_A}->${WALLET_B}`,
          source: WALLET_A,
          target: WALLET_B,
          txCount: 2,
          transactions: [
            { txHash: '0x1111111111111111111111111111111111111111111111111111111111111111', amount: 1.5, symbol: 'ETH' },
            { txHash: '0x2222222222222222222222222222222222222222222222222222222222222222', amount: 0.5, symbol: 'ETH' },
          ],
          amountsByAsset: [{ symbol: 'ETH', amount: 2.0 }],
        },
        {
          id: `${WALLET_B}->${WALLET_C}`,
          source: WALLET_B,
          target: WALLET_C,
          txCount: 1,
          transactions: [
            { txHash: '0x3333333333333333333333333333333333333333333333333333333333333333', amount: 1.8, symbol: 'ETH' },
          ],
          amountsByAsset: [{ symbol: 'ETH', amount: 1.8 }],
        },
      ],
      paths: [{ pathId: 'P-1', totalHops: 2, wallets: [WALLET_A, WALLET_B, WALLET_C] }],
      sharedIntermediaries: [{ address: WALLET_B, pathCount: 1 }],
      generatedAt: new Date(),
    });

    // Attach via Cases API
    const attachRes = await request(app)
      .post(`/api/investigations/${caseId}/fund-flows`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ traceId: trace._id.toString(), notes: 'Observed 2-hop connectivity' });
    expect(attachRes.status).toBe(201);

    const ffRef = attachRes.body.case.fundFlowReferences[0];
    expect(ffRef.mode).toBe('multi_hop_investigation');
    expect(ffRef.targetRoute).toBe(`/multi-hop-investigation/${trace._id.toString()}`);
    expect(ffRef.intermediateWalletCount).toBe(1);
    expect(ffRef.intermediateWallets).toContain(WALLET_B);
    expect(ffRef.transactionCount).toBe(3);
    expect(ffRef.txReferences.length).toBe(3);

    // Verify two-way linkedCaseIds sync on FundFlowTrace
    const syncedTrace = await FundFlowTrace.findById(trace._id).lean();
    expect(syncedTrace.linkedCaseIds).toContain(caseId);

    // Remove link and verify linkedCaseIds is pulled
    const removeRes = await request(app)
      .delete(`/api/investigations/${caseId}/fund-flows/${ffRef.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeRes.status).toBe(200);

    const unsyncedTrace = await FundFlowTrace.findById(trace._id).lean();
    expect(unsyncedTrace.linkedCaseIds).not.toContain(caseId);
  });

  test('Test D: Relationship Detection merges volumes/txHashes & ContractAnalysis properly into Network Visualization and excludes soft-deleted cases', async () => {
    const owner = await registerUser('int-d-owner@example.com');

    await WalletRelationshipAnalysis.create({
      userId: owner.user.id,
      rootWalletAddress: WALLET_A,
      blockchain: 'ethereum',
      analysisDepth: 2,
      dataSignature: `sig-${Date.now()}`,
      relationshipEdges: [
        {
          id: `${WALLET_A}->${WALLET_B}`,
          source: WALLET_A,
          target: WALLET_B,
          txCount: 4,
          volumeByAsset: [{ symbol: 'ETH', assetType: 'native', totalVolume: 5.5, txCount: 4 }],
          sampleTxHashes: ['0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
        },
      ],
      generatedAt: new Date(),
    });

    await ContractAnalysis.create({
      userId: owner.user.id,
      contractAddress: CONTRACT_ADDR.toUpperCase(),
      normalizedAddress: CONTRACT_ADDR,
      blockchain: 'ethereum',
      sourceType: 'solidity',
      riskScore: 72,
      riskLevel: 'HIGH',
      riskCategory: 'High Risk',
      contractMetadata: { contractName: 'VaultToken' },
      generatedAt: new Date(),
    });

    // Deleted case should NOT appear in wallet details linkedCases
    await InvestigationCase.create({
      userId: owner.user.id,
      caseId: 'WRA-2026-9991',
      title: 'Deleted Case',
      description: 'Soft-deleted test case',
      investigationObjective: 'Ensure deleted cases are excluded.',
      createdByName: owner.user.fullName,
      isDeleted: true,
      wallets: [{ walletAddress: WALLET_A, blockchain: 'ethereum', addedBy: owner.user.id }],
    });

    const index = await buildUserGraphIndex(owner.user.id, 'ethereum');
    const edge = index.edgeMap.get(`${WALLET_A}__${WALLET_B}`);
    expect(edge).toBeTruthy();
    expect(edge.volumeByAsset.ETH).toBe(5.5);
    expect(edge.txHashes).toContain('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');

    const contractNode = index.nodeMap.get(CONTRACT_ADDR);
    expect(contractNode).toBeTruthy();
    expect(contractNode.isContract).toBe(true);
    expect(contractNode.contractName).toBe('VaultToken');

    const detailsRes = await request(app)
      .get(`/api/network-visualization/wallet/${WALLET_A}/details?blockchain=ethereum`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.wallet.linkedCases.some((c) => c.caseId === 'WRA-2026-9991')).toBe(false);
  });

  test('Test E & G: Report Center PDF generation persists SHA-256, triggers report_generated notification, and deduplicates alerts', async () => {
    const owner = await registerUser('int-eg-owner@example.com');

    const analysis = await WalletAnalysis.create({
      userId: owner.user.id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      riskScore: 84,
      riskCategory: 'Critical',
      riskLevel: 'CRITICAL',
      totalTransactions: 1,
      incomingTransactions: 1,
      outgoingTransactions: 0,
      incomingValue: 3.5,
      outgoingValue: 0,
      averageTransactionValue: 3.5,
      uniqueCounterparties: 1,
      analysisDate: new Date(),
    });
    await Transaction.create({
      analysisId: analysis._id,
      transactionHash: '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      network: 'ethereum',
      fromAddress: WALLET_B,
      toAddress: WALLET_A,
      value: 3.5,
      asset: 'ETH',
      assetType: 'native',
      timestamp: new Date(),
      blockNumber: 19000100,
      direction: 'incoming',
      status: 'confirmed',
    });

    // Trigger analysis notifications twice -> should deduplicate
    await handleAnalysisNotifications({ userId: owner.user.id, analysis });
    await handleAnalysisNotifications({ userId: owner.user.id, analysis });

    const { report } = await generateReport({
      user: { _id: owner.user.id, fullName: owner.user.fullName, email: owner.user.email },
      reportType: 'wallet_analysis',
      sourceId: analysis._id.toString(),
      registerIntegrity: false,
    });
    expect(report.sha256Hash).toMatch(/^[a-f0-9]{64}$/);
    const Report = require('../src/models/Report');
    const reportRecord = await Report.findOne({ reportId: report.reportId }).lean();
    expect(reportRecord && fs.existsSync(reportRecord.filePath)).toBe(true);
    try {
      fs.unlinkSync(reportRecord.filePath);
    } catch {
      // ignore cleanup error
    }

    const listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(listRes.status).toBe(200);
    const types = listRes.body.notifications.map((n) => n.type);
    expect(types.filter((t) => t === 'analysis_completed')).toHaveLength(1);
    expect(types.filter((t) => t === 'high_risk')).toHaveLength(1);
    expect(types.filter((t) => t === 'report_generated')).toHaveLength(1);

    // Mark one read and check unreadCount decrements
    const firstId = listRes.body.notifications[0].id;
    const readRes = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.unreadCount).toBe(listRes.body.unreadCount - 1);
  });

  test('Test F: AI Assistant accepts behavioral_fingerprint enums and enforces ownership on FP:/DEV: evidence lookup', async () => {
    const owner = await registerUser('int-f-owner@example.com');
    const other = await registerUser('int-f-other@example.com');

    const fp = await WalletBehavioralFingerprint.create({
      userId: owner.user.id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      fingerprintVersion: 1,
      isLatest: true,
      contentHash: `hash-${Date.now()}`,
      transactionCount: 5,
    });
    const dev = await BehavioralDeviation.create({
      userId: owner.user.id,
      walletAddress: WALLET_A,
      blockchain: 'ethereum',
      fingerprintId: fp._id,
      fingerprintVersion: 1,
      detectionId: 'DEV-TEST0001',
      category: 'frequency_increase',
      severity: 'high',
      methodology: 'statistical',
      title: 'Frequency shift observed',
      explanation: 'Observed spike above baseline',
      detectedAt: new Date(),
    });

    const conv = await InvestigationConversation.create({
      userId: owner.user.id,
      title: 'Fingerprint AI Chat',
      selectedWallet: WALLET_A,
      blockchain: 'ethereum',
    });

    // Save message using previously crashing enum values
    const msg = await InvestigationMessage.create({
      conversationId: conv._id,
      userId: owner.user.id,
      role: 'assistant',
      content: 'Observed deviation summary.',
      questionCategory: 'behavioral_fingerprint',
      evidenceReferences: [
        {
          refId: `FP:${fp._id.toString()}`,
          evidenceType: 'behavioral_fingerprint',
          label: 'Fingerprint v1',
          targetId: fp._id.toString(),
          walletAddress: WALLET_A,
          sourceModule: 'behavioral_fingerprinting',
        },
        {
          refId: `DEV:${dev.detectionId}`,
          evidenceType: 'behavioral_deviation',
          label: dev.title,
          targetId: dev.detectionId,
          walletAddress: WALLET_A,
          sourceModule: 'behavioral_fingerprinting',
        },
      ],
    });
    expect(msg._id).toBeTruthy();

    // Direct lookup succeeds for owner and 404s for another user
    const ownerFp = await getEvidenceRecordById(`FP:${fp._id.toString()}`, owner.user.id);
    expect(ownerFp.evidenceType).toBe('behavioral_fingerprint');
    const ownerDev = await getEvidenceRecordById(`DEV:${dev.detectionId}`, owner.user.id);
    expect(ownerDev.evidenceType).toBe('behavioral_deviation');

    await expect(
      getEvidenceRecordById(`FP:${fp._id.toString()}`, other.user.id)
    ).rejects.toThrow();

    // Chat endpoint with unconfigured LLM returns honest provider_unavailable status
    const chatRes = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        question: 'Compare this wallet current behavior with its historical fingerprint',
        conversationId: conv._id.toString(),
        context: { walletAddress: WALLET_A, blockchain: 'ethereum' },
      });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.assistantMessage.status).toBe('provider_unavailable');
    expect(chatRes.body.assistantMessage.isAiGenerated).toBe(false);
  });

  test('Notification investigation_updated persists caseId and avoids duplicates', async () => {
    const owner = await registerUser('int-notif-case@example.com');
    const caseDoc = await InvestigationCase.create({
      userId: owner.user.id,
      caseId: 'WRA-2026-8881',
      title: 'Case Alert Test',
      description: 'Testing investigation update notification',
      investigationObjective: 'Verify deduplicated investigation notifications.',
      createdByName: owner.user.fullName,
    });
    await notifyInvestigationUpdated({ userId: owner.user.id, caseDoc, eventKey: 'ev-1' });
    await notifyInvestigationUpdated({ userId: owner.user.id, caseDoc, eventKey: 'ev-1' });

    const count = await Notification.countDocuments({
      userId: owner.user.id,
      type: 'investigation_updated',
      caseId: 'WRA-2026-8881',
    });
    expect(count).toBe(1);
  });
});
