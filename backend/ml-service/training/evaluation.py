"""
Genuine ML evaluation metrics computed strictly from real model predictions and continuous
probability/decision scores.

- Positive class is explicitly defined as 1 (illicit).
- PR-AUC is computed using continuous probabilities/scores via average_precision_score
  (never hard 0/1 class predictions).
- ROC-AUC is computed using continuous probabilities/scores when both classes exist.
- Reports per-class precision, recall, F1-score, support, and named confusion matrix counts.
- Returns downsampled PR and ROC curve points for interactive frontend visualization.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)


def _downsample_curve(
    xs: np.ndarray, ys: np.ndarray, thresholds: Optional[np.ndarray] = None, max_points: int = 80
) -> List[Dict[str, Optional[float]]]:
    n = len(xs)
    if n == 0:
        return []
    if n <= max_points:
        indices = np.arange(n)
    else:
        indices = np.unique(np.linspace(0, n - 1, max_points, dtype=int))

    points: List[Dict[str, Optional[float]]] = []
    for i in indices:
        thr_val: Optional[float] = None
        if thresholds is not None and i < len(thresholds):
            raw_t = float(thresholds[i])
            if np.isfinite(raw_t):
                thr_val = round(raw_t, 5)
        points.append(
            {
                "x": round(float(xs[i]), 5),
                "y": round(float(ys[i]), 5),
                "threshold": thr_val,
            }
        )
    return points


def extract_positive_class_scores(model: Any, X: np.ndarray) -> np.ndarray:
    """
    Extract continuous scores for the illicit positive class (label=1).
    Uses predict_proba[:, pos_idx] when available, otherwise decision_function.
    """
    final_est = model.steps[-1][1] if hasattr(model, "steps") and model.steps else model
    raw_classes = getattr(model, "classes_", getattr(final_est, "classes_", None))
    classes = [c.item() if hasattr(c, "item") else c for c in list(raw_classes)] if raw_classes is not None else [0, 1]

    pos_idx = 1 if len(classes) > 1 else 0
    for idx, cls in enumerate(classes):
        if cls == 1 or str(cls) == "1":
            pos_idx = idx
            break

    if hasattr(model, "predict_proba"):
        probs = model.predict_proba(X)
        if probs.ndim == 2 and probs.shape[1] > pos_idx:
            return np.asarray(probs[:, pos_idx], dtype=float)
        return np.asarray(probs.ravel(), dtype=float)

    if hasattr(model, "decision_function"):
        scores = np.asarray(model.decision_function(X), dtype=float).ravel()
        return scores

    raise ValueError(
        f"Model {type(model).__name__} provides neither predict_proba nor decision_function; "
        "continuous scores are required to compute genuine PR-AUC."
    )


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_score: np.ndarray,
    split_name: str = "test",
    positive_class: int = 1,
    include_curves: bool = True,
    max_curve_points: int = 80,
) -> Dict[str, Any]:
    """
    Compute complete binary classification metrics with illicit=1 as positive class.
    """
    yt = np.asarray(y_true, dtype=int)
    yp = np.asarray(y_pred, dtype=int)
    ys = np.asarray(y_score, dtype=float)

    if len(yt) == 0:
        raise ValueError(f"Cannot evaluate empty split '{split_name}'.")
    if len(yt) != len(yp) or len(yt) != len(ys):
        raise ValueError("y_true, y_pred, and y_score must have identical lengths.")
    if not np.all(np.isfinite(ys)):
        raise ValueError("Continuous prediction scores contain NaN or infinite values.")

    accuracy = float(accuracy_score(yt, yp))
    precision = float(precision_score(yt, yp, pos_label=positive_class, zero_division=0))
    recall = float(recall_score(yt, yp, pos_label=positive_class, zero_division=0))
    f1 = float(f1_score(yt, yp, pos_label=positive_class, zero_division=0))

    # Fixed [0, 1] label order guarantees cm = [[TN, FP], [FN, TP]] even if one class is absent
    cm_arr = confusion_matrix(yt, yp, labels=[0, 1])
    tn, fp, fn, tp = (int(cm_arr[0, 0]), int(cm_arr[0, 1]), int(cm_arr[1, 0]), int(cm_arr[1, 1]))

    both_classes_present = len(np.unique(yt)) == 2
    pr_auc: Optional[float] = None
    roc_auc: Optional[float] = None
    pr_curve_points: List[Dict[str, Optional[float]]] = []
    roc_curve_points: List[Dict[str, Optional[float]]] = []
    brier_score: Optional[float] = None

    if both_classes_present:
        pr_auc = float(average_precision_score(yt, ys, pos_label=positive_class))
        roc_auc = float(roc_auc_score(yt, ys))

        if include_curves:
            prec_arr, rec_arr, pr_thr = precision_recall_curve(yt, ys, pos_label=positive_class)
            # x = recall, y = precision
            pr_curve_points = _downsample_curve(rec_arr[::-1], prec_arr[::-1], pr_thr[::-1], max_curve_points)

            fpr_arr, tpr_arr, roc_thr = roc_curve(yt, ys, pos_label=positive_class)
            roc_curve_points = _downsample_curve(fpr_arr, tpr_arr, roc_thr, max_curve_points)

    # Brier score applies only when scores are valid probabilities in [0, 1]
    if np.all((ys >= 0.0) & (ys <= 1.0)):
        brier_score = float(brier_score_loss(yt, ys, pos_label=positive_class))

    # Per-class precision, recall, F1, support
    per_class: Dict[str, Dict[str, Any]] = {}
    for cls_val, cls_name in ((0, "licit"), (1, "illicit")):
        p_c = float(precision_score(yt, yp, pos_label=cls_val, zero_division=0))
        r_c = float(recall_score(yt, yp, pos_label=cls_val, zero_division=0))
        f_c = float(f1_score(yt, yp, pos_label=cls_val, zero_division=0))
        sup = int(np.sum(yt == cls_val))
        per_class[cls_name] = {
            "label": cls_val,
            "precision": round(p_c, 4),
            "recall": round(r_c, 4),
            "f1_score": round(f_c, 4),
            "support": sup,
        }

    illicit_count = int(np.sum(yt == 1))
    licit_count = int(np.sum(yt == 0))

    result: Dict[str, Any] = {
        "split": split_name,
        "positive_class": positive_class,
        "positive_class_name": "illicit",
        "score_source": "continuous_probability_or_decision_score",
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "pr_auc": round(pr_auc, 4) if pr_auc is not None else None,
        "roc_auc": round(roc_auc, 4) if roc_auc is not None else None,
        "brier_score": round(brier_score, 4) if brier_score is not None else None,
        "calibrated": False,
        "confusion_matrix": [[tn, fp], [fn, tp]],
        "confusion_matrix_counts": {
            "true_negatives": tn,
            "false_positives": fp,
            "false_negatives": fn,
            "true_positives": tp,
        },
        "per_class": per_class,
        "sample_count": int(len(yt)),
        "illicit_count": illicit_count,
        "licit_count": licit_count,
        "illicit_prevalence": round(illicit_count / max(len(yt), 1), 4),
        "error_impact": {
            "false_positives_impact": (
                f"{fp} licit transaction(s) flagged as illicit — increases manual review burden "
                "and risks falsely suspecting legitimate actors."
            ),
            "false_negatives_impact": (
                f"{fn} illicit transaction(s) missed as licit — allows suspicious activity to "
                "evade detection and poses compliance/security risk."
            ),
        },
    }

    if include_curves:
        result["pr_curve"] = [{"recall": pt["x"], "precision": pt["y"], "threshold": pt["threshold"]} for pt in pr_curve_points]
        result["roc_curve"] = [{"fpr": pt["x"], "tpr": pt["y"], "threshold": pt["threshold"]} for pt in roc_curve_points]

    return result
