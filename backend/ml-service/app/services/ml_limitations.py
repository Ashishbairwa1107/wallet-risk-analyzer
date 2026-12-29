"""
Structured documentation of ML model limitations, risks, and academic caveats.
Returned by evaluation/metadata endpoints and rendered in the ML Evaluation dashboard.
"""

from typing import Any, Dict, List


MODEL_LIMITATIONS: List[Dict[str, str]] = [
    {
        "id": "dataset_coverage",
        "title": "Dataset Coverage Limitations",
        "category": "data",
        "description": (
            "The Elliptic Bitcoin Transaction Dataset contains 203,769 transactions spanning only "
            "49 discrete time steps (~two weeks each) from a specific historical period. Newer "
            "obfuscation techniques, DeFi protocols, mixers, Layer-2 bridges, and post-dataset "
            "fraud patterns are not represented."
        ),
    },
    {
        "id": "unknown_labels",
        "title": "Unknown Transaction Labels",
        "category": "data",
        "description": (
            "Approximately 77% of transactions in the Elliptic dataset are labelled 'unknown'. "
            "Unknown records are NOT assumed licit; they are strictly excluded from supervised "
            "training and evaluation metrics unless a justified semi-supervised method is evaluated."
        ),
    },
    {
        "id": "class_imbalance",
        "title": "Severe Class Imbalance",
        "category": "modeling",
        "description": (
            "Among labelled Elliptic transactions, illicit transactions are a small minority "
            "(~9–10%). Accuracy alone is misleading; Precision, Recall, F1-score, and PR-AUC "
            "on the illicit positive class must guide model selection and interpretation."
        ),
    },
    {
        "id": "temporal_distribution_shift",
        "title": "Temporal Distribution Shift",
        "category": "evaluation",
        "description": (
            "Criminal behavior and Bitcoin market activity evolve over time (concept drift). "
            "In the Elliptic dataset, real-world events (e.g., darknet market shutdowns around "
            "time step 43) cause sharp drops in illicit recall in later evaluation steps."
        ),
    },
    {
        "id": "data_leakage_risks",
        "title": "Data Leakage Risks & Mitigations",
        "category": "methodology",
        "description": (
            "Random train/test splits leak correlated transactions from the same time step. "
            "This pipeline uses chronological splitting, excludes txId/time_step/target from X, "
            "computes optional graph degrees causally without future edges, and fits imputers, "
            "scalers, and resampling strictly on training data only."
        ),
    },
    {
        "id": "generalization_limitations",
        "title": "Generalization Limitations",
        "category": "modeling",
        "description": (
            "Strong benchmark metrics on Elliptic held-out time steps do NOT guarantee accuracy "
            "on arbitrary real-world blockchains, exchange clusters, or future wallets. The model "
            "cannot detect all fraudulent wallets or novel attack patterns."
        ),
    },
    {
        "id": "feature_availability",
        "title": "Feature Availability Differences",
        "category": "data",
        "description": (
            "Elliptic provides 165 anonymized pre-computed local and 1-hop aggregated features "
            "whose exact raw formulas are proprietary/undisclosed. Live API providers (Etherscan, "
            "Alchemy) return raw wallet transactions without matching Elliptic feature vectors."
        ),
    },
    {
        "id": "btc_eth_incompatibility",
        "title": "Bitcoin vs. Ethereum Incompatibility",
        "category": "architecture",
        "description": (
            "Pipeline A evaluates Bitcoin UTXO transactions (transaction-level, 165 features). "
            "Pipeline B analyzes Ethereum/EVM accounts (wallet-level, 21 behavioral features). "
            "The two models and feature schemas are strictly separated; dataset evaluation metrics "
            "do NOT represent live Ethereum wallet detection accuracy."
        ),
    },
    {
        "id": "fp_fn_risks",
        "title": "False-Positive and False-Negative Risks",
        "category": "impact",
        "description": (
            "False positives may wrongly flag legitimate wallets/exchanges as suspicious, causing "
            "reputational harm or unnecessary blocking. False negatives allow genuinely illicit "
            "activity to go undetected. Risk indicators require human analyst review and are never "
            "proof of wrongdoing."
        ),
    },
    {
        "id": "offline_vs_live",
        "title": "Dataset Evaluation vs. Live Wallet Analysis",
        "category": "architecture",
        "description": (
            "Offline benchmark scores measure historical classification on a fixed labelled CSV. "
            "Live Ethereum analysis relies on rate-limited, potentially truncated transaction "
            "histories and currently uses transparent rule-based indicators unless a validated "
            "Ethereum wallet ML artifact is trained and loaded."
        ),
    },
    {
        "id": "uncalibrated_scores",
        "title": "Uncalibrated Probability Disclaimer",
        "category": "interpretation",
        "description": (
            "Model risk scores and predict_proba() outputs are NOT presented as calibrated "
            "real-world fraud probabilities unless explicit probability calibration (e.g., Platt "
            "scaling or isotonic regression on a validation set) has been performed and validated."
        ),
    },
]


def get_model_limitations() -> Dict[str, Any]:
    return {
        "limitations": MODEL_LIMITATIONS,
        "summary_notice": (
            "Elliptic dataset benchmark performance does not prove detection accuracy on live "
            "Ethereum wallets. Automated scores are investigative indicators, not proof of fraud."
        ),
    }
