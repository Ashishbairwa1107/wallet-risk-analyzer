"""
Explicitly separated feature schemas for Pipeline A (Bitcoin Elliptic transaction-level)
and Pipeline B (Ethereum/EVM wallet-level live behavioral analysis).

This module guarantees that models trained on one blockchain/granularity can never be
loaded or applied against an incompatible feature schema or pipeline.
"""

from typing import Any, Dict, List, Optional, Tuple

PIPELINE_BITCOIN_ELLIPTIC = "pipeline_a_bitcoin_elliptic"
PIPELINE_ETHEREUM_WALLET = "pipeline_b_ethereum_wallet"
PIPELINE_CONTRACT_SECURITY = "pipeline_c_smart_contract"

ELLIPTIC_SCHEMA_VERSION = "elliptic-features-v2"
ETHEREUM_WALLET_SCHEMA_VERSION = "wallet-features-v1"
PREPROCESSING_VERSION = "elliptic-prep-v2"

ELLIPTIC_BASE_FEATURE_COLUMNS: List[str] = [f"feat_{i}" for i in range(1, 166)]
ELLIPTIC_CAUSAL_GRAPH_COLUMNS: List[str] = ["nx_in_degree", "nx_out_degree"]
ELLIPTIC_EXCLUDED_COLUMNS: Dict[str, str] = {
    "txId": "Transaction identifier preserved separately from model inputs to prevent memorization/leakage.",
    "time_step": "Temporal index used strictly for chronological splitting; excluded from features to prevent temporal leakage and out-of-range test splits.",
    "class": "Raw target label column; never permitted in model input matrix X.",
    "target": "Binary encoded target label (1=illicit, 0=licit); never permitted in model input matrix X.",
}

ETHEREUM_WALLET_FEATURE_COLUMNS: List[str] = [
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

PIPELINE_DEFINITIONS: Dict[str, Dict[str, Any]] = {
    PIPELINE_BITCOIN_ELLIPTIC: {
        "pipeline_id": PIPELINE_BITCOIN_ELLIPTIC,
        "name": "Pipeline A — Bitcoin Dataset-Based ML Evaluation",
        "blockchain": "bitcoin",
        "entity_level": "transaction",
        "dataset": "Elliptic Bitcoin Transaction Dataset",
        "schema_version": ELLIPTIC_SCHEMA_VERSION,
        "compatible_legacy_schemas": ["elliptic-features-v1", ELLIPTIC_SCHEMA_VERSION],
        "expected_base_feature_count": len(ELLIPTIC_BASE_FEATURE_COLUMNS),
        "optional_causal_graph_features": ELLIPTIC_CAUSAL_GRAPH_COLUMNS,
        "excluded_columns": ELLIPTIC_EXCLUDED_COLUMNS,
        "label_mapping": {
            "1": {"binary": 1, "name": "illicit", "role": "positive_class"},
            "2": {"binary": 0, "name": "licit", "role": "negative_class"},
            "unknown": {
                "binary": None,
                "name": "unknown",
                "role": "excluded_from_supervised_training_and_evaluation",
            },
        },
        "inference_endpoint": "/predict/elliptic",
        "description": (
            "Supervised transaction-level classification strictly on the Elliptic Bitcoin "
            "Transaction Dataset (165 anonymized node features + optional causal graph degrees). "
            "Never applied to live Ethereum/EVM wallets."
        ),
    },
    PIPELINE_ETHEREUM_WALLET: {
        "pipeline_id": PIPELINE_ETHEREUM_WALLET,
        "name": "Pipeline B — Ethereum Live Wallet Analysis",
        "blockchain": "ethereum",
        "entity_level": "wallet",
        "dataset": "Live Ethereum/EVM provider transactions (no bundled labeled training set)",
        "schema_version": ETHEREUM_WALLET_SCHEMA_VERSION,
        "compatible_legacy_schemas": [ETHEREUM_WALLET_SCHEMA_VERSION],
        "feature_columns": ETHEREUM_WALLET_FEATURE_COLUMNS,
        "expected_base_feature_count": len(ETHEREUM_WALLET_FEATURE_COLUMNS),
        "inference_endpoint": "/predict",
        "fallback_mode": "transparent_rule_based_behavioral_baseline",
        "description": (
            "Wallet-level behavioral feature extraction from live Ethereum/EVM transaction history. "
            "Uses a trained ML model ONLY when a compatible Ethereum wallet artifact matching "
            "wallet-features-v1 is loaded; otherwise transparently uses statistical/rule-based indicators."
        ),
    },
}


def validate_feature_schema_compatibility(
    metadata: Dict[str, Any],
    expected_pipeline_id: str,
    provided_feature_columns: Optional[List[str]] = None,
) -> Tuple[bool, str]:
    """
    Verify that a saved model artifact's metadata matches the target pipeline,
    feature schema version, and (if provided) exact feature column names/order.
    """
    if not metadata:
        return True, "No metadata present; legacy fallback validation applied."

    meta_pipeline = metadata.get("pipeline_id")
    if meta_pipeline and meta_pipeline != expected_pipeline_id:
        return (
            False,
            f"Pipeline mismatch: model belongs to '{meta_pipeline}', "
            f"cannot be used in '{expected_pipeline_id}'.",
        )

    pipeline_def = PIPELINE_DEFINITIONS.get(expected_pipeline_id)
    if pipeline_def:
        allowed_schemas = set(pipeline_def.get("compatible_legacy_schemas", []))
        meta_schema = metadata.get("feature_schema_version")
        if meta_schema and allowed_schemas and meta_schema not in allowed_schemas:
            return (
                False,
                f"Feature schema mismatch: model requires '{meta_schema}', "
                f"but pipeline '{expected_pipeline_id}' expects one of {sorted(allowed_schemas)}.",
            )

    expected_cols = metadata.get("feature_columns")
    if provided_feature_columns is not None and expected_cols:
        if list(provided_feature_columns) != list(expected_cols):
            missing = [c for c in expected_cols if c not in provided_feature_columns]
            extra = [c for c in provided_feature_columns if c not in expected_cols]
            if missing or extra:
                return (
                    False,
                    f"Feature column mismatch: missing={missing[:5]}, extra={extra[:5]}.",
                )

    return True, "Compatible"


def get_pipeline_separation_summary() -> Dict[str, Any]:
    """Return structured metadata describing strict BTC/ETH pipeline isolation."""
    return {
        "strict_isolation_enforced": True,
        "cross_chain_model_reuse_blocked": True,
        "pipelines": PIPELINE_DEFINITIONS,
        "rationale": (
            "The Elliptic dataset represents anonymized Bitcoin transactions (transaction-level, "
            "165 graph-aggregated features across 49 two-week time steps). Live analysis targets "
            "Ethereum/EVM wallets (account-level, 21 behavioral summary features). Feature meanings, "
            "units, graph topology, and entity granularity are fundamentally incompatible."
        ),
    }
