from fastapi import APIRouter, Query

from app.schemas.explain_schema import ExplainRequest, ExplainResponse, GlobalExplainabilityResponse
from app.services.xai_service import explain_wallet_prediction, get_global_model_importance

router = APIRouter(prefix="/ml", tags=["Explainable AI"])


@router.post("/explain", response_model=ExplainResponse)
def explain_prediction(request: ExplainRequest):
    return explain_wallet_prediction(request)


@router.get("/global-importance", response_model=GlobalExplainabilityResponse)
def global_importance(model_scope: str = Query(default="ethereum_wallet")):
    return get_global_model_importance(model_scope=model_scope)
