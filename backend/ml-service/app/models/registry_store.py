"""
Versioned Model Registry & Artifact Storage.

Directory layout under saved_models/:
    registry.json                      # Manifest tracking active & historical versions
    versions/
        <version_id>/
            model.joblib               # Trained Scikit-learn Pipeline
            iforest.joblib             # Optional IsolationForest (Elliptic only)
            preprocessing_config.json  # Reproducible preprocessing config
            metadata.json              # Full evaluation metrics, split, checksum, schema

Guarantees:
- Never silently overwrites prior model versions.
- Preserves historical metadata & evaluation results even after a new model becomes active.
- Rejects loading incompatible models (mismatched pipeline_id or feature_schema_version).
- Sanitizes internal filesystem paths out of public API metadata payloads.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Tuple

import joblib

from app.schemas.feature_schemas import validate_feature_schema_compatibility

SAVED_MODELS_DIR = Path(__file__).resolve().parents[2] / "saved_models"
VERSION_SAFE_RE = re.compile(r"^[a-zA-Z0-9._-]+$")


def _sanitize_version(version: str) -> str:
    cleaned = version.strip()
    if not cleaned or not VERSION_SAFE_RE.match(cleaned) or ".." in cleaned:
        raise ValueError(f"Invalid model version identifier: '{version}'")
    return cleaned


def strip_internal_paths(metadata: Dict[str, Any]) -> Dict[str, Any]:
    """Return a copy of metadata with no absolute/internal server filesystem paths."""
    if not isinstance(metadata, dict):
        return {}
    forbidden_keys = {"artifact_abs_path", "absolute_path", "model_path", "data_dir", "server_path"}
    sanitized: Dict[str, Any] = {}
    for key, value in metadata.items():
        if key in forbidden_keys:
            continue
        if isinstance(value, dict):
            sanitized[key] = strip_internal_paths(value)
        elif isinstance(value, list):
            sanitized[key] = [
                strip_internal_paths(item) if isinstance(item, dict) else item for item in value
            ]
        else:
            sanitized[key] = value
    return sanitized


class VersionedModelRegistryStore:
    def __init__(self, models_dir: Path = SAVED_MODELS_DIR) -> None:
        self.models_dir = Path(models_dir)
        self.versions_dir = self.models_dir / "versions"
        self.registry_path = self.models_dir / "registry.json"

    def _read_manifest(self) -> Dict[str, Any]:
        if not self.registry_path.exists():
            return {"schema_version": "registry-v1", "active": {}, "models": []}
        try:
            data = json.loads(self.registry_path.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                return {"schema_version": "registry-v1", "active": {}, "models": []}
            data.setdefault("active", {})
            data.setdefault("models", [])
            return data
        except Exception:
            return {"schema_version": "registry-v1", "active": {}, "models": []}

    def _write_manifest(self, manifest: Dict[str, Any]) -> None:
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.registry_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    def generate_unique_version(self, prefix: str = "elliptic") -> str:
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        base = f"{prefix}-{ts}"
        candidate = base
        counter = 1
        while (self.versions_dir / candidate).exists():
            counter += 1
            candidate = f"{base}-{counter}"
        return candidate

    def save_versioned_model(
        self,
        scope: str,
        model: Any,
        metadata: Dict[str, Any],
        preprocessing_config: Optional[Dict[str, Any]] = None,
        iforest_model: Optional[Any] = None,
        set_active: bool = True,
    ) -> Dict[str, Any]:
        """
        Persist a new immutable model version and update registry.json without overwriting
        any previously saved version directory.
        """
        version = _sanitize_version(
            str(metadata.get("model_version") or self.generate_unique_version(scope))
        )
        version_dir = self.versions_dir / version
        if version_dir.exists():
            # Guarantee non-destructive versioning
            version = self.generate_unique_version(version)
            version_dir = self.versions_dir / version

        version_dir.mkdir(parents=True, exist_ok=False)

        model_file = version_dir / "model.joblib"
        joblib.dump(model, model_file)

        artifact_files = {"model": "model.joblib"}
        if iforest_model is not None:
            if_file = version_dir / "iforest.joblib"
            joblib.dump(iforest_model, if_file)
            artifact_files["iforest"] = "iforest.joblib"

        if preprocessing_config is not None:
            prep_file = version_dir / "preprocessing_config.json"
            prep_file.write_text(json.dumps(preprocessing_config, indent=2), encoding="utf-8")
            artifact_files["preprocessing_config"] = "preprocessing_config.json"

        stored_meta = strip_internal_paths(dict(metadata))
        stored_meta["model_version"] = version
        stored_meta["scope"] = scope
        stored_meta["artifact_ref"] = f"versions/{version}/model.joblib"
        stored_meta["artifact_files"] = artifact_files
        stored_meta.setdefault("training_date", datetime.now(timezone.utc).isoformat())

        meta_file = version_dir / "metadata.json"
        meta_file.write_text(json.dumps(stored_meta, indent=2), encoding="utf-8")

        manifest = self._read_manifest()
        summary_entry = {
            "model_version": version,
            "scope": scope,
            "pipeline_id": stored_meta.get("pipeline_id"),
            "algorithm": stored_meta.get("model_type") or stored_meta.get("algorithm"),
            "dataset_name": stored_meta.get("dataset"),
            "dataset_checksum_sha256": stored_meta.get("dataset_checksum_sha256"),
            "feature_schema_version": stored_meta.get("feature_schema_version"),
            "preprocessing_version": stored_meta.get("preprocessing_version"),
            "training_date": stored_meta.get("training_date"),
            "imbalance_strategy": stored_meta.get("imbalance_strategy"),
            "test_metrics_brief": _brief_metrics(stored_meta.get("evaluation_metrics")),
            "validation_metrics_brief": _brief_metrics(stored_meta.get("validation_metrics")),
            "is_active": bool(set_active),
        }

        if set_active:
            for item in manifest["models"]:
                if item.get("scope") == scope:
                    item["is_active"] = False
            manifest["active"][scope] = version

        manifest["models"].append(summary_entry)
        self._write_manifest(manifest)
        return stored_meta

    def list_models(self, scope: Optional[str] = None) -> List[Dict[str, Any]]:
        manifest = self._read_manifest()
        models = manifest.get("models", [])
        if scope:
            models = [m for m in models if m.get("scope") == scope]
        # Return newest first
        return [strip_internal_paths(m) for m in reversed(models)]

    def get_active_version(self, scope: str) -> Optional[str]:
        manifest = self._read_manifest()
        active = manifest.get("active", {}).get(scope)
        return str(active) if active else None

    def get_metadata(self, version: str) -> Optional[Dict[str, Any]]:
        try:
            safe_v = _sanitize_version(version)
        except ValueError:
            return None
        meta_path = self.versions_dir / safe_v / "metadata.json"
        if not meta_path.exists():
            return None
        try:
            raw = json.loads(meta_path.read_text(encoding="utf-8"))
            return strip_internal_paths(raw)
        except Exception:
            return None

    def load_model_version(
        self,
        version: str,
        expected_pipeline_id: Optional[str] = None,
    ) -> Tuple[Optional[Any], Optional[Any], Dict[str, Any], Optional[str]]:
        """
        Load (model, iforest_model, metadata, error_message) for a specific version.
        Validates schema & pipeline compatibility before returning the estimator.
        """
        try:
            safe_v = _sanitize_version(version)
        except ValueError as exc:
            return None, None, {}, str(exc)

        version_dir = self.versions_dir / safe_v
        meta = self.get_metadata(safe_v)
        if not version_dir.exists() or meta is None:
            return None, None, {}, f"Model version '{safe_v}' not found in registry."

        if expected_pipeline_id:
            ok, reason = validate_feature_schema_compatibility(
                meta, expected_pipeline_id=expected_pipeline_id
            )
            if not ok:
                return None, None, meta, f"Incompatible model version '{safe_v}': {reason}"

        model_path = version_dir / "model.joblib"
        if not model_path.exists():
            return None, None, meta, f"Model artifact missing for version '{safe_v}'."

        try:
            model = joblib.load(model_path)
        except Exception as exc:
            return None, None, meta, f"Failed to load model artifact for '{safe_v}': {exc}"

        iforest = None
        if_path = version_dir / "iforest.joblib"
        if if_path.exists():
            try:
                iforest = joblib.load(if_path)
            except Exception:
                iforest = None

        return model, iforest, meta, None


def _brief_metrics(metrics: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not isinstance(metrics, dict):
        return None
    return {
        "accuracy": metrics.get("accuracy"),
        "precision": metrics.get("precision"),
        "recall": metrics.get("recall"),
        "f1_score": metrics.get("f1_score"),
        "pr_auc": metrics.get("pr_auc"),
        "roc_auc": metrics.get("roc_auc"),
    }
