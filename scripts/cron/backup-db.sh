#!/usr/bin/env bash
set -euo pipefail
#
# Nightly database backup (cron job).
#
# Runs pg_dump against the db container over the private Docker network and
# writes a timestamped, compressed custom-format dump to $BACKUP_DIR. That
# directory is a named volume that SHOULD be bind-mounted to separate physical
# storage (a second disk or a NAS path) — a backup on the same disk as the
# database does not survive that disk failing. See the README backup runbook.
#
# Custom format (-Fc) is compressed and lets pg_restore restore selectively.
# Retention keeps the newest $BACKUP_RETENTION_DAILY dumps and prunes older ones.

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAILY="${BACKUP_RETENTION_DAILY:-14}"
PGHOST="${POSTGRES_HOST:-db}"
PGPORT="${POSTGRES_PORT:-5432}"
PGUSER="${POSTGRES_USER:?POSTGRES_USER is required}"
PGDATABASE="${POSTGRES_DB:-worklog}"
export PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
outfile="${BACKUP_DIR}/worklog-${stamp}.dump"

mkdir -p "$BACKUP_DIR"
echo "[backup] start ${stamp} host=${PGHOST} db=${PGDATABASE} -> ${outfile}"

# Write to a .partial file first, then atomically rename, so a crash mid-dump
# never leaves a truncated file that looks like a valid backup.
pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -Fc -f "${outfile}.partial"
mv "${outfile}.partial" "$outfile"

size="$(du -h "$outfile" | cut -f1)"
echo "[backup] wrote ${outfile} (${size})"

# Retention: list newest-first, drop everything past the keep count, remove it.
prune_count=0
while IFS= read -r old; do
  [ -n "$old" ] || continue
  echo "[backup] pruning old dump ${old}"
  rm -f "$old"
  prune_count=$((prune_count + 1))
done < <(ls -1t "${BACKUP_DIR}"/worklog-*.dump 2>/dev/null | tail -n +$((RETENTION_DAILY + 1)))

echo "[backup] finish $(date -u +%Y%m%dT%H%M%SZ); retained newest ${RETENTION_DAILY}, pruned ${prune_count}"
