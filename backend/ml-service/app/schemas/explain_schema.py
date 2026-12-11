from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.schemas.prediction_schema import WalletEdgeInput, WalletFeaturesInput


class ExplainRequest(BaseModel):
    analysis_id: Optional[str] = Field(default=None, description="Optional existing WalletAnalysis ID")
    wallet_features: Optional[WalletFeaturesInput] = None
    feature_values: Optional[Dict[str, Any]] = Field(
        default=None,
        description="Pre-extracted wallet feature dictionary (camelCase or snake_case).",
    )
    graph_edges: Optional[List[WalletEdgeInput]] = None
    blockchain: str = Field(default="ethereum")
    model_scope: str = Field(default="ethereum_wallet")
    model_version: Optional[str] = None
    feature_schema_version: Optional[str] = None
    target_class: Optional[Any] = None


class FeatureContributionItem(BaseModel):
    rank: int
    featureName: str
    displayName: str
    featureValue: Any
    contributionValue: float
    absContribution: float
    direction: str  # "risk_increasing" | "risk_reducing" | "neutral"
    relativeImportance: float
    explanation: str


class ExplanationCoverage(BaseModel):
    expectedFeatures: int
    providedFeatures: int
    missingFeatures: List[str] = Field(default_factory=list)
    coverageRatio: float
    extraFeaturesIgnored: List[str] = Field(default_factory=list)
    transformedFeatureCount: int = 0


class ExplainResponse(BaseModel):
    ml_status: str
    model_available: bool
    explanation_status: str
    analysis_id: Optional[str] = None
    model_name: str
    model_version: str
    model_architecture: Optional[str] = None
    feature_schema_version: str
    explanation_method: str
    explainer_type: Optional[str] = None
    predicted_class: Optional[Any] = None
    explained_class: Optional[Any] = None
    class_labels: List[Any] = Field(default_factory=list)
    class_probabilities: Dict[str, float] = Field(default_factory=dict)
    prediction: Optional[str] = None
    risk_score: Optional[int] = None
    risk_level: Optional[str] = None
    confidence: Optional[float] = None
    base_value: Optional[float] = None
    model_output: Optional[float] = None
    reconstructed_output: Optional[float] = None
    additivity_verified: bool = False
    additivity_error: Optional[float] = None
    output_space: Optional[str] = None
    feature_contributions: List[FeatureContributionItem] = Field(default_factory=list)
    top_risk_factors: List[FeatureContributionItem] = Field(default_factory=list)
    risk_reducing_factors: List[FeatureContributionItem] = Field(default_factory=list)
    explanation_coverage: ExplanationCoverage
    extracted_features: Dict[str, Any] = Field(default_factory=dict)
    limitations: List[str] = Field(default_factory=list)
    message: str


class GlobalImportanceItem(BaseModel):
    rank: int
    featureName: str
    displayName: str
    importanceValue: float
    meanAbsShap: Optional[float] = None
    relativeImportance: float
    directionHint: Optional[str] = None


class GlobalExplainabilityResponse(BaseModel):
    model_available: bool
    model_scope: str
    model_name: str
    model_version: str
    model_architecture: Optional[str] = None
    feature_schema_version: str
    dataset_name: Optional[str] = None
    training_date: Optional[str] = None
    importance_method: str
    shap_summary_supported: bool = False
    evaluation_metrics: Optional[Dict[str, Any]] = None
    global_importance: List[GlobalImportanceItem] = Field(default_factory=list)
    feature_distributions: Dict[str, Any] = Field(default_factory=dict)
    shap_summary_points: List[Dict[str, Any]] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    message: str
