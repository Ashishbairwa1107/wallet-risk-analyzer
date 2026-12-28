from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "models" in body


def test_predict_returns_explicit_unavailable_when_no_ethereum_model():
    payload = {
        "wallet_features": {
            "total_transactions": 120,
            "incoming_transactions": 70,
            "outgoing_transactions": 50,
            "average_transaction_value": 0.17,
            "unique_counterparties": 35,
        },
        "blockchain": "ethereum",
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["ml_status"] == "ML model unavailable"
    assert body["model_available"] is False
    assert body["prediction"] is None
    assert body["risk_score"] is None
    assert body["extracted_features"]["total_transactions"] == 120
    assert body["extracted_features"]["in_out_tx_ratio"] > 0


def test_predict_elliptic_reports_unavailable_without_trained_artifact():
    payload = {"features": [0.0] * 165}
    response = client.post("/predict/elliptic", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["ml_status"] == "ML model unavailable"
    assert body["model_available"] is False


def test_contract_analyze_reports_unavailable_without_trained_artifact():
    payload = {
        "contractAddress": "0x1111111111111111111111111111111111111111",
        "blockchain": "ethereum",
        "extractedFeatures": {
            "bytecode_size_bytes": 4096,
            "is_verified_source": 1,
            "is_proxy": 0,
            "critical_findings": 1,
        },
    }
    response = client.post("/ml/contract/analyze", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["modelStatus"] == "unavailable"
    assert body["predictions"] is None
    assert body["featureCoverage"]["providedFeatures"] == 4
    assert body["featureCoverage"]["expectedFeatures"] == 15


def test_predict_rejects_invalid_feature_values():
    # Negative transaction count should fail Pydantic validation (422)
    payload = {
        "wallet_features": {
            "total_transactions": -5,
            "incoming_transactions": 0,
            "outgoing_transactions": 0,
            "average_transaction_value": 1.0,
            "unique_counterparties": 0,
        },
        "blockchain": "ethereum",
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 422


def test_predict_blocks_bitcoin_on_wallet_endpoint():
    payload = {
        "wallet_features": {
            "total_transactions": 10,
            "incoming_transactions": 5,
            "outgoing_transactions": 5,
            "average_transaction_value": 0.5,
            "unique_counterparties": 3,
        },
        "blockchain": "bitcoin",
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 422
    assert "elliptic" in response.json()["detail"].lower()


def test_elliptic_rejects_wrong_feature_length():
    payload = {"features": [0.1] * 10}
    response = client.post("/predict/elliptic", json=payload)
    assert response.status_code == 422


def test_model_registry_handles_corrupt_artifact_gracefully(tmp_path):
    from app.models.model_loader import ModelRegistry

    bad_model = tmp_path / "ethereum_wallet_model.joblib"
    bad_model.write_bytes(b"not-a-valid-joblib-pickle")

    registry = ModelRegistry(models_dir=tmp_path)
    assert registry.ethereum_wallet_model is None
    assert "ethereum_wallet_model" in registry.load_errors

