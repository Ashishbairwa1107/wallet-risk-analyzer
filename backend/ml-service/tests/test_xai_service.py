import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingClassifier, IsolationForest, RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC

from app.main import app
from app.models.model_loader import model_registry
from app.services.xai_service import DEFAULT_WALLET_FEATURE_COLUMNS

client = TestClient(app)


def _make_synthetic_dataset(n_samples: int = 80, multiclass: bool = False, seed: int = 42):
    rng = np.random.RandomState(seed)
    X = pd.DataFrame(
        {
            col: rng.uniform(0.0, 10.0, size=n_samples)
            for col in DEFAULT_WALLET_FEATURE_COLUMNS
        }
    )
    # Deterministic separable target for testing real Scikit-learn models
    signal = 0.6 * X["tx_per_day"] + 0.5 * X["pass_through_ratio"] - 0.4 * X["unique_counterparties"]
    if multiclass:
        q1, q2 = np.quantile(signal, [0.33, 0.66])
        y = np.where(signal < q1, "low", np.where(signal < q2, "medium", "high"))
    else:
        y = (signal > np.median(signal)).astype(int)
    return X, y


@pytest.fixture(autouse=True)
def reset_registry():
    yield
    model_registry.reload()


def test_explain_reports_unavailable_when_no_model_loaded():
    payload = {
        "analysis_id": "test-anl-1",
        "wallet_features": {
            "total_transactions": 50,
            "incoming_transactions": 25,
            "outgoing_transactions": 25,
            "average_transaction_value": 1.2,
            "unique_counterparties": 10,
            "tx_per_day": 5.0,
        },
        "blockchain": "ethereum",
    }
    res = client.post("/ml/explain", json=payload)
    assert res.status_code == 200
    body = res.json()
    assert body["model_available"] is False
    assert body["explanation_status"] == "model_unavailable"
    assert body["explanation_method"] == "unavailable"
    assert body["feature_contributions"] == []


def test_global_importance_reports_unavailable_when_no_model_loaded():
    res = client.get("/ml/global-importance")
    assert res.status_code == 200
    body = res.json()
    assert body["model_available"] is False
    assert body["global_importance"] == []


def test_tree_explainer_random_forest_additivity_and_prediction_consistency():
    X, y = _make_synthetic_dataset(n_samples=60, multiclass=False)
    rf = RandomForestClassifier(n_estimators=20, max_depth=4, random_state=42)
    rf.fit(X, y)

    model_registry.ethereum_wallet_model = rf
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-rf-v1",
        "model_type": "RandomForestClassifier",
        "feature_schema_version": "wallet-features-v1",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "calibrated": True,
        "dataset": "Test Behavioral Dataset",
        "training_date": "2026-12-01",
        "evaluation_metrics": {"f1_score": 0.91, "pr_auc": 0.94},
        "evaluation_sample": X.head(20).to_dict(orient="records"),
    }

    wallet_payload = {
        "wallet_features": {
            "total_transactions": 120,
            "incoming_transactions": 60,
            "outgoing_transactions": 60,
            "incoming_value": 25.0,
            "outgoing_value": 24.5,
            "average_transaction_value": 0.41,
            "max_transaction_value": 5.0,
            "unique_counterparties": 3,
            "failed_transactions": 2,
            "tx_per_day": 15.0,
            "pass_through_ratio": 0.98,
            "rapid_turnaround_count": 12,
            "top_counterparty_share": 0.7,
        },
        "blockchain": "ethereum",
    }

    pred_res = client.post("/predict", json=wallet_payload)
    assert pred_res.status_code == 200
    pred_body = pred_res.json()

    exp_res = client.post("/ml/explain", json={"analysis_id": "anl-rf", **wallet_payload})
    assert exp_res.status_code == 200
    exp_body = exp_res.json()

    assert exp_body["model_available"] is True
    assert exp_body["explanation_status"] == "success"
    assert exp_body["explanation_method"] == "SHAP (TreeExplainer)"
    assert exp_body["risk_score"] == pred_body["risk_score"]
    assert exp_body["prediction"] == pred_body["prediction"]
    assert exp_body["output_space"] == "probability"
    assert exp_body["additivity_verified"] is True
    assert exp_body["additivity_error"] < 1e-4
    assert len(exp_body["feature_contributions"]) == len(DEFAULT_WALLET_FEATURE_COLUMNS)

    # Check global explainability uses evaluation dataset rather than single prediction
    glob_res = client.get("/ml/global-importance")
    assert glob_res.status_code == 200
    glob_body = glob_res.json()
    assert glob_body["model_available"] is True
    assert glob_body["shap_summary_supported"] is True
    assert len(glob_body["global_importance"]) == len(DEFAULT_WALLET_FEATURE_COLUMNS)
    assert glob_body["evaluation_metrics"]["f1_score"] == 0.91


def test_linear_explainer_pipeline_preprocessing_and_log_odds_additivity():
    X, y = _make_synthetic_dataset(n_samples=70, multiclass=False)
    pipe = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=500, random_state=42)),
    ])
    pipe.fit(X, y)

    model_registry.ethereum_wallet_model = pipe
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-lr-pipe-v1",
        "model_type": "LogisticRegressionPipeline",
        "feature_schema_version": "wallet-features-v1",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "background_sample": X.head(25).to_dict(orient="records"),
    }

    res = client.post(
        "/ml/explain",
        json={
            "feature_values": {
                "totalTransactions": 40,
                "txPerDay": 9.5,
                "passThroughRatio": 0.9,
                "uniqueCounterparties": 2,
            }
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["explanation_method"] == "SHAP (LinearExplainer)"
    assert body["output_space"] == "log_odds"
    assert body["additivity_verified"] is True
    assert body["additivity_error"] < 1e-4
    assert body["explanation_coverage"]["providedFeatures"] == 5
    assert "counterparty_diversity_ratio" not in body["explanation_coverage"]["missingFeatures"]
    assert len(body["explanation_coverage"]["missingFeatures"]) > 0


def test_gradient_boosting_log_odds_additivity():
    X, y = _make_synthetic_dataset(n_samples=70, multiclass=False)
    gb = GradientBoostingClassifier(n_estimators=15, max_depth=3, random_state=42)
    gb.fit(X, y)

    model_registry.ethereum_wallet_model = gb
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-gb-v1",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "feature_schema_version": "wallet-features-v1",
    }

    res = client.post("/ml/explain", json={"feature_values": X.iloc[0].to_dict()})
    assert res.status_code == 200
    body = res.json()
    assert body["explanation_method"] == "SHAP (TreeExplainer)"
    assert body["output_space"] == "log_odds"
    assert body["additivity_verified"] is True
    assert body["additivity_error"] < 1e-4


def test_multiclass_tree_explainer_maps_class_labels():
    X, y = _make_synthetic_dataset(n_samples=90, multiclass=True)
    rf = RandomForestClassifier(n_estimators=20, max_depth=4, random_state=42)
    rf.fit(X, y)

    model_registry.ethereum_wallet_model = rf
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-mc-v1",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "feature_schema_version": "wallet-features-v1",
    }

    res = client.post(
        "/ml/explain",
        json={
            "feature_values": X.iloc[5].to_dict(),
            "target_class": "high",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["explained_class"] == "high"
    assert set(body["class_labels"]) == {"low", "medium", "high"}
    assert body["additivity_verified"] is True


def test_kernel_explainer_for_svc_with_background():
    X, y = _make_synthetic_dataset(n_samples=60, multiclass=False)
    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("svc", SVC(probability=True, random_state=42)),
    ])
    pipe.fit(X, y)

    model_registry.ethereum_wallet_model = pipe
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-svc-v1",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "feature_schema_version": "wallet-features-v1",
        "background_sample": X.head(10).to_dict(orient="records"),
    }

    res = client.post("/ml/explain", json={"feature_values": X.iloc[0].to_dict()})
    assert res.status_code == 200
    body = res.json()
    assert body["explanation_method"] == "SHAP (KernelExplainer)"
    assert body["additivity_verified"] is True


def test_encoded_categorical_column_transformer_mapping():
    cols = ["tx_per_day", "pass_through_ratio", "network_tier"]
    df = pd.DataFrame({
        "tx_per_day": [1.0, 2.0, 12.0, 15.0, 0.5, 18.0, 3.0, 14.0],
        "pass_through_ratio": [0.1, 0.2, 0.9, 0.95, 0.05, 0.99, 0.3, 0.85],
        "network_tier": [0, 1, 2, 2, 0, 2, 1, 1],
    })
    y = np.array([0, 0, 1, 1, 0, 1, 0, 1])

    ct = ColumnTransformer([
        ("num", StandardScaler(), ["tx_per_day", "pass_through_ratio"]),
        ("cat", OneHotEncoder(handle_unknown="ignore"), ["network_tier"]),
    ])
    pipe = Pipeline([
        ("prep", ct),
        ("clf", LogisticRegression(random_state=42)),
    ])
    pipe.fit(df, y)

    model_registry.ethereum_wallet_model = pipe
    model_registry.ethereum_wallet_meta = {
        "model_version": "test-ct-v1",
        "feature_columns": cols,
        "feature_schema_version": "wallet-features-ct-v1",
        "background_sample": df.to_dict(orient="records"),
    }

    res = client.post(
        "/ml/explain",
        json={"feature_values": {"tx_per_day": 14.0, "pass_through_ratio": 0.92, "network_tier": 2}},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["explanation_coverage"]["transformedFeatureCount"] == 5
    names = {c["featureName"] for c in body["feature_contributions"]}
    assert names == set(cols)
    assert body["additivity_verified"] is True


def test_version_mismatch_and_unsupported_model_errors():
    X, y = _make_synthetic_dataset(n_samples=30, multiclass=False)
    rf = RandomForestClassifier(n_estimators=5, random_state=42).fit(X, y)
    model_registry.ethereum_wallet_model = rf
    model_registry.ethereum_wallet_meta = {
        "model_version": "eth-rf-2.0",
        "feature_columns": DEFAULT_WALLET_FEATURE_COLUMNS,
        "feature_schema_version": "wallet-features-v1",
    }

    mismatch = client.post(
        "/ml/explain",
        json={"feature_values": {"tx_per_day": 5.0}, "model_version": "eth-rf-1.0"},
    )
    assert mismatch.status_code == 409

    iforest = IsolationForest(random_state=42).fit(X)
    model_registry.ethereum_wallet_model = iforest
    unsupported = client.post("/ml/explain", json={"feature_values": {"tx_per_day": 5.0}})
    assert unsupported.status_code == 422
