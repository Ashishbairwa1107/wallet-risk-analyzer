const axios = require('axios');
const env = require('../config/environment');

function logMlDiagnostic(level, message, meta = {}) {
  if (env.NODE_ENV === 'test') return;
  const logger = level === 'error' ? console.error : console.warn;
  logger(`[MLService] ${message}`, meta);
}

function buildMlHeaders(extra = {}) {
  const headers = { ...extra };
  if (env.ML_INTERNAL_API_KEY) {
    headers['X-ML-Internal-Key'] = env.ML_INTERNAL_API_KEY;
  }
  return headers;
}

function toFiniteNonNegative(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function validateMlPredictionResponse(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, reason: 'ML service returned an empty or non-JSON payload.' };
  }
  if (typeof data.model_available !== 'boolean') {
    return { valid: false, reason: 'ML service response missing boolean model_available field.' };
  }
  if (!data.model_available) {
    return { valid: true, available: false };
  }
  if (
    typeof data.risk_score !== 'number' ||
    !Number.isFinite(data.risk_score) ||
    data.risk_score < 0 ||
    data.risk_score > 100
  ) {
    return { valid: false, reason: 'ML service returned an invalid risk_score outside 0–100.' };
  }
  if (data.confidence !== null && data.confidence !== undefined) {
    if (
      typeof data.confidence !== 'number' ||
      !Number.isFinite(data.confidence) ||
      data.confidence < 0 ||
      data.confidence > 1
    ) {
      return { valid: false, reason: 'ML service returned an invalid confidence outside 0–1.' };
    }
  }
  return { valid: true, available: true };
}

/**
 * Query the separate Python FastAPI ML microservice for wallet-level predictions.
 * Never returns a fabricated ML prediction if the service is disabled, unreachable,
 * returns an invalid payload, or reports that no compatible trained model is available.
 */
async function predictWalletRisk(walletFeatures, blockchain = 'ethereum', graphEdges = null) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      mlStatus: 'disabled',
      modelAvailable: false,
      modelVersion: 'rule-based-baseline-v1',
      prediction: null,
      riskScore: null,
      riskLevel: null,
      confidence: null,
      calibrated: false,
      explanations: [],
      errorCode: 'ML_DISABLED',
      message: 'ML microservice integration is disabled (ML_SERVICE_ENABLED=false). Using rule-based behavioral baseline.',
    };
  }

  if (!walletFeatures || typeof walletFeatures !== 'object') {
    return {
      mlStatus: 'error',
      modelAvailable: false,
      modelVersion: 'rule-based-baseline-v1',
      prediction: null,
      riskScore: null,
      riskLevel: null,
      confidence: null,
      calibrated: false,
      explanations: [],
      errorCode: 'INVALID_FEATURES',
      message: 'Invalid wallet features supplied for ML prediction. Falling back to rule-based behavioral baseline.',
    };
  }

  const sanitizedGraphEdges = Array.isArray(graphEdges)
    ? graphEdges
        .filter((e) => e && typeof e.source === 'string' && typeof e.target === 'string' && e.source && e.target)
        .slice(0, 200)
        .map((e) => ({
          source: e.source,
          target: e.target,
          weight: toFiniteNonNegative(e.totalVolumeEth ?? e.weight ?? e.txCount ?? 1, 1),
        }))
    : undefined;

  const requestBody = {
    wallet_features: {
      total_transactions: Math.round(toFiniteNonNegative(walletFeatures.totalTransactions)),
      incoming_transactions: Math.round(toFiniteNonNegative(walletFeatures.incomingTransactions)),
      outgoing_transactions: Math.round(toFiniteNonNegative(walletFeatures.outgoingTransactions)),
      incoming_value: toFiniteNonNegative(walletFeatures.incomingValue),
      outgoing_value: toFiniteNonNegative(walletFeatures.outgoingValue),
      average_transaction_value: toFiniteNonNegative(walletFeatures.averageTransactionValue),
      max_transaction_value: toFiniteNonNegative(walletFeatures.maxTransactionValue),
      unique_counterparties: Math.round(toFiniteNonNegative(walletFeatures.uniqueCounterparties)),
      failed_transactions: Math.round(toFiniteNonNegative(walletFeatures.failedTransactions)),
      tx_per_day: toFiniteNonNegative(walletFeatures.txPerDay),
      pass_through_ratio: toFiniteNonNegative(walletFeatures.passThroughRatio),
      rapid_turnaround_count: Math.round(toFiniteNonNegative(walletFeatures.rapidTurnaroundCount)),
      top_counterparty_share: Math.min(1, toFiniteNonNegative(walletFeatures.topCounterpartyShare)),
    },
    blockchain,
    ...(sanitizedGraphEdges && sanitizedGraphEdges.length > 0 ? { graph_edges: sanitizedGraphEdges } : {}),
  };

  try {
    const response = await axios.post(
      `${env.ML_SERVICE_URL}/predict`,
      requestBody,
      {
        timeout: env.ML_SERVICE_TIMEOUT_MS,
        headers: buildMlHeaders({ 'Content-Type': 'application/json' }),
      }
    );

    const data = response.data;
    const validation = validateMlPredictionResponse(data);
    if (!validation.valid) {
      logMlDiagnostic('warn', 'ML /predict payload failed validation', { reason: validation.reason });
      return {
        mlStatus: 'error',
        modelAvailable: false,
        modelVersion: 'rule-based-baseline-v1',
        prediction: null,
        riskScore: null,
        riskLevel: null,
        confidence: null,
        calibrated: false,
        explanations: [],
        errorCode: 'INVALID_ML_RESPONSE',
        message: `ML service returned an invalid response (${validation.reason}). Falling back to rule-based behavioral baseline.`,
      };
    }

    if (data.ml_status === 'ML model unavailable' || !validation.available) {
      return {
        mlStatus: 'unavailable',
        modelAvailable: false,
        modelVersion: 'rule-based-baseline-v1',
        prediction: null,
        riskScore: null,
        riskLevel: null,
        confidence: null,
        calibrated: false,
        explanations: Array.isArray(data.explanations) ? data.explanations : [],
        errorCode: 'MODEL_UNAVAILABLE',
        message:
          data.message ||
          'ML service responded that no compatible trained model is loaded. Using rule-based behavioral baseline.',
      };
    }

    return {
      mlStatus: 'trained_model',
      modelAvailable: true,
      modelVersion: typeof data.model_version === 'string' && data.model_version ? data.model_version : 'ml-v1',
      prediction: data.prediction || null,
      riskScore: Math.round(data.risk_score),
      riskLevel: data.risk_level || null,
      confidence: typeof data.confidence === 'number' ? data.confidence : null,
      calibrated: Boolean(data.calibrated),
      explanations: Array.isArray(data.explanations) ? data.explanations : [],
      errorCode: null,
      message: data.message || 'Prediction returned by Python ML service.',
    };
  } catch (err) {
    const status = err?.response?.status;
    const isTimeout = err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT' || /timeout/i.test(err?.message || '');
    const errorCode = isTimeout
      ? 'ML_TIMEOUT'
      : status === 422
        ? 'ML_INVALID_INPUT'
        : 'ML_UNREACHABLE';

    logMlDiagnostic('warn', 'ML /predict request failed', {
      status: status || null,
      code: err?.code || null,
      errorCode,
    });

    const friendlyReason = isTimeout
      ? `ML microservice request timed out after ${env.ML_SERVICE_TIMEOUT_MS}ms`
      : status === 422
        ? 'ML microservice rejected input features (HTTP 422)'
        : `ML microservice unavailable (${err.message})`;

    return {
      mlStatus: 'error',
      modelAvailable: false,
      modelVersion: 'rule-based-baseline-v1',
      prediction: null,
      riskScore: null,
      riskLevel: null,
      confidence: null,
      calibrated: false,
      explanations: [],
      errorCode,
      message: `${friendlyReason}. Falling back to rule-based behavioral baseline.`,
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
        headers: buildMlHeaders({ 'Content-Type': 'application/json' }),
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

/**
 * Query the FastAPI ML service for SHAP / model-compatible local explanations (POST /ml/explain).
 */
async function explainWalletWithMl({
  analysisId = null,
  featureValues = {},
  blockchain = 'ethereum',
  modelVersion = null,
  featureSchemaVersion = null,
  targetClass = null,
}) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      modelAvailable: false,
      explanationStatus: 'ml_disabled',
      mlStatus: 'disabled',
      message: 'ML microservice is disabled (ML_SERVICE_ENABLED=false).',
    };
  }

  try {
    const response = await axios.post(
      `${env.ML_SERVICE_URL}/ml/explain`,
      {
        analysis_id: analysisId,
        feature_values: featureValues,
        blockchain,
        model_scope: 'ethereum_wallet',
        model_version: modelVersion,
        feature_schema_version: featureSchemaVersion,
        target_class: targetClass,
      },
      {
        timeout: Math.max(env.ML_SERVICE_TIMEOUT_MS, 10000),
        headers: buildMlHeaders({ 'Content-Type': 'application/json' }),
      }
    );

    const data = response.data || {};
    if (!data.model_available || data.explanation_status === 'model_unavailable') {
      return {
        modelAvailable: false,
        explanationStatus: data.explanation_status || 'model_unavailable',
        mlStatus: data.ml_status || 'unavailable',
        modelName: data.model_name || 'unavailable',
        modelVersion: data.model_version || 'unavailable',
        featureSchemaVersion: data.feature_schema_version || 'wallet-features-v1',
        explanationCoverage: data.explanation_coverage || {},
        limitations: Array.isArray(data.limitations) ? data.limitations : [],
        message: data.message || 'No trained ML model artifact loaded in FastAPI service.',
      };
    }

    return {
      modelAvailable: true,
      explanationStatus: data.explanation_status || 'success',
      mlStatus: data.ml_status || 'trained_model',
      modelName: data.model_name || 'Scikit-learn Model',
      modelVersion: data.model_version || 'ml-v1',
      modelArchitecture: data.model_architecture || null,
      featureSchemaVersion: data.feature_schema_version || 'wallet-features-v1',
      explanationMethod: data.explanation_method || 'SHAP',
      explainerType: data.explainer_type || null,
      predictedClass: data.predicted_class ?? null,
      explainedClass: data.explained_class ?? null,
      classLabels: Array.isArray(data.class_labels) ? data.class_labels : [],
      classProbabilities: data.class_probabilities || {},
      prediction: data.prediction || null,
      riskScore: typeof data.risk_score === 'number' ? data.risk_score : null,
      riskLevel: data.risk_level || null,
      confidence: typeof data.confidence === 'number' ? data.confidence : null,
      baseValue: typeof data.base_value === 'number' ? data.base_value : null,
      modelOutput: typeof data.model_output === 'number' ? data.model_output : null,
      reconstructedOutput: typeof data.reconstructed_output === 'number' ? data.reconstructed_output : null,
      additivityVerified: Boolean(data.additivity_verified),
      additivityError: typeof data.additivity_error === 'number' ? data.additivity_error : null,
      outputSpace: data.output_space || null,
      featureContributions: Array.isArray(data.feature_contributions) ? data.feature_contributions : [],
      topRiskFactors: Array.isArray(data.top_risk_factors) ? data.top_risk_factors : [],
      riskReducingFactors: Array.isArray(data.risk_reducing_factors) ? data.risk_reducing_factors : [],
      explanationCoverage: data.explanation_coverage || {},
      extractedFeatures: data.extracted_features || {},
      limitations: Array.isArray(data.limitations) ? data.limitations : [],
      message: data.message || 'Explanation returned by FastAPI ML service.',
    };
  } catch (err) {
    const status = err.response?.status;
    const detail = err.response?.data?.detail;
    return {
      modelAvailable: false,
      explanationStatus: status === 409 ? 'model_version_mismatch' : status === 422 ? 'unsupported_model' : 'error',
      httpStatus: status || null,
      mlStatus: 'error',
      message: detail || `ML explain endpoint error (${err.message}).`,
    };
  }
}

/**
 * Query global model importance from the FastAPI ML service (GET /ml/global-importance).
 */
async function getGlobalMlImportance(modelScope = 'ethereum_wallet') {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      modelAvailable: false,
      modelScope,
      modelName: 'unavailable',
      modelVersion: 'unavailable',
      featureSchemaVersion: 'wallet-features-v1',
      importanceMethod: 'unavailable',
      shapSummarySupported: false,
      globalImportance: [],
      featureDistributions: {},
      shapSummaryPoints: [],
      limitations: ['ML microservice integration is disabled (ML_SERVICE_ENABLED=false).'],
      message: 'ML microservice is disabled.',
    };
  }

  try {
    const response = await axios.get(`${env.ML_SERVICE_URL}/ml/global-importance`, {
      params: { model_scope: modelScope },
      headers: buildMlHeaders(),
      timeout: Math.max(env.ML_SERVICE_TIMEOUT_MS, 5000),
    });
    const d = response.data || {};
    return {
      modelAvailable: Boolean(d.model_available),
      modelScope: d.model_scope || modelScope,
      modelName: d.model_name || 'unavailable',
      modelVersion: d.model_version || 'unavailable',
      modelArchitecture: d.model_architecture || null,
      featureSchemaVersion: d.feature_schema_version || 'wallet-features-v1',
      datasetName: d.dataset_name || null,
      trainingDate: d.training_date || null,
      importanceMethod: d.importance_method || 'unavailable',
      shapSummarySupported: Boolean(d.shap_summary_supported),
      evaluationMetrics: d.evaluation_metrics || null,
      globalImportance: Array.isArray(d.global_importance) ? d.global_importance : [],
      featureDistributions: d.feature_distributions || {},
      shapSummaryPoints: Array.isArray(d.shap_summary_points) ? d.shap_summary_points : [],
      limitations: Array.isArray(d.limitations) ? d.limitations : [],
      message: d.message || 'Global model explainability queried.',
    };
  } catch (err) {
    return {
      modelAvailable: false,
      modelScope,
      modelName: 'unavailable',
      modelVersion: 'unavailable',
      featureSchemaVersion: 'wallet-features-v1',
      importanceMethod: 'error',
      shapSummarySupported: false,
      globalImportance: [],
      featureDistributions: {},
      shapSummaryPoints: [],
      limitations: [`Failed to reach ML service global explainability endpoint: ${err.message}`],
      message: `ML service unreachable (${err.message}).`,
    };
  }
}

async function detectBehavioralAnomaliesWithMl({
  walletAddress,
  blockchain = 'ethereum',
  asset = 'ETH',
  baselineTransactions = [],
  currentTransactions = [],
  contamination = 0.1,
}) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      status: 'disabled',
      anomalies: [],
      message: 'ML microservice is disabled (ML_SERVICE_ENABLED=false). Using statistical and rule-based detection.',
    };
  }

  try {
    const response = await axios.post(
      `${env.ML_SERVICE_URL}/ml/behavioral-fingerprint/anomalies`,
      {
        wallet_address: walletAddress,
        blockchain,
        asset,
        baseline_transactions: baselineTransactions,
        current_transactions: currentTransactions,
        contamination,
      },
      {
        timeout: Math.max(env.ML_SERVICE_TIMEOUT_MS, 8000),
        headers: buildMlHeaders({ 'Content-Type': 'application/json' }),
      }
    );
    return response.data || { status: 'unavailable', anomalies: [] };
  } catch (err) {
    return {
      status: 'error',
      anomalies: [],
      message: `ML behavioral anomaly endpoint unreachable (${err.message}). Using statistical and rule-based detection.`,
    };
  }
}

async function proxyMlGet(endpointPath, params = {}) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      ok: false,
      status: 503,
      data: {
        available: false,
        mlStatus: 'disabled',
        message: 'ML microservice integration is disabled (ML_SERVICE_ENABLED=false).',
      },
    };
  }
  try {
    const response = await axios.get(`${env.ML_SERVICE_URL}${endpointPath}`, {
      params,
      headers: buildMlHeaders(),
      timeout: Math.max(env.ML_SERVICE_TIMEOUT_MS, 8000),
    });
    return { ok: true, status: response.status, data: response.data };
  } catch (err) {
    const httpStatus = err?.response?.status || 503;
    const detail = err?.response?.data?.detail || `ML service unreachable (${err.message}).`;
    return {
      ok: false,
      status: httpStatus,
      data: {
        available: false,
        mlStatus: err?.response ? 'error' : 'unreachable',
        message: detail,
      },
    };
  }
}

async function getMlEvaluationSummary(version = null) {
  return proxyMlGet('/ml/evaluation/summary', version ? { version } : {});
}

async function getMlConfusionMatrix(version = null) {
  return proxyMlGet('/ml/evaluation/confusion-matrix', version ? { version } : {});
}

async function getMlModelComparison(version = null) {
  return proxyMlGet('/ml/evaluation/model-comparison', version ? { version } : {});
}

async function getMlModelInfo(version = null) {
  return proxyMlGet('/ml/evaluation/model-info', version ? { version } : {});
}

async function listMlModels(scope = null) {
  return proxyMlGet('/ml/models', scope ? { scope } : {});
}

async function getMlModelDetail(version) {
  return proxyMlGet(`/ml/models/${encodeURIComponent(version)}`);
}

async function getMlPipelines() {
  return proxyMlGet('/ml/pipelines');
}

async function triggerMlTraining(payload) {
  if (!env.ML_SERVICE_ENABLED) {
    return {
      ok: false,
      status: 503,
      data: {
        accepted: false,
        mlStatus: 'disabled',
        message: 'ML microservice integration is disabled (ML_SERVICE_ENABLED=false).',
      },
    };
  }
  try {
    const headers = buildMlHeaders({ 'Content-Type': 'application/json' });
    if (env.ML_ADMIN_API_KEY) {
      headers['X-ML-Admin-Key'] = env.ML_ADMIN_API_KEY;
    }
    const response = await axios.post(`${env.ML_SERVICE_URL}/ml/train`, payload, {
      timeout: Math.max(env.ML_SERVICE_TIMEOUT_MS, 10000),
      headers,
    });
    return { ok: true, status: response.status, data: response.data };
  } catch (err) {
    const httpStatus = err?.response?.status || 503;
    const detail = err?.response?.data?.detail || `ML training request failed (${err.message}).`;
    return {
      ok: false,
      status: httpStatus,
      data: { accepted: false, message: detail },
    };
  }
}

async function getMlTrainingJob(jobId) {
  return proxyMlGet(`/ml/train/${encodeURIComponent(jobId)}`);
}

module.exports = {
  predictWalletRisk,
  checkMlServiceHealth,
  analyzeContractWithMl,
  explainWalletWithMl,
  getGlobalMlImportance,
  detectBehavioralAnomaliesWithMl,
  getMlEvaluationSummary,
  getMlConfusionMatrix,
  getMlModelComparison,
  getMlModelInfo,
  listMlModels,
  getMlModelDetail,
  getMlPipelines,
  triggerMlTraining,
  getMlTrainingJob,
};
