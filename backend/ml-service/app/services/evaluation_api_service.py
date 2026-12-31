"""
Service layer for ML Evaluation, Model Registry, Pipeline Separation, and
Non-Blocking Background Training endpoints.

Guarantees:
- Never returns fabricated/hardcoded evaluation metrics.
- Clearly indicates when no trained model artifact is loaded.
- Runs training in a background thread so inference requests remain responsive.
- Strips internal server paths from all API responses.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hmac
import os
from pathlib import Path
import threading
from typing import Any, Dict, List, Optional
import uuid

from fastapi import HTTPException

from app.models.model_loader import model_registry
from app.models.registry_store import strip_internal_paths
from app.schemas.feature_schemas import get_pipeline_separation_summary
from app.services.ml_limitations import get_model_limitations
from training.train_elliptic import train_and_evaluate

_JOBS_LOCK = threading.Lock()
_TRAINING_JOBS: Dict[str, Dict[str, Any]] = {}


def _resolve_active_or_version_meta(version: Optional[str] = None) -> Optional[Dict[str, Any]]:
    if version:
        meta = model_registry.store.get_metadata(version)
        if meta is None:
            raise HTTPException(
                status_code=404,
                detail=f"Model version '{version}' was not found in the model registry.",
            )
        return strip_internal_paths(meta)

    active_v = model_registry.store.get_active_version("elliptic")
    if active_v:
        meta = model_registry.store.get_metadata(active_v)
        if meta is not None:
            return strip_internal_paths(meta)

    if model_registry.elliptic_meta:
        return strip_internal_paths(model_registry.elliptic_meta)

    return None


def get_evaluation_summary(version: Optional[str] = None) -> Dict[str, Any]:
    meta = _resolve_active_or_version_meta(version)
    if meta is None or not meta.get("evaluation_metrics"):
        return {
            "available": False,
            "model_version": None,
            "pipeline_id": "pipeline_a_bitcoin_elliptic",
            "message": (
                "No trained Elliptic Bitcoin model evaluation results are available yet. "
                "Supply the Elliptic dataset and run training to generate genuine held-out metrics."
            ),
            "held_out_test_metrics": None,
            "validation_metrics": None,
            "training_metrics": None,
            "split_info": None,
            "dataset_inspection": None,
            "pipelines": get_pipeline_separation_summary(),
        }

    return {
        "available": True,
        "model_version": meta.get("model_version"),
        "model_name": meta.get("model_name") or meta.get("model_type"),
        "algorithm": meta.get("algorithm") or meta.get("model_type"),
        "pipeline_id": meta.get("pipeline_id", "pipeline_a_bitcoin_elliptic"),
        "pipeline_name": meta.get(
            "pipeline_name", "Pipeline A — Bitcoin Dataset-Based ML Evaluation"
        ),
        "dataset": meta.get("dataset"),
        "dataset_checksum_sha256": meta.get("dataset_checksum_sha256"),
        "training_date": meta.get("training_date"),
        "feature_schema_version": meta.get("feature_schema_version"),
        "preprocessing_version": meta.get("preprocessing_version"),
        "imbalance_strategy": meta.get("imbalance_strategy"),
        "imbalance_rationale": meta.get("imbalance_rationale"),
        "calibrated": bool(meta.get("calibrated", False)),
        "calibration_note": meta.get("calibration_note"),
        "held_out_test_metrics": meta.get("evaluation_metrics"),
        "validation_metrics": meta.get("validation_metrics"),
        "training_metrics": meta.get("training_metrics"),
        "split_info": meta.get("split_info"),
        "dataset_inspection": meta.get("dataset_inspection"),
        "class_balance_train_before": meta.get("class_balance_train_before"),
        "class_balance_train_after": meta.get("class_balance_train_after"),
        "message": "Genuine evaluation metrics computed on the held-out Elliptic test split.",
    }


def get_confusion_matrix_payload(version: Optional[str] = None) -> Dict[str, Any]:
    meta = _resolve_active_or_version_meta(version)
    test_metrics = meta.get("evaluation_metrics") if meta else None
    if not meta or not test_metrics or not test_metrics.get("confusion_matrix"):
        return {
            "available": False,
            "model_version": None,
            "confusion_matrix": None,
            "confusion_matrix_counts": None,
            "per_class": None,
            "error_impact": None,
            "message": "No confusion matrix available — train a model against the real dataset first.",
        }

    return {
        "available": True,
        "model_version": meta.get("model_version"),
        "pipeline_id": meta.get("pipeline_id", "pipeline_a_bitcoin_elliptic"),
        "split": test_metrics.get("split", "test"),
        "positive_class": test_metrics.get("positive_class", 1),
        "positive_class_name": test_metrics.get("positive_class_name", "illicit"),
        "confusion_matrix": test_metrics.get("confusion_matrix"),
        "confusion_matrix_counts": test_metrics.get("confusion_matrix_counts"),
        "per_class": test_metrics.get("per_class"),
        "sample_count": test_metrics.get("sample_count"),
        "illicit_count": test_metrics.get("illicit_count"),
        "licit_count": test_metrics.get("licit_count"),
        "error_impact": test_metrics.get("error_impact"),
        "test_time_steps": (meta.get("split_info") or {}).get("test_time_steps"),
        "message": "Confusion matrix computed from held-out test set predictions (illicit=1 positive class).",
    }


def get_model_comparison_payload(version: Optional[str] = None) -> Dict[str, Any]:
    meta = _resolve_active_or_version_meta(version)
    if not meta or not meta.get("model_comparison"):
        return {
            "available": False,
            "model_version": None,
            "selection_criterion": "validation_pr_auc_then_f1",
            "models": [],
            "imbalance_comparison": [],
            "message": "No model comparison data available — run training to compare candidate classifiers.",
        }

    return {
        "available": True,
        "model_version": meta.get("model_version"),
        "selection_criterion": meta.get("selection_criterion", "validation_pr_auc_then_f1"),
        "selected_algorithm": meta.get("algorithm") or meta.get("model_type"),
        "selected_imbalance_strategy": meta.get("imbalance_strategy"),
        "models": meta.get("model_comparison", []),
        "imbalance_comparison": meta.get("imbalance_comparison", []),
        "message": "Model and imbalance-strategy comparison selected strictly via validation PR-AUC.",
    }


def get_model_info_payload(version: Optional[str] = None) -> Dict[str, Any]:
    meta = _resolve_active_or_version_meta(version)
    pipelines = get_pipeline_separation_summary()
    limitations_data = get_model_limitations()

    if not meta:
        return {
            "available": False,
            "model_version": None,
            "active_versions": {
                "elliptic": model_registry.store.get_active_version("elliptic"),
                "ethereum_wallet": model_registry.store.get_active_version("ethereum_wallet"),
            },
            "load_errors": model_registry.load_errors,
            "pipelines": pipelines,
            **limitations_data,
            "message": "No trained model metadata loaded. Pipeline A and Pipeline B schemas remain strictly isolated.",
        }

    return {
        "available": True,
        "model_version": meta.get("model_version"),
        "model_name": meta.get("model_name") or meta.get("model_type"),
        "algorithm": meta.get("algorithm") or meta.get("model_type"),
        "pipeline_id": meta.get("pipeline_id", "pipeline_a_bitcoin_elliptic"),
        "pipeline_name": meta.get("pipeline_name"),
        "dataset": meta.get("dataset"),
        "dataset_checksum_sha256": meta.get("dataset_checksum_sha256"),
        "training_date": meta.get("training_date"),
        "feature_schema_version": meta.get("feature_schema_version"),
        "preprocessing_version": meta.get("preprocessing_version"),
        "n_features": meta.get("n_features"),
        "feature_columns": meta.get("feature_columns", []),
        "hyperparameters": meta.get("hyperparameters", {}),
        "imbalance_strategy": meta.get("imbalance_strategy"),
        "imbalance_rationale": meta.get("imbalance_rationale"),
        "training_configuration": meta.get("training_configuration", {}),
        "split_info": meta.get("split_info"),
        "dataset_inspection": meta.get("dataset_inspection"),
        "calibrated": bool(meta.get("calibrated", False)),
        "calibration_note": meta.get("calibration_note"),
        "scope_note": meta.get("scope_note"),
        "pipelines": pipelines,
        **limitations_data,
        "message": "Model metadata and reproducibility details retrieved from registry.",
    }


def list_registered_models(scope: Optional[str] = None) -> Dict[str, Any]:
    models = model_registry.store.list_models(scope=scope)
    return {
        "count": len(models),
        "active_versions": {
            "elliptic": model_registry.store.get_active_version("elliptic"),
            "ethereum_wallet": model_registry.store.get_active_version("ethereum_wallet"),
        },
        "models": models,
    }


def get_registered_model_detail(version: str) -> Dict[str, Any]:
    meta = model_registry.store.get_metadata(version)
    if meta is None:
        raise HTTPException(
            status_code=404,
            detail=f"Model version '{version}' not found.",
        )
    return {
        "available": True,
        "model": strip_internal_paths(meta),
    }


def _validate_admin_key(provided_key: Optional[str]) -> None:
    expected = os.getenv("ML_ADMIN_API_KEY", "").strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="Training endpoint is disabled: ML_ADMIN_API_KEY is not configured on the ML service.",
        )
    if not provided_key or not hmac.compare_digest(provided_key, expected):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: invalid or missing X-ML-Admin-Key header for training operation.",
        )


def _validate_dataset_dir(data_dir_str: str) -> Path:
    if not data_dir_str or not data_dir_str.strip():
        raise HTTPException(status_code=400, detail="data_dir is required.")

    candidate = Path(data_dir_str).expanduser().resolve()
    allowed_root = os.getenv("ML_ALLOWED_DATA_DIR", "").strip()
    is_prod = os.getenv("ENVIRONMENT", os.getenv("ENV", "development")).strip().lower() == "production"
    if is_prod and not allowed_root:
        raise HTTPException(
            status_code=503,
            detail="Training endpoint requires ML_ALLOWED_DATA_DIR to be configured in production.",
        )
    if allowed_root:
        root_resolved = Path(allowed_root).expanduser().resolve()
        try:
            candidate.relative_to(root_resolved)
        except ValueError as exc:
            raise HTTPException(
                status_code=403,
                detail="Requested dataset directory is outside the configured allowed data root.",
            ) from exc

    if not candidate.exists() or not candidate.is_dir():
        raise HTTPException(
            status_code=400,
            detail="Dataset directory does not exist or is not a directory.",
        )
    if not (candidate / "elliptic_txs_features.csv").exists() or not (
        candidate / "elliptic_txs_classes.csv"
    ).exists():
        raise HTTPException(
            status_code=400,
            detail="Dataset directory must contain elliptic_txs_features.csv and elliptic_txs_classes.csv.",
        )
    return candidate


def _run_training_worker(
    job_id: str,
    data_dir: Path,
    include_causal_graph_features: bool,
    imbalance_strategies: List[str],
    random_seed: int,
    model_version: Optional[str],
) -> None:
    with _JOBS_LOCK:
        _TRAINING_JOBS[job_id]["status"] = "running"
        _TRAINING_JOBS[job_id]["started_at"] = datetime.now(timezone.utc).isoformat()

    try:
        meta = train_and_evaluate(
            data_dir=data_dir,
            output_dir=model_registry.models_dir,
            include_causal_graph_features=include_causal_graph_features,
            imbalance_strategies=imbalance_strategies,
            random_seed=random_seed,
            model_version=model_version,
        )
        # Reload in-memory registry so new model is immediately available
        model_registry.reload()

        with _JOBS_LOCK:
            _TRAINING_JOBS[job_id]["status"] = "completed"
            _TRAINING_JOBS[job_id]["completed_at"] = datetime.now(timezone.utc).isoformat()
            _TRAINING_JOBS[job_id]["model_version"] = meta.get("model_version")
            _TRAINING_JOBS[job_id]["selected_model"] = meta.get("model_name")
            _TRAINING_JOBS[job_id]["held_out_test_metrics"] = {
                k: meta["evaluation_metrics"].get(k)
                for k in ("accuracy", "precision", "recall", "f1_score", "pr_auc", "roc_auc")
            }
    except Exception as exc:
        with _JOBS_LOCK:
            _TRAINING_JOBS[job_id]["status"] = "failed"
            _TRAINING_JOBS[job_id]["completed_at"] = datetime.now(timezone.utc).isoformat()
            _TRAINING_JOBS[job_id]["error"] = f"Training failed ({type(exc).__name__}). Check server logs for details."


def start_training_job(
    data_dir_str: str,
    include_causal_graph_features: bool = False,
    imbalance_strategies: Optional[List[str]] = None,
    random_seed: int = 42,
    model_version: Optional[str] = None,
    admin_key: Optional[str] = None,
) -> Dict[str, Any]:
    _validate_admin_key(admin_key)
    dataset_path = _validate_dataset_dir(data_dir_str)

    with _JOBS_LOCK:
        for existing in _TRAINING_JOBS.values():
            if existing.get("status") in {"queued", "running"}:
                raise HTTPException(
                    status_code=409,
                    detail=f"Another training job ({existing['job_id']}) is already running.",
                )

        job_id = f"train-{uuid.uuid4().hex[:12]}"
        job_record: Dict[str, Any] = {
            "job_id": job_id,
            "status": "queued",
            "queued_at": datetime.now(timezone.utc).isoformat(),
            "started_at": None,
            "completed_at": None,
            "model_version": None,
            "selected_model": None,
            "held_out_test_metrics": None,
            "error": None,
        }
        _TRAINING_JOBS[job_id] = job_record

    strategies = imbalance_strategies or ["none", "class_weight", "smote"]
    worker = threading.Thread(
        target=_run_training_worker,
        args=(
            job_id,
            dataset_path,
            include_causal_graph_features,
            strategies,
            random_seed,
            model_version,
        ),
        daemon=True,
    )
    worker.start()

    return {
        "accepted": True,
        "message": "Training job queued in background thread; prediction endpoints remain responsive.",
        **job_record,
    }


def get_training_job_status(job_id: str) -> Dict[str, Any]:
    with _JOBS_LOCK:
        job = _TRAINING_JOBS.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail=f"Training job '{job_id}' not found.")
        return dict(job)
