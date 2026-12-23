# Assessment 15 – Manufacturing Incident Simulation

## Objective
Investigate stock mismatch, failed work order, incorrect BOM, supplier delay, duplicate receipt, and production queue backlog.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `docs/incidents/INCIDENT_RUNBOOKS.md, tests/integration/manufacturing.test.ts`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
npm run test:integration
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-15.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
