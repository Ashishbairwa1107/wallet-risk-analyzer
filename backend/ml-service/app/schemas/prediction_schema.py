from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class WalletFeaturesInput(BaseModel):
    total_transactions: int = Field(ge=0)
    incoming_transactions: int = Field(ge=0)
    outgoing_transactions: int = Field(ge=0)
    incoming_value: float = Field(default=0.0, ge=0.0)
    outgoing_value: float = Field(default=0.0, ge=0.0)
    average_transaction_value: float = Field(ge=0.0)
    max_transaction_value: float = Field(default=0.0, ge=0.0)
    unique_counterparties: int = Field(ge=0)
    failed_transactions: int = Field(default=0, ge=0)
    tx_per_day: float = Field(default=0.0, ge=0.0)
    pass_through_ratio: float = Field(default=0.0, ge=0.0)
    rapid_turnaround_count: int = Field(default=0, ge=0)
    top_counterparty_share: float = Field(default=0.0, ge=0.0, le=1.0)


class WalletEdgeInput(BaseModel):
    source: str
    target: str
    weight: float = 1.0


class PredictRequest(BaseModel):
    wallet_features: WalletFeaturesInput
    blockchain: str = Field(default="ethereum")
    graph_edges: Optional[List[WalletEdgeInput]] = None


class PredictResponse(BaseModel):
    ml_status: str
    model_available: bool
    prediction: Optional[str] = None
    risk_score: Optional[int] = None
    risk_level: Optional[str] = None
    confidence: Optional[float] = None
    model_version: str
    extracted_features: Dict[str, Any] = Field(default_factory=dict)
    explanations: List[str] = Field(default_factory=list)
    message: str


class EllipticTransactionRequest(BaseModel):
    features: List[float] = Field(
        ...,
        min_length=165,
        max_length=166,
        description="Elliptic dataset transaction feature vector (165 feature columns or 166 including time_step).",
    )


class EllipticPredictResponse(BaseModel):
    ml_status: str
    model_available: bool
    prediction: Optional[str] = None
    illicit_probability: Optional[float] = None
    anomaly_score: Optional[float] = None
    is_anomaly: Optional[bool] = None
    model_version: str
    dataset_scope: str = "Elliptic Bitcoin Transaction Dataset (transaction-level only)"
    message: str
