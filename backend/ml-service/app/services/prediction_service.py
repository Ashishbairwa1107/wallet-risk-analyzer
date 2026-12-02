import numpy as np
import pandas as pd

from app.models.model_loader import model_registry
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


def predict_wallet_behavior(request: PredictRequest) -> PredictResponse:
    """
    Perform wallet-level ML inference ONLY when a compatible Ethereum wallet model
    is loaded. Explicitly refuses to misuse the Elliptic Bitcoin transaction-level
    model on Ethereum wallet behavioral aggregates.
    """
    extracted = extract_wallet_feature_vector(
        request.wallet_features, request.graph_edges
    )

    model = model_registry.ethereum_wallet_model
    meta = model_registry.ethereum_wallet_meta

    if model is None:
        return PredictResponse(
            ml_status="ML model unavailable",
            model_available=False,
            prediction=None,
            risk_score=None,
            risk_level=None,
            confidence=None,
            model_version="unavailable",
            extracted_features=extracted,
            explanations=[
                "No trained Ethereum wallet-level model artifact (ethereum_wallet_model.joblib) is present in saved_models/.",
                "Elliptic Bitcoin transaction-level models are intentionally kept isolated and not applied to Ethereum wallet summaries.",
            ],
            message=(
                "ML model unavailable: no trained model compatible with Ethereum wallet behavioral "
                "features is loaded. Use the backend rule-based baseline until a compatible model is trained."
            ),
        )

    expected_cols = meta.get("feature_columns")
    if expected_cols:
        input_df = pd.DataFrame([{col: extracted.get(col, 0.0) for col in expected_cols}])
    else:
        input_df = pd.DataFrame([extracted])

    prob = float(model.predict_proba(input_df)[0][1]) if hasattr(model, "predict_proba") else float(model.predict(input_df)[0])
    risk_score = int(np.clip(round(prob * 100), 0, 100))
    risk_level = _classify_score(risk_score)
    prediction = "suspicious" if risk_score >= 60 else "normal"
    calibrated = bool(meta.get("calibrated", False))

    return PredictResponse(
        ml_status="trained_model",
        model_available=True,
        prediction=prediction,
        risk_score=risk_score,
        risk_level=risk_level,
        confidence=round(prob, 4) if calibrated else None,
        model_version=meta.get("model_version", "1.0"),
        extracted_features=extracted,
        explanations=[
            f"Evaluated using trained wallet model ({meta.get('model_type', 'RandomForestClassifier')})."
        ],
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

    expected_len = int(meta.get("n_features", len(request.features)))
    vector = np.array(request.features[:expected_len], dtype=float).reshape(1, -1)

    illicit_prob = float(rf_model.predict_proba(vector)[0][1])
    pred_label = "illicit" if illicit_prob >= 0.5 else "licit"

    anomaly_score = None
    is_anomaly = None
    if iforest_model is not None:
        anomaly_score = float(round(float(iforest_model.decision_function(vector)[0]), 6))
        is_anomaly = bool(iforest_model.predict(vector)[0] == -1)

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
