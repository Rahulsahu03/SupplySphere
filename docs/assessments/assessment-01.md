# Assessment 01 – Manufacturing Frontend

## Objective
Build procurement, supplier, warehouse, production planning, work order, quality inspection, dispatch, and executive dashboards.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `apps/web/src/app/dashboard/*, apps/web/src/components/layout/AppShell.tsx`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
npm run test:web; npm run build:web
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-01.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
