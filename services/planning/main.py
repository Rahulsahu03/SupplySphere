import os
from typing import List, Optional
from decimal import Decimal, ROUND_HALF_UP
from fastapi import Depends, FastAPI, Header, HTTPException, status
from pydantic import BaseModel, Field

INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "dev-internal-service-token")

app = FastAPI(
    title="SupplySphere MRP & Production Planning Service",
    version="1.0.0",
    description="Material Requirement Planning, Reorder Points, Demand Forecasting & Capacity Planning",
)


def verify_internal_token(x_internal_token: Optional[str] = Header(default=None)):
    if x_internal_token != INTERNAL_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service authentication token",
        )


class MaterialInput(BaseModel):
    sku: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=2, max_length=160)
    qty_per_unit: float = Field(..., gt=0)
    scrap_allowance_pct: float = Field(default=0.0, ge=0, le=100)
    available_stock: float = Field(..., ge=0)
    lead_time_days: int = Field(default=5, ge=1, le=365)
    safety_stock: float = Field(default=0.0, ge=0)
    daily_demand_avg: float = Field(default=10.0, ge=0)


class MrpRequest(BaseModel):
    finished_sku: str = Field(..., min_length=2, max_length=64)
    production_quantity: float = Field(..., gt=0)
    materials: List[MaterialInput] = Field(..., min_length=1)
    daily_capacity_units: float = Field(default=50.0, gt=0)


class MaterialPlanResult(BaseModel):
    sku: str
    name: str
    gross_requirement: float
    available_stock: float
    net_shortage: float
    reorder_point: float
    suggested_order_qty: float
    shortage_flag: bool
    explanation: str


class MrpResponse(BaseModel):
    finished_sku: str
    production_quantity: float
    estimated_production_days: float
    capacity_utilization_pct: float
    total_shortage_items: int
    materials: List[MaterialPlanResult]
    assumptions: List[str]


class ForecastRequest(BaseModel):
    sku: str
    historical_daily_demand: List[float] = Field(..., min_length=3)
    horizon_days: int = Field(default=14, ge=1, le=90)


class ForecastResponse(BaseModel):
    sku: str
    baseline_daily_forecast: float
    horizon_total_forecast: float
    method: str
    explanation: str


def q4(val: Decimal) -> float:
    return float(val.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP))


@app.get("/health")
def health():
    return {"status": "ok", "service": "supplysphere-planning"}


@app.get("/ready")
def ready():
    return {"status": "ready"}


@app.post("/api/v1/mrp/calculate", response_model=MrpResponse, dependencies=[Depends(verify_internal_token)])
def calculate_mrp(payload: MrpRequest):

    prod_qty = Decimal(str(payload.production_quantity))
    results: List[MaterialPlanResult] = []
    shortage_count = 0

    for m in payload.materials:
        per_unit = Decimal(str(m.qty_per_unit))
        scrap_factor = Decimal("1") + (Decimal(str(m.scrap_allowance_pct)) / Decimal("100"))
        gross = prod_qty * per_unit * scrap_factor
        avail = Decimal(str(m.available_stock))
        net_shortage = max(Decimal("0"), gross - avail)
        reorder_pt = (Decimal(str(m.daily_demand_avg)) * Decimal(str(m.lead_time_days))) + Decimal(str(m.safety_stock))
        suggested = net_shortage if net_shortage > 0 else Decimal("0")

        if net_shortage > 0:
            shortage_count += 1

        results.append(
            MaterialPlanResult(
                sku=m.sku,
                name=m.name,
                gross_requirement=q4(gross),
                available_stock=q4(avail),
                net_shortage=q4(net_shortage),
                reorder_point=q4(reorder_pt),
                suggested_order_qty=q4(suggested),
                shortage_flag=net_shortage > 0,
                explanation=(
                    f"Gross = {payload.production_quantity} * {m.qty_per_unit} * (1 + {m.scrap_allowance_pct}% scrap) "
                    f"= {q4(gross)}; Available = {q4(avail)}; Net Shortage = {q4(net_shortage)}."
                ),
            )
        )

    est_days = float((prod_qty / Decimal(str(payload.daily_capacity_units))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
    cap_util = min(100.0, round((payload.production_quantity / payload.daily_capacity_units) * 100, 2))

    return MrpResponse(
        finished_sku=payload.finished_sku,
        production_quantity=payload.production_quantity,
        estimated_production_days=est_days,
        capacity_utilization_pct=cap_util,
        total_shortage_items=shortage_count,
        materials=results,
        assumptions=[
            "Gross requirement includes BOM scrap allowance percentage.",
            "Available stock equals on-hand minus active reservations.",
            "Reorder point = (avg_daily_demand * lead_time_days) + safety_stock.",
            "Capacity assumes linear daily assembly throughput.",
        ],
    )


@app.post("/api/v1/forecast/baseline", response_model=ForecastResponse, dependencies=[Depends(verify_internal_token)])
def forecast_baseline(payload: ForecastRequest):
    window = payload.historical_daily_demand[-7:]
    avg = sum(window) / len(window)
    total = round(avg * payload.horizon_days, 2)
    return ForecastResponse(
        sku=payload.sku,
        baseline_daily_forecast=round(avg, 2),
        horizon_total_forecast=total,
        method="7-Day Moving Average",
        explanation=f"Computed mean of last {len(window)} daily observations ({round(avg, 2)}/day) * {payload.horizon_days} days.",
    )
