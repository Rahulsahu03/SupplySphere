# Assessment 03 – Supply Chain Database

## Objective
Model warehouses, bins, items, units, suppliers, purchase lines, stock ledger, BOM versions, batches, work orders, and quality results.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `database/prisma/schema.prisma, database/prisma/constraints.sql, database/prisma/seed.ts`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
npm run db:generate; npm run test:integration
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-03.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
