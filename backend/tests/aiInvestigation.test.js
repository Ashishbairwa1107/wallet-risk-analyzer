const request = require('supertest');
const axios = require('axios');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const Transaction = require('../src/models/Transaction');
const XAIExplanation = require('../src/models/XAIExplanation');
const FundFlowTrace = require('../src/models/FundFlowTrace');
const WalletRelationshipAnalysis = require('../src/models/WalletRelationshipAnalysis');
const InvestigationCase = require('../src/models/InvestigationCase');
const InvestigationConversation = require('../src/models/InvestigationConversation');
const InvestigationMessage = require('../src/models/InvestigationMessage');

jest.mock('axios');

// Controlled test-only fixtures (isolated in mongodb-memory-server)
const FIXTURE_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const FIXTURE_CP_1 = '0x1f8e7d6c5b4a392817263544536271809abcdef1';
const FIXTURE_CP_2 = '0x2222222222222222222222222222222222222222';
const FIXTURE_MISSING_WALLET = '0x9999999999999999999999999999999999999999';
const FIXTURE_TX_1 = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const FIXTURE_TX_2 = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const FIXTURE_TX_3 = '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';

async function registerUser(email, fullName = 'Test Investigator') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return res.body;
}

async function seedWalletFixture(userId) {
  const prevAnalysis = await WalletAnalysis.create({
    userId,
    walletAddress: FIXTURE_WALLET,
    blockchain: 'ethereum',
    riskScore: 48,
    riskLevel: 'MEDIUM',
    riskCategory: 'Medium',
    analysisSource: 'live',
    totalTransactions: 2,
    incomingTransactions: 1,
    outgoingTransactions: 1,
    incomingValue: 2.5,
    outgoingValue: 1.0,
    averageTransactionValue: 1.75,
    uniqueCounterparties: 2,
    modelVersion: 'rule-based-baseline-v1',
    mlStatus: 'disabled',
    createdAt: new Date('2026-10-01T10:00:00.000Z'),
  });

  const analysis = await WalletAnalysis.create({
    userId,
    walletAddress: FIXTURE_WALLET,
    blockchain: 'ethereum',
    riskScore: 82,
    riskLevel: 'CRITICAL',
    riskCategory: 'Critical',
    analysisSource: 'live',
    totalTransactions: 3,
    incomingTransactions: 1,
    outgoingTransactions: 2,
    incomingValue: 4.0,
    outgoingValue: 45.5,
    averageTransactionValue: 16.5,
    uniqueCounterparties: 2,
    modelVersion: 'rule-based-baseline-v1',
    mlStatus: 'disabled',
    suspiciousIndicators: [
      {
        id: 'IND-01',
        title: 'Flagged counterparty interaction',
        severity: 'high',
        description: 'Wallet interacted with a flagged counterparty address.',
        evidence: FIXTURE_TX_1,
      },
      {
        id: 'IND-02',
        title: 'Unusually large outgoing transfer spike',
        severity: 'critical',
        description: 'Single outgoing transfer substantially exceeded historical average.',
        evidence: FIXTURE_TX_2,
      },
    ],
    createdAt: new Date('2026-12-01T12:00:00.000Z'),
  });

  await Transaction.insertMany([
    {
      analysisId: analysis._id,
      transactionHash: FIXTURE_TX_1,
      fromAddress: FIXTURE_CP_1,
      toAddress: FIXTURE_WALLET,
      value: 4.0,
      timestamp: new Date('2026-12-01T08:00:00.000Z'),
      blockNumber: 21000001,
      direction: 'incoming',
      status: 'confirmed',
      flaggedCounterparty: true,
      counterpartyLabel: 'Flagged Relay (Test Fixture)',
    },
    {
      analysisId: analysis._id,
      transactionHash: FIXTURE_TX_2,
      fromAddress: FIXTURE_WALLET,
      toAddress: FIXTURE_CP_2,
      value: 42.0,
      timestamp: new Date('2026-12-01T08:10:00.000Z'),
      blockNumber: 21000045,
      direction: 'outgoing',
      status: 'confirmed',
      flaggedCounterparty: false,
    },
    {
      analysisId: analysis._id,
      transactionHash: FIXTURE_TX_3,
      fromAddress: FIXTURE_WALLET,
      toAddress: FIXTURE_CP_1,
      value: 3.5,
      timestamp: new Date('2026-12-01T08:20:00.000Z'),
      blockNumber: 21000090,
      direction: 'outgoing',
      status: 'confirmed',
      flaggedCounterparty: true,
    },
  ]);

  const xai = await XAIExplanation.create({
    userId,
    walletAnalysisId: analysis._id,
    walletAddress: FIXTURE_WALLET,
    blockchain: 'ethereum',
    riskScore: 82,
    riskCategory: 'Critical',
    riskLevel: 'CRITICAL',
    modelName: 'rule-based-behavioral-baseline',
    modelVersion: 'rule-based-baseline-v1',
    explanationMethod: 'Rule-Based Score Attribution (ML Model Unavailable)',
    explanationStatus: 'rule_based_fallback',
    mlModelAvailable: false,
    isRuleBasedFallback: true,
    topRiskFactors: [
      {
        featureName: 'value_spike_ratio',
        displayName: 'Transfer Value Spike Ratio (Max/Avg)',
        contributionValue: 22,
      },
    ],
    riskReducingFactors: [],
    limitations: ['Trained ML model unavailable; showing rule-based attribution.'],
  });

  const trace = await FundFlowTrace.create({
    userId,
    sourceWallet: FIXTURE_WALLET,
    destinationWallet: FIXTURE_CP_2,
    blockchain: 'ethereum',
    mode: 'multi_hop_investigation',
    filters: { maxHops: 3, traceDirection: 'outgoing' },
    paths: [
      {
        pathId: 'PATH-1',
        hopCount: 2,
        wallets: [FIXTURE_WALLET, FIXTURE_CP_1, FIXTURE_CP_2],
        totalValue: 42.0,
      },
    ],
    sharedIntermediaries: [{ address: FIXTURE_CP_1, pathCount: 1 }],
    dataCoverage: { completeness: 'partial' },
  });

  const rel = await WalletRelationshipAnalysis.create({
    userId,
    rootWalletAddress: FIXTURE_WALLET,
    blockchain: 'ethereum',
    analysisDepth: 2,
    overviewMetrics: { totalConnectedWallets: 2 },
    connectedWallets: [{ address: FIXTURE_CP_1, interactionCount: 2 }],
    sharedCounterparties: [{ address: FIXTURE_CP_2 }],
    riskIndicators: [{ title: 'Repeated interaction with flagged address' }],
    networkSummary: { summary: 'Two primary connected addresses.' },
    dataCoverage: { txCount: 3 },
  });

  return { prevAnalysis, analysis, xai, trace, rel };
}

describe('AI Investigation Assistant API (/api/ai-investigation)', () => {
  const originalAi = {
    AI_PROVIDER: env.AI_PROVIDER,
    AI_API_KEY: env.AI_API_KEY,
    AI_MODEL: env.AI_MODEL,
    AI_BASE_URL: env.AI_BASE_URL,
  };

  beforeEach(() => {
    env.AI_PROVIDER = '';
    env.AI_API_KEY = '';
    env.AI_MODEL = '';
    env.AI_BASE_URL = '';
    jest.resetAllMocks();
  });

  afterAll(() => {
    env.AI_PROVIDER = originalAi.AI_PROVIDER;
    env.AI_API_KEY = originalAi.AI_API_KEY;
    env.AI_MODEL = originalAi.AI_MODEL;
    env.AI_BASE_URL = originalAi.AI_BASE_URL;
  });

  test('1. requires authentication on all AI investigation routes (401)', async () => {
    const rStatus = await request(app).get('/api/ai-investigation/status');
    const rChat = await request(app).post('/api/ai-investigation/chat').send({ question: 'Why?' });
    const rList = await request(app).get('/api/ai-investigation/conversations');
    const rEv = await request(app).get(`/api/ai-investigation/evidence/TX:${FIXTURE_TX_1}`);

    expect(rStatus.statusCode).toBe(401);
    expect(rChat.statusCode).toBe(401);
    expect(rList.statusCode).toBe(401);
    expect(rEv.statusCode).toBe(401);
  });

  test('2. status endpoint never leaks AI_API_KEY and accurately reflects setup state', async () => {
    const user = await registerUser('ai-status@example.com');

    const unconf = await request(app)
      .get('/api/ai-investigation/status')
      .set('Authorization', `Bearer ${user.token}`);
    expect(unconf.statusCode).toBe(200);
    expect(unconf.body.llm.configured).toBe(false);
    expect(unconf.body.llm.reason).toMatch(/AI_API_KEY/);

    env.AI_PROVIDER = 'openai';
    env.AI_API_KEY = 'sk-super-secret-do-not-expose';
    env.AI_MODEL = 'gpt-4o-mini';

    const conf = await request(app)
      .get('/api/ai-investigation/status')
      .set('Authorization', `Bearer ${user.token}`);
    expect(conf.statusCode).toBe(200);
    expect(conf.body.llm.configured).toBe(true);
    expect(conf.body.llm.provider).toBe('openai');
    expect(conf.body.llm.model).toBe('gpt-4o-mini');
    expect(JSON.stringify(conf.body)).not.toContain('sk-super-secret-do-not-expose');
  });

  test('3. returns honest provider_unavailable setup message (no fake AI) when LLM is unconfigured', async () => {
    const user = await registerUser('ai-unconf@example.com');
    const { analysis } = await seedWalletFixture(user.user.id);

    const res = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        question: `Why was wallet ${FIXTURE_WALLET} classified as high risk?`,
        context: { walletAddress: FIXTURE_WALLET, blockchain: 'ethereum' },
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.assistantMessage.status).toBe('provider_unavailable');
    expect(res.body.assistantMessage.isAiGenerated).toBe(false);
    expect(res.body.assistantMessage.errorCode).toBe('LLM_NOT_CONFIGURED');
    expect(res.body.assistantMessage.evidenceReferences.some((r) => r.refId === `ANALYSIS:${analysis._id.toString()}`)).toBe(true);
    expect(res.body.assistantMessage.transactionCards.length).toBe(3);
    expect(axios.post).not.toHaveBeenCalled();
  });

  test('4. explains high-risk wallet using grounded evidence and strips fabricated citations', async () => {
    env.AI_PROVIDER = 'openai';
    env.AI_API_KEY = 'test-openai-key';
    env.AI_MODEL = 'gpt-4o-mini';

    const user = await registerUser('ai-grounded@example.com');
    const { analysis, xai } = await seedWalletFixture(user.user.id);

    axios.post.mockResolvedValueOnce({
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: `Based on stored records, ${FIXTURE_WALLET} received a risk indicator score of 82/100 (Critical) [ANALYSIS:${analysis._id.toString()}], up from 48/100 previously.`,
                citedRefIds: [
                  `ANALYSIS:${analysis._id.toString()}`,
                  `XAI:${xai._id.toString()}`,
                  `TX:${FIXTURE_TX_2}`,
                  'FAKE:999999', // MUST be stripped by validation gate!
                ],
                observedFacts: ['Score increased from 48/100 to 82/100.'],
                interpretations: ['Elevated outgoing transfer spike merits manual review.'],
                missingData: ['Trained ML SHAP model unavailable; rule-based fallback used.'],
                insufficientEvidence: false,
                followUpSuggestions: ['Show the transactions behind the second indicator.'],
              }),
            },
          },
        ],
      },
    });

    const res = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        question: 'Why was this wallet classified as high risk?',
        context: { walletAddress: FIXTURE_WALLET, blockchain: 'ethereum' },
      });

    expect(res.statusCode).toBe(200);
    expect(res.body.assistantMessage.status).toBe('completed');
    expect(res.body.assistantMessage.isAiGenerated).toBe(true);
    expect(res.body.assistantMessage.questionCategory).toBe('wallet_risk');
    expect(res.body.contextSnapshot.riskScore).toBe(82);
    expect(res.body.contextSnapshot.riskCategory).toBe('Critical');
    expect(res.body.assistantMessage.groundingMetadata.strippedUnverifiedRefs).toEqual([
      'FAKE:999999',
    ]);
    const citedRefs = res.body.assistantMessage.evidenceReferences.filter((r) => r.citedByAssistant);
    expect(citedRefs.map((r) => r.refId)).toContain(`ANALYSIS:${analysis._id.toString()}`);
    expect(citedRefs.map((r) => r.refId)).toContain(`TX:${FIXTURE_TX_2}`);
    expect(citedRefs.map((r) => r.refId)).not.toContain('FAKE:999999');

    // Follow-up question using conversation memory ("second indicator" -> large outgoing spike -> FIXTURE_TX_2 first!)
    axios.post.mockResolvedValueOnce({
      data: {
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: `The largest outgoing transaction supporting the second indicator is ${FIXTURE_TX_2} (42 ETH).`,
                citedRefIds: [`TX:${FIXTURE_TX_2}`],
                observedFacts: [`Transaction ${FIXTURE_TX_2} transferred 42 ETH outgoing.`],
                interpretations: [],
                missingData: [],
                insufficientEvidence: false,
                followUpSuggestions: [],
              }),
            },
          },
        ],
      },
    });

    const followUp = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        conversationId: res.body.conversation.conversationId,
        question: 'Show me the transactions behind the second indicator.',
      });

    expect(followUp.statusCode).toBe(200);
    expect(followUp.body.conversation.selectedWallet).toBe(FIXTURE_WALLET);
    expect(followUp.body.assistantMessage.transactionCards[0].transactionHash).toBe(FIXTURE_TX_2);
  });

  test('5. handles non-existent wallet, tx hash lookup, fund flow, and investigation case summaries', async () => {
    env.AI_PROVIDER = 'openai';
    env.AI_API_KEY = 'test-openai-key';

    const user = await registerUser('ai-flows@example.com');
    const { trace } = await seedWalletFixture(user.user.id);

    const caseRes = await request(app)
      .post('/api/investigations')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        title: 'AI Summary Test Case',
        description: 'Testing evidence-grounded case summary.',
        investigationObjective: 'Summarize collected wallets and evidence.',
        blockchainNetworks: ['ethereum'],
        priority: 'High',
      });
    const caseId = caseRes.body.case.caseId;

    await request(app)
      .post(`/api/investigations/${caseId}/wallets`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletAddress: FIXTURE_WALLET,
        blockchain: 'ethereum',
        investigationLabel: 'Primary Wallet',
      });

    const mockOk = (answer, cited = [], insufficient = false) =>
      axios.post.mockResolvedValueOnce({
        data: {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  answer,
                  citedRefIds: cited,
                  insufficientEvidence: insufficient,
                }),
              },
            },
          ],
        },
      });

    // Non-existent wallet
    mockOk('Insufficient evidence available for this wallet.', [], true);
    const missing = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: `Analyze ${FIXTURE_MISSING_WALLET}` });
    expect(missing.statusCode).toBe(200);
    expect(missing.body.assistantMessage.status).toBe('insufficient_evidence');
    expect(missing.body.assistantMessage.evidenceReferences.length).toBe(0);

    // Specific transaction hash
    mockOk(`Found transaction ${FIXTURE_TX_1}.`, [`TX:${FIXTURE_TX_1}`], false);
    const txRes = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: `Explain transaction ${FIXTURE_TX_1}` });
    expect(txRes.statusCode).toBe(200);
    expect(txRes.body.assistantMessage.transactionCards).toHaveLength(1);
    expect(txRes.body.assistantMessage.transactionCards[0].transactionHash).toBe(FIXTURE_TX_1);

    // Fund flow summary
    mockOk('Observed multi-hop path via intermediary.', [`FLOW:${trace._id.toString()}`], false);
    const ffRes = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        question: 'Where did the funds move after leaving this wallet?',
        context: { walletAddress: FIXTURE_WALLET },
      });
    expect(ffRes.statusCode).toBe(200);
    expect(ffRes.body.assistantMessage.questionCategory).toBe('fund_flow');
    expect(ffRes.body.assistantMessage.groundingMetadata.hasFundFlow).toBe(true);
    expect(ffRes.body.assistantMessage.groundingMetadata.limitations.join(' ')).toMatch(/exact same funds/i);

    // Investigation case summary
    mockOk(`Summary of case ${caseId}.`, [`CASE:${caseId}`], false);
    const invRes = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: `Summarize investigation case ${caseId}.` });
    expect(invRes.statusCode).toBe(200);
    expect(invRes.body.assistantMessage.questionCategory).toBe('investigation');
    expect(invRes.body.contextSnapshot.investigationCaseId).toBe(caseId);
    expect(invRes.body.assistantMessage.evidenceReferences.some((r) => r.refId === `CASE:${caseId}`)).toBe(true);
  });

  test('6. enforces strict ownership isolation for conversations and evidence records', async () => {
    const owner = await registerUser('ai-owner@example.com');
    const intruder = await registerUser('ai-intruder@example.com');
    const { analysis } = await seedWalletFixture(owner.user.id);

    const created = await request(app)
      .post('/api/ai-investigation/conversations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Private Owner Thread',
        context: { walletAddress: FIXTURE_WALLET },
      });
    expect(created.statusCode).toBe(201);
    const convId = created.body.conversation.conversationId;

    // Intruder cannot read, update, delete, or chat in owner's conversation
    const rGet = await request(app)
      .get(`/api/ai-investigation/conversations/${convId}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    const rDel = await request(app)
      .delete(`/api/ai-investigation/conversations/${convId}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    const rChat = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({ conversationId: convId, question: 'Steal data?' });

    expect(rGet.statusCode).toBe(403);
    expect(rDel.statusCode).toBe(403);
    expect(rChat.statusCode).toBe(403);

    // Intruder cannot inspect owner's evidence record
    const rEvOwner = await request(app)
      .get(`/api/ai-investigation/evidence/ANALYSIS:${analysis._id.toString()}`)
      .set('Authorization', `Bearer ${owner.token}`);
    const rEvIntruder = await request(app)
      .get(`/api/ai-investigation/evidence/ANALYSIS:${analysis._id.toString()}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(rEvOwner.statusCode).toBe(200);
    expect(rEvIntruder.statusCode).toBe(404);

    // Owner deletes conversation -> messages removed, WalletAnalysis intact
    await InvestigationMessage.create({
      conversationId: convId,
      userId: owner.user.id,
      role: 'user',
      content: 'Test message',
    });
    const delOk = await request(app)
      .delete(`/api/ai-investigation/conversations/${convId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delOk.statusCode).toBe(200);
    expect(await InvestigationConversation.findById(convId)).toBeNull();
    expect(await InvestigationMessage.countDocuments({ conversationId: convId })).toBe(0);
    expect(await WalletAnalysis.findById(analysis._id)).not.toBeNull();
  });

  test('7. handles invalid LLM credentials and timeouts gracefully without leaking secrets', async () => {
    env.AI_PROVIDER = 'openai';
    env.AI_API_KEY = 'sk-invalid-secret-key';
    env.AI_MODEL = 'gpt-4o-mini';

    const user = await registerUser('ai-errors@example.com');
    await seedWalletFixture(user.user.id);

    // Simulate 401 from LLM provider
    axios.post.mockRejectedValueOnce({ response: { status: 401 } });
    const authErr = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: 'Why high risk?', context: { walletAddress: FIXTURE_WALLET } });

    expect(authErr.statusCode).toBe(200);
    expect(authErr.body.assistantMessage.status).toBe('error');
    expect(authErr.body.assistantMessage.errorCode).toBe('LLM_AUTH_ERROR');
    expect(JSON.stringify(authErr.body)).not.toContain('sk-invalid-secret-key');

    // Simulate timeout
    axios.post.mockRejectedValueOnce({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' });
    const timeoutErr = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: 'Summarize fund flow', context: { walletAddress: FIXTURE_WALLET } });

    expect(timeoutErr.statusCode).toBe(200);
    expect(timeoutErr.body.assistantMessage.status).toBe('error');
    expect(timeoutErr.body.assistantMessage.errorCode).toBe('LLM_TIMEOUT');
  });

  test('8. validates malformed inputs (wallet, question length, conversationId)', async () => {
    const user = await registerUser('ai-val@example.com');

    const badWallet = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: 'Check wallet', context: { walletAddress: 'not-a-wallet' } });
    expect(badWallet.statusCode).toBe(400);

    const tooLong = await request(app)
      .post('/api/ai-investigation/chat')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ question: 'a'.repeat(2005) });
    expect(tooLong.statusCode).toBe(400);

    const badConv = await request(app)
      .get('/api/ai-investigation/conversations/bad-id')
      .set('Authorization', `Bearer ${user.token}`);
    expect(badConv.statusCode).toBe(400);
  });
});
