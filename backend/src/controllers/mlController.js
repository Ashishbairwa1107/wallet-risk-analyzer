const mlService = require('../services/mlService');

function sendProxyResult(res, result) {
  return res.status(result.status || 200).json({
    success: result.ok,
    ...result.data,
  });
}

async function getEvaluationSummary(req, res, next) {
  try {
    const version = typeof req.query.version === 'string' ? req.query.version : null;
    const result = await mlService.getMlEvaluationSummary(version);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getConfusionMatrix(req, res, next) {
  try {
    const version = typeof req.query.version === 'string' ? req.query.version : null;
    const result = await mlService.getMlConfusionMatrix(version);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getModelComparison(req, res, next) {
  try {
    const version = typeof req.query.version === 'string' ? req.query.version : null;
    const result = await mlService.getMlModelComparison(version);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getModelInfo(req, res, next) {
  try {
    const version = typeof req.query.version === 'string' ? req.query.version : null;
    const result = await mlService.getMlModelInfo(version);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function listModels(req, res, next) {
  try {
    const scope = typeof req.query.scope === 'string' ? req.query.scope : null;
    const result = await mlService.listMlModels(scope);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getModelDetail(req, res, next) {
  try {
    const { version } = req.params;
    const result = await mlService.getMlModelDetail(version);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getPipelines(req, res, next) {
  try {
    const result = await mlService.getMlPipelines();
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function triggerTraining(req, res, next) {
  try {
    const payload = {
      data_dir: req.body.data_dir,
      include_causal_graph_features: Boolean(req.body.include_causal_graph_features),
      imbalance_strategies: Array.isArray(req.body.imbalance_strategies)
        ? req.body.imbalance_strategies
        : ['none', 'class_weight', 'smote'],
      random_seed:
        typeof req.body.random_seed === 'number' ? req.body.random_seed : 42,
      model_version:
        typeof req.body.model_version === 'string' && req.body.model_version.trim()
          ? req.body.model_version.trim()
          : null,
    };
    const result = await mlService.triggerMlTraining(payload);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

async function getTrainingJob(req, res, next) {
  try {
    const { jobId } = req.params;
    const result = await mlService.getMlTrainingJob(jobId);
    return sendProxyResult(res, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getEvaluationSummary,
  getConfusionMatrix,
  getModelComparison,
  getModelInfo,
  listModels,
  getModelDetail,
  getPipelines,
  triggerTraining,
  getTrainingJob,
};
