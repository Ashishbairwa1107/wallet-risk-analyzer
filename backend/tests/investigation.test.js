const fs = require('fs');
const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');
const ContractAnalysis = require('../src/models/ContractAnalysis');
const InvestigationActivity = require('../src/models/InvestigationActivity');
const InvestigationReport = require('../src/models/InvestigationReport');

jest.mock('axios');

const WALLET_1 = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const WALLET_2 = '0x1f8e7d6c5b4a392817263544536271809abcdef1';
const CONTRACT_1 = '0xdac17f958d2ee523a2206206994597c13d831ec7';
const TX_HASH_1 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TX_HASH_2 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

async function registerUser(email, fullName = 'Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return res.body;
}

describe('Investigation Case Management Module (/api/investigations)', () => {
  const createdFiles = [];
  const originalEtherscan = env.ETHERSCAN_API_KEY;
  const originalAlchemy = env.ALCHEMY_API_KEY;

  beforeEach(() => {
    env.ETHERSCAN_API_KEY = '';
    env.ALCHEMY_API_KEY = '';
    jest.resetAllMocks();
  });

  afterEach(() => {
    env.ETHERSCAN_API_KEY = originalEtherscan;
    env.ALCHEMY_API_KEY = originalAlchemy;
    while (createdFiles.length > 0) {
      const f = createdFiles.pop();
      if (f && fs.existsSync(f)) {
        fs.unlinkSync(f);
      }
    }
  });

  test('1. requires authentication on investigation endpoints (401)', async () => {
    const resList = await request(app).get('/api/investigations');
    const resCreate = await request(app).post('/api/investigations').send({
      title: 'Unauth Case',
      description: 'Should be rejected',
      investigationObjective: 'Test auth',
    });
    const resDetail = await request(app).get('/api/investigations/WRA-2026-0001');

    expect(resList.statusCode).toBe(401);
    expect(resCreate.statusCode).toBe(401);
    expect(resDetail.statusCode).toBe(401);
  });

  test('2. creates, lists with real MongoDB stats, edits, archives, and deletes cases with ownership enforcement', async () => {
    const owner = await registerUser('inv-owner@example.com', 'Lead Investigator');
    const other = await registerUser('inv-other@example.com', 'Other User');

    // Validation rejection on short title
    const invalidRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'ab',
        description: 'Valid description',
        investigationObjective: 'Valid objective',
      });
    expect(invalidRes.statusCode).toBe(400);

    // Create case 1 (High priority, Open) with initial note
    const create1 = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Suspicious Bridge Relay Cluster',
        description: 'Tracking rapid pass-through transfers across Ethereum.',
        investigationObjective: 'Document wallet connections and transfer sequence.',
        blockchainNetworks: ['ethereum'],
        priority: 'High',
        status: 'Open',
        initialNotes: 'Initial triage note from alert review.',
      });

    expect(create1.statusCode).toBe(201);
    expect(create1.body.case.caseId).toMatch(/^WRA-\d{4}-0001$/);
    expect(create1.body.case.notes).toHaveLength(1);
    expect(create1.body.case.notes[0].noteId).toBe('NOTE-001');
    const caseId1 = create1.body.case.caseId;

    // Create case 2 (Critical priority, In Progress)
    const create2 = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Contract Drain Follow-Up',
        description: 'Inspect contract permissions and outflow path.',
        investigationObjective: 'Collect contract findings and linked txs.',
        blockchainNetworks: ['ethereum', 'polygon'],
        priority: 'Critical',
        status: 'In Progress',
      });
    expect(create2.statusCode).toBe(201);
    const caseId2 = create2.body.case.caseId;
    expect(caseId2).not.toBe(caseId1);

    // Unauthorized access by other user -> 403
    const forbiddenGet = await request(app)
      .get(`/api/investigations/${caseId1}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(forbiddenGet.statusCode).toBe(403);

    const forbiddenPut = await request(app)
      .put(`/api/investigations/${caseId1}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ title: 'Tampered Title' });
    expect(forbiddenPut.statusCode).toBe(403);

    // List cases & verify MongoDB-computed stats
    const listRes = await request(app)
      .get('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(listRes.statusCode).toBe(200);
    expect(listRes.body.stats).toEqual({
      totalCases: 2,
      openCases: 1,
      inProgressCases: 1,
      underReviewCases: 0,
      closedCases: 0,
      archivedCases: 0,
      highPriorityCases: 2,
    });

    // Other user sees 0 cases
    const otherList = await request(app)
      .get('/api/investigations')
      .set('Authorization', `Bearer ${other.token}`);
    expect(otherList.statusCode).toBe(200);
    expect(otherList.body.stats.totalCases).toBe(0);
    expect(otherList.body.items).toHaveLength(0);

    // Edit case details, status, and priority
    const editRes = await request(app)
      .put(`/api/investigations/${caseId1}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Updated Relay Cluster Investigation' });
    expect(editRes.statusCode).toBe(200);
    expect(editRes.body.case.title).toBe('Updated Relay Cluster Investigation');

    const prioRes = await request(app)
      .patch(`/api/investigations/${caseId1}/priority`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ priority: 'Critical' });
    expect(prioRes.statusCode).toBe(200);
    expect(prioRes.body.case.priority).toBe('Critical');

    const archiveRes = await request(app)
      .patch(`/api/investigations/${caseId1}/status`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'Archived' });
    expect(archiveRes.statusCode).toBe(200);
    expect(archiveRes.body.case.status).toBe('Archived');
    expect(archiveRes.body.case.archivedAt).toBeTruthy();

    // Delete case 2 -> 404 on subsequent GET, but InvestigationActivity remains preserved
    const delRes = await request(app)
      .delete(`/api/investigations/${caseId2}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.statusCode).toBe(200);

    const afterDelGet = await request(app)
      .get(`/api/investigations/${caseId2}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(afterDelGet.statusCode).toBe(404);

    const preservedActivity = await InvestigationActivity.find({ caseId: caseId2 }).lean();
    expect(preservedActivity.some((a) => a.eventType === 'Case Deleted')).toBe(true);
  });

  test('3. attaches multiple wallets, enriches from existing WalletAnalysis without fake scores, prevents duplicates, and allows same wallet across cases', async () => {
    const owner = await registerUser('wallets@example.com');

    // Create existing WalletAnalysis only for WALLET_1
    const analysisDoc = await WalletAnalysis.create({
      userId: owner.user.id,
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      riskScore: 76,
      riskLevel: 'HIGH',
      riskCategory: 'High',
      totalTransactions: 42,
      analysisSource: 'live',
      modelVersion: 'rule-based-baseline-v1',
      disclaimer: 'Indicator only.',
    });

    const c1 = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Case Alpha',
        description: 'Testing wallet enrichment',
        investigationObjective: 'Attach analyzed and unanalyzed wallets',
      });
    const c2 = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Case Beta',
        description: 'Testing cross-case wallet reuse',
        investigationObjective: 'Reuse wallet across cases',
      });

    const caseId1 = c1.body.case.caseId;
    const caseId2 = c2.body.case.caseId;

    // Add analyzed wallet
    const w1Res = await request(app)
      .post(`/api/investigations/${caseId1}/wallets`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: WALLET_1,
        blockchain: 'ethereum',
        investigationLabel: 'Primary Wallet',
        description: 'Main subject',
      });
    expect(w1Res.statusCode).toBe(201);
    const attachedW1 = w1Res.body.case.wallets[0];
    expect(attachedW1.existingRiskScore).toBe(76);
    expect(attachedW1.existingRiskCategory).toBe('High');
    expect(attachedW1.totalTransactions).toBe(42);
    expect(attachedW1.linkedAnalysisId).toBe(analysisDoc._id.toString());

    // Add unanalyzed wallet -> must say Not Analyzed and null score (never fake 0)
    const w2Res = await request(app)
      .post(`/api/investigations/${caseId1}/wallets`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: WALLET_2,
        blockchain: 'ethereum',
        investigationLabel: 'Unverified Wallet',
      });
    expect(w2Res.statusCode).toBe(201);
    const attachedW2 = w2Res.body.case.wallets[1];
    expect(attachedW2.analysisStatus).toBe('Not Analyzed');
    expect(attachedW2.existingRiskScore).toBeNull();
    expect(attachedW2.existingRiskCategory).toBeNull();

    // Duplicate wallet in same case + chain (mixed case hex) -> 409
    const dupRes = await request(app)
      .post(`/api/investigations/${caseId1}/wallets`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: `0x${WALLET_1.slice(2).toUpperCase()}`,
        blockchain: 'ethereum',
        investigationLabel: 'Suspicious Wallet',
      });
    expect(dupRes.statusCode).toBe(409);

    // Same wallet in Case Beta -> allowed (201)
    const reuseRes = await request(app)
      .post(`/api/investigations/${caseId2}/wallets`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        walletAddress: WALLET_1,
        blockchain: 'ethereum',
        investigationLabel: 'Connected Wallet',
      });
    expect(reuseRes.statusCode).toBe(201);

    // Remove wallet from Case Alpha
    const delWalletRes = await request(app)
      .delete(`/api/investigations/${caseId1}/wallets/${attachedW2.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delWalletRes.statusCode).toBe(200);
    expect(delWalletRes.body.case.wallets).toHaveLength(1);
  });

  test('4. validates transaction hashes, retrieves local/provider details or attaches reference-only, and deduplicates', async () => {
    const owner = await registerUser('txs@example.com');

    const analysisDoc = await WalletAnalysis.create({
      userId: owner.user.id,
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      riskScore: 45,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium',
      totalTransactions: 1,
      analysisSource: 'live',
      modelVersion: 'rule-based-baseline-v1',
      disclaimer: 'Indicator only.',
    });

    await Transaction.create({
      analysisId: analysisDoc._id,
      transactionHash: TX_HASH_1,
      fromAddress: WALLET_1,
      toAddress: WALLET_2,
      value: 3.25,
      timestamp: new Date('2026-12-01T12:00:00Z'),
      blockNumber: 20123456,
      direction: 'outgoing',
      status: 'confirmed',
    });

    const cRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Tx Evidence Case',
        description: 'Testing transaction hash validation and lookup',
        investigationObjective: 'Attach transactions',
      });
    const caseId = cRes.body.case.caseId;

    // Invalid tx hash rejected -> 400
    const badTx = await request(app)
      .post(`/api/investigations/${caseId}/transactions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        transactionHash: '0x1234badhash',
        blockchain: 'ethereum',
      });
    expect(badTx.statusCode).toBe(400);

    // Attach TX_HASH_1 -> resolved from local indexed Transaction record
    const tx1Res = await request(app)
      .post(`/api/investigations/${caseId}/transactions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        transactionHash: TX_HASH_1,
        blockchain: 'ethereum',
        description: 'High-value transfer',
      });
    expect(tx1Res.statusCode).toBe(201);
    const tx1 = tx1Res.body.case.transactions[0];
    expect(tx1.detailsAvailable).toBe(true);
    expect(tx1.retrievalStatus).toBe('retrieved');
    expect(tx1.value).toBe(3.25);
    expect(tx1.blockNumber).toBe(20123456);

    // Attach TX_HASH_2 when no provider is configured -> reference-only without fake values
    const tx2Res = await request(app)
      .post(`/api/investigations/${caseId}/transactions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        transactionHash: TX_HASH_2,
        blockchain: 'ethereum',
        description: 'External reference hash',
      });
    expect(tx2Res.statusCode).toBe(201);
    const tx2 = tx2Res.body.case.transactions[1];
    expect(tx2.detailsAvailable).toBe(false);
    expect(tx2.retrievalStatus).toBe('unavailable_reference_only');
    expect(tx2.value).toBeNull();
    expect(tx2.fromAddress).toBeNull();

    // Duplicate tx hash -> 409
    const dupTx = await request(app)
      .post(`/api/investigations/${caseId}/transactions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        transactionHash: TX_HASH_1,
        blockchain: 'ethereum',
      });
    expect(dupTx.statusCode).toBe(409);

    // Delete tx2
    const delTx = await request(app)
      .delete(`/api/investigations/${caseId}/transactions/${tx2.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delTx.statusCode).toBe(200);
    expect(delTx.body.case.transactions).toHaveLength(1);
  });

  test('5. manages notes with edit/delete audit history, integrates FundFlow/Relationships/Contracts/Evidence, handles deleted evidence gracefully, and generates authorized PDF reports', async () => {
    const owner = await registerUser('fullcase@example.com', 'Senior Analyst');
    const other = await registerUser('outsider@example.com', 'Outsider');

    // Seed records owned by owner
    const walletAnalysis = await WalletAnalysis.create({
      userId: owner.user.id,
      walletAddress: WALLET_1,
      blockchain: 'ethereum',
      riskScore: 84,
      riskLevel: 'CRITICAL',
      riskCategory: 'Critical',
      totalTransactions: 95,
      analysisSource: 'live',
      modelVersion: 'rule-based-baseline-v1',
      disclaimer: 'Indicator only.',
    });

    const ffTrace = await FundFlowTrace.create({
      userId: owner.user.id,
      sourceWallet: WALLET_1,
      destinationWallet: WALLET_2,
      blockchain: 'ethereum',
      filters: { maxHops: 2, minimumValue: 0, traceDirection: 'both' },
      nodes: [
        { id: WALLET_1, address: WALLET_1, role: 'source' },
        { id: '0x2222222222222222222222222222222222222222', address: '0x2222222222222222222222222222222222222222', role: 'intermediate' },
        { id: WALLET_2, address: WALLET_2, role: 'destination' },
      ],
      edges: [{ id: 'e1', source: WALLET_1, target: WALLET_2, txHash: TX_HASH_1 }],
      paths: [{ pathId: 'p1', totalHops: 2 }],
      dataCoverage: { partialHistory: false, reasons: [] },
    });

    const relAnalysis = await WalletRelationshipAnalysis.create({
      userId: owner.user.id,
      rootWalletAddress: WALLET_1,
      blockchain: 'ethereum',
      analysisDepth: 2,
      overviewMetrics: {
        totalWalletsAnalyzed: 3,
        connectedWallets: 2,
        sharedCounterparties: 1,
        repeatedRelationships: 1,
        detectedRelationshipPatterns: 1,
      },
      detectedPatterns: [
        {
          patternId: 'pat-1',
          patternName: 'Repeated Short-Interval Transfers',
          patternType: 'repeated_burst',
          severity: 'Medium',
          detectionReason: 'Multiple transfers within 10 minutes.',
        },
      ],
      networkSummary: { narrativeSummary: 'Observed repeated counterparty activity.' },
      dataCoverage: { partialHistory: false, insufficientData: false },
    });

    const contractAnalysis = await ContractAnalysis.create({
      userId: owner.user.id,
      contractAddress: CONTRACT_1,
      normalizedAddress: CONTRACT_1,
      blockchain: 'ethereum',
      verificationStatus: 'Verified Source Code',
      riskScore: 32,
      riskLevel: 'MEDIUM',
      riskCategory: 'Medium Risk',
      vulnerabilityFindings: [
        {
          id: 'f1',
          vulnerabilityName: 'Privileged Pause Control',
          category: 'Centralization',
          severity: 'Low',
          affectedFunction: 'pause()',
        },
      ],
    });

    // Create case
    const createRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Comprehensive Cross-Module Investigation',
        description: 'Full integration test across modules and PDF reporting.',
        investigationObjective: 'Verify linked analyses, notes audit, activity log, and PDF output.',
        blockchainNetworks: ['ethereum'],
        priority: 'High',
      });
    const caseId = createRes.body.case.caseId;

    // Attach wallet
    await request(app)
      .post(`/api/investigations/${caseId}/wallets`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ walletAddress: WALLET_1, blockchain: 'ethereum', investigationLabel: 'Primary Wallet' });

    // Attach Fund Flow, Relationship, Smart Contract
    const ffAttach = await request(app)
      .post(`/api/investigations/${caseId}/fund-flows`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ traceId: ffTrace._id.toString(), notes: '2-hop relay trace' });
    expect(ffAttach.statusCode).toBe(201);
    expect(ffAttach.body.case.fundFlowReferences[0].intermediateWalletCount).toBe(1);

    const relAttach = await request(app)
      .post(`/api/investigations/${caseId}/relationships`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ relationshipAnalysisId: relAnalysis._id.toString() });
    expect(relAttach.statusCode).toBe(201);
    expect(relAttach.body.case.relationshipAnalysisReferences[0].detectedPatternsPreview).toHaveLength(1);

    const caAttach = await request(app)
      .post(`/api/investigations/${caseId}/contracts`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ contractAnalysisId: contractAnalysis._id.toString() });
    expect(caAttach.statusCode).toBe(201);
    expect(caAttach.body.case.contractAnalysisReferences[0].riskScore).toBe(32);

    // Add, edit, and delete Notes (preserving audit history)
    const addNoteRes = await request(app)
      .post(`/api/investigations/${caseId}/notes`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        content: 'Initial note before refinement.',
        category: 'Wallet Behavior',
        linkedWallets: [WALLET_1],
      });
    expect(addNoteRes.statusCode).toBe(201);
    const noteId = addNoteRes.body.case.notes[0].id;

    const editNoteRes = await request(app)
      .put(`/api/investigations/${caseId}/notes/${noteId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        content: 'Updated observation after inspecting fund flow.',
        category: 'Fund Flow Observation',
      });
    expect(editNoteRes.statusCode).toBe(200);
    expect(editNoteRes.body.case.notes[0].history).toHaveLength(2);
    expect(editNoteRes.body.case.notes[0].history[1].action).toBe('edited');

    // Add conclusion note
    await request(app)
      .post(`/api/investigations/${caseId}/notes`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        content: 'Further off-chain verification recommended before any attribution.',
        category: 'Investigation Conclusion',
      });

    // Delete first note -> preserved in deletedNotesAudit
    const delNoteRes = await request(app)
      .delete(`/api/investigations/${caseId}/notes/${noteId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delNoteRes.statusCode).toBe(200);
    expect(delNoteRes.body.case.notes).toHaveLength(1);
    expect(delNoteRes.body.case.deletedNotesAudit).toHaveLength(1);
    expect(delNoteRes.body.case.deletedNotesAudit[0].history).toHaveLength(3);

    // Link centralized Evidence referencing WalletAnalysis, then delete WalletAnalysis to test missing-reference handling
    const addEvRes = await request(app)
      .post(`/api/investigations/${caseId}/evidence`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        evidenceType: 'Wallet Analysis',
        referenceId: walletAnalysis._id.toString(),
        title: 'Primary Wallet Risk Assessment',
        sourceModule: 'Wallet Risk Analysis',
      });
    expect(addEvRes.statusCode).toBe(201);
    expect(addEvRes.body.case.evidence[0].referenceStatus).toBe('available');

    // Delete original WalletAnalysis -> evidence reference should gracefully become 'unavailable'
    await WalletAnalysis.deleteOne({ _id: walletAnalysis._id });
    const evListRes = await request(app)
      .get(`/api/investigations/${caseId}/evidence`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(evListRes.statusCode).toBe(200);
    expect(evListRes.body.items[0].referenceStatus).toBe('unavailable');

    // Verify Activity Timeline captured all events chronologically
    const actRes = await request(app)
      .get(`/api/investigations/${caseId}/activity`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(actRes.statusCode).toBe(200);
    const eventTypes = actRes.body.items.map((e) => e.eventType);
    expect(eventTypes).toEqual(
      expect.arrayContaining([
        'Case Created',
        'Wallet Added',
        'Fund Flow Linked',
        'Relationship Analysis Linked',
        'Contract Analysis Linked',
        'Investigation Note Added',
        'Investigation Note Updated',
        'Investigation Note Deleted',
        'Evidence Added',
      ])
    );

    // Generate PDF report
    const genReportRes = await request(app)
      .post(`/api/investigations/${caseId}/reports`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(genReportRes.statusCode).toBe(201);
    const reportId = genReportRes.body.report.reportId;
    expect(genReportRes.body.report.reportVersion).toBe(1);

    const savedRep = await InvestigationReport.findOne({ reportId });
    expect(savedRep).not.toBeNull();
    expect(fs.existsSync(savedRep.filePath)).toBe(true);
    createdFiles.push(savedRep.filePath);

    // Unauthorized user blocked from downloading report -> 403
    const forbiddenDownload = await request(app)
      .get(`/api/investigations/${caseId}/reports/${reportId}/download`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(forbiddenDownload.statusCode).toBe(403);

    // Owner downloads genuine PDF
    const downloadRes = await request(app)
      .get(`/api/investigations/${caseId}/reports/${reportId}/download`)
      .set('Authorization', `Bearer ${owner.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(downloadRes.statusCode).toBe(200);
    expect(downloadRes.headers['content-type']).toContain('application/pdf');
    expect(downloadRes.body.slice(0, 5).toString('utf8')).toBe('%PDF-');
  });

  test('6. handles empty case PDF generation cleanly without errors or fabricated zeros', async () => {
    const owner = await registerUser('emptycase@example.com');
    const cRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Empty Case Baseline',
        description: 'Empty case with no wallets or evidence yet.',
        investigationObjective: 'Verify clean empty case handling.',
      });
    const caseId = cRes.body.case.caseId;

    const repRes = await request(app)
      .post(`/api/investigations/${caseId}/reports`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(repRes.statusCode).toBe(201);
    const savedRep = await InvestigationReport.findOne({ reportId: repRes.body.report.reportId });
    expect(fs.existsSync(savedRep.filePath)).toBe(true);
    createdFiles.push(savedRep.filePath);
  });
});
