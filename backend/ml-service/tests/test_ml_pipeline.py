"""
Comprehensive unit and integration tests for the complete ML evaluation,
validation, preprocessing, imbalance handling, versioning, pipeline separation,
and FastAPI API endpoints.

Note: All dataset fixtures are written into pytest `tmp_path` so no synthetic
artifacts are ever left in `saved_models/`.
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sklearn.metrics import average_precision_score, confusion_matrix, f1_score, precision_score, recall_score

from app.main import app
from app.models.model_loader import ModelRegistry, model_registry
from app.models.registry_store import VersionedModelRegistryStore
from app.schemas.feature_schemas import (
    ELLIPTIC_SCHEMA_VERSION,
    ETHEREUM_WALLET_SCHEMA_VERSION,
    PIPELINE_BITCOIN_ELLIPTIC,
    PIPELINE_ETHEREUM_WALLET,
    validate_feature_schema_compatibility,
)
from training.evaluation import compute_classification_metrics
from training.imbalance import inspect_class_balance, resample_training_data
from training.preprocessing import (
    add_causal_graph_features,
    assert_no_forbidden_columns,
    load_and_inspect_elliptic_dataset,
)
from training.splitting import create_chronological_split
from training.train_elliptic import train_and_evaluate

client = TestClient(app)


def _write_synthetic_elliptic_csvs(
    data_dir: Path,
    n_steps: int = 10,
    rows_per_step: int = 24,
    n_features: int = 12,
    inject_anomalies: bool = True,
    seed: int = 42,
) -> Path:
    rng = np.random.RandomState(seed)
    feat_rows = []
    class_rows = []
    edges = []

    tx_counter = 1000
    step_tx_ids = {}
    for step in range(1, n_steps + 1):
        step_tx_ids[step] = []
        for idx in range(rows_per_step):
            tx_id = str(tx_counter)
            tx_counter += 1
            step_tx_ids[step].append(tx_id)

            # ~20% unknown, ~20% illicit among labeled, ~80% licit among labeled
            if idx % 5 == 0:
                label = "unknown"
                is_illicit = False
            elif idx % 5 == 1:
                label = "1"
                is_illicit = True
            else:
                label = "2"
                is_illicit = False

            base = rng.normal(loc=1.8 if is_illicit else -0.5, scale=0.8, size=n_features)
            feat_rows.append([tx_id, step] + base.tolist())
            class_rows.append({"txId": tx_id, "class": label})

        # Add intra-step edges
        ids = step_tx_ids[step]
        for i in range(len(ids) - 1):
            edges.append({"txId1": ids[i], "txId2": ids[i + 1]})

    # Add a cross-step future edge (step 1 -> final step) to verify causal graph filtering
    if n_steps >= 2:
        edges.append({"txId1": step_tx_ids[1][0], "txId2": step_tx_ids[n_steps][0]})

    if inject_anomalies:
        # Inject NaN, +inf, -inf, and duplicate txId row
        feat_rows[2][3] = np.nan
        feat_rows[3][4] = np.inf
        feat_rows[4][5] = -np.inf
        dup_row = list(feat_rows[0])
        feat_rows.append(dup_row)

    pd.DataFrame(feat_rows).to_csv(data_dir / "elliptic_txs_features.csv", header=False, index=False)
    pd.DataFrame(class_rows).to_csv(data_dir / "elliptic_txs_classes.csv", index=False)
    pd.DataFrame(edges).to_csv(data_dir / "elliptic_txs_edgelist.csv", index=False)
    return data_dir


def test_1_2_3_4_dataset_loading_missing_duplicates_and_label_mapping(tmp_path):
    _write_synthetic_elliptic_csvs(tmp_path, n_steps=6, rows_per_step=20, n_features=10, inject_anomalies=True)
    loaded = load_and_inspect_elliptic_dataset(tmp_path, include_causal_graph_features=True)

    rep = loaded["inspection_report"]
    labeled_df = loaded["labeled_df"]
    unknown_df = loaded["unknown_df"]

    assert rep["raw_features_rows"] == 121  # 120 + 1 duplicate
    assert rep["duplicate_feature_txids_removed"] == 1
    assert rep["missing_values_total_raw"] >= 1
    assert rep["infinite_values_replaced_with_nan"] == 2
    assert rep["dataset_checksum_sha256"] and len(rep["dataset_checksum_sha256"]) == 64

    # Unknown labels preserved separately, NEVER mapped to licit (0)
    assert len(unknown_df) == rep["unknown_rows_excluded"]
    assert len(unknown_df) > 0
    assert set(labeled_df["class"].unique()) == {"1", "2"}
    assert set(labeled_df["target"].unique()) == {0, 1}
    assert (labeled_df.loc[labeled_df["class"] == "1", "target"] == 1).all()
    assert (labeled_df.loc[labeled_df["class"] == "2", "target"] == 0).all()

    # Forbidden columns excluded from features
    assert_no_forbidden_columns(loaded["feature_columns"])
    for forbidden in ("txId", "time_step", "class", "target"):
        assert forbidden not in loaded["feature_columns"]


def test_5_6_chronological_split_and_data_leakage_prevention(tmp_path):
    _write_synthetic_elliptic_csvs(tmp_path, n_steps=10, rows_per_step=20, n_features=8, inject_anomalies=False)
    loaded = load_and_inspect_elliptic_dataset(tmp_path, include_causal_graph_features=True)

    train_df, val_df, test_df, split_report = create_chronological_split(
        loaded["labeled_df"], loaded["unknown_df"]
    )

    assert "chronological" in split_report["strategy"]
    assert split_report["temporal_leakage_prevented"] is True

    # Strict time-step ordering: max(train) < min(val) <= max(val) < min(test)
    assert train_df["time_step"].max() < val_df["time_step"].min()
    assert val_df["time_step"].max() < test_df["time_step"].min()

    # Zero txId overlap
    tr_ids, va_ids, te_ids = set(train_df["txId"]), set(val_df["txId"]), set(test_df["txId"])
    assert not (tr_ids & va_ids)
    assert not (tr_ids & te_ids)
    assert not (va_ids & te_ids)

    # Guardrail blocks leaking forbidden columns
    with pytest.raises(ValueError, match="leakage"):
        assert_no_forbidden_columns(["feat_1", "time_step", "feat_2"])

    # Causal graph degrees must ignore future edge (step 1 -> step 10)
    train_max_step = int(train_df["time_step"].max())
    causal_train = add_causal_graph_features(
        train_df, loaded["edges_df"], loaded["all_tx_time_steps"], max_time_step=train_max_step
    )
    first_tx_id = "1000"
    if first_tx_id in set(causal_train["txId"]):
        # Only connects to tx 1001 within step 1 (out_deg = 1, NOT 2 with step-10 future edge)
        row = causal_train[causal_train["txId"] == first_tx_id].iloc[0]
        assert row["nx_out_degree"] == 1.0


def test_7_class_imbalance_handling_train_only():
    rng = np.random.RandomState(42)
    X = rng.normal(size=(100, 5))
    y = np.array([0] * 85 + [1] * 15)

    balance = inspect_class_balance(y)
    assert balance["is_imbalanced"] is True
    assert balance["illicit_count"] == 15

    # None / class_weight leave rows untouched
    X_none, y_none, rep_none = resample_training_data(X, y, strategy="none")
    assert len(y_none) == 100 and rep_none["resampling_performed"] is False

    # Random oversampling raises minority count cleanly
    X_os, y_os, rep_os = resample_training_data(X, y, strategy="random_oversample", target_ratio=0.5, random_state=42)
    assert rep_os["resampling_performed"] is True
    assert rep_os["applied_to"] == "train_only"
    assert int(np.sum(y_os == 1)) > 15
    assert int(np.sum(y_os == 0)) == 85

    # SMOTE generates finite synthetic minority samples without touching originals
    X_sm, y_sm, rep_sm = resample_training_data(X, y, strategy="smote", target_ratio=0.5, random_state=42)
    assert rep_sm["resampling_performed"] is True
    assert np.all(np.isfinite(X_sm))
    assert int(np.sum(y_sm == 1)) > 15

    # Undersampling lowers majority count cleanly
    X_us, y_us, rep_us = resample_training_data(X, y, strategy="random_undersample", target_ratio=0.5, random_state=42)
    assert rep_us["resampling_performed"] is True
    assert int(np.sum(y_us == 0)) < 85
    assert int(np.sum(y_us == 1)) == 15


def test_10_11_12_13_14_genuine_metrics_and_continuous_pr_auc():
    y_true = np.array([0, 0, 0, 0, 1, 1, 1, 1])
    y_score = np.array([0.1, 0.2, 0.6, 0.3, 0.4, 0.7, 0.8, 0.95])
    y_pred = (y_score >= 0.5).astype(int)

    metrics = compute_classification_metrics(y_true, y_pred, y_score, split_name="test")

    expected_p = round(float(precision_score(y_true, y_pred, pos_label=1)), 4)
    expected_r = round(float(recall_score(y_true, y_pred, pos_label=1)), 4)
    expected_f1 = round(float(f1_score(y_true, y_pred, pos_label=1)), 4)
    expected_pr_auc = round(float(average_precision_score(y_true, y_score)), 4)
    expected_cm = confusion_matrix(y_true, y_pred, labels=[0, 1]).tolist()

    assert metrics["precision"] == expected_p
    assert metrics["recall"] == expected_r
    assert metrics["f1_score"] == expected_f1
    assert metrics["pr_auc"] == expected_pr_auc
    # Confirm PR-AUC uses continuous scores, not hard class predictions
    hard_pr_auc = round(float(average_precision_score(y_true, y_pred)), 4)
    assert metrics["pr_auc"] != hard_pr_auc
    assert metrics["confusion_matrix"] == expected_cm
    assert metrics["confusion_matrix_counts"] == {
        "true_negatives": 3,
        "false_positives": 1,
        "false_negatives": 1,
        "true_positives": 3,
    }
    assert metrics["per_class"]["illicit"]["support"] == 4
    assert metrics["per_class"]["licit"]["support"] == 4
    assert len(metrics["pr_curve"]) > 0
    assert len(metrics["roc_curve"]) > 0
    assert metrics["calibrated"] is False


def test_8_9_15_16_full_training_versioning_and_compatibility(tmp_path):
    data_dir = tmp_path / "data"
    models_dir = tmp_path / "saved_models"
    data_dir.mkdir()
    _write_synthetic_elliptic_csvs(data_dir, n_steps=10, rows_per_step=25, n_features=10, inject_anomalies=True)

    meta_v1 = train_and_evaluate(
        data_dir=data_dir,
        output_dir=models_dir,
        imbalance_strategies=["none", "class_weight", "smote"],
        random_seed=42,
        model_version="elliptic-test-v1",
    )

    assert meta_v1["model_version"] == "elliptic-test-v1"
    assert meta_v1["pipeline_id"] == PIPELINE_BITCOIN_ELLIPTIC
    assert meta_v1["feature_schema_version"] == ELLIPTIC_SCHEMA_VERSION
    assert len(meta_v1["model_comparison"]) == 3
    assert len(meta_v1["imbalance_comparison"]) == 9  # 3 models x 3 strategies
    assert meta_v1["evaluation_metrics"]["pr_auc"] is not None
    assert meta_v1["calibrated"] is False
    assert (models_dir / "versions" / "elliptic-test-v1" / "preprocessing_config.json").exists()

    # Train a second version and verify v1 is preserved (never overwritten)
    meta_v2 = train_and_evaluate(
        data_dir=data_dir,
        output_dir=models_dir,
        imbalance_strategies=["class_weight"],
        random_seed=7,
        model_version="elliptic-test-v2",
    )

    store = VersionedModelRegistryStore(models_dir=models_dir)
    listed = store.list_models(scope="elliptic")
    versions = [m["model_version"] for m in listed]
    assert "elliptic-test-v1" in versions
    assert "elliptic-test-v2" in versions
    assert store.get_active_version("elliptic") == "elliptic-test-v2"
    assert store.get_metadata("elliptic-test-v1")["dataset_checksum_sha256"] == meta_v1["dataset_checksum_sha256"]

    # Load active version and make real prediction
    reg = ModelRegistry(models_dir=models_dir)
    assert reg.elliptic_rf_model is not None
    assert reg.elliptic_meta["model_version"] == "elliptic-test-v2"
    sample_X = pd.DataFrame([dict.fromkeys(meta_v2["feature_columns"], 0.25)], columns=meta_v2["feature_columns"])
    probs = reg.elliptic_rf_model.predict_proba(sample_X)
    assert probs.shape == (1, 2)
    assert np.isclose(probs.sum(), 1.0)

    # Compatibility guard rejects using Elliptic model inside Ethereum wallet pipeline
    ok, reason = validate_feature_schema_compatibility(
        meta_v2, expected_pipeline_id=PIPELINE_ETHEREUM_WALLET
    )
    assert ok is False
    assert "mismatch" in reason.lower()

    # Schema mismatch guard rejects wrong schema version
    bad_meta = {**meta_v2, "feature_schema_version": "incompatible-v99"}
    ok2, reason2 = validate_feature_schema_compatibility(
        bad_meta, expected_pipeline_id=PIPELINE_BITCOIN_ELLIPTIC
    )
    assert ok2 is False
    assert "schema" in reason2.lower()


def test_17_18_pipeline_separation_and_evaluation_api_endpoints(tmp_path, monkeypatch):
    # Redirect global registry temporarily to isolated tmp directory
    data_dir = tmp_path / "data"
    models_dir = tmp_path / "models"
    data_dir.mkdir()
    models_dir.mkdir()

    orig_dir = model_registry.models_dir
    monkeypatch.setattr(model_registry, "models_dir", models_dir)
    model_registry.reload()

    try:
        # Empty state returns honest available=False without fabricated metrics
        res_empty = client.get("/ml/evaluation/summary")
        assert res_empty.status_code == 200
        assert res_empty.json()["available"] is False
        assert res_empty.json()["held_out_test_metrics"] is None

        res_cm_empty = client.get("/ml/evaluation/confusion-matrix")
        assert res_cm_empty.status_code == 200
        assert res_cm_empty.json()["available"] is False

        res_pipes = client.get("/ml/pipelines")
        assert res_pipes.status_code == 200
        pipes = res_pipes.json()
        assert pipes["strict_isolation_enforced"] is True
        assert PIPELINE_BITCOIN_ELLIPTIC in pipes["pipelines"]
        assert PIPELINE_ETHEREUM_WALLET in pipes["pipelines"]
        assert pipes["pipelines"][PIPELINE_ETHEREUM_WALLET]["schema_version"] == ETHEREUM_WALLET_SCHEMA_VERSION
        assert len(pipes["limitations"]) >= 10

        # Trigger background training job via POST /ml/train (non-blocking 202)
        monkeypatch.setenv("ML_ADMIN_API_KEY", "test-admin-key")
        _write_synthetic_elliptic_csvs(data_dir, n_steps=8, rows_per_step=20, n_features=10, inject_anomalies=False)
        res_train = client.post(
            "/ml/train",
            json={
                "data_dir": str(data_dir),
                "imbalance_strategies": ["class_weight"],
                "random_seed": 42,
                "model_version": "api-test-v1",
            },
            headers={"X-ML-Admin-Key": "test-admin-key"},
        )
        assert res_train.status_code == 202
        job_id = res_train.json()["job_id"]

        # Wait briefly for lightweight synthetic background training to finish
        final_status = None
        for _ in range(80):
            poll = client.get(f"/ml/train/{job_id}")
            assert poll.status_code == 200
            final_status = poll.json()
            if final_status["status"] in {"completed", "failed"}:
                break
            time.sleep(0.1)

        assert final_status is not None and final_status["status"] == "completed", final_status

        # Now all evaluation & registry endpoints serve genuine data with NO internal paths exposed
        s_res = client.get("/ml/evaluation/summary")
        assert s_res.status_code == 200
        s_body = s_res.json()
        assert s_body["available"] is True
        assert s_body["model_version"] == "api-test-v1"
        assert "absolute_path" not in json.dumps(s_body)
        assert "data_dir" not in json.dumps(s_body)

        cm_res = client.get("/ml/evaluation/confusion-matrix")
        assert cm_res.status_code == 200
        assert cm_res.json()["available"] is True

        comp_res = client.get("/ml/evaluation/model-comparison")
        assert comp_res.status_code == 200
        assert len(comp_res.json()["models"]) == 3

        info_res = client.get("/ml/evaluation/model-info")
        assert info_res.status_code == 200
        assert info_res.json()["model_version"] == "api-test-v1"

        list_res = client.get("/ml/models")
        assert list_res.status_code == 200
        assert list_res.json()["count"] == 1

        detail_res = client.get("/ml/models/api-test-v1")
        assert detail_res.status_code == 200
        assert detail_res.json()["model"]["model_version"] == "api-test-v1"

        missing_res = client.get("/ml/models/does-not-exist")
        assert missing_res.status_code == 404
    finally:
        monkeypatch.setattr(model_registry, "models_dir", orig_dir)
        model_registry.reload()
