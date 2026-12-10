import json
from pathlib import Path
from typing import Any, Dict, Optional
import joblib

SAVED_MODELS_DIR = Path(__file__).resolve().parents[2] / "saved_models"


class ModelRegistry:
    """
    Loads trained Scikit-learn / Joblib models if present on disk.
    Never fabricates or substitutes an untrained heuristic as a trained ML model.
    """

    def __init__(self, models_dir: Path = SAVED_MODELS_DIR) -> None:
        self.models_dir = models_dir
        self.ethereum_wallet_model: Optional[Any] = None
        self.ethereum_wallet_meta: Dict[str, Any] = {}
        self.elliptic_rf_model: Optional[Any] = None
        self.elliptic_iforest_model: Optional[Any] = None
        self.elliptic_meta: Dict[str, Any] = {}
        self.contract_vuln_model: Optional[Any] = None
        self.contract_vuln_meta: Dict[str, Any] = {}
        self.reload()

    def reload(self) -> None:
        self.ethereum_wallet_model = None
        self.ethereum_wallet_meta = {}
        self.elliptic_rf_model = None
        self.elliptic_iforest_model = None
        self.elliptic_meta = {}
        self.contract_vuln_model = None
        self.contract_vuln_meta = {}

        eth_model_path = self.models_dir / "ethereum_wallet_model.joblib"
        eth_meta_path = self.models_dir / "ethereum_wallet_metadata.json"
        if eth_model_path.exists():
            self.ethereum_wallet_model = joblib.load(eth_model_path)
            if eth_meta_path.exists():
                self.ethereum_wallet_meta = json.loads(eth_meta_path.read_text(encoding="utf-8"))

        elliptic_rf_path = self.models_dir / "elliptic_rf_model.joblib"
        elliptic_if_path = self.models_dir / "elliptic_iforest_model.joblib"
        elliptic_meta_path = self.models_dir / "elliptic_metadata.json"

        if elliptic_rf_path.exists():
            self.elliptic_rf_model = joblib.load(elliptic_rf_path)
        if elliptic_if_path.exists():
            self.elliptic_iforest_model = joblib.load(elliptic_if_path)
        if elliptic_meta_path.exists():
            self.elliptic_meta = json.loads(elliptic_meta_path.read_text(encoding="utf-8"))

        contract_model_path = self.models_dir / "contract_vulnerability_model.joblib"
        contract_meta_path = self.models_dir / "contract_vulnerability_metadata.json"
        if contract_model_path.exists():
            self.contract_vuln_model = joblib.load(contract_model_path)
            if contract_meta_path.exists():
                self.contract_vuln_meta = json.loads(contract_meta_path.read_text(encoding="utf-8"))

    def status_summary(self) -> Dict[str, Any]:
        return {
            "ethereum_wallet_model_available": self.ethereum_wallet_model is not None,
            "ethereum_wallet_model_version": self.ethereum_wallet_meta.get("model_version", "unavailable"),
            "elliptic_rf_model_available": self.elliptic_rf_model is not None,
            "elliptic_iforest_available": self.elliptic_iforest_model is not None,
            "elliptic_model_version": self.elliptic_meta.get("model_version", "unavailable"),
            "elliptic_metrics": self.elliptic_meta.get("evaluation_metrics"),
            "contract_vulnerability_model_available": self.contract_vuln_model is not None,
            "contract_vulnerability_model_version": self.contract_vuln_meta.get("model_version", "unavailable"),
            "contract_vulnerability_metrics": self.contract_vuln_meta.get("evaluation_metrics"),
        }


model_registry = ModelRegistry()
