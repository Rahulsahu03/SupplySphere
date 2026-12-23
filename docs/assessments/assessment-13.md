# Assessment 13 – Manufacturing API Documentation

## Objective
Document suppliers, purchasing, receipts, inventory, BOM, production, quality, and dispatch contracts.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `docs/api/openapi.yaml, docs/api/SupplySphere.postman_collection.json`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
Open /api/docs
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-13.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
