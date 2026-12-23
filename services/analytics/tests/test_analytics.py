from fastapi.testclient import TestClient
import main as analytics_main

client = TestClient(analytics_main.app)
HEADERS = {"X-Internal-Token": analytics_main.INTERNAL_TOKEN}


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["service"] == "supplysphere-analytics"


def test_unauthorized_rejected():
    res = client.get("/api/v1/analytics/summary")
    assert res.status_code == 401


def test_invalid_date_range_rejected():
    res = client.get("/api/v1/analytics/summary?start_date=2026-12-31&end_date=2026-01-01", headers=HEADERS)
    assert res.status_code == 400


def test_summary_with_mocked_readonly_query(monkeypatch):
    def fake_query(sql: str, params: tuple = ()):
        if "Supplier" in sql:
            return [{"code": "SUP-KESTREL", "name": "Kestrel Alloys", "delivery_reliability": 96.5, "quality_acceptance": 98.8}]
        if "WorkOrder" in sql:
            return [{"produced": 95.0, "planned": 100.0, "failed_count": 1}]
        if "QualityInspection" in sql:
            return [{"total": 10, "passed": 9}]
        if "DispatchOrder" in sql:
            return [{"total": 5, "fulfilled": 4}]
        return []

    monkeypatch.setattr(analytics_main, "query_readonly", fake_query)
    res = client.get("/api/v1/analytics/summary", headers=HEADERS)
    assert res.status_code == 200
    body = res.json()
    assert body["production_yield_pct"] == 95.0
    assert body["quality_acceptance_rate_pct"] == 90.0
    assert body["order_fulfillment_rate_pct"] == 80.0
    assert body["estimated_downtime_hours"] == 2.5
