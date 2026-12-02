# Wallet Risk Analyzer — Python FastAPI ML Service

This standalone Python microservice handles behavioral feature extraction, optional NetworkX graph feature computation, and machine learning inference for **Wallet Risk Analyzer**.

## Scientific & Dataset Scope Notice

- **Elliptic Bitcoin Transaction Dataset** (`training/train_elliptic.py`):
  - Trains a `RandomForestClassifier` (with `class_weight="balanced"`) and `IsolationForest` anomaly detector for **transaction-level** illicit vs. licit classification using a temporal split (time steps 1–34 train, 35–49 test).
  - Evaluates using **Precision, Recall, F1-score, PR-AUC, and Confusion Matrix**.
  - **Strict Isolation:** Elliptic transaction features are **not** compatible with arbitrary Ethereum wallet behavioral summaries and are never applied to Ethereum wallet requests.
- **Unavailability Handling:**
  - When no compatible trained model artifact exists in `saved_models/`, `POST /predict` explicitly returns `"ml_status": "ML model unavailable"` and `"model_available": false` rather than fabricating ML predictions.

## Setup & Execution

```bash
cd backend/ml-service
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Endpoints

- `GET /health` — Reports service status and loaded model artifacts.
- `POST /predict` — Extracts wallet behavioral/graph features and runs compatible wallet-level ML inference (or explicitly reports `ML model unavailable`).
- `POST /predict/elliptic` — Runs Elliptic-trained transaction-level inference on 165/166-feature vectors.

## Training on Elliptic Dataset

```bash
python training/train_elliptic.py --data-dir /path/to/elliptic_bitcoin_dataset
```

## Running Tests

```bash
pytest
```
