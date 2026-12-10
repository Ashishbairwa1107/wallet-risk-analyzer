from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class ContractAnalyzeRequest(BaseModel):
    contractAddress: str = Field(..., min_length=4, max_length=66)
    blockchain: str = Field(default="ethereum")
    extractedFeatures: Dict[str, Any] = Field(default_factory=dict)
    sourceCode: Optional[str] = Field(default=None, max_length=524288)


class ContractAnalyzeResponse(BaseModel):
    modelStatus: str
    predictions: Optional[Dict[str, Any]] = None
    modelVersion: str
    featureCoverage: Dict[str, Any] = Field(default_factory=dict)
    explanation: str
