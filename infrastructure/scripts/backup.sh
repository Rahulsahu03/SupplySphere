#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
mkdir -p "$BACKUP_DIR"

echo "[SupplySphere] Creating PostgreSQL logical backup..."
pg_dump "${DATABASE_URL:?DATABASE_URL must be set}" --format=custom --file="$BACKUP_DIR/supplysphere_${TIMESTAMP}.dump"
echo "[SupplySphere] Backup completed: $BACKUP_DIR/supplysphere_${TIMESTAMP}.dump"
