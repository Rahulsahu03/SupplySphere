# Assessment 14 – Manufacturing Deployment

## Objective
Deploy with private database access, backup/restore, monitoring, secure supplier integrations, and controlled migrations.

## Implemented Functionality & Architecture
Implemented as part of the SupplySphere modular monorepo with server-side validation, PostgreSQL ACID transactions, RBAC authorization, and structured logging.

## Relevant Files
- `infrastructure/nginx/nginx.conf, infrastructure/scripts/backup.sh, docs/deployment/DEPLOYMENT_AND_SECURITY.md`

## Setup & Demonstration Steps
1. Follow root `README.md` to configure `.env`, PostgreSQL, and seed data.
2. Start services via `npm run dev:api`, `npm run dev:web`, and FastAPI `uvicorn` or `docker compose up`.

## Test Commands
```bash
bash infrastructure/scripts/backup.sh
```

## Actual Test Results & Evidence
- See root test execution report in final verification output.
- Source code and documentation committed in `docs/assessments/assessment-14.md`.

## Limitations
- External supplier and shipping carrier endpoints operate in explicit sandbox/mock mode.
