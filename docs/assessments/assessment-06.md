# Assessment 06 – FastAPI Operations Analytics

## Objective
Build supplier performance, inventory aging, production yield, order fulfillment, and downtime reporting endpoints.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `services/analytics/main.py, services/analytics/tests/test_analytics.py`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
pytest services/analytics/tests
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-06.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
