# Assessment 11 – Manufacturing CI/CD

## Objective
Automate tests, schema checks, security scans, Docker builds, staging deployment, and approval-based releases.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `.github/workflows/ci-cd.yml`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
gh workflow view
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-11.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
