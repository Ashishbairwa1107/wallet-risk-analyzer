from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_behavioral_anomalies_insufficient_data():
    resp = client.post(
        "/ml/behavioral-fingerprint/anomalies",
        json={
            "wallet_address": "0x1111111111111111111111111111111111111111",
            "blockchain": "ethereum",
            "asset": "ETH",
            "baseline_transactions": [
                {"tx_hash": "0x01", "timestamp_ms": 1700000000000, "value": 1.0, "direction": "incoming"}
            ],
            "current_transactions": [
                {"tx_hash": "0x02", "timestamp_ms": 1700003600000, "value": 5.0, "direction": "outgoing"}
            ],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "insufficient_data"
    assert data["outlier_count"] == 0


def test_behavioral_anomalies_detects_shift():
    base_ts = 1700000000000
    baseline = [
        {
            "tx_hash": f"0xbase{i}",
            "timestamp_ms": base_ts + i * 3_600_000 * 6,
            "value": 1.0 + (i % 3) * 0.05,
            "direction": "incoming",
        }
        for i in range(25)
    ]
    current = [
        {
            "tx_hash": "0xoutlier1",
            "timestamp_ms": base_ts + 200 * 3_600_000,
            "value": 500.0,
            "direction": "outgoing",
        },
        {
            "tx_hash": "0xnormal1",
            "timestamp_ms": base_ts + 206 * 3_600_000,
            "value": 1.02,
            "direction": "incoming",
        },
    ]
    resp = client.post(
        "/ml/behavioral-fingerprint/anomalies",
        json={
            "wallet_address": "0x1111111111111111111111111111111111111111",
            "blockchain": "ethereum",
            "asset": "ETH",
            "baseline_transactions": baseline,
            "current_transactions": current,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "evaluated"
    assert data["baseline_count"] == 25
    assert data["outlier_count"] >= 1
    assert any(a["tx_hash"] == "0xoutlier1" for a in data["anomalies"])
