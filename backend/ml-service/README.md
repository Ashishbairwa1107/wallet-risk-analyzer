# Wallet Risk Analyzer — Python FastAPI ML Service

This standalone Python microservice handles reproducible Elliptic Bitcoin dataset training/evaluation/versioning (**Pipeline A**) and isolated Ethereum wallet behavioral feature extraction/inference (**Pipeline B**).

## Pipeline Separation

- **Pipeline A — Bitcoin Dataset-Based ML Evaluation (`pipeline_a_bitcoin_elliptic`)**:
  - Uses the **Elliptic Bitcoin Transaction Dataset** (`elliptic_txs_features.csv`, `elliptic_txs_classes.csv`, optional `elliptic_txs_edgelist.csv`).
  - Transaction-level binary classification (`1` = illicit positive class, `2` = licit negative class). `unknown` labels are strictly preserved separately and excluded from supervised training/evaluation.
  - Excludes `txId`, `time_step`, `class`, and `target` from model inputs.
  - Optional directed graph degrees (`nx_in_degree`, `nx_out_degree`) are computed causally without future time-step edges.
  - Chronological 3-way split: train (`1–29`), validation (`30–34`), untouched holdout test (`35–49`).
  - Compares `LogisticRegression` (baseline, scaled), `RandomForestClassifier`, and `HistGradientBoostingClassifier` across training-only imbalance strategies (`none`, `class_weight`, `smote`, `random_oversample`, `random_undersample`).
  - Saves immutable versioned artifacts in `saved_models/versions/<version>/` tracked by `saved_models/registry.json`.
- **Pipeline B — Ethereum Live Wallet Analysis (`pipeline_b_ethereum_wallet`)**:
  - Extracts 21 wallet-level behavioral features (`wallet-features-v1`) from Ethereum/EVM provider data.
  - Never uses Elliptic Bitcoin models. Reports `ML model unavailable` when no compatible Ethereum wallet artifact is loaded.

## Setup & Execution

```bash
cd backend/ml-service
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Training on the Real Elliptic Dataset

```bash
python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset
# Optional causal graph degree features:
python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset --causal-graph-features
```

## Endpoints

- `GET /health` — Service status and loaded model summary.
- `POST /predict` — Pipeline B Ethereum wallet inference (or explicit `ML model unavailable`).
- `POST /predict/elliptic` — Pipeline A Elliptic transaction inference (165 or 167 features).
- `GET /ml/evaluation/summary` — Held-out test, validation, and training metrics (`?version=` optional).
- `GET /ml/evaluation/confusion-matrix` — Confusion matrix counts, per-class P/R/F1/support, FP/FN impact.
- `GET /ml/evaluation/model-comparison` — Candidate classifier & imbalance strategy comparison.
- `GET /ml/evaluation/model-info` — Metadata, checksum, schema, split, hyperparameters, limitations.
- `GET /ml/models` — List all registered model versions.
- `GET /ml/models/{version}` — Inspect metadata for a specific historical version.
- `GET /ml/pipelines` — Pipeline A vs. Pipeline B schema definitions and limitations.
- `POST /ml/train` — Non-blocking background training job (returns `202 Accepted` + `job_id`). Supports optional `X-ML-Admin-Key` header matching `ML_ADMIN_API_KEY`.
- `GET /ml/train/{job_id}` — Poll background training job status.

## Running Tests

```bash
python -m pytest -v
```
