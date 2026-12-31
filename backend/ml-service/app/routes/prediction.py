from fastapi import APIRouter

from app.models.model_loader import model_registry
from app.schemas.prediction_schema import (
    EllipticPredictResponse,
    EllipticTransactionRequest,
    PredictRequest,
    PredictResponse,
)
from app.services.prediction_service import (
    predict_elliptic_transaction,
    predict_wallet_behavior,
)

router = APIRouter()


@router.get("/health")
def health_check():
    summary = model_registry.status_summary()
    has_load_errors = bool(summary.get("load_errors"))
    return {
        "status": "degraded" if has_load_errors else "ok",
        "service": "wallet-risk-analyzer-ml-service",
        "models": summary,
    }


@router.post("/predict", response_model=PredictResponse)
def predict(request: PredictRequest):
    return predict_wallet_behavior(request)


@router.post("/predict/elliptic", response_model=EllipticPredictResponse)
def predict_elliptic(request: EllipticTransactionRequest):
    return predict_elliptic_transaction(request)
