#!/usr/bin/env bash
set -euo pipefail

DUMP_FILE="${1:?Usage: restore.sh <path-to-dump-file>}"
echo "[SupplySphere] Restoring PostgreSQL from $DUMP_FILE..."
pg_restore --clean --if-exists --dbname="${DATABASE_URL:?DATABASE_URL must be set}" "$DUMP_FILE"
echo "[SupplySphere] Restore completed."
