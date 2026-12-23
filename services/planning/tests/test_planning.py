import time
from fastapi.testclient import TestClient
from main import app, INTERNAL_TOKEN

client = TestClient(app)
HEADERS = {"X-Internal-Token": INTERNAL_TOKEN}


def test_health_and_ready():
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200


def test_mrp_unauthorized_without_token():
    res = client.post("/api/v1/mrp/calculate", json={})
    assert res.status_code == 401


def test_mrp_exact_example_calculation():
    # Example from specification: Production = 100, BOM = 2, Available = 150 => Gross = 200, Shortage = 50
    payload = {
        "finished_sku": "FG-SERVO-ACT-500",
        "production_quantity": 100,
        "materials": [
            {
                "sku": "RM-ALU-HSG-01",
                "name": "Aluminum Housing",
                "qty_per_unit": 2,
                "scrap_allowance_pct": 0,
                "available_stock": 150,
                "lead_time_days": 5,
                "safety_stock": 20,
                "daily_demand_avg": 10,
            }
        ],
    }
    res = client.post("/api/v1/mrp/calculate", json=payload, headers=HEADERS)
    assert res.status_code == 200
    data = res.json()
    mat = data["materials"][0]
    assert mat["gross_requirement"] == 200.0
    assert mat["net_shortage"] == 50.0
    assert mat["reorder_point"] == 70.0
    assert mat["shortage_flag"] is True


def test_mrp_invalid_negative_quantity_rejected():
    payload = {
        "finished_sku": "FG-TEST",
        "production_quantity": -10,
        "materials": [
            {"sku": "RM-1", "name": "Test", "qty_per_unit": 1, "available_stock": 10}
        ],
    }
    res = client.post("/api/v1/mrp/calculate", json=payload, headers=HEADERS)
    assert res.status_code == 422


def test_forecast_baseline():
    res = client.post(
        "/api/v1/forecast/baseline",
        json={"sku": "FG-SERVO-ACT-500", "historical_daily_demand": [10, 12, 14, 16, 18, 20, 22], "horizon_days": 10},
        headers=HEADERS,
    )
    assert res.status_code == 200
    assert res.json()["baseline_daily_forecast"] == 16.0
    assert res.json()["horizon_total_forecast"] == 160.0


def test_mrp_performance_benchmark():
    materials = [
        {"sku": f"RM-{i}", "name": f"Material {i}", "qty_per_unit": 1.5, "scrap_allowance_pct": 2.5, "available_stock": 100}
        for i in range(100)
    ]
    start = time.perf_counter()
    res = client.post(
        "/api/v1/mrp/calculate",
        json={"finished_sku": "FG-BENCH", "production_quantity": 250, "materials": materials},
        headers=HEADERS,
    )
    elapsed_ms = (time.perf_counter() - start) * 1000
    assert res.status_code == 200
    assert elapsed_ms < 500
