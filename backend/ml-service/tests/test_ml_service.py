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
