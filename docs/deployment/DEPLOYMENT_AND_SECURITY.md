# SupplySphere Deployment, Security & Backup Guide (Assessment 14)

## 1. Production Deployment Architecture
- **Reverse Proxy**: `infrastructure/nginx/nginx.conf` terminates TLS 1.2/1.3, enforces HSTS, and proxies `/api/` to Express (`4000`) and `/` to Next.js (`3000`).
- **Private Database Networking**: `docker-compose.yml` places `postgres`, `redis`, `planning`, `analytics`, and `worker` on the `internal: true` network with zero public port exposure.
- **Controlled Migrations**: Run `npm run db:deploy` followed by `psql "$DATABASE_URL" -f database/prisma/constraints.sql` before starting new API containers.

## 2. Backup & Restore
- **Backup**: `./infrastructure/scripts/backup.sh` (runs `pg_dump --format=custom`).
- **Restore**: `./infrastructure/scripts/restore.sh backups/supplysphere_<ts>.dump`.

## 3. Security Checklist
- [x] `bcryptjs` password hashing
- [x] Short-lived JWT access tokens (15m) + rotating refresh tokens with reuse family revocation
- [x] Server-side RBAC + resource-level scopes (Plant, Warehouse, Supplier isolation, Approval limits)
- [x] Zod server-side input validation + Helmet + CORS + Rate limiting
- [x] No secrets committed to Git (`.env` gitignored; `.env.example` uses placeholders)
