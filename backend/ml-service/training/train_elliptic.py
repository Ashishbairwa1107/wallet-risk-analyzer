"""
Training, Validation, Model Comparison & Versioning Pipeline for the
Elliptic Bitcoin Transaction Dataset (Pipeline A — transaction-level only).

Key Scientific Safeguards:
1. Strict preprocessing: NaN/inf detection, duplicate checks, unknown labels excluded
   (never assumed licit), txId/time_step/class/target strictly excluded from X.
2. Chronological 3-way split:
   - Train (1-29): fit imputers, scalers, resampling, and classifiers.
   - Validation (30-34): select best algorithm & imbalance strategy.
   - Test (35-49): untouched holdout for final reported metrics.
3. Optional causal graph degree features computed strictly using edges <= max step of each split.
4. Class imbalance comparison applied strictly to training data only.
5. Compares 3 principled models:
   - LogisticRegression (linear baseline, scaled)
   - RandomForestClassifier (bagging tree ensemble)
   - HistGradientBoostingClassifier (gradient boosting tree ensemble)
6. Saves versioned artifacts and complete metadata to saved_models/versions/<version>/
   and updates saved_models/registry.json without overwriting previous versions.

Scope Notice:
This model MUST NOT be applied to live Ethereum/EVM wallet behavioral summaries.

Usage:
    python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Tuple

# Support direct execution via `python training/train_elliptic.py`
_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(_SERVICE_ROOT))

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline

from app.models.registry_store import SAVED_MODELS_DIR, VersionedModelRegistryStore
from app.schemas.feature_schemas import (
    ELLIPTIC_SCHEMA_VERSION,
    PIPELINE_BITCOIN_ELLIPTIC,
    PREPROCESSING_VERSION,
)
from app.services.ml_limitations import MODEL_LIMITATIONS
from training.evaluation import compute_classification_metrics, extract_positive_class_scores
from training.imbalance import inspect_class_balance, resample_training_data
from training.preprocessing import (
    add_causal_graph_features,
    assert_no_forbidden_columns,
    build_preprocessing_config_record,
    build_preprocessing_steps,
    load_and_inspect_elliptic_dataset,
)
from training.splitting import create_chronological_split


def _build_candidate_specs(random_seed: int) -> List[Dict[str, Any]]:
    """Return the 3 disciplined model candidates (baseline linear + 2 tree ensembles)."""
    return [
        {
            "key": "logistic_regression",
            "name": "Logistic Regression (Baseline)",
            "algorithm": "LogisticRegression",
            "requires_scaling": True,
            "supports_class_weight": True,
            "default_imbalance": "class_weight",
            "build": lambda use_class_weight: LogisticRegression(
                C=1.0,
                max_iter=1000,
                solver="lbfgs",
                class_weight="balanced" if use_class_weight else None,
                random_state=random_seed,
            ),
            "hyperparameters": {"C": 1.0, "max_iter": 1000, "solver": "lbfgs"},
        },
        {
            "key": "random_forest",
            "name": "Random Forest Classifier",
            "algorithm": "RandomForestClassifier",
            "requires_scaling": False,
            "supports_class_weight": True,
            "default_imbalance": "class_weight",
            "build": lambda use_class_weight: RandomForestClassifier(
                n_estimators=200,
                max_depth=None,
                min_samples_leaf=2,
                class_weight="balanced" if use_class_weight else None,
                random_state=random_seed,
                n_jobs=-1,
            ),
            "hyperparameters": {"n_estimators": 200, "max_depth": None, "min_samples_leaf": 2},
        },
        {
            "key": "hist_gradient_boosting",
            "name": "HistGradientBoosting Classifier",
            "algorithm": "HistGradientBoostingClassifier",
            "requires_scaling": False,
            "supports_class_weight": True,
            "default_imbalance": "class_weight",
            "build": lambda use_class_weight: HistGradientBoostingClassifier(
                max_iter=200,
                learning_rate=0.05,
                max_leaf_nodes=31,
                min_samples_leaf=20,
                class_weight="balanced" if use_class_weight else None,
                random_state=random_seed,
            ),
            "hyperparameters": {
                "max_iter": 200,
                "learning_rate": 0.05,
                "max_leaf_nodes": 31,
                "min_samples_leaf": 20,
            },
        },
    ]


def _fit_candidate_with_imbalance(
    spec: Dict[str, Any],
    X_train_df: pd.DataFrame,
    y_train: np.ndarray,
    X_val_df: pd.DataFrame,
    y_val: np.ndarray,
    imbalance_strategy: str,
    random_seed: int,
) -> Tuple[Pipeline, Dict[str, Any], Dict[str, Any], Dict[str, Any]]:
    """
    Fit preprocessing strictly on X_train_df, apply imbalance handling STRICTLY to the
    transformed training arrays, fit the classifier, and return fitted Pipeline + metrics.

    Note: The returned Pipeline wraps (imputer, [scaler], fitted_estimator) so inference
    runs identically on raw unseen rows without needing resampling.
    """
    prep_steps = build_preprocessing_steps(requires_scaling=spec["requires_scaling"])
    prep_pipeline = Pipeline(steps=prep_steps)
    X_train_t = prep_pipeline.fit_transform(X_train_df)
    X_val_t = prep_pipeline.transform(X_val_df)

    use_cw = imbalance_strategy == "class_weight" and spec["supports_class_weight"]
    X_fit, y_fit, imbalance_report = resample_training_data(
        X_train_t,
        y_train,
        strategy=imbalance_strategy,
        random_state=random_seed,
    )

    estimator = spec["build"](use_cw)
    estimator.fit(X_fit, y_fit)

    full_pipeline = Pipeline(steps=[*prep_pipeline.steps, ("model", estimator)])

    # Training metrics (computed on ORIGINAL non-resampled train split for fair comparison!)
    train_scores = extract_positive_class_scores(full_pipeline, X_train_df)
    train_preds = (train_scores >= 0.5).astype(int)
    train_metrics = compute_classification_metrics(
        y_train, train_preds, train_scores, split_name="train", include_curves=False
    )

    # Validation metrics (untouched validation split)
    val_scores = extract_positive_class_scores(estimator, X_val_t)
    val_preds = (val_scores >= 0.5).astype(int)
    val_metrics = compute_classification_metrics(
        y_val, val_preds, val_scores, split_name="validation", include_curves=False
    )

    return full_pipeline, train_metrics, val_metrics, imbalance_report


def _selection_key(val_metrics: Dict[str, Any]) -> Tuple[float, float]:
    pr_auc = val_metrics.get("pr_auc")
    f1 = val_metrics.get("f1_score") or 0.0
    return (float(pr_auc) if pr_auc is not None else -1.0, float(f1))


def train_and_evaluate(
    data_dir: Path,
    output_dir: Path = SAVED_MODELS_DIR,
    include_causal_graph_features: bool = False,
    imbalance_strategies: Optional[List[str]] = None,
    random_seed: int = 42,
    model_version: Optional[str] = None,
    train_end_step: int = 29,
    val_end_step: int = 34,
) -> Dict[str, Any]:
    """
    Execute the complete leak-free Elliptic training, validation, comparison,
    final holdout evaluation, and versioned persistence workflow.
    """
    data_dir = Path(data_dir)
    output_dir = Path(output_dir)

    if imbalance_strategies is None:
        # Compare unweighted vs class_weight vs SMOTE on validation set
        imbalance_strategies = ["none", "class_weight", "smote"]

    loaded = load_and_inspect_elliptic_dataset(
        data_dir=data_dir,
        include_causal_graph_features=include_causal_graph_features,
    )
    labeled_df = loaded["labeled_df"]
    unknown_df = loaded["unknown_df"]
    edges_df = loaded["edges_df"]
    tx_time_steps = loaded["all_tx_time_steps"]
    feature_columns = loaded["feature_columns"]
    inspection_report = loaded["inspection_report"]
    dataset_checksum = loaded["dataset_checksum"]

    # Hard guardrail against leaking txId, time_step, class, or target
    assert_no_forbidden_columns(feature_columns)

    # Strict 3-way chronological split (train / val / test)
    train_df, val_df, test_df, split_report = create_chronological_split(
        labeled_df=labeled_df,
        unknown_df=unknown_df,
        train_end_step=train_end_step,
        val_end_step=val_end_step,
        random_seed=random_seed,
    )

    # Optional causal graph features computed WITHOUT future time-step edges
    if edges_df is not None:
        train_max_step = int(train_df["time_step"].max()) if "time_step" in train_df.columns else 10**9
        val_max_step = int(val_df["time_step"].max()) if "time_step" in val_df.columns else 10**9
        test_max_step = int(test_df["time_step"].max()) if "time_step" in test_df.columns else 10**9
        train_df = add_causal_graph_features(train_df, edges_df, tx_time_steps, train_max_step)
        val_df = add_causal_graph_features(val_df, edges_df, tx_time_steps, val_max_step)
        test_df = add_causal_graph_features(test_df, edges_df, tx_time_steps, test_max_step)

    X_train_df = train_df[feature_columns].astype(float)
    y_train = train_df["target"].to_numpy(dtype=int)
    X_val_df = val_df[feature_columns].astype(float)
    y_val = val_df["target"].to_numpy(dtype=int)
    X_test_df = test_df[feature_columns].astype(float)
    y_test = test_df["target"].to_numpy(dtype=int)

    class_balance_before = inspect_class_balance(y_train)

    candidate_specs = _build_candidate_specs(random_seed=random_seed)
    comparison_results: List[Dict[str, Any]] = []
    imbalance_comparison: List[Dict[str, Any]] = []

    best_entry: Optional[Dict[str, Any]] = None
    best_pipeline: Optional[Pipeline] = None

    # 1. Train & compare each algorithm across the imbalance strategies using VALIDATION ONLY
    for spec in candidate_specs:
        best_for_model: Optional[Tuple[Pipeline, Dict[str, Any], Dict[str, Any], Dict[str, Any]]] = None
        best_for_model_strategy: str = "none"

        for strategy in imbalance_strategies:
            pipeline, tr_m, va_m, imb_rep = _fit_candidate_with_imbalance(
                spec=spec,
                X_train_df=X_train_df,
                y_train=y_train,
                X_val_df=X_val_df,
                y_val=y_val,
                imbalance_strategy=strategy,
                random_seed=random_seed,
            )

            imbalance_comparison.append(
                {
                    "model_key": spec["key"],
                    "model_name": spec["name"],
                    "algorithm": spec["algorithm"],
                    "imbalance_strategy": strategy,
                    "resampling_performed": imb_rep.get("resampling_performed", False),
                    "train_samples_after": imb_rep["after"]["total"],
                    "train_illicit_after": imb_rep["after"]["illicit_count"],
                    "validation_precision": va_m["precision"],
                    "validation_recall": va_m["recall"],
                    "validation_f1_score": va_m["f1_score"],
                    "validation_pr_auc": va_m["pr_auc"],
                    "validation_roc_auc": va_m["roc_auc"],
                    "validation_accuracy": va_m["accuracy"],
                }
            )

            if best_for_model is None or _selection_key(va_m) > _selection_key(best_for_model[2]):
                best_for_model = (pipeline, tr_m, va_m, imb_rep)
                best_for_model_strategy = strategy

        assert best_for_model is not None
        chosen_pipe, tr_m, va_m, imb_rep = best_for_model

        # Record final held-out test metrics for comparison transparency (model already selected via val)
        te_scores = extract_positive_class_scores(chosen_pipe, X_test_df)
        te_preds = (te_scores >= 0.5).astype(int)
        te_m = compute_classification_metrics(
            y_test, te_preds, te_scores, split_name="test", include_curves=True
        )

        entry = {
            "model_key": spec["key"],
            "model_name": spec["name"],
            "algorithm": spec["algorithm"],
            "requires_scaling": spec["requires_scaling"],
            "imbalance_strategy": best_for_model_strategy,
            "imbalance_details": imb_rep,
            "hyperparameters": {
                **spec["hyperparameters"],
                "class_weight": "balanced" if best_for_model_strategy == "class_weight" else None,
                "random_state": random_seed,
            },
            "train_metrics": tr_m,
            "validation_metrics": va_m,
            "test_metrics": te_m,
            "selected": False,
        }
        comparison_results.append(entry)

        # Select winning model strictly by VALIDATION PR-AUC (tie-break F1)
        if best_entry is None or _selection_key(va_m) > _selection_key(best_entry["validation_metrics"]):
            best_entry = entry
            best_pipeline = chosen_pipe

    assert best_entry is not None and best_pipeline is not None
    best_entry["selected"] = True

    # 2. Train optional unsupervised IsolationForest strictly on training split (imputed)
    if_prep = Pipeline(steps=build_preprocessing_steps(requires_scaling=False))
    X_train_if = if_prep.fit_transform(X_train_df)
    illicit_rate = float(np.clip(y_train.mean(), 0.01, 0.25))
    iforest_estimator = IsolationForest(
        n_estimators=150,
        contamination=illicit_rate,
        random_state=random_seed,
        n_jobs=-1,
    )
    iforest_estimator.fit(X_train_if)
    iforest_pipeline = Pipeline(steps=[*if_prep.steps, ("model", iforest_estimator)])

    # 3. Build compact comparison payload (strip heavy curves from non-selected rows)
    compact_comparison = []
    for item in comparison_results:
        compact_item = {
            k: v for k, v in item.items() if k not in {"train_metrics", "validation_metrics", "test_metrics"}
        }
        compact_item["train_metrics"] = {
            k: v for k, v in item["train_metrics"].items() if k not in {"pr_curve", "roc_curve"}
        }
        compact_item["validation_metrics"] = {
            k: v for k, v in item["validation_metrics"].items() if k not in {"pr_curve", "roc_curve"}
        }
        compact_item["test_metrics"] = {
            k: v for k, v in item["test_metrics"].items() if k not in {"pr_curve", "roc_curve"}
        }
        compact_comparison.append(compact_item)

    # 4. Prepare reproducible preprocessing config + versioned metadata
    preprocessing_config = build_preprocessing_config_record(
        inspection_report=inspection_report,
        feature_columns=feature_columns,
        split_report=split_report,
    )

    store = VersionedModelRegistryStore(models_dir=output_dir)
    chosen_version = model_version or store.generate_unique_version(
        f"elliptic-{best_entry['model_key']}"
    )

    selected_test_metrics = dict(best_entry["test_metrics"])
    # Include backward-compatible summary keys for existing /api/health consumers
    selected_test_metrics["train_samples"] = split_report["train_samples"]
    selected_test_metrics["validation_samples"] = split_report["validation_samples"]
    selected_test_metrics["test_samples"] = split_report["test_samples"]
    selected_test_metrics["test_illicit_count"] = selected_test_metrics["illicit_count"]
    selected_test_metrics["test_licit_count"] = selected_test_metrics["licit_count"]

    metadata: Dict[str, Any] = {
        "model_version": chosen_version,
        "scope": "elliptic",
        "pipeline_id": PIPELINE_BITCOIN_ELLIPTIC,
        "pipeline_name": "Pipeline A — Bitcoin Dataset-Based ML Evaluation",
        "model_name": best_entry["model_name"],
        "model_type": best_entry["algorithm"],
        "algorithm": best_entry["algorithm"],
        "selection_criterion": "validation_pr_auc_then_f1",
        "dataset": "Elliptic Bitcoin Transaction Dataset",
        "dataset_checksum_sha256": dataset_checksum,
        "training_date": datetime.now(timezone.utc).isoformat(),
        "feature_schema_version": ELLIPTIC_SCHEMA_VERSION,
        "preprocessing_version": PREPROCESSING_VERSION,
        "n_features": len(feature_columns),
        "feature_columns": feature_columns,
        "hyperparameters": best_entry["hyperparameters"],
        "imbalance_strategy": best_entry["imbalance_strategy"],
        "imbalance_rationale": (
            f"Inspected training class distribution (majority:minority = "
            f"{class_balance_before.get('majority_to_minority_ratio')}:1). Compared "
            f"{', '.join(imbalance_strategies)} strictly on the training split and selected "
            f"'{best_entry['imbalance_strategy']}' based on validation PR-AUC without ever "
            f"resampling validation or test data."
        ),
        "imbalance_comparison": imbalance_comparison,
        "class_balance_train_before": class_balance_before,
        "class_balance_train_after": best_entry["imbalance_details"]["after"],
        "split_info": split_report,
        "dataset_inspection": inspection_report,
        "evaluation_metrics": selected_test_metrics,
        "validation_metrics": best_entry["validation_metrics"],
        "training_metrics": best_entry["train_metrics"],
        "model_comparison": compact_comparison,
        "calibrated": False,
        "calibration_note": (
            "Raw classifier probabilities are NOT calibrated; interpret scores as relative "
            "ranking indicators rather than true real-world fraud probabilities."
        ),
        "training_configuration": {
            "random_seed": random_seed,
            "include_causal_graph_features": include_causal_graph_features,
            "imbalance_strategies_evaluated": imbalance_strategies,
            "train_end_step": train_end_step,
            "val_end_step": val_end_step,
        },
        "scope_note": (
            "Transaction-level illicit classification on the Elliptic Bitcoin Dataset ONLY. "
            "Strictly isolated and never applied to live Ethereum/EVM wallets."
        ),
        "limitations": MODEL_LIMITATIONS,
    }

    stored_meta = store.save_versioned_model(
        scope="elliptic",
        model=best_pipeline,
        metadata=metadata,
        preprocessing_config=preprocessing_config,
        iforest_model=iforest_pipeline,
        set_active=True,
    )

    return stored_meta


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Train, compare, evaluate, and version models on the Elliptic Bitcoin Dataset."
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        required=True,
        help="Directory containing elliptic_txs_features.csv, elliptic_txs_classes.csv, and optional elliptic_txs_edgelist.csv",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=SAVED_MODELS_DIR,
        help="Directory to write versioned model artifacts and registry.json.",
    )
    parser.add_argument(
        "--causal-graph-features",
        action="store_true",
        help="Compute directed in/out degree causally from elliptic_txs_edgelist.csv without future edges.",
    )
    parser.add_argument(
        "--imbalance-strategies",
        nargs="+",
        default=["none", "class_weight", "smote"],
        choices=["none", "class_weight", "random_oversample", "random_undersample", "smote"],
        help="Training-only imbalance strategies to compare on the validation split.",
    )
    parser.add_argument("--seed", type=int, default=42, help="Random seed for reproducibility.")
    parser.add_argument("--version", type=str, default=None, help="Optional explicit model version ID.")
    args = parser.parse_args()

    meta = train_and_evaluate(
        data_dir=args.data_dir,
        output_dir=args.output_dir,
        include_causal_graph_features=args.causal_graph_features,
        imbalance_strategies=args.imbalance_strategies,
        random_seed=args.seed,
        model_version=args.version,
    )
    summary = {
        "model_version": meta["model_version"],
        "selected_model": meta["model_name"],
        "imbalance_strategy": meta["imbalance_strategy"],
        "dataset_checksum_sha256": meta["dataset_checksum_sha256"],
        "validation_metrics": {
            k: meta["validation_metrics"][k]
            for k in ("accuracy", "precision", "recall", "f1_score", "pr_auc", "roc_auc")
        },
        "held_out_test_metrics": {
            k: meta["evaluation_metrics"][k]
            for k in ("accuracy", "precision", "recall", "f1_score", "pr_auc", "roc_auc", "confusion_matrix")
        },
    }
    print("Elliptic Training, Comparison & Versioned Evaluation Complete:")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
