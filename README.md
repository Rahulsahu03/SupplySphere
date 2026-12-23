# SupplySphere – Enterprise Procurement, Warehouse, Production Planning & Quality Management Platform

SupplySphere is a full-stack industrial ERP platform built with **Next.js App Router**, **Express.js**, **Prisma + PostgreSQL**, **Redis + BullMQ**, and **Python FastAPI** microservices.

## Demo Credentials (Local Development Only)
All seeded demo accounts use password: `SupplySphere!2026`

| Role | Email | Scope / Capability |
|---|---|---|
| Procurement Officer | `procurement@supplysphere.demo` | Suppliers, POs, Approval limit `$50,000` |
| Supplier | `supplier@kestrelalloys.demo` | Isolated to Kestrel Alloys POs only |
| Warehouse Operator | `warehouse@supplysphere.demo` | Goods Receipt, Bins, Stock Adjustments, Dispatch |
| Production Planner | `planner@supplysphere.demo` | BOMs, MRP, Work Orders, Reservations |
| Quality Inspector | `quality@supplysphere.demo` | Inspections, Holds, Batch Release |
| Finance Officer | `finance@supplysphere.demo` | Finance Dashboard, Approval limit `$250,000` |

## Local Setup & Run Commands
```bash
# 1. Install Node dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Generate Prisma client, push schema, apply DB constraints & seed
npm run db:generate
npx prisma db push --schema=database/prisma/schema.prisma
psql "$DATABASE_URL" -f database/prisma/constraints.sql
npm run db:seed

# 4. Run services (in separate terminals)
npm run dev:api      # Express API on :4000 (Swagger at /api/docs)
npm run dev:worker   # BullMQ Worker
npm run dev:web      # Next.js Frontend on :3000
uvicorn services.planning.main:app --port 8001
uvicorn services.analytics.main:app --port 8002
```

## Docker Compose Stack
```bash
docker compose up --build -d
```

## Test Commands
```bash
npm run typecheck
npm run test:shared
npm run test:web
npm run test:integration
pytest services/planning/tests services/analytics/tests
npm run test:e2e
```
