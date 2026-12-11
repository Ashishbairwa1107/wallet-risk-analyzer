const request = require('supertest');
const axios = require('axios');
const mongoose = require('mongoose');
const app = require('../src/app');
const env = require('../src/config/environment');
const WalletAnalysis = require('../src/models/WalletAnalysis');
const XAIExplanation = require('../src/models/XAIExplanation');
const Notification = require('../src/models/Notification');

jest.mock('axios');

const HIGH_RISK_WALLET = '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a';
const LOW_RISK_WALLET = '0x1f8e7d6c5b4a392817263544536271809abcdef1';

async function registerUser(email, fullName = 'XAI Analyst') {
  const res = await request(app).post('/api/auth/register').send({
    fullName,
    email,
    password: 'Password123',
  });
  return { token: res.body.token, userId: res.body.user.id };
}

async function createSampleAnalysis({
  userId,
  walletAddress,
  blockchain = 'ethereum',
  riskScore = 82,
  riskCategory = 'Critical',
  riskLevel = 'CRITICAL',
  modelVersion = 'rule-based-baseline-v1',
  mlStatus = 'disabled',
  txPerDay = 18.5,
  rapidTurnaroundCount = 6,
  passThroughRatio = 0.96,
  failedTransactions = 0,
}) {
  return WalletAnalysis.create({
    userId,
    walletAddress,
    blockchain,
    riskScore,
    riskLevel,
    riskCategory,
    analysisSource: 'live',
    totalTransactions: 20,
    incomingTransactions: 10,
    outgoingTransactions: 10,
    incomingValue: 40,
    outgoingValue: 38.4,
    averageTransactionValue: 3.92,
    uniqueCounterparties: 4,
    featureSummary: {
      totalTransactions: 20,
      incomingTransactions: 10,
      outgoingTransactions: 10,
      incomingValue: 40,
      outgoingValue: 38.4,
      averageTransactionValue: 3.92,
      maxTransactionValue: 18,
      uniqueCounterparties: 4,
      failedTransactions,
      failedRatio: failedTransactions / 20,
      windowDays: 1.08,
      txPerDay,
      passThroughRatio,
      rapidTurnaroundCount,
      topCounterpartyShare: 0.65,
    },
    networkGraph: {
      nodes: [{ id: walletAddress }, { id: '0x1111111111111111111111111111111111111111' }],
      edges: [{ source: walletAddress, target: '0x1111111111111111111111111111111111111111' }],
    },
    modelVersion,
    mlStatus,
  });
}

describe('Explainable AI (XAI) APIs (/api/xai)', () => {
  const originalMlEnabled = env.ML_SERVICE_ENABLED;

  afterEach(() => {
    env.ML_SERVICE_ENABLED = originalMlEnabled;
    jest.resetAllMocks();
  });

  test('requires authentication on all XAI endpoints', async () => {
    const resExplain = await request(app).post('/api/xai/explain').send({ walletAnalysisId: '123' });
    const resHist = await request(app).get('/api/xai/history');
    const resGlobal = await request(app).get('/api/xai/global-importance');

    expect(resExplain.statusCode).toBe(401);
    expect(resHist.statusCode).toBe(401);
    expect(resGlobal.statusCode).toBe(401);
  });

  test('rejects invalid analysisId, 404 missing, and 403 unauthorized user access', async () => {
    const owner = await registerUser('owner-xai@example.com');
    const other = await registerUser('other-xai@example.com');
    const analysis = await createSampleAnalysis({ userId: owner.userId, walletAddress: HIGH_RISK_WALLET });

    const invalidRes = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ walletAnalysisId: 'not-a-valid-id' });
    expect(invalidRes.statusCode).toBe(400);

    const missingId = new mongoose.Types.ObjectId().toString();
    const missingRes = await request(app)
      .get(`/api/xai/${missingId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(missingRes.statusCode).toBe(404);

    const forbiddenRes = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${other.token}`)
      .send({ walletAnalysisId: analysis._id.toString() });
    expect(forbiddenRes.statusCode).toBe(403);
  });

  test('reuses existing WalletAnalysis without blockchain calls and persists rule-based fallback honestly', async () => {
    const { token, userId } = await registerUser('rule-xai@example.com');
    const analysis = await createSampleAnalysis({
      userId,
      walletAddress: HIGH_RISK_WALLET,
      riskScore: 76,
      riskCategory: 'High',
      riskLevel: 'HIGH',
    });

    const res = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${token}`)
      .send({ walletAnalysisId: analysis._id.toString(), blockchain: 'ethereum' });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.analysisId).toBe(analysis._id.toString());
    expect(res.body.mlModelAvailable).toBe(false);
    expect(res.body.isRuleBasedFallback).toBe(true);
    expect(res.body.explanationMethod).toMatch(/Rule-Based/i);
    expect(res.body.topRiskFactors.length).toBeGreaterThan(0);
    expect(axios.get).not.toHaveBeenCalled();

    // Duplicate request returns cached explanation and does not create duplicate notification
    const resDup = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${token}`)
      .send({ walletAnalysisId: analysis._id.toString() });

    expect(resDup.statusCode).toBe(200);
    expect(resDup.body.explanationId).toBe(res.body.explanationId);

    const xaiCount = await XAIExplanation.countDocuments({ userId });
    const notifCount = await Notification.countDocuments({ userId, type: 'xai_explanation_generated' });
    expect(xaiCount).toBe(1);
    expect(notifCount).toBe(1);
  });

  test('integrates with FastAPI SHAP response, handles model version mismatch, and preserves historical versions', async () => {
    env.ML_SERVICE_ENABLED = true;
    const { token, userId } = await registerUser('shap-xai@example.com');
    const analysis = await createSampleAnalysis({
      userId,
      walletAddress: HIGH_RISK_WALLET,
      riskScore: 84,
      riskCategory: 'Critical',
      riskLevel: 'CRITICAL',
      modelVersion: 'eth-rf-1.0',
      mlStatus: 'trained_model',
    });

    axios.post.mockResolvedValueOnce({
      data: {
        ml_status: 'trained_model',
        model_available: true,
        explanation_status: 'success',
        model_name: 'RandomForestClassifier',
        model_version: 'eth-rf-1.0',
        model_architecture: 'Pipeline(StandardScaler -> RandomForestClassifier)',
        feature_schema_version: 'wallet-features-v1',
        explanation_method: 'SHAP (TreeExplainer)',
        explainer_type: 'TreeExplainer',
        predicted_class: 1,
        explained_class: 1,
        class_labels: [0, 1],
        class_probabilities: { '0': 0.16, '1': 0.84 },
        base_value: 0.28,
        model_output: 0.84,
        reconstructed_output: 0.84,
        additivity_verified: true,
        additivity_error: 0.0,
        output_space: 'probability',
        feature_contributions: [
          {
            rank: 1,
            featureName: 'tx_per_day',
            displayName: 'Transaction Frequency (tx/day)',
            featureValue: 18.5,
            contributionValue: 0.34,
            absContribution: 0.34,
            direction: 'risk_increasing',
            relativeImportance: 0.55,
            explanation: 'Transaction Frequency moved output toward class 1.',
          },
          {
            rank: 2,
            featureName: 'unique_counterparties',
            displayName: 'Unique Counterparties',
            featureValue: 4,
            contributionValue: -0.1,
            absContribution: 0.1,
            direction: 'risk_reducing',
            relativeImportance: 0.16,
            explanation: 'Unique Counterparties moved output away from class 1.',
          },
        ],
        top_risk_factors: [
          {
            rank: 1,
            featureName: 'tx_per_day',
            displayName: 'Transaction Frequency (tx/day)',
            featureValue: 18.5,
            contributionValue: 0.34,
            absContribution: 0.34,
            direction: 'risk_increasing',
            relativeImportance: 0.55,
            explanation: 'Transaction Frequency moved output toward class 1.',
          },
        ],
        risk_reducing_factors: [
          {
            rank: 2,
            featureName: 'unique_counterparties',
            displayName: 'Unique Counterparties',
            featureValue: 4,
            contributionValue: -0.1,
            absContribution: 0.1,
            direction: 'risk_reducing',
            relativeImportance: 0.16,
            explanation: 'Unique Counterparties moved output away from class 1.',
          },
        ],
        explanation_coverage: {
          expectedFeatures: 21,
          providedFeatures: 21,
          missingFeatures: [],
          coverageRatio: 1,
          transformedFeatureCount: 21,
        },
        limitations: ['Feature contributions explain how the model arrived at its prediction.'],
      },
    });

    const explainRes = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${token}`)
      .send({ walletAnalysisId: analysis._id.toString() });

    expect(explainRes.statusCode).toBe(200);
    expect(explainRes.body.mlModelAvailable).toBe(true);
    expect(explainRes.body.explanationMethod).toBe('SHAP (TreeExplainer)');
    expect(explainRes.body.additivityVerified).toBe(true);
    expect(explainRes.body.topRiskFactors[0].featureName).toBe('tx_per_day');
    expect(explainRes.body.riskReducingFactors[0].featureName).toBe('unique_counterparties');

    // Retrieve persisted record via GET /api/xai/:analysisId
    const getRes = await request(app)
      .get(`/api/xai/${analysis._id.toString()}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body.explanationId).toBe(explainRes.body.explanationId);

    // Model version mismatch returns 409 when FastAPI rejects old version on forceRegenerate
    axios.post.mockRejectedValueOnce({
      response: { status: 409, data: { detail: 'Model version mismatch' } },
      message: 'Request failed with status code 409',
    });
    const mismatchRes = await request(app)
      .post('/api/xai/explain')
      .set('Authorization', `Bearer ${token}`)
      .send({ walletAnalysisId: analysis._id.toString(), forceRegenerate: true });
    expect(mismatchRes.statusCode).toBe(409);

    // Historical explanation from eth-rf-1.0 remains intact
    const countAfterMismatch = await XAIExplanation.countDocuments({ walletAnalysisId: analysis._id });
    expect(countAfterMismatch).toBe(1);
  });

  test('compares two analyzed wallets with compatibility reporting and queries global importance', async () => {
    const { token, userId } = await registerUser('compare-xai@example.com');
    const highAnalysis = await createSampleAnalysis({
      userId,
      walletAddress: HIGH_RISK_WALLET,
      riskScore: 81,
      riskCategory: 'Critical',
      riskLevel: 'CRITICAL',
      txPerDay: 20,
      rapidTurnaroundCount: 8,
      passThroughRatio: 0.98,
    });
    const lowAnalysis = await createSampleAnalysis({
      userId,
      walletAddress: LOW_RISK_WALLET,
      riskScore: 14,
      riskCategory: 'Low',
      riskLevel: 'LOW',
      txPerDay: 1.2,
      rapidTurnaroundCount: 0,
      passThroughRatio: 0.3,
    });

    const cmpRes = await request(app)
      .post('/api/xai/compare')
      .set('Authorization', `Bearer ${token}`)
      .send({
        analysisIdA: highAnalysis._id.toString(),
        analysisIdB: lowAnalysis._id.toString(),
      });

    expect(cmpRes.statusCode).toBe(200);
    expect(cmpRes.body.compatible).toBe(true);
    expect(cmpRes.body.walletA.metrics.riskScore).toBe(81);
    expect(cmpRes.body.walletB.metrics.riskScore).toBe(14);
    expect(cmpRes.body.featureComparisonChart.length).toBeGreaterThan(0);

    const histRes = await request(app)
      .get('/api/xai/history')
      .set('Authorization', `Bearer ${token}`);
    expect(histRes.statusCode).toBe(200);
    expect(histRes.body.items.length).toBe(2);

    const globalRes = await request(app)
      .get('/api/xai/global-importance')
      .set('Authorization', `Bearer ${token}`);
    expect(globalRes.statusCode).toBe(200);
    expect(globalRes.body.modelAvailable).toBe(false);
    expect(globalRes.body.ruleBaselineSpecification.dimensions.length).toBe(5);
  });
});
