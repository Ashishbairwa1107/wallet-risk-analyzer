const axios = require('axios');
const env = require('../config/environment');

/**
 * Query the separate Python FastAPI ML microservice for wallet-level predictions.
 * Never returns a fabricated ML prediction if the service is disabled, unreachable,
 * or reports that no compatible trained model is available.
 */
async function predictWalletRisk(walletFeatures, blockchain = 'ethereum') {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      mlStatus: 'disabled',
      modelAvailable: false,
      modelVersion: 'rule-based-baseline-v1',
      prediction: null,
      riskScore: null,
      riskLevel: null,
      confidence: null,
      explanations: [],
      message: 'ML microservice integration is disabled (ML_SERVICE_ENABLED=false). Using rule-based behavioral baseline.',
    };
  }

  try {
    const response = await axios.post(
      `${env.ML_SERVICE_URL}/predict`,
      {
        wallet_features: {
          total_transactions: walletFeatures.totalTransactions,
          incoming_transactions: walletFeatures.incomingTransactions,
          outgoing_transactions: walletFeatures.outgoingTransactions,
          incoming_value: walletFeatures.incomingValue,
          outgoing_value: walletFeatures.outgoingValue,
          average_transaction_value: walletFeatures.averageTransactionValue,
          max_transaction_value: walletFeatures.maxTransactionValue,
          unique_counterparties: walletFeatures.uniqueCounterparties,
          failed_transactions: walletFeatures.failedTransactions,
          tx_per_day: walletFeatures.txPerDay,
          pass_through_ratio: walletFeatures.passThroughRatio,
          rapid_turnaround_count: walletFeatures.rapidTurnaroundCount,
          top_counterparty_share: walletFeatures.topCounterpartyShare,
        },
        blockchain,
      },
      {
        timeout: env.ML_SERVICE_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const data = response.data || {};
    if (data.ml_status === 'ML model unavailable' || data.model_available === false) {
      return {
        mlStatus: 'unavailable',
        modelAvailable: false,
        modelVersion: 'rule-based-baseline-v1',
        prediction: null,
        riskScore: null,
        riskLevel: null,
        confidence: null,
        explanations: Array.isArray(data.explanations) ? data.explanations : [],
        message:
          data.message ||
          'ML service responded that no compatible trained model is loaded. Using rule-based behavioral baseline.',
      };
    }

    return {
      mlStatus: 'trained_model',
      modelAvailable: true,
      modelVersion: data.model_version || 'ml-v1',
      prediction: data.prediction || null,
      riskScore: typeof data.risk_score === 'number' ? data.risk_score : null,
      riskLevel: data.risk_level || null,
      confidence: typeof data.confidence === 'number' ? data.confidence : null,
      explanations: Array.isArray(data.explanations) ? data.explanations : [],
      message: data.message || 'Prediction returned by Python ML service.',
    };
  } catch (err) {
    return {
      mlStatus: 'error',
      modelAvailable: false,
      modelVersion: 'rule-based-baseline-v1',
      prediction: null,
      riskScore: null,
      riskLevel: null,
      confidence: null,
      explanations: [],
      message: `ML microservice unavailable (${err.message}). Falling back to rule-based behavioral baseline.`,
    };
  }
}

async function checkMlServiceHealth() {
  if (!env.ML_SERVICE_ENABLED) {
    return { enabled: false, status: 'disabled' };
  }
  try {
    const response = await axios.get(`${env.ML_SERVICE_URL}/health`, {
      timeout: Math.min(env.ML_SERVICE_TIMEOUT_MS, 2500),
    });
    return { enabled: true, status: 'reachable', details: response.data };
  } catch (err) {
    return { enabled: true, status: 'unreachable', error: err.message };
  }
}

/**
 * Query the dedicated smart-contract ML endpoint (POST /ml/contract/analyze).
 * Completely isolated from wallet-transaction and Elliptic Bitcoin models.
 * Optional for static analysis; never fabricates ML predictions when disabled/unavailable.
 */
async function analyzeContractWithMl({
  contractAddress,
  blockchain = 'ethereum',
  extractedFeatures = {},
}) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      modelStatus: 'disabled',
      predictions: null,
      modelVersion: 'unavailable',
      featureCoverage: {
        providedCount: Object.keys(extractedFeatures || {}).length,
        note: 'ML microservice is disabled (ML_SERVICE_ENABLED=false). Static analysis & transparent rules executed as primary engine.',
      },
      explanation:
        'ML microservice disabled. Static analysis and rule-based vulnerability detection remain primary.',
    };
  }

  try {
    const response = await axios.post(
      `${env.ML_SERVICE_URL}/ml/contract/analyze`,
      {
        contractAddress,
        blockchain,
        extractedFeatures,
      },
      {
        timeout: env.ML_SERVICE_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const data = response.data || {};
    return {
      modelStatus: data.modelStatus || 'unavailable',
      predictions: data.predictions ?? null,
      modelVersion: data.modelVersion || 'unavailable',
      featureCoverage: data.featureCoverage || {},
      explanation:
        data.explanation ||
        'Contract ML pipeline responded without a trained vulnerability model artifact.',
    };
  } catch (err) {
    return {
      modelStatus: 'error',
      predictions: null,
      modelVersion: 'unavailable',
      featureCoverage: {
        providedCount: Object.keys(extractedFeatures || {}).length,
      },
      explanation: `Contract ML endpoint unreachable (${err.message}). Using static analysis and transparent rules.`,
    };
  }
}

module.exports = {
  predictWalletRisk,
  checkMlServiceHealth,
  analyzeContractWithMl,
};
