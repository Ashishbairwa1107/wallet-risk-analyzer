import math
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from fastapi import HTTPException

from app.models.model_loader import SHAP_PACKAGE_AVAILABLE, inspect_sklearn_model, model_registry
from app.schemas.explain_schema import (
    ExplainRequest,
    ExplainResponse,
    ExplanationCoverage,
    FeatureContributionItem,
    GlobalExplainabilityResponse,
    GlobalImportanceItem,
)
from app.services.feature_extraction import extract_wallet_feature_vector

if SHAP_PACKAGE_AVAILABLE:
    import shap

DEFAULT_WALLET_FEATURE_COLUMNS: List[str] = [
    "total_transactions",
    "incoming_transactions",
    "outgoing_transactions",
    "incoming_value",
    "outgoing_value",
    "average_transaction_value",
    "max_transaction_value",
    "unique_counterparties",
    "failed_transactions",
    "tx_per_day",
    "pass_through_ratio",
    "rapid_turnaround_count",
    "top_counterparty_share",
    "in_out_tx_ratio",
    "counterparty_diversity_ratio",
    "failed_ratio",
    "value_spike_ratio",
    "graph_node_count",
    "graph_edge_count",
    "graph_density",
    "graph_avg_degree",
]

FEATURE_DISPLAY_NAMES: Dict[str, str] = {
    "total_transactions": "Total Transactions",
    "incoming_transactions": "Incoming Transactions",
    "outgoing_transactions": "Outgoing Transactions",
    "incoming_value": "Incoming Volume",
    "outgoing_value": "Outgoing Volume",
    "average_transaction_value": "Average Transaction Value",
    "max_transaction_value": "Maximum Transaction Value",
    "unique_counterparties": "Unique Counterparties",
    "failed_transactions": "Failed Transactions",
    "tx_per_day": "Transaction Frequency (tx/day)",
    "pass_through_ratio": "Pass-Through Value Ratio",
    "rapid_turnaround_count": "Rapid Turnaround Transfers (<1h)",
    "top_counterparty_share": "Top Counterparty Concentration Share",
    "in_out_tx_ratio": "Outgoing/Incoming Tx Ratio",
    "counterparty_diversity_ratio": "Counterparty Diversity Ratio",
    "failed_ratio": "Failed Transaction Ratio",
    "value_spike_ratio": "Transfer Value Spike Ratio (Max/Avg)",
    "graph_node_count": "Interaction Graph Node Count",
    "graph_edge_count": "Interaction Graph Edge Count",
    "graph_density": "Interaction Graph Density",
    "graph_avg_degree": "Interaction Graph Avg Degree",
}

CAMEL_TO_SNAKE_MAP: Dict[str, str] = {
    "totalTransactions": "total_transactions",
    "incomingTransactions": "incoming_transactions",
    "outgoingTransactions": "outgoing_transactions",
    "incomingValue": "incoming_value",
    "outgoingValue": "outgoing_value",
    "averageTransactionValue": "average_transaction_value",
    "maxTransactionValue": "max_transaction_value",
    "uniqueCounterparties": "unique_counterparties",
    "failedTransactions": "failed_transactions",
    "txPerDay": "tx_per_day",
    "passThroughRatio": "pass_through_ratio",
    "rapidTurnaroundCount": "rapid_turnaround_count",
    "topCounterpartyShare": "top_counterparty_share",
    "inOutTxRatio": "in_out_tx_ratio",
    "counterpartyDiversityRatio": "counterparty_diversity_ratio",
    "failedRatio": "failed_ratio",
    "valueSpikeRatio": "value_spike_ratio",
    "graphNodeCount": "graph_node_count",
    "graphEdgeCount": "graph_edge_count",
    "graphDensity": "graph_density",
    "graphAvgDegree": "graph_avg_degree",
}

TREE_ESTIMATORS = {
    "RandomForestClassifier",
    "ExtraTreesClassifier",
    "DecisionTreeClassifier",
    "GradientBoostingClassifier",
    "HistGradientBoostingClassifier",
    "RandomForestRegressor",
    "GradientBoostingRegressor",
    "XGBClassifier",
    "LGBMClassifier",
    "CatBoostClassifier",
}

LINEAR_ESTIMATORS = {
    "LogisticRegression",
    "SGDClassifier",
    "RidgeClassifier",
    "LinearSVC",
    "Perceptron",
    "PassiveAggressiveClassifier",
}

UNSUPPORTED_XAI_ESTIMATORS = {
    "IsolationForest",
    "OneClassSVM",
    "LocalOutlierFactor",
}


def _to_snake_case(name: str) -> str:
    if name in CAMEL_TO_SNAKE_MAP:
        return CAMEL_TO_SNAKE_MAP[name]
    s1 = re.sub("(.)([A-Z][a-z]+)", r"\1_\2", name)
    return re.sub("([a-z0-9])([A-Z])", r"\1_\2", s1).lower()


def _format_display_name(feature_name: str) -> str:
    if feature_name in FEATURE_DISPLAY_NAMES:
        return FEATURE_DISPLAY_NAMES[feature_name]
    return feature_name.replace("_", " ").strip().title()


def _classify_score(score: int) -> str:
    if score <= 29:
        return "LOW"
    if score <= 59:
        return "MEDIUM"
    if score <= 79:
        return "HIGH"
    return "CRITICAL"


def _normalize_feature_payload(
    request: ExplainRequest,
    expected_cols: List[str],
) -> Tuple[Dict[str, float], ExplanationCoverage]:
    if request.wallet_features is not None:
        raw_extracted = extract_wallet_feature_vector(
            request.wallet_features, request.graph_edges
        )
        normalized = {k: float(v) for k, v in raw_extracted.items()}
        provided_keys = set(normalized.keys())
    elif request.feature_values:
        normalized = {}
        provided_keys = set()
        for raw_key, raw_val in request.feature_values.items():
            snake_key = _to_snake_case(str(raw_key))
            if isinstance(raw_val, bool):
                normalized[snake_key] = float(int(raw_val))
                provided_keys.add(snake_key)
            elif isinstance(raw_val, (int, float)) and not math.isnan(float(raw_val)) and not math.isinf(float(raw_val)):
                normalized[snake_key] = float(raw_val)
                provided_keys.add(snake_key)

        # Deterministically derive standard ratio features if raw counts are available
        total_tx = max(normalized.get("total_transactions", 0.0), 0.0)
        if "in_out_tx_ratio" not in normalized and ("outgoing_transactions" in normalized or "incoming_transactions" in normalized):
            in_tx = normalized.get("incoming_transactions", 0.0)
            out_tx = normalized.get("outgoing_transactions", 0.0)
            normalized["in_out_tx_ratio"] = float(np.round(out_tx / max(in_tx, 1.0), 4))
            provided_keys.add("in_out_tx_ratio")

        if "counterparty_diversity_ratio" not in normalized and "unique_counterparties" in normalized:
            normalized["counterparty_diversity_ratio"] = float(
                np.round(normalized["unique_counterparties"] / max(total_tx, 1.0), 4)
            )
            provided_keys.add("counterparty_diversity_ratio")

        if "failed_ratio" not in normalized and "failed_transactions" in normalized:
            normalized["failed_ratio"] = float(
                np.round(normalized["failed_transactions"] / max(total_tx, 1.0), 4)
            )
            provided_keys.add("failed_ratio")

        if "value_spike_ratio" not in normalized and "max_transaction_value" in normalized and "average_transaction_value" in normalized:
            avg_val = normalized["average_transaction_value"]
            normalized["value_spike_ratio"] = (
                float(np.round(normalized["max_transaction_value"] / max(avg_val, 1e-9), 4))
                if avg_val > 0
                else 0.0
            )
            provided_keys.add("value_spike_ratio")
    else:
        raise HTTPException(
            status_code=400,
            detail="Either wallet_features or feature_values must be supplied for explanation.",
        )

    missing_features = [c for c in expected_cols if c not in provided_keys]
    present_count = len(expected_cols) - len(missing_features)
    extra_ignored = [
        k for k in provided_keys if k not in set(expected_cols)
    ]
    coverage_ratio = round(present_count / max(len(expected_cols), 1), 4)

    ordered_features = {c: float(normalized.get(c, 0.0)) for c in expected_cols}
    coverage = ExplanationCoverage(
        expectedFeatures=len(expected_cols),
        providedFeatures=present_count,
        missingFeatures=missing_features,
        coverageRatio=coverage_ratio,
        extraFeaturesIgnored=sorted(extra_ignored),
        transformedFeatureCount=len(expected_cols),
    )
    return ordered_features, coverage


def _pick_explained_class_index(
    classes: List[Any],
    predicted_class: Any,
    target_class: Optional[Any],
) -> int:
    if not classes:
        return 0
    if target_class is not None:
        for idx, cls in enumerate(classes):
            if cls == target_class or str(cls).lower() == str(target_class).lower():
                return idx
        raise HTTPException(
            status_code=400,
            detail=f"Requested target_class '{target_class}' is not in model classes {classes}.",
        )

    if len(classes) == 2:
        for preferred in (1, "1", "suspicious", "illicit", "high", "high_risk", "fraud"):
            for idx, cls in enumerate(classes):
                if cls == preferred or str(cls).lower() == str(preferred).lower():
                    return idx
        return 1

    # Multiclass: explain the predicted class
    for idx, cls in enumerate(classes):
        if cls == predicted_class or str(cls) == str(predicted_class):
            return idx
    return 0


def _unwrap_pipeline(model: Any, input_df: pd.DataFrame, expected_cols: List[str]) -> Tuple[Any, np.ndarray, List[str], Optional[Any]]:
    """
    Apply exact Pipeline preprocessing steps before the final estimator and return
    (final_estimator, X_transformed_2d, transformed_feature_names, preprocessor_or_none).
    """
    if hasattr(model, "steps") and isinstance(getattr(model, "steps", None), list) and len(model.steps) > 1:
        preprocessor = model[:-1]
        final_estimator = model.steps[-1][1]
        X_trans = preprocessor.transform(input_df)
        if hasattr(X_trans, "toarray"):
            X_trans = X_trans.toarray()
        X_trans = np.asarray(X_trans, dtype=float)

        transformed_names = list(expected_cols)
        if hasattr(preprocessor, "get_feature_names_out"):
            try:
                raw_names = [str(n) for n in preprocessor.get_feature_names_out(expected_cols)]
                if len(raw_names) == X_trans.shape[1]:
                    transformed_names = raw_names
            except Exception:
                pass
        if len(transformed_names) != X_trans.shape[1]:
            transformed_names = [f"transformed_feature_{i}" for i in range(X_trans.shape[1])]
        return final_estimator, X_trans, transformed_names, preprocessor

    return model, input_df, list(expected_cols), None


def _extract_shap_vector_and_base(
    shap_values: Any,
    expected_value: Any,
    class_idx: int,
    n_classes: int,
    n_features: int,
) -> Tuple[np.ndarray, float]:
    """
    Normalize SHAP outputs across TreeExplainer / LinearExplainer / KernelExplainer
    and across SHAP versions (list of 2D arrays vs 3D array vs 2D array).
    """
    if isinstance(shap_values, list):
        chosen = np.asarray(shap_values[class_idx if class_idx < len(shap_values) else 0], dtype=float)
        vec = chosen[0] if chosen.ndim == 2 else chosen.reshape(-1)
    else:
        arr = np.asarray(shap_values, dtype=float)
        if arr.ndim == 3:
            # (n_samples, n_features, n_classes)
            c_idx = class_idx if class_idx < arr.shape[2] else 0
            vec = arr[0, :, c_idx]
        elif arr.ndim == 2:
            vec = arr[0]
        elif arr.ndim == 1:
            vec = arr
        else:
            vec = arr.reshape(-1)[:n_features]

    if isinstance(expected_value, (list, tuple, np.ndarray)):
        ev_arr = np.asarray(expected_value, dtype=float).reshape(-1)
        if ev_arr.size == 0:
            base_val = 0.0
        elif ev_arr.size == 1 or n_classes <= 1:
            base_val = float(ev_arr[0])
        else:
            base_val = float(ev_arr[class_idx if class_idx < ev_arr.size else 0])
    else:
        base_val = float(expected_value)

    return np.asarray(vec, dtype=float).reshape(-1), float(base_val)


def _compute_actual_estimator_output(
    final_estimator: Any,
    X_trans: np.ndarray,
    class_idx: int,
    output_space: str,
    n_classes: int,
) -> float:
    if output_space == "probability" and hasattr(final_estimator, "predict_proba"):
        probs = final_estimator.predict_proba(X_trans)[0]
        return float(probs[class_idx if class_idx < len(probs) else 0])

    if output_space in ("log_odds", "decision_function") and hasattr(final_estimator, "decision_function"):
        df_val = np.asarray(final_estimator.decision_function(X_trans), dtype=float)
        if df_val.ndim == 1:
            raw = float(df_val[0])
            if n_classes == 2 and class_idx == 0:
                return -raw
            return raw
        if df_val.ndim == 2:
            return float(df_val[0, class_idx if class_idx < df_val.shape[1] else 0])

    if hasattr(final_estimator, "predict_proba"):
        p = float(final_estimator.predict_proba(X_trans)[0][class_idx])
        if output_space == "log_odds":
            p_clip = float(np.clip(p, 1e-12, 1.0 - 1e-12))
            return float(np.log(p_clip / (1.0 - p_clip)))
        return p

    return float(final_estimator.predict(X_trans)[0])


def _aggregate_encoded_contributions(
    transformed_names: List[str],
    shap_vec: np.ndarray,
    expected_cols: List[str],
    raw_features: Dict[str, float],
) -> List[Tuple[str, Any, float]]:
    """
    Map transformed feature contributions back to input features when 1-to-1 or
    ColumnTransformer prefix-encoded; otherwise keep transformed feature names
    without fabricating invalid mappings.
    """
    if len(transformed_names) == len(expected_cols):
        # Verify names match or correspond positionally after simple transformers
        result = []
        for idx, col in enumerate(expected_cols):
            result.append((col, raw_features.get(col, 0.0), float(shap_vec[idx])))
        return result

    # Try mapping ColumnTransformer names like "num__tx_per_day" or "cat__network_ethereum"
    grouped: Dict[str, float] = {col: 0.0 for col in expected_cols}
    matched_count = 0
    for t_name, contrib in zip(transformed_names, shap_vec):
        clean = t_name.split("__", 1)[-1]
        matched_col = None
        if clean in grouped:
            matched_col = clean
        else:
            for col in sorted(expected_cols, key=len, reverse=True):
                if clean.startswith(f"{col}_"):
                    matched_col = col
                    break
        if matched_col is not None:
            grouped[matched_col] += float(contrib)
            matched_count += 1

    if matched_count == len(transformed_names):
        return [(col, raw_features.get(col, 0.0), grouped[col]) for col in expected_cols]

    # Unmappable dimensionality reduction (e.g., PCA) -> preserve transformed feature names honestly
    return [(t_name, "transformed", float(contrib)) for t_name, contrib in zip(transformed_names, shap_vec)]


def _build_feature_explanation_text(
    display_name: str,
    feature_value: Any,
    contribution: float,
    direction: str,
    explained_class: Any,
) -> str:
    val_str = f"{feature_value:.4g}" if isinstance(feature_value, float) else str(feature_value)
    if direction == "risk_increasing":
        return (
            f"{display_name} (observed value: {val_str}) moved the model output toward "
            f"class '{explained_class}' (+{contribution:.4f} contribution)."
        )
    if direction == "risk_reducing":
        return (
            f"{display_name} (observed value: {val_str}) moved the model output away from "
            f"class '{explained_class}' ({contribution:.4f} contribution)."
        )
    return (
        f"{display_name} (observed value: {val_str}) had negligible local effect on the model output."
    )


def explain_wallet_prediction(request: ExplainRequest) -> ExplainResponse:
    model, meta = model_registry.get_model_bundle(request.model_scope)
    expected_cols = meta.get("feature_columns") or DEFAULT_WALLET_FEATURE_COLUMNS
    schema_version = meta.get("feature_schema_version", "wallet-features-v1")
    model_version = meta.get("model_version", "unavailable")
    model_name = meta.get("model_type") or (type(model).__name__ if model is not None else "unavailable")

    if model is None:
        return ExplainResponse(
            ml_status="ML model unavailable",
            model_available=False,
            explanation_status="model_unavailable",
            analysis_id=request.analysis_id,
            model_name="unavailable",
            model_version="unavailable",
            model_architecture=None,
            feature_schema_version=schema_version,
            explanation_method="unavailable",
            explainer_type=None,
            explanation_coverage=ExplanationCoverage(
                expectedFeatures=len(expected_cols),
                providedFeatures=0,
                missingFeatures=list(expected_cols),
                coverageRatio=0.0,
                transformedFeatureCount=0,
            ),
            limitations=[
                "No trained Scikit-learn model artifact is loaded in saved_models/.",
                "SHAP explanations require a trained model artifact and cannot be fabricated.",
            ],
            message=(
                f"ML model unavailable for scope '{request.model_scope}'. "
                "Place a trained model artifact in saved_models/ to generate SHAP explanations."
            ),
        )

    if request.model_version and request.model_version not in ("latest", model_version):
        raise HTTPException(
            status_code=409,
            detail=(
                f"Model version mismatch: requested '{request.model_version}', "
                f"but loaded model version is '{model_version}'."
            ),
        )

    if request.feature_schema_version and request.feature_schema_version != schema_version:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Feature schema version mismatch: requested '{request.feature_schema_version}', "
                f"but loaded model expects '{schema_version}'."
            ),
        )

    ordered_features, coverage = _normalize_feature_payload(request, expected_cols)
    input_df = pd.DataFrame([ordered_features], columns=expected_cols)

    inspection = inspect_sklearn_model(model)
    final_estimator_name = inspection["final_estimator"] or type(model).__name__
    if final_estimator_name in UNSUPPORTED_XAI_ESTIMATORS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Model type '{final_estimator_name}' is an unsupervised outlier detector "
                "and is not supported for supervised class-attribution SHAP explanations."
            ),
        )

    # Run the exact prediction pipeline
    classes = inspection["class_labels"] or [0, 1]
    n_classes = len(classes)
    pred_raw = model.predict(input_df)[0]
    predicted_class = pred_raw.item() if hasattr(pred_raw, "item") else pred_raw

    class_probs: Dict[str, float] = {}
    if hasattr(model, "predict_proba"):
        probs = model.predict_proba(input_df)[0]
        for cls, p in zip(classes, probs):
            class_probs[str(cls)] = round(float(p), 6)
        pos_idx = _pick_explained_class_index(classes, predicted_class, target_class=None)
        prob_for_score = float(probs[pos_idx])
    else:
        probs = None
        prob_for_score = float(predicted_class) if isinstance(predicted_class, (int, float)) else 0.5

    explained_idx = _pick_explained_class_index(classes, predicted_class, request.target_class)
    explained_class = classes[explained_idx] if explained_idx < len(classes) else predicted_class

    risk_score = int(np.clip(round(prob_for_score * 100), 0, 100))
    risk_level = _classify_score(risk_score)
    prediction_label = "suspicious" if risk_score >= 60 else "normal"
    if n_classes > 2:
        prediction_label = str(predicted_class)

    calibrated = bool(meta.get("calibrated", False))

    # Unwrap preprocessing pipeline exactly as used during inference
    final_estimator, X_trans, transformed_names, preprocessor = _unwrap_pipeline(
        model, input_df, expected_cols
    )
    coverage.transformedFeatureCount = int(X_trans.shape[1])

    limitations: List[str] = [
        "Feature contributions explain how the model arrived at its prediction. They do not prove that a wallet is fraudulent or establish real-world intent.",
    ]

    bg_raw = meta.get("background_sample")
    X_bg_trans: Optional[np.ndarray] = None
    if isinstance(bg_raw, list) and len(bg_raw) > 0:
        bg_df = pd.DataFrame(
            [{c: float(row.get(c, 0.0)) for c in expected_cols} if isinstance(row, dict) else dict(zip(expected_cols, row)) for row in bg_raw],
            columns=expected_cols,
        )
        if preprocessor is not None:
            bg_t = preprocessor.transform(bg_df)
            X_bg_trans = np.asarray(bg_t.toarray() if hasattr(bg_t, "toarray") else bg_t, dtype=float)
        else:
            X_bg_trans = bg_df

    explanation_method = "unavailable"
    explainer_type = None
    output_space = "probability"
    shap_vec: Optional[np.ndarray] = None
    base_val: Optional[float] = None

    if SHAP_PACKAGE_AVAILABLE:
        try:
            if final_estimator_name in TREE_ESTIMATORS:
                explainer_type = "TreeExplainer"
                explanation_method = "SHAP (TreeExplainer)"
                if X_bg_trans is not None and hasattr(final_estimator, "predict_proba"):
                    explainer = shap.TreeExplainer(
                        final_estimator,
                        data=X_bg_trans,
                        model_output="probability",
                    )
                    output_space = "probability"
                else:
                    explainer = shap.TreeExplainer(final_estimator)
                    # TreeExplainer on GradientBoosting / HistGradientBoosting returns log-odds margin
                    if final_estimator_name in {"GradientBoostingClassifier", "HistGradientBoostingClassifier", "XGBClassifier", "LGBMClassifier"}:
                        output_space = "log_odds"
                    else:
                        output_space = "probability"
                raw_shap = explainer.shap_values(X_trans)
                shap_vec, base_val = _extract_shap_vector_and_base(
                    raw_shap, explainer.expected_value, explained_idx, n_classes, X_trans.shape[1]
                )

            elif final_estimator_name in LINEAR_ESTIMATORS:
                explainer_type = "LinearExplainer"
                explanation_method = "SHAP (LinearExplainer)"
                output_space = "log_odds" if hasattr(final_estimator, "predict_proba") else "decision_function"
                if X_bg_trans is not None:
                    bg_for_linear = X_bg_trans
                else:
                    bg_for_linear = np.zeros((1, X_trans.shape[1]), dtype=float)
                    limitations.append(
                        "LinearExplainer used a zero-baseline in transformed feature space because no training background sample was stored in model metadata."
                    )
                explainer = shap.LinearExplainer(final_estimator, bg_for_linear)
                raw_shap = explainer.shap_values(X_trans)
                shap_vec, base_val = _extract_shap_vector_and_base(
                    raw_shap, explainer.expected_value, explained_idx, n_classes, X_trans.shape[1]
                )

            else:
                # Non-tree, non-linear Scikit-learn estimators (e.g., SVC, MLPClassifier, KNN)
                if X_bg_trans is not None:
                    explainer_type = "KernelExplainer"
                    explanation_method = "SHAP (KernelExplainer)"
                    bg_summary = X_bg_trans[: min(25, len(X_bg_trans))]
                    if hasattr(final_estimator, "predict_proba"):
                        output_space = "probability"
                        explainer = shap.KernelExplainer(final_estimator.predict_proba, bg_summary)
                    else:
                        output_space = "decision_function"
                        explainer = shap.KernelExplainer(final_estimator.decision_function, bg_summary)
                    raw_shap = explainer.shap_values(X_trans, nsamples=min(100, max(32, X_trans.shape[1] * 4)))
                    shap_vec, base_val = _extract_shap_vector_and_base(
                        raw_shap, explainer.expected_value, explained_idx, n_classes, X_trans.shape[1]
                    )
        except Exception as exc:
            limitations.append(f"SHAP {explainer_type or 'explainer'} fallback triggered: {exc}")
            shap_vec = None
            base_val = None

    # Model-compatible Perturbation Sensitivity fallback if SHAP could not run (e.g. Kernel without background)
    if shap_vec is None:
        explainer_type = "PerturbationSensitivity"
        explanation_method = "Perturbation Sensitivity (SHAP Unavailable/Unsupported)"
        output_space = "probability" if hasattr(final_estimator, "predict_proba") else "decision_function"
        baseline_vec = (
            np.mean(np.asarray(X_bg_trans, dtype=float), axis=0)
            if X_bg_trans is not None
            else np.zeros(X_trans.shape[1], dtype=float)
        )
        X_trans_arr = X_trans.to_numpy(dtype=float) if isinstance(X_trans, pd.DataFrame) else np.asarray(X_trans, dtype=float)
        base_input = (
            pd.DataFrame([baseline_vec], columns=transformed_names)
            if isinstance(X_trans, pd.DataFrame)
            else baseline_vec.reshape(1, -1)
        )
        base_val = _compute_actual_estimator_output(
            final_estimator, base_input, explained_idx, output_space, n_classes
        )
        full_out = _compute_actual_estimator_output(
            final_estimator, X_trans, explained_idx, output_space, n_classes
        )
        raw_diffs = np.zeros(X_trans.shape[1], dtype=float)
        for idx in range(X_trans.shape[1]):
            perturbed = X_trans_arr.copy()
            perturbed[0, idx] = baseline_vec[idx]
            pert_input = (
                pd.DataFrame(perturbed, columns=transformed_names)
                if isinstance(X_trans, pd.DataFrame)
                else perturbed
            )
            without_feat = _compute_actual_estimator_output(
                final_estimator, pert_input, explained_idx, output_space, n_classes
            )
            raw_diffs[idx] = full_out - without_feat
        shap_vec = raw_diffs
        limitations.append(
            "Single-feature perturbation sensitivity measures marginal leave-one-out impact rather than Shapley game-theoretic allocation."
        )

    actual_output = _compute_actual_estimator_output(
        final_estimator, X_trans, explained_idx, output_space, n_classes
    )
    reconstructed = float(base_val + float(np.sum(shap_vec)))
    additivity_error = abs(reconstructed - actual_output)
    additivity_verified = bool(
        explanation_method.startswith("SHAP") and additivity_error < 1e-3
    )

    if output_space != "probability":
        limitations.append(
            f"SHAP base value and contributions are computed in {output_space} space (not directly additive to the 0–100 risk score)."
        )
    else:
        limitations.append(
            "SHAP contributions reconstruct the model class probability (0–1), which scales monotonically to the 0–100 risk score."
        )

    mapped = _aggregate_encoded_contributions(
        transformed_names, shap_vec, expected_cols, ordered_features
    )
    total_abs = sum(abs(c) for _, _, c in mapped) or 1e-12

    sorted_items = sorted(mapped, key=lambda item: abs(item[2]), reverse=True)
    contributions: List[FeatureContributionItem] = []
    for rank_idx, (fname, fval, cval) in enumerate(sorted_items, start=1):
        if cval > 1e-9:
            direction = "risk_increasing"
        elif cval < -1e-9:
            direction = "risk_reducing"
        else:
            direction = "neutral"

        disp = _format_display_name(fname)
        contributions.append(
            FeatureContributionItem(
                rank=rank_idx,
                featureName=fname,
                displayName=disp,
                featureValue=round(fval, 6) if isinstance(fval, float) else fval,
                contributionValue=round(float(cval), 6),
                absContribution=round(abs(float(cval)), 6),
                direction=direction,
                relativeImportance=round(abs(float(cval)) / total_abs, 4),
                explanation=_build_feature_explanation_text(
                    disp, fval, float(cval), direction, explained_class
                ),
            )
        )

    top_risk = [c for c in contributions if c.direction == "risk_increasing"][:8]
    risk_reducing = [c for c in contributions if c.direction == "risk_reducing"][:8]

    return ExplainResponse(
        ml_status="trained_model",
        model_available=True,
        explanation_status="success",
        analysis_id=request.analysis_id,
        model_name=str(model_name),
        model_version=str(model_version),
        model_architecture=inspection["architecture"],
        feature_schema_version=str(schema_version),
        explanation_method=explanation_method,
        explainer_type=explainer_type,
        predicted_class=predicted_class,
        explained_class=explained_class,
        class_labels=classes,
        class_probabilities=class_probs,
        prediction=prediction_label,
        risk_score=risk_score,
        risk_level=risk_level,
        confidence=round(prob_for_score, 4) if calibrated else None,
        base_value=round(float(base_val), 6),
        model_output=round(float(actual_output), 6),
        reconstructed_output=round(float(reconstructed), 6),
        additivity_verified=additivity_verified,
        additivity_error=round(float(additivity_error), 8),
        output_space=output_space,
        feature_contributions=contributions,
        top_risk_factors=top_risk,
        risk_reducing_factors=risk_reducing,
        explanation_coverage=coverage,
        extracted_features=ordered_features,
        limitations=limitations,
        message=f"Local explanation generated using {explanation_method} on {inspection['architecture']}.",
    )


def get_global_model_importance(model_scope: str = "ethereum_wallet") -> GlobalExplainabilityResponse:
    model, meta = model_registry.get_model_bundle(model_scope)
    expected_cols = meta.get("feature_columns") or DEFAULT_WALLET_FEATURE_COLUMNS
    schema_version = meta.get("feature_schema_version", "wallet-features-v1")
    model_version = meta.get("model_version", "unavailable")

    if model is None:
        return GlobalExplainabilityResponse(
            model_available=False,
            model_scope=model_scope,
            model_name="unavailable",
            model_version="unavailable",
            model_architecture=None,
            feature_schema_version=schema_version,
            dataset_name=meta.get("dataset"),
            training_date=meta.get("training_date"),
            importance_method="unavailable",
            shap_summary_supported=False,
            evaluation_metrics=None,
            global_importance=[],
            limitations=[
                f"No trained ML model artifact is loaded for scope '{model_scope}'.",
                "Global feature importance cannot be computed from a single wallet prediction and requires a trained model artifact.",
            ],
            message=f"ML model unavailable for scope '{model_scope}'.",
        )

    inspection = inspect_sklearn_model(model)
    final_estimator = model.steps[-1][1] if inspection["has_pipeline"] else model
    final_name = inspection["final_estimator"] or type(model).__name__
    preprocessor = model[:-1] if inspection["has_pipeline"] else None

    limitations: List[str] = [
        "Global importance summarizes overall model feature reliance across the evaluation dataset, not why an individual wallet received its specific score.",
    ]

    # 1. Prefer precomputed or evaluation-dataset SHAP summary
    eval_rows = meta.get("evaluation_sample") or meta.get("background_sample")
    precomputed_shap = meta.get("global_shap_importance")
    global_items: List[GlobalImportanceItem] = []
    shap_summary_points: List[Dict[str, Any]] = []
    feature_distributions: Dict[str, Any] = meta.get("feature_distributions") or {}
    importance_method = "Intrinsic Model Importance"
    shap_summary_supported = False

    if isinstance(precomputed_shap, list) and len(precomputed_shap) > 0:
        importance_method = "Precomputed Mean |SHAP| (Evaluation Dataset)"
        shap_summary_supported = True
        sorted_pre = sorted(precomputed_shap, key=lambda x: abs(float(x.get("meanAbsShap", 0.0))), reverse=True)
        total_imp = sum(abs(float(x.get("meanAbsShap", 0.0))) for x in sorted_pre) or 1e-12
        for rank_idx, item in enumerate(sorted_pre, start=1):
            val = float(item.get("meanAbsShap", 0.0))
            fname = str(item.get("featureName"))
            global_items.append(
                GlobalImportanceItem(
                    rank=rank_idx,
                    featureName=fname,
                    displayName=_format_display_name(fname),
                    importanceValue=round(val, 6),
                    meanAbsShap=round(val, 6),
                    relativeImportance=round(val / total_imp, 4),
                    directionHint=item.get("directionHint"),
                )
            )
    elif isinstance(eval_rows, list) and len(eval_rows) >= 5 and SHAP_PACKAGE_AVAILABLE:
        eval_df = pd.DataFrame(
            [{c: float(row.get(c, 0.0)) for c in expected_cols} if isinstance(row, dict) else dict(zip(expected_cols, row)) for row in eval_rows],
            columns=expected_cols,
        )
        if not feature_distributions:
            for col in expected_cols:
                series = eval_df[col]
                feature_distributions[col] = {
                    "mean": round(float(series.mean()), 4),
                    "std": round(float(series.std(ddof=0)), 4),
                    "min": round(float(series.min()), 4),
                    "median": round(float(series.median()), 4),
                    "max": round(float(series.max()), 4),
                }

        X_eval_t = preprocessor.transform(eval_df) if preprocessor is not None else eval_df.to_numpy(dtype=float)
        if hasattr(X_eval_t, "toarray"):
            X_eval_t = X_eval_t.toarray()
        X_eval_t = np.asarray(X_eval_t, dtype=float)

        try:
            classes = inspection["class_labels"] or [0, 1]
            pos_idx = _pick_explained_class_index(classes, classes[-1], None)
            if final_name in TREE_ESTIMATORS:
                exp = shap.TreeExplainer(final_estimator)
                sv = exp.shap_values(X_eval_t)
                importance_method = "Mean |SHAP| via TreeExplainer (Evaluation Sample)"
                shap_summary_supported = True
            elif final_name in LINEAR_ESTIMATORS:
                exp = shap.LinearExplainer(final_estimator, X_eval_t)
                sv = exp.shap_values(X_eval_t)
                importance_method = "Mean |SHAP| via LinearExplainer (Evaluation Sample)"
                shap_summary_supported = True
            else:
                sv = None

            if sv is not None:
                if isinstance(sv, list):
                    mat = np.asarray(sv[pos_idx if pos_idx < len(sv) else 0], dtype=float)
                else:
                    arr = np.asarray(sv, dtype=float)
                    mat = arr[:, :, pos_idx] if arr.ndim == 3 else arr

                if mat.shape[1] == len(expected_cols):
                    mean_abs = np.mean(np.abs(mat), axis=0)
                    total_imp = float(np.sum(mean_abs)) or 1e-12
                    order = np.argsort(mean_abs)[::-1]
                    for rank_idx, col_idx in enumerate(order, start=1):
                        fname = expected_cols[int(col_idx)]
                        m_val = float(mean_abs[int(col_idx)])
                        global_items.append(
                            GlobalImportanceItem(
                                rank=rank_idx,
                                featureName=fname,
                                displayName=_format_display_name(fname),
                                importanceValue=round(m_val, 6),
                                meanAbsShap=round(m_val, 6),
                                relativeImportance=round(m_val / total_imp, 4),
                            )
                        )
                    # Build compact summary points for top 8 features
                    for col_idx in order[:8]:
                        fname = expected_cols[int(col_idx)]
                        for row_i in range(min(30, mat.shape[0])):
                            shap_summary_points.append(
                                {
                                    "featureName": fname,
                                    "displayName": _format_display_name(fname),
                                    "featureValue": round(float(eval_df.iloc[row_i, int(col_idx)]), 4),
                                    "shapValue": round(float(mat[row_i, int(col_idx)]), 6),
                                }
                            )
        except Exception as exc:
            limitations.append(f"Evaluation-sample SHAP summary failed, falling back to model intrinsic weights: {exc}")

    # 2. Fallback to model-intrinsic global weights (never fabricated, never single-sample)
    if not global_items:
        raw_weights: Optional[np.ndarray] = None
        if hasattr(final_estimator, "feature_importances_"):
            raw_weights = np.asarray(final_estimator.feature_importances_, dtype=float)
            importance_method = f"Intrinsic {final_name} Feature Importances (Gini/Split)"
        elif hasattr(final_estimator, "coef_"):
            coef = np.asarray(final_estimator.coef_, dtype=float)
            raw_weights = np.mean(np.abs(coef), axis=0) if coef.ndim > 1 else np.abs(coef)
            importance_method = f"Intrinsic {final_name} |Coefficient| Magnitudes"

        if raw_weights is not None and raw_weights.size == len(expected_cols):
            total_w = float(np.sum(raw_weights)) or 1e-12
            order = np.argsort(raw_weights)[::-1]
            for rank_idx, col_idx in enumerate(order, start=1):
                fname = expected_cols[int(col_idx)]
                w_val = float(raw_weights[int(col_idx)])
                global_items.append(
                    GlobalImportanceItem(
                        rank=rank_idx,
                        featureName=fname,
                        displayName=_format_display_name(fname),
                        importanceValue=round(w_val, 6),
                        meanAbsShap=None,
                        relativeImportance=round(w_val / total_w, 4),
                    )
                )
        else:
            limitations.append(
                "No stored evaluation sample or intrinsic feature_importances_/coef_ attribute is available on this model."
            )

    return GlobalExplainabilityResponse(
        model_available=True,
        model_scope=model_scope,
        model_name=str(meta.get("model_type") or final_name),
        model_version=str(model_version),
        model_architecture=inspection["architecture"],
        feature_schema_version=str(schema_version),
        dataset_name=meta.get("dataset"),
        training_date=meta.get("training_date"),
        importance_method=importance_method,
        shap_summary_supported=shap_summary_supported,
        evaluation_metrics=meta.get("evaluation_metrics"),
        global_importance=global_items,
        feature_distributions=feature_distributions,
        shap_summary_points=shap_summary_points,
        limitations=limitations,
        message=f"Global model explainability retrieved via {importance_method}.",
    )
