from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class BehavioralTransactionInput(BaseModel):
    tx_hash: str
    timestamp_ms: Optional[float] = None
    value: Optional[float] = None
    direction: str = Field(default="outgoing")
    counterparty: str = Field(default="")
    hour_utc: Optional[int] = None
    weekday_utc: Optional[int] = None


class BehavioralAnomalyRequest(BaseModel):
    wallet_address: str
    blockchain: str = "ethereum"
    asset: str = "ETH"
    baseline_transactions: List[BehavioralTransactionInput] = Field(default_factory=list)
    current_transactions: List[BehavioralTransactionInput] = Field(default_factory=list)
    contamination: float = Field(default=0.1, ge=0.01, le=0.35)


class BehavioralAnomalyRecord(BaseModel):
    tx_hash: str
    anomaly_score: float
    reason: str
    value: Optional[float] = None
    direction: str
    timestamp_ms: Optional[float] = None


class BehavioralAnomalyResponse(BaseModel):
    status: str  # "evaluated" | "insufficient_data"
    method: str = "IsolationForest (unsupervised, per-wallet baseline fit)"
    wallet_address: str
    blockchain: str
    asset: str
    baseline_count: int
    current_count: int
    min_required_baseline: int
    outlier_count: int
    outlier_rate: Optional[float] = None
    mean_decision_score: Optional[float] = None
    anomalies: List[BehavioralAnomalyRecord] = Field(default_factory=list)
    features_used: List[str] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    message: str
    metadata: Dict[str, Any] = Field(default_factory=dict)
