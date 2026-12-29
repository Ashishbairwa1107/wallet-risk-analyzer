"""
Leak-free, training-only class imbalance handling utilities.

IMPORTANT:
- Resampling is applied STRICTLY inside the training set, AFTER train/val/test splitting.
- Validation and test sets are NEVER resampled or given synthetic samples.
- Implemented with NumPy and scikit-learn (no external imbalanced-learn dependency required).
"""

from __future__ import annotations

from typing import Any, Dict, Tuple

import numpy as np
from sklearn.neighbors import NearestNeighbors


SUPPORTED_IMBALANCE_STRATEGIES = (
    "none",
    "class_weight",
    "random_oversample",
    "random_undersample",
    "smote",
)


def inspect_class_balance(y: np.ndarray) -> Dict[str, Any]:
    y_arr = np.asarray(y, dtype=int)
    n_total = int(len(y_arr))
    n_pos = int(np.sum(y_arr == 1))
    n_neg = int(np.sum(y_arr == 0))
    ratio = round(n_neg / max(n_pos, 1), 3) if n_pos > 0 else None
    return {
        "total": n_total,
        "illicit_count": n_pos,
        "licit_count": n_neg,
        "illicit_ratio": round(n_pos / max(n_total, 1), 4),
        "majority_to_minority_ratio": ratio,
        "is_imbalanced": bool(n_pos > 0 and (n_neg / n_pos >= 2.0 or n_pos / n_neg >= 2.0)),
    }


def resample_training_data(
    X_train: np.ndarray,
    y_train: np.ndarray,
    strategy: str = "none",
    random_state: int = 42,
    target_ratio: float = 0.5,
) -> Tuple[np.ndarray, np.ndarray, Dict[str, Any]]:
    """
    Apply imbalance handling strictly to preprocessed training arrays (X_train, y_train).

    `target_ratio`: desired minority / majority ratio after oversampling or undersampling
    (e.g., 0.5 raises minority count to 50% of majority count without aggressively flooding
    sparse regions with synthetic points).
    """
    if strategy not in SUPPORTED_IMBALANCE_STRATEGIES:
        raise ValueError(
            f"Unsupported imbalance strategy '{strategy}'. Choose from {SUPPORTED_IMBALANCE_STRATEGIES}."
        )

    X = np.asarray(X_train, dtype=float)
    y = np.asarray(y_train, dtype=int)
    before = inspect_class_balance(y)

    if strategy in ("none", "class_weight"):
        return X, y, {
            "strategy": strategy,
            "applied_to": "train_only",
            "resampling_performed": False,
            "before": before,
            "after": before,
        }

    rng = np.random.RandomState(random_state)
    pos_idx = np.where(y == 1)[0]
    neg_idx = np.where(y == 0)[0]

    if len(pos_idx) == 0 or len(neg_idx) == 0:
        return X, y, {
            "strategy": strategy,
            "applied_to": "train_only",
            "resampling_performed": False,
            "note": "Skipped resampling because training split contains only one class.",
            "before": before,
            "after": before,
        }

    # Identify minority & majority cleanly
    if len(pos_idx) <= len(neg_idx):
        min_idx, maj_idx, min_label, maj_label = pos_idx, neg_idx, 1, 0
    else:
        min_idx, maj_idx, min_label, maj_label = neg_idx, pos_idx, 0, 1

    n_min = len(min_idx)
    n_maj = len(maj_idx)
    desired_min = int(round(n_maj * np.clip(target_ratio, 0.1, 1.0)))

    if strategy == "random_oversample":
        if desired_min <= n_min:
            X_res, y_res = X, y
        else:
            extra_needed = desired_min - n_min
            sampled = rng.choice(min_idx, size=extra_needed, replace=True)
            X_res = np.vstack([X, X[sampled]])
            y_res = np.concatenate([y, np.full(extra_needed, min_label, dtype=int)])

    elif strategy == "random_undersample":
        desired_maj = int(round(n_min / np.clip(target_ratio, 0.1, 1.0)))
        if desired_maj >= n_maj:
            X_res, y_res = X, y
        else:
            kept_maj = rng.choice(maj_idx, size=desired_maj, replace=False)
            keep_all = np.concatenate([min_idx, kept_maj])
            rng.shuffle(keep_all)
            X_res = X[keep_all]
            y_res = y[keep_all]

    elif strategy == "smote":
        if desired_min <= n_min or n_min < 2:
            X_res, y_res = X, y
        else:
            extra_needed = desired_min - n_min
            X_min = X[min_idx]
            k = min(5, n_min - 1)
            nn = NearestNeighbors(n_neighbors=k + 1)
            nn.fit(X_min)
            _, neighbors = nn.kneighbors(X_min)

            synthetic = np.empty((extra_needed, X.shape[1]), dtype=float)
            for i in range(extra_needed):
                base_i = rng.randint(0, n_min)
                # Exclude self at neighbor slot 0
                nn_slot = rng.randint(1, k + 1)
                neighbor_i = neighbors[base_i, nn_slot]
                alpha = rng.uniform(0.0, 1.0)
                synthetic[i] = X_min[base_i] + alpha * (X_min[neighbor_i] - X_min[base_i])

            X_res = np.vstack([X, synthetic])
            y_res = np.concatenate([y, np.full(extra_needed, min_label, dtype=int)])
    else:
        X_res, y_res = X, y

    after = inspect_class_balance(y_res)
    return X_res, y_res, {
        "strategy": strategy,
        "applied_to": "train_only",
        "resampling_performed": True,
        "target_ratio": target_ratio,
        "synthetic_or_resampled_delta": int(len(y_res) - len(y)),
        "before": before,
        "after": after,
        "random_state": random_state,
    }
