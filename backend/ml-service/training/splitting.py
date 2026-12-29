"""
Scientifically appropriate dataset splitting for the Elliptic Bitcoin Transaction Dataset.

Uses a strict chronological 3-way split on `time_step`:
- Standard Elliptic (49 steps):
    * Train:      time steps 1..29  (used to fit preprocessing, resampling, and models)
    * Validation: time steps 30..34 (used strictly for model & hyperparameter selection)
    * Test:       time steps 35..49 (final holdout; untouched until final evaluation)

For smaller/subset datasets with fewer time steps, falls back adaptively to proportional
chronological slices (~60% train / ~15% val / ~25% test of unique sorted time steps) and
documents the exact steps used. Only uses stratified random splitting if no temporal column
exists or fewer than 3 distinct time steps exist (with explicit rationale).
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from sklearn.model_selection import train_test_split


def _class_breakdown(df: pd.DataFrame) -> Dict[str, Any]:
    total = int(len(df))
    illicit = int((df["target"] == 1).sum()) if total > 0 else 0
    licit = int((df["target"] == 0).sum()) if total > 0 else 0
    return {
        "total": total,
        "illicit": illicit,
        "licit": licit,
        "illicit_pct": round(illicit / max(total, 1) * 100, 3),
        "licit_pct": round(licit / max(total, 1) * 100, 3),
    }


def _has_both_classes(df: pd.DataFrame) -> bool:
    return len(df) > 0 and df["target"].nunique() >= 2


def create_chronological_split(
    labeled_df: pd.DataFrame,
    unknown_df: Optional[pd.DataFrame] = None,
    train_end_step: int = 29,
    val_end_step: int = 34,
    random_seed: int = 42,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, Dict[str, Any]]:
    """
    Partition labeled_df into (train_df, val_df, test_df) and return a full split report.
    Guarantees zero txId overlap across splits.
    """
    if labeled_df.empty:
        raise ValueError("Cannot split an empty labeled dataset.")

    has_time = "time_step" in labeled_df.columns
    unique_steps: List[int] = (
        sorted(int(s) for s in labeled_df["time_step"].dropna().unique()) if has_time else []
    )

    strategy = "chronological_temporal_split"
    rationale = (
        "Chronological split prevents temporal leakage across related transactions occurring "
        "in the same Bitcoin block/time-step window and mirrors real-world forward deployment."
    )
    used_random_seed: Optional[int] = None

    if has_time and len(unique_steps) >= 3:
        # Try standard Elliptic 1-29 / 30-34 / 35-49 boundaries first
        train_df = labeled_df[labeled_df["time_step"] <= train_end_step].copy()
        val_df = labeled_df[
            (labeled_df["time_step"] > train_end_step) & (labeled_df["time_step"] <= val_end_step)
        ].copy()
        test_df = labeled_df[labeled_df["time_step"] > val_end_step].copy()

        # Adaptive chronological boundaries for subset datasets or missing class in default range
        if not (
            _has_both_classes(train_df)
            and _has_both_classes(val_df)
            and _has_both_classes(test_df)
        ):
            n_steps = len(unique_steps)
            idx_train = max(1, int(round(n_steps * 0.6)))
            idx_val = max(idx_train + 1, int(round(n_steps * 0.75)))
            if idx_val >= n_steps:
                idx_val = n_steps - 1
                idx_train = max(1, idx_val - 1)

            adaptive_train_end = unique_steps[idx_train - 1]
            adaptive_val_end = unique_steps[idx_val - 1]
            train_df = labeled_df[labeled_df["time_step"] <= adaptive_train_end].copy()
            val_df = labeled_df[
                (labeled_df["time_step"] > adaptive_train_end)
                & (labeled_df["time_step"] <= adaptive_val_end)
            ].copy()
            test_df = labeled_df[labeled_df["time_step"] > adaptive_val_end].copy()
            train_end_step = adaptive_train_end
            val_end_step = adaptive_val_end
            strategy = "chronological_temporal_split_adaptive"
            rationale = (
                f"Standard boundaries (1-29 / 30-34 / 35-49) were infeasible for this dataset's "
                f"{n_steps} unique time steps; applied adaptive chronological split at "
                f"train<={train_end_step}, val<={val_end_step}, test>{val_end_step}."
            )

        if not (
            _has_both_classes(train_df)
            and _has_both_classes(val_df)
            and _has_both_classes(test_df)
        ):
            # Final documented fallback when a tiny/degenerate subset has single-class time steps
            strategy = "stratified_random_fallback"
            used_random_seed = random_seed
            rationale = (
                "Chronological split could not guarantee both classes in all three splits due to "
                "dataset limitations (too few time steps or single-class temporal blocks). Fell back "
                "to stratified random split (60% train / 15% validation / 25% test)."
            )
            train_df, temp_df = train_test_split(
                labeled_df,
                test_size=0.40,
                stratify=labeled_df["target"],
                random_state=random_seed,
            )
            val_df, test_df = train_test_split(
                temp_df,
                test_size=0.625,  # 0.40 * 0.625 = 0.25 final test, 0.15 val
                stratify=temp_df["target"],
                random_state=random_seed,
            )
            train_df, val_df, test_df = train_df.copy(), val_df.copy(), test_df.copy()
    else:
        strategy = "stratified_random_fallback"
        used_random_seed = random_seed
        rationale = (
            "Dataset lacks >= 3 distinct temporal steps; fell back to stratified random split "
            "(60% train / 15% validation / 25% test)."
        )
        train_df, temp_df = train_test_split(
            labeled_df,
            test_size=0.40,
            stratify=labeled_df["target"],
            random_state=random_seed,
        )
        val_df, test_df = train_test_split(
            temp_df,
            test_size=0.625,
            stratify=temp_df["target"],
            random_state=random_seed,
        )
        train_df, val_df, test_df = train_df.copy(), val_df.copy(), test_df.copy()

    # Verify strict zero-overlap across transaction identifiers
    if "txId" in labeled_df.columns:
        tr_ids = set(train_df["txId"])
        va_ids = set(val_df["txId"])
        te_ids = set(test_df["txId"])
        if (tr_ids & va_ids) or (tr_ids & te_ids) or (va_ids & te_ids):
            raise RuntimeError("Data leakage detected: overlapping txId across train/val/test splits!")

    unknown_split_counts: Dict[str, int] = {"train_period": 0, "validation_period": 0, "test_period": 0}
    if unknown_df is not None and not unknown_df.empty and "time_step" in unknown_df.columns and "chronological" in strategy:
        unknown_split_counts = {
            "train_period": int((unknown_df["time_step"] <= train_end_step).sum()),
            "validation_period": int(
                ((unknown_df["time_step"] > train_end_step) & (unknown_df["time_step"] <= val_end_step)).sum()
            ),
            "test_period": int((unknown_df["time_step"] > val_end_step).sum()),
        }

    def _step_range(df: pd.DataFrame) -> Optional[Dict[str, int]]:
        if "time_step" not in df.columns or df.empty:
            return None
        return {
            "min": int(df["time_step"].min()),
            "max": int(df["time_step"].max()),
            "num_steps": int(df["time_step"].nunique()),
        }

    split_report: Dict[str, Any] = {
        "strategy": strategy,
        "rationale": rationale,
        "random_seed": used_random_seed if used_random_seed is not None else random_seed,
        "temporal_leakage_prevented": "chronological" in strategy,
        "train_time_steps": _step_range(train_df) if "chronological" in strategy else None,
        "validation_time_steps": _step_range(val_df) if "chronological" in strategy else None,
        "test_time_steps": _step_range(test_df) if "chronological" in strategy else None,
        "train_samples": int(len(train_df)),
        "validation_samples": int(len(val_df)),
        "test_samples": int(len(test_df)),
        "class_distribution": {
            "train": _class_breakdown(train_df),
            "validation": _class_breakdown(val_df),
            "test": _class_breakdown(test_df),
        },
        "unknown_excluded_by_period": unknown_split_counts,
        "notes": [
            "Validation split is used strictly for hyperparameter, imbalance-strategy, and model selection.",
            "Test split remains untouched until final evaluation of frozen models.",
            "All preprocessing transformers (imputers, scalers) and resampling steps are fit on training split only.",
        ],
    }

    return train_df, val_df, test_df, split_report
