# Assessment 05 – Python MRP and Planning

## Objective
Implement material requirement planning, reorder points, demand forecast baseline, production capacity, and shortage reports.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `services/planning/main.py, services/planning/tests/test_planning.py`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
pytest services/planning/tests
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-05.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
