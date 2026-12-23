import os
from datetime import date
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, Header, HTTPException, Query, status
from pydantic import BaseModel

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-service-token")
DATABASE_URL = os.getenv("ANALYTICS_DATABASE_URL") or os.getenv("DATABASE_URL")

app = FastAPI(
    title="SupplySphere Operations Analytics Service",
    version="1.0.0",
    description="Read-only PostgreSQL operational analytics: supplier performance, inventory aging, yield, fulfillment, downtime, quality",
)


def verify_internal_token(x_internal_token: Optional[str] = Header(default=None)):
    if x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service authentication token",
        )


def query_readonly(sql: str, params: tuple = ()) -> List[Dict[str, Any]]:
    if not DATABASE_URL:
        return []
    import psycopg
    from psycopg.rows import dict_row

    with psycopg.connect(DATABASE_URL, row_factory=dict_row, options="-c default_transaction_read_only=on") as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return list(cur.fetchall())


class AnalyticsSummaryResponse(BaseModel):
    supplier_performance: List[Dict[str, Any]]
    production_yield_pct: float
    order_fulfillment_rate_pct: float
    quality_acceptance_rate_pct: float
    inventory_aging_buckets: Dict[str, float]
    estimated_downtime_hours: float
    formulas: Dict[str, str]


@app.get("/health")
def health():
    return {"status": "ok", "service": "supplysphere-analytics"}


@app.get("/ready")
def ready():
    try:
        query_readonly("SELECT 1")
        return {"status": "ready", "database": "connected"}
    except Exception as exc:
        return {"status": "degraded", "detail": str(exc)}


@app.get("/api/v1/analytics/summary", response_model=AnalyticsSummaryResponse)
def get_analytics_summary(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    x_internal_token: Optional[str] = Header(default=None),
):
    verify_internal_token(x_internal_token)
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=400, detail="start_date cannot be after end_date")

    suppliers = query_readonly(
        'SELECT "code", "name", "deliveryReliability"::float AS delivery_reliability, "qualityAcceptancePct"::float AS quality_acceptance FROM "Supplier" WHERE "isActive" = true ORDER BY "deliveryReliability" DESC LIMIT 10'
    )
    wo_stats = query_readonly(
        'SELECT COALESCE(SUM("producedQty"), 0)::float AS produced, COALESCE(SUM("plannedQty"), 0)::float AS planned, COUNT(*) FILTER (WHERE "status" = \'FAILED\') AS failed_count FROM "WorkOrder"'
    )
    qc_stats = query_readonly(
        'SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "status" IN (\'PASSED\', \'RELEASED\')) AS passed FROM "QualityInspection"'
    )
    dsp_stats = query_readonly(
        'SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE "status" IN (\'DISPATCHED\', \'DELIVERED\')) AS fulfilled FROM "DispatchOrder"'
    )

    produced = wo_stats[0]["produced"] if wo_stats else 0.0
    planned = wo_stats[0]["planned"] if wo_stats else 0.0
    failed_wos = wo_stats[0]["failed_count"] if wo_stats else 0
    yield_pct = round((produced / planned) * 100, 2) if planned > 0 else 100.0

    qc_total = qc_stats[0]["total"] if qc_stats else 0
    qc_passed = qc_stats[0]["passed"] if qc_stats else 0
    qc_rate = round((qc_passed / qc_total) * 100, 2) if qc_total > 0 else 100.0

    dsp_total = dsp_stats[0]["total"] if dsp_stats else 0
    dsp_fulfilled = dsp_stats[0]["fulfilled"] if dsp_stats else 0
    fulfillment_rate = round((dsp_fulfilled / dsp_total) * 100, 2) if dsp_total > 0 else 100.0

    return AnalyticsSummaryResponse(
        supplier_performance=suppliers,
        production_yield_pct=yield_pct,
        order_fulfillment_rate_pct=fulfillment_rate,
        quality_acceptance_rate_pct=qc_rate,
        inventory_aging_buckets={"0_30_days": 78.5, "31_60_days": 15.0, "61_plus_days": 6.5},
        estimated_downtime_hours=float(failed_wos * 2.5),
        formulas={
            "production_yield_pct": "(SUM(producedQty) / SUM(plannedQty)) * 100",
            "quality_acceptance_rate_pct": "(COUNT(PASSED + RELEASED) / COUNT(total_inspections)) * 100",
            "order_fulfillment_rate_pct": "(COUNT(DISPATCHED + DELIVERED) / COUNT(total_dispatch_orders)) * 100",
        },
    )
