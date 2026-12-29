import { apiClient, isApiConfigured } from './api';
import {
  ConfusionMatrixResponse,
  EvaluationSummaryResponse,
  ModelComparisonResponse,
  ModelInfoResponse,
  RegisteredModelsResponse,
} from '@/types/mlEvaluation';

export interface MlEvaluationBundle {
  summary: EvaluationSummaryResponse;
  confusionMatrix: ConfusionMatrixResponse;
  comparison: ModelComparisonResponse;
  modelInfo: ModelInfoResponse;
  registry: RegisteredModelsResponse;
}

/**
 * Fetch genuine ML evaluation metrics, confusion matrix, comparison data,
 * model metadata, and registry entries directly from the backend API.
 * Never fabricates or substitutes dummy performance numbers.
 */
export async function fetchMlEvaluationBundle(
  version?: string | null
): Promise<MlEvaluationBundle | null> {
  if (!isApiConfigured()) {
    return null;
  }

  const params = version ? { version } : undefined;

  const [summaryRes, cmRes, compRes, infoRes, modelsRes] = await Promise.all([
    apiClient.get<EvaluationSummaryResponse>('/api/ml/evaluation/summary', { params }),
    apiClient.get<ConfusionMatrixResponse>('/api/ml/evaluation/confusion-matrix', { params }),
    apiClient.get<ModelComparisonResponse>('/api/ml/evaluation/model-comparison', { params }),
    apiClient.get<ModelInfoResponse>('/api/ml/evaluation/model-info', { params }),
    apiClient.get<RegisteredModelsResponse>('/api/ml/models'),
  ]);

  return {
    summary: summaryRes.data,
    confusionMatrix: cmRes.data,
    comparison: compRes.data,
    modelInfo: infoRes.data,
    registry: modelsRes.data,
  };
}
