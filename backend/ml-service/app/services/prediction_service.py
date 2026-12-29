from typing import Any, List
import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.models.model_loader import model_registry
from app.schemas.feature_schemas import (
    PIPELINE_BITCOIN_ELLIPTIC,
    PIPELINE_ETHEREUM_WALLET,
    validate_feature_schema_compatibility,
)
from app.schemas.prediction_schema import (
    EllipticPredictResponse,
    EllipticTransactionRequest,
    PredictRequest,
    PredictResponse,
)
from app.services.feature_extraction import extract_wallet_feature_vector


def _classify_score(score: int) -> str:
    if score <= 29:
        return "LOW"
    if score <= 59:
        return "MEDIUM"
    if score <= 79:
        return "HIGH"
    return "CRITICAL"


def _resolve_positive_class_index(classes: List[Any]) -> int:
    if not classes:
        return 0
    for preferred in (1, "1", "suspicious", "illicit", "high", "high_risk", "fraud"):
        for idx, cls in enumerate(classes):
            if cls == preferred or str(cls).lower() == str(preferred).lower():
                return idx
    return 1 if len(classes) > 1 else 0


def _extract_model_classes(model: Any) -> List[Any]:
    final_est = model.steps[-1][1] if hasattr(model, "steps") and model.steps else model
    raw_classes = getattr(model, "classes_", getattr(final_est, "classes_", None))
    if raw_classes is None:
        return []
    return [c.item() if hasattr(c, "item") else c for c in list(raw_classes)]


def predict_wallet_behavior(request: PredictRequest) -> PredictResponse:
    """
    Perform wallet-level ML inference ONLY when a compatible Ethereum wallet model
    is loaded. Explicitly refuses to misuse the Elliptic Bitcoin transaction-level
    model on Ethereum wallet behavioral aggregates.
    """
    blockchain = (request.blockchain or "ethereum").strip().lower()
    if blockchain == "bitcoin":
        raise HTTPException(
            status_code=422,
            detail=(
                "Use POST /predict/elliptic with Elliptic Bitcoin transaction feature vectors "
                "for Bitcoin transaction classification."
            ),
        )

    extracted = extract_wallet_feature_vector(
        request.wallet_features, request.graph_edges
    )

    model = model_registry.ethereum_wallet_model
    meta = model_registry.ethereum_wallet_meta

    if model is None:
        load_err = model_registry.load_errors.get("ethereum_wallet_model")
        explanations = [
            "No trained Ethereum wallet-level model artifact (ethereum_wallet_model.joblib) is present in saved_models/.",
            "Elliptic Bitcoin transaction-level models are intentionally kept isolated and not applied to Ethereum wallet summaries.",
        ]
        if load_err:
            explanations.append(f"Artifact load error: {load_err}")

        return PredictResponse(
            ml_status="ML model unavailable",
            model_available=False,
            prediction=None,
            risk_score=None,
            risk_level=None,
            confidence=None,
            calibrated=False,
            model_version="unavailable",
            model_scope="ethereum_wallet",
            extracted_features=extracted,
            explanations=explanations,
            message=(
                "ML model unavailable: no trained model compatible with Ethereum wallet behavioral "
                "features is loaded. Use the backend rule-based baseline until a compatible model is trained."
            ),
        )

    ok, compat_reason = validate_feature_schema_compatibility(
        meta, expected_pipeline_id=PIPELINE_ETHEREUM_WALLET
    )
    if not ok:
        raise HTTPException(
            status_code=409,
            detail=f"Incompatible Ethereum wallet model loaded: {compat_reason}",
        )

    expected_cols = meta.get("feature_columns")
    if expected_cols:
        missing_cols = [col for col in expected_cols if col not in extracted]
        input_df = pd.DataFrame(
            [{col: float(extracted.get(col, 0.0)) for col in expected_cols}],
            columns=expected_cols,
        )
    else:
        missing_cols = []
        input_df = pd.DataFrame([extracted])

    try:
        classes = _extract_model_classes(model)
        if hasattr(model, "predict_proba"):
            probs = model.predict_proba(input_df)[0]
            pos_idx = _resolve_positive_class_index(classes)
            prob = float(probs[pos_idx if pos_idx < len(probs) else 0])
        else:
            raw_pred = model.predict(input_df)[0]
            prob = float(raw_pred) if isinstance(raw_pred, (int, float, np.number)) else 0.0
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Model inference failed on provided feature schema: {exc}",
        ) from exc

    prob = float(np.clip(prob, 0.0, 1.0))
    risk_score = int(np.clip(round(prob * 100), 0, 100))
    risk_level = _classify_score(risk_score)
    prediction = "suspicious" if risk_score >= 60 else "normal"
    calibrated = bool(meta.get("calibrated", False))

    explanations = [
        f"Evaluated using trained wallet model ({meta.get('model_type', type(model).__name__)}).",
    ]
    if missing_cols:
        explanations.append(
            f"Note: {len(missing_cols)} expected model feature(s) were not provided and defaulted to 0.0: {', '.join(missing_cols[:5])}."
        )
    if not calibrated:
        explanations.append(
            "Model probability output is uncalibrated; score (0–100) should be interpreted as a relative risk indicator, not a calibrated probability."
        )

    return PredictResponse(
        ml_status="trained_model",
        model_available=True,
        prediction=prediction,
        risk_score=risk_score,
        risk_level=risk_level,
        confidence=round(prob, 4) if calibrated else None,
        calibrated=calibrated,
        model_version=meta.get("model_version", "1.0"),
        model_scope="ethereum_wallet",
        extracted_features=extracted,
        explanations=explanations,
        message="Prediction computed by trained wallet behavioral ML model.",
    )


def predict_elliptic_transaction(request: EllipticTransactionRequest) -> EllipticPredictResponse:
    """
    Execute transaction-level inference on Elliptic Bitcoin Dataset feature vectors.
    """
    rf_model = model_registry.elliptic_rf_model
    iforest_model = model_registry.elliptic_iforest_model
    meta = model_registry.elliptic_meta

    if rf_model is None:
        return EllipticPredictResponse(
            ml_status="ML model unavailable",
            model_available=False,
            model_version="unavailable",
            message=(
                "ML model unavailable: elliptic_rf_model.joblib was not found in saved_models/. "
                "Run training/train_elliptic.py against the Elliptic Bitcoin Dataset first."
            ),
        )

    ok, compat_reason = validate_feature_schema_compatibility(
        meta, expected_pipeline_id=PIPELINE_BITCOIN_ELLIPTIC
    )
    if not ok:
        raise HTTPException(
            status_code=409,
            detail=f"Incompatible Elliptic model loaded: {compat_reason}",
        )

    expected_cols = meta.get("feature_columns")
    expected_len = int(meta.get("n_features", len(expected_cols) if expected_cols else len(request.features)))
    if len(request.features) < expected_len:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Expected {expected_len} Elliptic feature values for model "
                f"'{meta.get('model_version', 'unknown')}', received {len(request.features)}."
            ),
        )

    if expected_cols and len(expected_cols) == expected_len:
        model_input: Any = pd.DataFrame(
            [dict(zip(expected_cols, [float(v) for v in request.features[:expected_len]]))],
            columns=expected_cols,
        )
    else:
        model_input = np.array(request.features[:expected_len], dtype=float).reshape(1, -1)

    try:
        classes = _extract_model_classes(rf_model)
        probs = rf_model.predict_proba(model_input)[0]
        pos_idx = _resolve_positive_class_index(classes)
        illicit_prob = float(probs[pos_idx if pos_idx < len(probs) else 0])
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Elliptic model inference failed: {exc}",
        ) from exc

    pred_label = "illicit" if illicit_prob >= 0.5 else "licit"

    anomaly_score = None
    is_anomaly = None
    if iforest_model is not None:
        anomaly_score = float(round(float(iforest_model.decision_function(model_input)[0]), 6))
        is_anomaly = bool(iforest_model.predict(model_input)[0] == -1)

    return EllipticPredictResponse(
        ml_status="trained_model",
        model_available=True,
        prediction=pred_label,
        illicit_probability=round(illicit_prob, 4),
        anomaly_score=anomaly_score,
        is_anomaly=is_anomaly,
        model_version=meta.get("model_version", "elliptic-rf-1.0"),
        message="Transaction-level prediction produced by Elliptic-trained Random Forest model.",
    )
