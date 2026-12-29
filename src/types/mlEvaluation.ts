export interface PrCurvePoint {
  recall: number;
  precision: number;
  threshold: number | null;
}

export interface RocCurvePoint {
  fpr: number;
  tpr: number;
  threshold: number | null;
}

export interface PerClassMetrics {
  label: number;
  precision: number;
  recall: number;
  f1_score: number;
  support: number;
}

export interface ConfusionMatrixCounts {
  true_negatives: number;
  false_positives: number;
  false_negatives: number;
  true_positives: number;
}

export interface ClassificationMetricsBundle {
  split: string;
  positive_class: number;
  positive_class_name: string;
  score_source: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  pr_auc: number | null;
  roc_auc: number | null;
  brier_score: number | null;
  calibrated: boolean;
  confusion_matrix: number[][];
  confusion_matrix_counts: ConfusionMatrixCounts;
  per_class: {
    licit: PerClassMetrics;
    illicit: PerClassMetrics;
  };
  sample_count: number;
  illicit_count: number;
  licit_count: number;
  illicit_prevalence: number;
  error_impact?: {
    false_positives_impact: string;
    false_negatives_impact: string;
  };
  pr_curve?: PrCurvePoint[];
  roc_curve?: RocCurvePoint[];
  train_samples?: number;
  validation_samples?: number;
  test_samples?: number;
}

export interface TimeStepRange {
  min: number;
  max: number;
  num_steps: number;
}

export interface SplitClassBreakdown {
  total: number;
  illicit: number;
  licit: number;
  illicit_pct: number;
  licit_pct: number;
}

export interface SplitInfo {
  strategy: string;
  rationale: string;
  random_seed: number | null;
  temporal_leakage_prevented: boolean;
  train_time_steps: TimeStepRange | null;
  validation_time_steps: TimeStepRange | null;
  test_time_steps: TimeStepRange | null;
  train_samples: number;
  validation_samples: number;
  test_samples: number;
  class_distribution: {
    train: SplitClassBreakdown;
    validation: SplitClassBreakdown;
    test: SplitClassBreakdown;
  };
  unknown_excluded_by_period?: {
    train_period: number;
    validation_period: number;
    test_period: number;
  };
  notes?: string[];
}

export interface DatasetInspection {
  dataset_name: string;
  pipeline_id: string;
  preprocessing_version: string;
  feature_schema_version: string;
  dataset_checksum_sha256: string;
  raw_features_rows: number;
  merged_rows: number;
  labeled_rows: number;
  unknown_rows_excluded: number;
  duplicate_feature_txids_removed: number;
  missing_values_total_raw: number;
  infinite_values_replaced_with_nan: number;
  raw_class_distribution: {
    illicit_1: number;
    licit_2: number;
    unknown: number;
    illicit_pct_of_all: number;
    licit_pct_of_all: number;
    unknown_pct_of_all: number;
    illicit_pct_of_labeled: number;
    licit_pct_of_labeled: number;
  };
}

export interface ModelLimitationItem {
  id: string;
  title: string;
  category: string;
  description: string;
}

export interface PipelineDefinition {
  pipeline_id: string;
  name: string;
  blockchain: string;
  entity_level: string;
  dataset: string;
  schema_version: string;
  expected_base_feature_count: number;
  inference_endpoint: string;
  fallback_mode?: string;
  description: string;
}

export interface PipelineSeparationSummary {
  strict_isolation_enforced: boolean;
  cross_chain_model_reuse_blocked: boolean;
  rationale: string;
  pipelines: Record<string, PipelineDefinition>;
}

export interface EvaluationSummaryResponse {
  available: boolean;
  model_version: string | null;
  model_name?: string;
  algorithm?: string;
  pipeline_id: string;
  pipeline_name?: string;
  dataset?: string;
  dataset_checksum_sha256?: string;
  training_date?: string;
  feature_schema_version?: string;
  preprocessing_version?: string;
  imbalance_strategy?: string;
  imbalance_rationale?: string;
  calibrated?: boolean;
  calibration_note?: string;
  held_out_test_metrics: ClassificationMetricsBundle | null;
  validation_metrics: ClassificationMetricsBundle | null;
  training_metrics: ClassificationMetricsBundle | null;
  split_info: SplitInfo | null;
  dataset_inspection: DatasetInspection | null;
  class_balance_train_before?: {
    total: number;
    illicit_count: number;
    licit_count: number;
    majority_to_minority_ratio: number | null;
  };
  class_balance_train_after?: {
    total: number;
    illicit_count: number;
    licit_count: number;
    majority_to_minority_ratio: number | null;
  };
  message: string;
  pipelines?: PipelineSeparationSummary;
}

export interface ConfusionMatrixResponse {
  available: boolean;
  model_version: string | null;
  pipeline_id?: string;
  split?: string;
  positive_class?: number;
  positive_class_name?: string;
  confusion_matrix: number[][] | null;
  confusion_matrix_counts: ConfusionMatrixCounts | null;
  per_class: {
    licit: PerClassMetrics;
    illicit: PerClassMetrics;
  } | null;
  sample_count?: number;
  illicit_count?: number;
  licit_count?: number;
  error_impact?: {
    false_positives_impact: string;
    false_negatives_impact: string;
  } | null;
  test_time_steps?: TimeStepRange | null;
  message: string;
}

export interface ModelComparisonRow {
  model_key: string;
  model_name: string;
  algorithm: string;
  requires_scaling: boolean;
  imbalance_strategy: string;
  hyperparameters: Record<string, unknown>;
  selected: boolean;
  train_metrics: ClassificationMetricsBundle;
  validation_metrics: ClassificationMetricsBundle;
  test_metrics: ClassificationMetricsBundle;
}

export interface ImbalanceComparisonRow {
  model_key: string;
  model_name: string;
  algorithm: string;
  imbalance_strategy: string;
  resampling_performed: boolean;
  train_samples_after: number;
  train_illicit_after: number;
  validation_precision: number;
  validation_recall: number;
  validation_f1_score: number;
  validation_pr_auc: number | null;
  validation_roc_auc: number | null;
  validation_accuracy: number;
}

export interface ModelComparisonResponse {
  available: boolean;
  model_version: string | null;
  selection_criterion: string;
  selected_algorithm?: string;
  selected_imbalance_strategy?: string;
  models: ModelComparisonRow[];
  imbalance_comparison: ImbalanceComparisonRow[];
  message: string;
}

export interface ModelInfoResponse {
  available: boolean;
  model_version: string | null;
  model_name?: string;
  algorithm?: string;
  pipeline_id?: string;
  pipeline_name?: string;
  dataset?: string;
  dataset_checksum_sha256?: string;
  training_date?: string;
  feature_schema_version?: string;
  preprocessing_version?: string;
  n_features?: number;
  feature_columns?: string[];
  hyperparameters?: Record<string, unknown>;
  imbalance_strategy?: string;
  imbalance_rationale?: string;
  training_configuration?: Record<string, unknown>;
  calibrated?: boolean;
  calibration_note?: string;
  scope_note?: string;
  pipelines?: PipelineSeparationSummary;
  limitations?: ModelLimitationItem[];
  summary_notice?: string;
  message: string;
}

export interface RegisteredModelEntry {
  model_version: string;
  scope: string;
  pipeline_id?: string;
  algorithm?: string;
  dataset_name?: string;
  dataset_checksum_sha256?: string;
  feature_schema_version?: string;
  preprocessing_version?: string;
  training_date?: string;
  imbalance_strategy?: string;
  is_active: boolean;
  test_metrics_brief?: {
    accuracy?: number;
    precision?: number;
    recall?: number;
    f1_score?: number;
    pr_auc?: number | null;
    roc_auc?: number | null;
  } | null;
}

export interface RegisteredModelsResponse {
  count: number;
  active_versions: {
    elliptic: string | null;
    ethereum_wallet: string | null;
  };
  models: RegisteredModelEntry[];
}
