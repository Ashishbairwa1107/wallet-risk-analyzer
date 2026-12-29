"""
Reproducible preprocessing pipeline for the Elliptic Bitcoin Transaction Dataset.

Key guarantees:
- Loads real Elliptic CSV files (features, classes, optional edgelist).
- Computes SHA-256 dataset checksums for version reproducibility.
- Inspects dimensions, dtypes, missing values, infinite values, duplicates, and label counts.
- Preserves txId -> raw label mapping separately from model input matrix X.
- Never treats 'unknown' labels as licit; excludes them from supervised training/evaluation.
- Excludes txId, time_step, class, and target from model features (documented justification).
- Computes optional graph structural features causally (no future time-step edge leakage).
- Fits imputers and scalers strictly on training data via Scikit-learn Pipelines.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import networkx as nx
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.schemas.feature_schemas import (
    ELLIPTIC_BASE_FEATURE_COLUMNS,
    ELLIPTIC_CAUSAL_GRAPH_COLUMNS,
    ELLIPTIC_EXCLUDED_COLUMNS,
    ELLIPTIC_SCHEMA_VERSION,
    PIPELINE_BITCOIN_ELLIPTIC,
    PREPROCESSING_VERSION,
)


def compute_file_sha256(path: Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(chunk_size)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def compute_dataset_checksum(data_dir: Path, filenames: List[str]) -> str:
    """Compute a deterministic combined SHA-256 checksum across dataset files."""
    combined = hashlib.sha256()
    for name in sorted(filenames):
        fpath = data_dir / name
        if fpath.exists():
            file_hash = compute_file_sha256(fpath)
            combined.update(f"{name}:{file_hash}\n".encode("utf-8"))
    return combined.hexdigest()


def _normalize_label(raw_value: Any) -> str:
    text = str(raw_value).strip().lower()
    if text in {"1", "1.0", "illicit"}:
        return "1"
    if text in {"2", "2.0", "licit"}:
        return "2"
    return "unknown"


def load_and_inspect_elliptic_dataset(
    data_dir: Path,
    include_causal_graph_features: bool = False,
) -> Dict[str, Any]:
    """
    Load Elliptic CSV files, perform thorough data quality inspection, map labels
    explicitly, detect duplicates/missing/infinite values, and separate unknown labels.

    Returns a dictionary with:
    - labeled_df: supervised-ready DataFrame (still containing txId, time_step, class, target)
    - unknown_df: unlabelled DataFrame preserved separately (never merged into licit!)
    - edges_df: raw edgelist DataFrame if present (for causal per-split degree computation)
    - tx_label_mapping: dict mapping txId (str) -> raw label ("1" | "2" | "unknown")
    - feature_columns: ordered list of valid numeric feature column names (excludes txId/time_step/class/target)
    - inspection_report: full dataset audit metadata
    - dataset_checksum: deterministic SHA-256 hex digest
    """
    data_dir = Path(data_dir)
    features_path = data_dir / "elliptic_txs_features.csv"
    classes_path = data_dir / "elliptic_txs_classes.csv"
    edgelist_path = data_dir / "elliptic_txs_edgelist.csv"

    if not features_path.exists() or not classes_path.exists():
        raise FileNotFoundError(
            f"Expected elliptic_txs_features.csv and elliptic_txs_classes.csv inside {data_dir}"
        )

    files_used = ["elliptic_txs_features.csv", "elliptic_txs_classes.csv"]
    if edgelist_path.exists():
        files_used.append("elliptic_txs_edgelist.csv")
    dataset_checksum = compute_dataset_checksum(data_dir, files_used)

    # elliptic_txs_features.csv has no header: col 0 = txId, col 1 = time_step, cols 2..N = features
    raw_features = pd.read_csv(features_path, header=None)
    if raw_features.shape[1] < 3:
        raise ValueError(
            f"elliptic_txs_features.csv must have at least 3 columns (txId, time_step, features); found {raw_features.shape[1]}."
        )

    n_raw_feats = raw_features.shape[1] - 2
    base_feature_cols = [f"feat_{i}" for i in range(1, n_raw_feats + 1)]
    raw_features.columns = ["txId", "time_step"] + base_feature_cols
    raw_features["txId"] = raw_features["txId"].astype(str).str.strip()
    raw_features["time_step"] = pd.to_numeric(raw_features["time_step"], errors="coerce")

    classes_df = pd.read_csv(classes_path)
    if "txId" not in classes_df.columns or "class" not in classes_df.columns:
        raise ValueError("elliptic_txs_classes.csv must contain 'txId' and 'class' columns.")
    classes_df["txId"] = classes_df["txId"].astype(str).str.strip()
    classes_df["class"] = classes_df["class"].apply(_normalize_label)

    # Raw inspection before deduplication
    raw_feature_rows = int(len(raw_features))
    raw_class_rows = int(len(classes_df))
    dup_feature_txids = int(raw_features.duplicated(subset=["txId"]).sum())
    dup_class_txids = int(classes_df.duplicated(subset=["txId"]).sum())
    dup_exact_feature_rows = int(raw_features.duplicated(subset=base_feature_cols).sum())

    # Deduplicate by txId deterministically (keep first occurrence)
    if dup_feature_txids > 0:
        raw_features = raw_features.drop_duplicates(subset=["txId"], keep="first").copy()
    if dup_class_txids > 0:
        classes_df = classes_df.drop_duplicates(subset=["txId"], keep="first").copy()

    # Coerce all feature columns to numeric (invalid strings become NaN)
    invalid_numeric_cells = 0
    for col in base_feature_cols:
        before_na = int(raw_features[col].isna().sum())
        raw_features[col] = pd.to_numeric(raw_features[col], errors="coerce")
        after_na = int(raw_features[col].isna().sum())
        invalid_numeric_cells += max(0, after_na - before_na)

    # Check infinite numerical values and replace with NaN for training-only imputation
    feat_matrix = raw_features[base_feature_cols].to_numpy(dtype=float)
    missing_before_merge = int(np.isnan(feat_matrix).sum())
    infinite_count = int(np.isinf(feat_matrix).sum())
    if infinite_count > 0:
        raw_features[base_feature_cols] = raw_features[base_feature_cols].replace(
            [np.inf, -np.inf], np.nan
        )

    # Missing time steps cannot be chronologically ordered -> drop and document
    missing_time_steps = int(raw_features["time_step"].isna().sum())
    if missing_time_steps > 0:
        raw_features = raw_features.dropna(subset=["time_step"]).copy()
    raw_features["time_step"] = raw_features["time_step"].astype(int)

    # Inner join keeps only transactions present in both tables
    merged = raw_features.merge(classes_df[["txId", "class"]], on="txId", how="inner")

    # Preserve original txId -> label mapping separately
    tx_label_mapping: Dict[str, str] = dict(zip(merged["txId"], merged["class"]))

    # Label counts across the full merged dataset
    class_counts = merged["class"].value_counts().to_dict()
    illicit_total = int(class_counts.get("1", 0))
    licit_total = int(class_counts.get("2", 0))
    unknown_total = int(class_counts.get("unknown", 0))

    # Separate unknown records — NEVER convert unknown to licit!
    unknown_df = merged[merged["class"] == "unknown"].copy().reset_index(drop=True)
    labeled_df = merged[merged["class"].isin(["1", "2"])].copy().reset_index(drop=True)
    # Positive class = 1 (illicit), Negative class = 0 (licit)
    labeled_df["target"] = (labeled_df["class"] == "1").astype(int)

    # Remove duplicate feature rows inside labeled data? Keep distinct txIds, report duplicates!
    labeled_dup_feature_rows = int(labeled_df.duplicated(subset=base_feature_cols).sum())

    # Identify all-NaN columns (must be checked using labeled data)
    all_nan_cols = [c for c in base_feature_cols if labeled_df[c].isna().all()]
    usable_feature_cols = [c for c in base_feature_cols if c not in all_nan_cols]

    # Load edgelist if available (used later for CAUSAL per-split graph features)
    edges_df: Optional[pd.DataFrame] = None
    edge_count = 0
    if edgelist_path.exists() and include_causal_graph_features:
        raw_edges = pd.read_csv(edgelist_path)
        if {"txId1", "txId2"}.issubset(raw_edges.columns):
            edges_df = raw_edges[["txId1", "txId2"]].copy()
            edges_df["txId1"] = edges_df["txId1"].astype(str).str.strip()
            edges_df["txId2"] = edges_df["txId2"].astype(str).str.strip()
            edges_df = edges_df.drop_duplicates()
            edge_count = int(len(edges_df))
            usable_feature_cols = usable_feature_cols + ELLIPTIC_CAUSAL_GRAPH_COLUMNS

    # Track per-column missing counts in labeled records
    missing_per_col = {
        c: int(labeled_df[c].isna().sum())
        for c in base_feature_cols
        if int(labeled_df[c].isna().sum()) > 0
    }

    dtype_summary = {
        "txId": "string (identifier, excluded from X)",
        "time_step": "int64 (temporal index, excluded from X)",
        "features": f"float64 ({len(base_feature_cols)} numeric columns)",
        "class": "categorical {'1': illicit, '2': licit, 'unknown': excluded}",
    }

    unique_steps = sorted(int(s) for s in merged["time_step"].unique())

    inspection_report: Dict[str, Any] = {
        "dataset_name": "Elliptic Bitcoin Transaction Dataset",
        "pipeline_id": PIPELINE_BITCOIN_ELLIPTIC,
        "preprocessing_version": PREPROCESSING_VERSION,
        "feature_schema_version": ELLIPTIC_SCHEMA_VERSION,
        "dataset_checksum_sha256": dataset_checksum,
        "files_used": files_used,
        "raw_features_rows": raw_feature_rows,
        "raw_features_cols": int(raw_features.shape[1]),
        "raw_classes_rows": raw_class_rows,
        "merged_rows": int(len(merged)),
        "labeled_rows": int(len(labeled_df)),
        "unknown_rows_excluded": unknown_total,
        "time_step_min": min(unique_steps) if unique_steps else None,
        "time_step_max": max(unique_steps) if unique_steps else None,
        "num_time_steps": len(unique_steps),
        "duplicate_feature_txids_removed": dup_feature_txids,
        "duplicate_class_txids_removed": dup_class_txids,
        "duplicate_exact_feature_rows_raw": dup_exact_feature_rows,
        "duplicate_exact_feature_rows_labeled": labeled_dup_feature_rows,
        "missing_values_total_raw": missing_before_merge,
        "invalid_numeric_cells_coerced_to_nan": invalid_numeric_cells,
        "infinite_values_replaced_with_nan": infinite_count,
        "missing_time_steps_dropped": missing_time_steps,
        "columns_with_missing_values": missing_per_col,
        "all_nan_columns_dropped": all_nan_cols,
        "dropped_columns_justified": ELLIPTIC_EXCLUDED_COLUMNS,
        "dtypes": dtype_summary,
        "raw_class_distribution": {
            "illicit_1": illicit_total,
            "licit_2": licit_total,
            "unknown": unknown_total,
            "illicit_pct_of_all": round(illicit_total / max(len(merged), 1) * 100, 3),
            "licit_pct_of_all": round(licit_total / max(len(merged), 1) * 100, 3),
            "unknown_pct_of_all": round(unknown_total / max(len(merged), 1) * 100, 3),
            "illicit_pct_of_labeled": round(illicit_total / max(len(labeled_df), 1) * 100, 3),
            "licit_pct_of_labeled": round(licit_total / max(len(labeled_df), 1) * 100, 3),
        },
        "causal_graph_features_enabled": bool(edges_df is not None),
        "edgelist_unique_edges": edge_count,
        "imputation_strategy": "SimpleImputer(strategy='median') fitted on training split only",
        "scaling_strategy": "StandardScaler() fitted on training split only for linear models (LogisticRegression); median imputation only for tree ensembles",
    }

    return {
        "labeled_df": labeled_df,
        "unknown_df": unknown_df,
        "all_tx_time_steps": dict(zip(merged["txId"], merged["time_step"])),
        "edges_df": edges_df,
        "tx_label_mapping": tx_label_mapping,
        "feature_columns": usable_feature_cols,
        "base_feature_columns": [c for c in base_feature_cols if c not in all_nan_cols],
        "inspection_report": inspection_report,
        "dataset_checksum": dataset_checksum,
    }


def add_causal_graph_features(
    split_df: pd.DataFrame,
    edges_df: Optional[pd.DataFrame],
    tx_time_steps: Dict[str, int],
    max_time_step: int,
) -> pd.DataFrame:
    """
    Compute directed in/out degree for transactions using ONLY edges whose endpoints
    exist at or before `max_time_step`. Prevents future transaction edges from leaking
    into historical training or validation records.
    """
    df = split_df.copy()
    if edges_df is None or edges_df.empty:
        df["nx_in_degree"] = 0.0
        df["nx_out_degree"] = 0.0
        return df

    src_steps = edges_df["txId1"].map(tx_time_steps)
    dst_steps = edges_df["txId2"].map(tx_time_steps)
    causal_mask = (src_steps <= max_time_step) & (dst_steps <= max_time_step)
    causal_edges = edges_df[causal_mask]

    if causal_edges.empty:
        df["nx_in_degree"] = 0.0
        df["nx_out_degree"] = 0.0
        return df

    graph = nx.from_pandas_edgelist(
        causal_edges, source="txId1", target="txId2", create_using=nx.DiGraph
    )
    in_deg = dict(graph.in_degree())
    out_deg = dict(graph.out_degree())
    df["nx_in_degree"] = df["txId"].map(in_deg).fillna(0.0).astype(float)
    df["nx_out_degree"] = df["txId"].map(out_deg).fillna(0.0).astype(float)
    return df


def build_preprocessing_steps(requires_scaling: bool) -> List[Tuple[str, Any]]:
    """
    Construct Scikit-learn preprocessing steps fitted exclusively on training data.
    - Imputer replaces NaN (and previously coerced +/-inf) with training median.
    - StandardScaler normalizes features for linear/distance-sensitive algorithms.
    """
    steps: List[Tuple[str, Any]] = [
        ("imputer", SimpleImputer(strategy="median")),
    ]
    if requires_scaling:
        steps.append(("scaler", StandardScaler()))
    return steps


def make_model_pipeline(estimator: Any, requires_scaling: bool) -> Pipeline:
    """Wrap preprocessing + estimator into a single leak-free Scikit-learn Pipeline."""
    steps = build_preprocessing_steps(requires_scaling=requires_scaling)
    steps.append(("model", estimator))
    return Pipeline(steps=steps)


def save_preprocessing_config(config: Dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(config, indent=2), encoding="utf-8")


def assert_no_forbidden_columns(feature_columns: List[str]) -> None:
    """Hard guardrail preventing identifiers, targets, or time_step from entering X."""
    forbidden = set(ELLIPTIC_EXCLUDED_COLUMNS.keys())
    leaked = [c for c in feature_columns if c in forbidden]
    if leaked:
        raise ValueError(
            f"Data leakage guard triggered: forbidden columns present in feature_columns: {leaked}"
        )


def build_preprocessing_config_record(
    inspection_report: Dict[str, Any],
    feature_columns: List[str],
    split_report: Dict[str, Any],
) -> Dict[str, Any]:
    """Build reproducible preprocessing configuration artifact saved alongside each model version."""
    return {
        "preprocessing_version": PREPROCESSING_VERSION,
        "feature_schema_version": ELLIPTIC_SCHEMA_VERSION,
        "pipeline_id": PIPELINE_BITCOIN_ELLIPTIC,
        "dataset_checksum_sha256": inspection_report["dataset_checksum_sha256"],
        "selected_feature_columns": feature_columns,
        "n_features": len(feature_columns),
        "excluded_columns": ELLIPTIC_EXCLUDED_COLUMNS,
        "all_nan_columns_dropped": inspection_report.get("all_nan_columns_dropped", []),
        "causal_graph_features_enabled": inspection_report.get("causal_graph_features_enabled", False),
        "imputation": {"strategy": "median", "fit_scope": "train_split_only"},
        "scaling": {
            "linear_models": "StandardScaler (fit_scope=train_split_only)",
            "tree_models": "none (scale-invariant)",
        },
        "unknown_label_handling": "excluded_from_supervised_training_and_evaluation",
        "label_mapping": {"1": "illicit (positive=1)", "2": "licit (negative=0)"},
        "infinite_value_handling": "replaced_with_nan_then_imputed_with_train_median",
        "split_summary": {
            "strategy": split_report["strategy"],
            "train_time_steps": split_report.get("train_time_steps"),
            "validation_time_steps": split_report.get("validation_time_steps"),
            "test_time_steps": split_report.get("test_time_steps"),
        },
        "reference_base_features": len(ELLIPTIC_BASE_FEATURE_COLUMNS),
    }
