"""
Training & Evaluation Pipeline for the Elliptic Bitcoin Transaction Dataset.

Important Scope Note:
This pipeline trains a transaction-level illicit vs. licit classifier strictly
on the Elliptic Bitcoin Transaction Dataset (time steps 1-49). It must NOT be
applied directly to arbitrary Ethereum wallet behavioral summaries unless feature
definitions, units, and preprocessing are demonstrably compatible.

Usage:
    python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset
"""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Dict, Any

import joblib
import networkx as nx
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)


def load_elliptic_dataset(data_dir: Path) -> pd.DataFrame:
    features_path = data_dir / "elliptic_txs_features.csv"
    classes_path = data_dir / "elliptic_txs_classes.csv"
    edgelist_path = data_dir / "elliptic_txs_edgelist.csv"

    if not features_path.exists() or not classes_path.exists():
        raise FileNotFoundError(
            f"Expected elliptic_txs_features.csv and elliptic_txs_classes.csv inside {data_dir}"
        )

    # elliptic_txs_features.csv has no header: col 0 = txId, col 1 = time_step, cols 2..166 = features
    raw_features = pd.read_csv(features_path, header=None)
    feature_cols = ["txId", "time_step"] + [f"feat_{i}" for i in range(1, raw_features.shape[1] - 1)]
    raw_features.columns = feature_cols

    classes_df = pd.read_csv(classes_path)
    classes_df["class"] = classes_df["class"].astype(str)

    merged = raw_features.merge(classes_df, on="txId", how="inner")

    # Optional NetworkX graph structural features if edgelist is provided
    if edgelist_path.exists():
        edges_df = pd.read_csv(edgelist_path)
        graph = nx.from_pandas_edgelist(
            edges_df, source="txId1", target="txId2", create_using=nx.DiGraph
        )
        in_deg = dict(graph.in_degree())
        out_deg = dict(graph.out_degree())
        merged["nx_in_degree"] = merged["txId"].map(in_deg).fillna(0).astype(float)
        merged["nx_out_degree"] = merged["txId"].map(out_deg).fillna(0).astype(float)

    # Keep only labeled rows: "1" = illicit (positive class 1), "2" = licit (negative class 0)
    labeled = merged[merged["class"].isin(["1", "2"])].copy()
    labeled["target"] = (labeled["class"] == "1").astype(int)
    return labeled


def train_and_evaluate(data_dir: Path, output_dir: Path) -> Dict[str, Any]:
    df = load_elliptic_dataset(data_dir)

    # Temporal split: time steps 1-34 for training, 35-49 for evaluation (prevents temporal leakage)
    train_df = df[df["time_step"] <= 34].copy()
    test_df = df[df["time_step"] > 34].copy()

    if train_df.empty or test_df.empty:
        raise ValueError("Temporal split produced an empty train or test set.")

    drop_cols = ["txId", "class", "target"]
    feature_columns = [c for c in df.columns if c not in drop_cols]

    X_train = train_df[feature_columns].to_numpy(dtype=float)
    y_train = train_df["target"].to_numpy(dtype=int)
    X_test = test_df[feature_columns].to_numpy(dtype=float)
    y_test = test_df["target"].to_numpy(dtype=int)

    rf_model = RandomForestClassifier(
        n_estimators=200,
        max_depth=None,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1,
    )
    rf_model.fit(X_train, y_train)

    y_pred = rf_model.predict(X_test)
    y_prob = rf_model.predict_proba(X_test)[:, 1]

    precision = float(precision_score(y_test, y_pred, zero_division=0))
    recall = float(recall_score(y_test, y_pred, zero_division=0))
    f1 = float(f1_score(y_test, y_pred, zero_division=0))
    pr_auc = float(average_precision_score(y_test, y_prob))
    cm = confusion_matrix(y_test, y_pred).tolist()

    # Optional unsupervised anomaly detector trained on training distribution
    illicit_rate = float(np.clip(y_train.mean(), 0.01, 0.25))
    iforest_model = IsolationForest(
        n_estimators=150,
        contamination=illicit_rate,
        random_state=42,
        n_jobs=-1,
    )
    iforest_model.fit(X_train)

    metrics = {
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "pr_auc": round(pr_auc, 4),
        "confusion_matrix": cm,
        "train_samples": int(len(train_df)),
        "test_samples": int(len(test_df)),
        "test_illicit_count": int(y_test.sum()),
        "test_licit_count": int((1 - y_test).sum()),
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(rf_model, output_dir / "elliptic_rf_model.joblib")
    joblib.dump(iforest_model, output_dir / "elliptic_iforest_model.joblib")

    metadata = {
        "model_version": "elliptic-rf-1.0",
        "model_type": "RandomForestClassifier + IsolationForest",
        "feature_schema_version": "elliptic-features-v1",
        "training_date": datetime.now(timezone.utc).isoformat(),
        "dataset": "Elliptic Bitcoin Transaction Dataset",
        "scope": "Transaction-level illicit classification (Bitcoin); not compatible with arbitrary Ethereum wallet aggregates.",
        "n_features": len(feature_columns),
        "feature_columns": feature_columns,
        "evaluation_metrics": metrics,
    }
    (output_dir / "elliptic_metadata.json").write_text(
        json.dumps(metadata, indent=2), encoding="utf-8"
    )

    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train Random Forest & Isolation Forest on Elliptic Bitcoin Dataset."
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help="Directory containing elliptic_txs_features.csv, elliptic_txs_classes.csv, and elliptic_txs_edgelist.csv",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "saved_models",
        help="Directory to write saved Joblib models and evaluation metrics.",
    )
    args = parser.parse_args()

    metrics = train_and_evaluate(args.data_dir, args.output_dir)
    print("Elliptic Model Training & Evaluation Complete:")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
