from fastapi import APIRouter

from app.schemas.behavioral_schema import BehavioralAnomalyRequest, BehavioralAnomalyResponse
from app.services.behavioral_anomaly_service import evaluate_behavioral_anomalies

router = APIRouter(prefix="/ml/behavioral-fingerprint", tags=["Behavioral Fingerprinting"])


@router.post("/anomalies", response_model=BehavioralAnomalyResponse)
def detect_behavioral_anomalies(request: BehavioralAnomalyRequest):
    return evaluate_behavioral_anomalies(request)
