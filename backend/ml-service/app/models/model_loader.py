import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import joblib

from app.models.registry_store import SAVED_MODELS_DIR, VersionedModelRegistryStore
from app.schemas.feature_schemas import (
    PIPELINE_BITCOIN_ELLIPTIC,
    PIPELINE_ETHEREUM_WALLET,
    validate_feature_schema_compatibility,
)

try:
    import shap  # noqa: F401
    SHAP_PACKAGE_AVAILABLE = True
except Exception:
    SHAP_PACKAGE_AVAILABLE = False


def inspect_sklearn_model(model: Any) -> Dict[str, Any]:
    """
    Inspect a loaded Scikit-learn estimator or Pipeline to report its architecture,
    preprocessing steps, final estimator class, and class labels.
    """
    if model is None:
        return {
            "available": False,
            "architecture": None,
            "final_estimator": None,
            "has_pipeline": False,
            "preprocessing_steps": [],
            "class_labels": [],
            "supports_predict_proba": False,
        }

    has_pipeline = hasattr(model, "steps") and isinstance(getattr(model, "steps", None), list)
    if has_pipeline:
        step_names = [f"{name}:{type(est).__name__}" for name, est in model.steps]
        preprocessing_steps = [type(est).__name__ for _, est in model.steps[:-1]]
        final_estimator = model.steps[-1][1]
        architecture = f"Pipeline({' -> '.join(step_names)})"
    else:
        preprocessing_steps = []
        final_estimator = model
        architecture = type(model).__name__

    raw_classes = getattr(model, "classes_", getattr(final_estimator, "classes_", None))
    class_labels: List[Any] = []
    if raw_classes is not None:
        class_labels = [c.item() if hasattr(c, "item") else c for c in list(raw_classes)]

    return {
        "available": True,
        "architecture": architecture,
        "final_estimator": type(final_estimator).__name__,
        "has_pipeline": has_pipeline,
        "preprocessing_steps": preprocessing_steps,
        "class_labels": class_labels,
        "supports_predict_proba": hasattr(model, "predict_proba"),
    }


class ModelRegistry:
    """
    Loads trained Scikit-learn / Joblib models if present on disk.
    Never fabricates or substitutes an untrained heuristic as a trained ML model.
    """

    def __init__(self, models_dir: Path = SAVED_MODELS_DIR) -> None:
        self.models_dir = Path(models_dir)
        self.store = VersionedModelRegistryStore(models_dir=self.models_dir)
        self.ethereum_wallet_model: Optional[Any] = None
        self.ethereum_wallet_meta: Dict[str, Any] = {}
        self.elliptic_rf_model: Optional[Any] = None
        self.elliptic_iforest_model: Optional[Any] = None
        self.elliptic_meta: Dict[str, Any] = {}
        self.contract_vuln_model: Optional[Any] = None
        self.contract_vuln_meta: Dict[str, Any] = {}
        self.load_errors: Dict[str, str] = {}
        self.reload()

    def _load_json(self, path: Path, key: str) -> Dict[str, Any]:
        if not path.exists():
            return {}
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            self.load_errors[key] = f"Failed to parse metadata JSON ({path.name}): {exc}"
            return {}

    def _load_joblib_safe(self, path: Path, key: str) -> Optional[Any]:
        if not path.exists():
            return None
        try:
            return joblib.load(path)
        except Exception as exc:
            self.load_errors[key] = f"Failed to load model artifact ({path.name}): {exc}"
            return None

    def reload(self) -> None:
        self.store = VersionedModelRegistryStore(models_dir=self.models_dir)
        self.ethereum_wallet_model = None
        self.ethereum_wallet_meta = {}
        self.elliptic_rf_model = None
        self.elliptic_iforest_model = None
        self.elliptic_meta = {}
        self.contract_vuln_model = None
        self.contract_vuln_meta = {}
        self.load_errors = {}

        # 1. Load Ethereum wallet model (versioned registry first, legacy path fallback)
        active_eth = self.store.get_active_version("ethereum_wallet")
        if active_eth:
            m, _, meta, err = self.store.load_model_version(
                active_eth, expected_pipeline_id=PIPELINE_ETHEREUM_WALLET
            )
            if err:
                self.load_errors["ethereum_wallet_model"] = err
            else:
                self.ethereum_wallet_model = m
                self.ethereum_wallet_meta = meta
        else:
            eth_model_path = self.models_dir / "ethereum_wallet_model.joblib"
            eth_meta_path = self.models_dir / "ethereum_wallet_metadata.json"
            if eth_model_path.exists():
                candidate_meta = self._load_json(eth_meta_path, "ethereum_wallet_metadata")
                ok, reason = validate_feature_schema_compatibility(
                    candidate_meta, expected_pipeline_id=PIPELINE_ETHEREUM_WALLET
                )
                if not ok:
                    self.load_errors["ethereum_wallet_model"] = reason
                else:
                    self.ethereum_wallet_model = self._load_joblib_safe(
                        eth_model_path, "ethereum_wallet_model"
                    )
                    self.ethereum_wallet_meta = candidate_meta

        # 2. Load Elliptic Bitcoin model (versioned registry first, legacy path fallback)
        active_elliptic = self.store.get_active_version("elliptic")
        if active_elliptic:
            m, if_m, meta, err = self.store.load_model_version(
                active_elliptic, expected_pipeline_id=PIPELINE_BITCOIN_ELLIPTIC
            )
            if err:
                self.load_errors["elliptic_rf_model"] = err
                self.elliptic_meta = meta
            else:
                self.elliptic_rf_model = m
                self.elliptic_iforest_model = if_m
                self.elliptic_meta = meta
        else:
            elliptic_rf_path = self.models_dir / "elliptic_rf_model.joblib"
            elliptic_if_path = self.models_dir / "elliptic_iforest_model.joblib"
            elliptic_meta_path = self.models_dir / "elliptic_metadata.json"
            candidate_meta = self._load_json(elliptic_meta_path, "elliptic_metadata")
            if elliptic_rf_path.exists():
                ok, reason = validate_feature_schema_compatibility(
                    candidate_meta, expected_pipeline_id=PIPELINE_BITCOIN_ELLIPTIC
                )
                if not ok:
                    self.load_errors["elliptic_rf_model"] = reason
                else:
                    self.elliptic_rf_model = self._load_joblib_safe(
                        elliptic_rf_path, "elliptic_rf_model"
                    )
            if elliptic_if_path.exists() and "elliptic_rf_model" not in self.load_errors:
                self.elliptic_iforest_model = self._load_joblib_safe(
                    elliptic_if_path, "elliptic_iforest_model"
                )
            self.elliptic_meta = candidate_meta

        # 3. Load Smart Contract model (isolated)
        contract_model_path = self.models_dir / "contract_vulnerability_model.joblib"
        contract_meta_path = self.models_dir / "contract_vulnerability_metadata.json"
        if contract_model_path.exists():
            self.contract_vuln_model = self._load_joblib_safe(
                contract_model_path, "contract_vulnerability_model"
            )
            self.contract_vuln_meta = self._load_json(
                contract_meta_path, "contract_vulnerability_metadata"
            )

    def get_model_bundle(self, scope: str = "ethereum_wallet") -> Tuple[Optional[Any], Dict[str, Any]]:
        if scope == "elliptic":
            return self.elliptic_rf_model, self.elliptic_meta
        if scope == "contract":
            return self.contract_vuln_model, self.contract_vuln_meta
        return self.ethereum_wallet_model, self.ethereum_wallet_meta

    def status_summary(self) -> Dict[str, Any]:
        eth_inspection = inspect_sklearn_model(self.ethereum_wallet_model)
        elliptic_inspection = inspect_sklearn_model(self.elliptic_rf_model)

        return {
            "ethereum_wallet_model_available": self.ethereum_wallet_model is not None,
            "ethereum_wallet_model_version": self.ethereum_wallet_meta.get("model_version", "unavailable"),
            "ethereum_wallet_model_architecture": eth_inspection["architecture"],
            "ethereum_wallet_feature_schema_version": self.ethereum_wallet_meta.get(
                "feature_schema_version", "wallet-features-v1"
            ),
            "ethereum_wallet_metrics": self.ethereum_wallet_meta.get("evaluation_metrics"),
            "ethereum_wallet_dataset": self.ethereum_wallet_meta.get("dataset"),
            "elliptic_rf_model_available": self.elliptic_rf_model is not None,
            "elliptic_iforest_available": self.elliptic_iforest_model is not None,
            "elliptic_model_version": self.elliptic_meta.get("model_version", "unavailable"),
            "elliptic_model_architecture": elliptic_inspection["architecture"],
            "elliptic_pipeline_id": self.elliptic_meta.get("pipeline_id", PIPELINE_BITCOIN_ELLIPTIC),
            "elliptic_feature_schema_version": self.elliptic_meta.get("feature_schema_version"),
            "elliptic_metrics": self.elliptic_meta.get("evaluation_metrics"),
            "elliptic_dataset_checksum": self.elliptic_meta.get("dataset_checksum_sha256"),
            "registered_model_versions": len(self.store.list_models()),
            "training_date": self.ethereum_wallet_meta.get("training_date")
            or self.elliptic_meta.get("training_date"),
            "contract_vulnerability_model_available": self.contract_vuln_model is not None,
            "contract_vulnerability_model_version": self.contract_vuln_meta.get("model_version", "unavailable"),
            "contract_vulnerability_metrics": self.contract_vuln_meta.get("evaluation_metrics"),
            "shap_available": SHAP_PACKAGE_AVAILABLE,
            "global_explainability_available": bool(
                self.ethereum_wallet_model is not None or self.elliptic_rf_model is not None
            ),
            "load_errors": self.load_errors,
        }


model_registry = ModelRegistry()
