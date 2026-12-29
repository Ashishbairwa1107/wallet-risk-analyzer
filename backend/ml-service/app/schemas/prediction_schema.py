import math
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator


def _ensure_finite(value: float) -> float:
    if not math.isfinite(float(value)):
        raise ValueError("Feature value must be a finite number (not NaN or Infinity).")
    return float(value)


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

    @field_validator(
        "incoming_value",
        "outgoing_value",
        "average_transaction_value",
        "max_transaction_value",
        "tx_per_day",
        "pass_through_ratio",
        "top_counterparty_share",
    )
    @classmethod
    def check_finite_floats(cls, v: float) -> float:
        return _ensure_finite(v)


class WalletEdgeInput(BaseModel):
    source: str = Field(min_length=1)
    target: str = Field(min_length=1)
    weight: float = Field(default=1.0, ge=0.0)

    @field_validator("weight")
    @classmethod
    def check_finite_weight(cls, v: float) -> float:
        return _ensure_finite(v)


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
    calibrated: bool = False
    model_version: str
    model_scope: str = "ethereum_wallet"
    extracted_features: Dict[str, Any] = Field(default_factory=dict)
    explanations: List[str] = Field(default_factory=list)
    message: str


class EllipticTransactionRequest(BaseModel):
    features: List[float] = Field(
        ...,
        min_length=165,
        max_length=167,
        description="Elliptic dataset transaction feature vector (165 base features, or 167 including causal nx_in_degree/nx_out_degree).",
    )

    @field_validator("features")
    @classmethod
    def check_finite_features(cls, values: List[float]) -> List[float]:
        for idx, val in enumerate(values):
            if not math.isfinite(float(val)):
                raise ValueError(f"Feature at index {idx} must be a finite number.")
        return values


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
