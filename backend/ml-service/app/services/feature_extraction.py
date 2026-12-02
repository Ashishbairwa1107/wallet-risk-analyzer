from typing import Any, Dict, List, Optional
import networkx as nx
import numpy as np
import pandas as pd

from app.schemas.prediction_schema import WalletEdgeInput, WalletFeaturesInput


def extract_wallet_feature_vector(
    wallet_features: WalletFeaturesInput,
    graph_edges: Optional[List[WalletEdgeInput]] = None,
) -> Dict[str, Any]:
    """
    Build normalized behavioral and optional NetworkX graph features using Pandas and NumPy.
    """
    total_tx = max(wallet_features.total_transactions, 0)
    in_tx = wallet_features.incoming_transactions
    out_tx = wallet_features.outgoing_transactions

    in_out_tx_ratio = float(np.round(out_tx / max(in_tx, 1), 4))
    counterparty_diversity_ratio = float(
        np.round(wallet_features.unique_counterparties / max(total_tx, 1), 4)
    )
    failed_ratio = float(
        np.round(wallet_features.failed_transactions / max(total_tx, 1), 4)
    )
    value_spike_ratio = float(
        np.round(
            wallet_features.max_transaction_value
            / max(wallet_features.average_transaction_value, 1e-9),
            4,
        )
        if wallet_features.average_transaction_value > 0
        else 0.0
    )

    graph_metrics: Dict[str, float] = {
        "graph_node_count": 0,
        "graph_edge_count": 0,
        "graph_density": 0.0,
        "graph_avg_degree": 0.0,
    }

    if graph_edges:
        graph = nx.DiGraph()
        for edge in graph_edges:
            graph.add_edge(edge.source.lower(), edge.target.lower(), weight=edge.weight)
        node_count = graph.number_of_nodes()
        edge_count = graph.number_of_edges()
        graph_metrics = {
            "graph_node_count": node_count,
            "graph_edge_count": edge_count,
            "graph_density": float(np.round(nx.density(graph), 4)) if node_count > 1 else 0.0,
            "graph_avg_degree": float(np.round((2 * edge_count) / max(node_count, 1), 4)),
        }

    feature_dict: Dict[str, Any] = {
        "total_transactions": total_tx,
        "incoming_transactions": in_tx,
        "outgoing_transactions": out_tx,
        "incoming_value": wallet_features.incoming_value,
        "outgoing_value": wallet_features.outgoing_value,
        "average_transaction_value": wallet_features.average_transaction_value,
        "max_transaction_value": wallet_features.max_transaction_value,
        "unique_counterparties": wallet_features.unique_counterparties,
        "failed_transactions": wallet_features.failed_transactions,
        "tx_per_day": wallet_features.tx_per_day,
        "pass_through_ratio": wallet_features.pass_through_ratio,
        "rapid_turnaround_count": wallet_features.rapid_turnaround_count,
        "top_counterparty_share": wallet_features.top_counterparty_share,
        "in_out_tx_ratio": in_out_tx_ratio,
        "counterparty_diversity_ratio": counterparty_diversity_ratio,
        "failed_ratio": failed_ratio,
        "value_spike_ratio": value_spike_ratio,
        **graph_metrics,
    }

    # Validate DataFrame construction for downstream Scikit-learn compatibility
    df = pd.DataFrame([feature_dict])
    return df.iloc[0].to_dict()
