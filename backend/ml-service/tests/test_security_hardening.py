from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_security_and_correlation_headers_present():
    res = client.get("/health", headers={"X-Request-Id": "test-req-12345678"})
    assert res.status_code == 200
    assert res.headers.get("X-Request-Id") == "test-req-12345678"
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"
    assert res.headers.get("Referrer-Policy") == "no-referrer"


def test_train_endpoint_fails_closed_when_admin_key_unset(monkeypatch):
    monkeypatch.delenv("ML_ADMIN_API_KEY", raising=False)
    res = client.post(
        "/ml/train",
        json={"data_dir": "/tmp/nonexistent-elliptic"},
    )
    assert res.status_code == 503
    body = res.json()
    assert body["success"] is False
    assert "ML_ADMIN_API_KEY" in body["detail"]


def test_train_endpoint_rejects_wrong_admin_key(monkeypatch):
    monkeypatch.setenv("ML_ADMIN_API_KEY", "super-secret-admin-key")
    res = client.post(
        "/ml/train",
        json={"data_dir": "/tmp/nonexistent-elliptic"},
        headers={"X-ML-Admin-Key": "wrong-key"},
    )
    assert res.status_code == 401
    assert res.json()["success"] is False


def test_internal_api_key_protects_predict_while_keeping_health_open(monkeypatch):
    monkeypatch.setenv("ML_INTERNAL_API_KEY", "internal-shared-secret-key")
    valid_payload = {
        "wallet_features": {
            "total_transactions": 5,
            "incoming_transactions": 3,
            "outgoing_transactions": 2,
            "average_transaction_value": 1.5,
            "unique_counterparties": 4,
        },
        "blockchain": "ethereum",
    }

    health_res = client.get("/health")
    assert health_res.status_code == 200

    unauth_res = client.post("/predict", json=valid_payload)
    assert unauth_res.status_code == 401
    assert unauth_res.json()["success"] is False

    auth_res = client.post(
        "/predict",
        json=valid_payload,
        headers={"X-ML-Internal-Key": "internal-shared-secret-key"},
    )
    assert auth_res.status_code == 200


def test_validation_error_uses_consistent_envelope():
    res = client.post(
        "/predict",
        json={"wallet_features": "not-an-object", "blockchain": "ethereum"},
    )
    assert res.status_code == 422
    body = res.json()
    assert body["success"] is False
    assert isinstance(body["detail"], list)
    assert "request_id" in body
