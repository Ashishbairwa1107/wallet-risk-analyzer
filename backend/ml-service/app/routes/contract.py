from fastapi import APIRouter

from app.schemas.contract_schema import ContractAnalyzeRequest, ContractAnalyzeResponse
from app.services.contract_analysis_service import analyze_contract_ml

router = APIRouter()


@router.post("/ml/contract/analyze", response_model=ContractAnalyzeResponse)
def analyze_contract(request: ContractAnalyzeRequest):
    return analyze_contract_ml(request)
