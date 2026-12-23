# Assessment 02 – Manufacturing Backend APIs

## Objective
Implement suppliers, purchase orders, goods receipts, inventory, BOM, work orders, material issue, quality, and dispatch APIs.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `apps/api/src/routes/*.ts, apps/api/src/app.ts`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
npm run typecheck; npm run build:api; npm run test:integration
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-02.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
