from typing import List, Literal, Optional
from fastapi import APIRouter, Header, Query, status
from pydantic import BaseModel, Field

from app.schemas.feature_schemas import get_pipeline_separation_summary
from app.services.evaluation_api_service import (
    get_confusion_matrix_payload,
    get_evaluation_summary,
    get_model_comparison_payload,
    get_model_info_payload,
    get_registered_model_detail,
    get_training_job_status,
    list_registered_models,
    start_training_job,
)
from app.services.ml_limitations import get_model_limitations

router = APIRouter(prefix="/ml", tags=["ML Evaluation & Versioning"])


class TrainJobRequest(BaseModel):
    data_dir: str = Field(..., min_length=1, description="Server-side directory containing Elliptic CSV files.")
    include_causal_graph_features: bool = Field(default=False)
    imbalance_strategies: List[
        Literal["none", "class_weight", "random_oversample", "random_undersample", "smote"]
    ] = Field(default_factory=lambda: ["none", "class_weight", "smote"], min_length=1)
    random_seed: int = Field(default=42, ge=0, le=999999)
    model_version: Optional[str] = Field(default=None, max_length=64)


@router.get("/evaluation/summary")
def evaluation_summary(version: Optional[str] = Query(default=None)):
    return get_evaluation_summary(version=version)


@router.get("/evaluation/confusion-matrix")
def evaluation_confusion_matrix(version: Optional[str] = Query(default=None)):
    return get_confusion_matrix_payload(version=version)


@router.get("/evaluation/model-comparison")
def evaluation_model_comparison(version: Optional[str] = Query(default=None)):
    return get_model_comparison_payload(version=version)


@router.get("/evaluation/model-info")
def evaluation_model_info(version: Optional[str] = Query(default=None)):
    return get_model_info_payload(version=version)


@router.get("/models")
def list_models(scope: Optional[str] = Query(default=None)):
    return list_registered_models(scope=scope)


@router.get("/models/{version}")
def get_model_detail(version: str):
    return get_registered_model_detail(version=version)


@router.get("/pipelines")
def get_pipelines():
    return {
        **get_pipeline_separation_summary(),
        **get_model_limitations(),
    }


@router.post("/train", status_code=status.HTTP_202_ACCEPTED)
def trigger_training(
    request: TrainJobRequest,
    x_ml_admin_key: Optional[str] = Header(default=None),
):
    return start_training_job(
        data_dir_str=request.data_dir,
        include_causal_graph_features=request.include_causal_graph_features,
        imbalance_strategies=request.imbalance_strategies,
        random_seed=request.random_seed,
        model_version=request.model_version,
        admin_key=x_ml_admin_key,
    )


@router.get("/train/{job_id}")
def get_training_status(job_id: str):
    return get_training_job_status(job_id=job_id)
