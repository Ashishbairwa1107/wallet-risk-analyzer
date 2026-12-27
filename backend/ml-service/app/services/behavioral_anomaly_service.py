from __future__ import annotations

import math
from typing import List, Optional, Tuple
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from app.schemas.behavioral_schema import (
    BehavioralAnomalyRecord,
    BehavioralAnomalyRequest,
    BehavioralAnomalyResponse,
    BehavioralTransactionInput,
)

MIN_BASELINE_SAMPLES = 20
FEATURE_NAMES = [
    "log_value",
    "direction_outgoing",
    "hour_sin",
    "hour_cos",
    "weekday_sin",
    "weekday_cos",
    "log_interval_hours",
]


def _build_feature_frame(
    txs: List[BehavioralTransactionInput],
) -> Tuple[pd.DataFrame, List[BehavioralTransactionInput]]:
    ordered = sorted(
        [t for t in txs if t.timestamp_ms is not None and math.isfinite(t.timestamp_ms)],
        key=lambda x: x.timestamp_ms or 0.0,
    )
    rows = []
    valid_txs = []
    prev_ts: Optional[float] = None
    for tx in ordered:
        if tx.value is None or not math.isfinite(tx.value) or tx.value < 0:
            prev_ts = tx.timestamp_ms
            continue
        ts_ms = float(tx.timestamp_ms or 0.0)
        hour = tx.hour_utc if tx.hour_utc is not None else int(((ts_ms / 1000.0) % 86400) // 3600)
        weekday = tx.weekday_utc if tx.weekday_utc is not None else int((((ts_ms / 1000.0) // 86400) + 4) % 7)
        interval_hours = max((ts_ms - prev_ts) / 3_600_000.0, 0.0) if prev_ts is not None else 0.0
        prev_ts = ts_ms

        rows.append(
            {
                "log_value": math.log1p(max(float(tx.value), 0.0)),
                "direction_outgoing": 1.0 if tx.direction.lower() == "outgoing" else 0.0,
                "hour_sin": math.sin(2.0 * math.pi * (hour / 24.0)),
                "hour_cos": math.cos(2.0 * math.pi * (hour / 24.0)),
                "weekday_sin": math.sin(2.0 * math.pi * (weekday / 7.0)),
                "weekday_cos": math.cos(2.0 * math.pi * (weekday / 7.0)),
                "log_interval_hours": math.log1p(interval_hours),
            }
        )
        valid_txs.append(tx)

    if not rows:
        return pd.DataFrame(columns=FEATURE_NAMES), []
    return pd.DataFrame(rows, columns=FEATURE_NAMES), valid_txs


def evaluate_behavioral_anomalies(request: BehavioralAnomalyRequest) -> BehavioralAnomalyResponse:
    base_df, _ = _build_feature_frame(request.baseline_transactions)
    curr_df, curr_valid = _build_feature_frame(request.current_transactions)

    if len(base_df) < MIN_BASELINE_SAMPLES or len(curr_df) < 1:
        return BehavioralAnomalyResponse(
            status="insufficient_data",
            wallet_address=request.wallet_address.lower(),
            blockchain=request.blockchain.lower(),
            asset=request.asset,
            baseline_count=len(base_df),
            current_count=len(curr_df),
            min_required_baseline=MIN_BASELINE_SAMPLES,
            outlier_count=0,
            outlier_rate=None,
            mean_decision_score=None,
            anomalies=[],
            features_used=FEATURE_NAMES,
            limitations=[
                f"Unsupervised IsolationForest requires at least {MIN_BASELINE_SAMPLES} valid baseline transactions with numeric value and timestamp, and at least 1 valid current transaction.",
                "Missing timestamps or missing values are excluded rather than imputed as zero.",
            ],
            message=(
                f"Insufficient baseline data for ML behavioral anomaly detection "
                f"(found {len(base_df)} baseline, {len(curr_df)} current; require >= {MIN_BASELINE_SAMPLES} baseline and >= 1 current)."
            ),
        )

    scaler = StandardScaler()
    X_base = scaler.fit_transform(base_df.to_numpy(dtype=float))
    X_curr = scaler.transform(curr_df.to_numpy(dtype=float))

    model = IsolationForest(
        n_estimators=100,
        contamination=request.contamination,
        random_state=42,
    )
    model.fit(X_base)

    preds = model.predict(X_curr)  # -1 = outlier, 1 = inlier
    decision_scores = model.decision_function(X_curr)

    anomalies: List[BehavioralAnomalyRecord] = []
    for idx, (pred, score) in enumerate(zip(preds, decision_scores)):
        if pred != -1:
            continue
        tx = curr_valid[idx]
        # Identify which scaled features deviated most from the baseline mean
        z_row = np.abs(X_curr[idx])
        top_idx = int(np.argmax(z_row))
        top_feature = FEATURE_NAMES[top_idx]
        top_z = float(z_row[top_idx])
        reason = (
            f"Flagged as an unsupervised behavioral outlier relative to this wallet's historical baseline "
            f"(largest standardized shift in {top_feature}: {top_z:.2f}σ)."
        )
        anomalies.append(
            BehavioralAnomalyRecord(
                tx_hash=tx.tx_hash,
                anomaly_score=round(float(-score), 4),
                reason=reason,
                value=tx.value,
                direction=tx.direction,
                timestamp_ms=tx.timestamp_ms,
            )
        )

    anomalies.sort(key=lambda r: r.anomaly_score, reverse=True)
    outlier_rate = round(len(anomalies) / len(curr_df), 4)
    mean_score = round(float(np.mean(decision_scores)), 4)

    return BehavioralAnomalyResponse(
        status="evaluated",
        wallet_address=request.wallet_address.lower(),
        blockchain=request.blockchain.lower(),
        asset=request.asset,
        baseline_count=len(base_df),
        current_count=len(curr_df),
        min_required_baseline=MIN_BASELINE_SAMPLES,
        outlier_count=len(anomalies),
        outlier_rate=outlier_rate,
        mean_decision_score=mean_score,
        anomalies=anomalies[:25],
        features_used=FEATURE_NAMES,
        limitations=[
            "IsolationForest is an unsupervised outlier detector fit strictly on this wallet's own baseline history; it does not predict fraud or criminal intent.",
            "Outlier status reflects deviation in value, direction, UTC cyclical timing, or inter-transaction interval relative to observed baseline records.",
        ],
        message=(
            f"Evaluated {len(curr_df)} current transactions against {len(base_df)} baseline transactions "
            f"({len(anomalies)} behavioral outlier(s) detected)."
        ),
        metadata={"contamination": request.contamination, "n_estimators": 100},
    )
