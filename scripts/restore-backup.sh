#!/usr/bin/env bash
set -euo pipefail
#
# Restore a Worklog pg_dump into a target database.
#
# DESTRUCTIVE: with --clean the restore drops and recreates each object in the
# target database, OVERWRITING whatever is there. It therefore refuses to run
# unless you pass --confirm.
#
# Usage:
#   scripts/restore-backup.sh --file <dump> --database <name> [options] --confirm
#
# Options:
#   --file      PATH   path to a .dump produced by backup-db.sh (required)
#   --database  NAME   target database to restore INTO (required)
#   --host      HOST   Postgres host (default: db, or $POSTGRES_HOST)
#   --port      PORT   Postgres port (default: 5432, or $POSTGRES_PORT)
#   --user      USER   Postgres user (default: $POSTGRES_USER)
#   --confirm          required acknowledgement that the target is overwritten
#
# The password is read from $PGPASSWORD or $POSTGRES_PASSWORD.
#
# Typical use is the disaster-recovery runbook (restore last night's dump into a
# fresh db) and the automated restore verification (scripts/verify-restore-
# roundtrip.sh restores into a throwaway database and checks the row counts).

FILE=""
DATABASE=""
HOST="${POSTGRES_HOST:-db}"
PORT="${POSTGRES_PORT:-5432}"
USER="${POSTGRES_USER:-}"
CONFIRM="no"

while [ $# -gt 0 ]; do
  case "$1" in
    --file) FILE="$2"; shift 2 ;;
    --database) DATABASE="$2"; shift 2 ;;
    --host) HOST="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --user) USER="$2"; shift 2 ;;
    --confirm) CONFIRM="yes"; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

fail() { echo "restore: $1" >&2; exit 2; }

[ -n "$FILE" ] || fail "--file is required"
[ -f "$FILE" ] || fail "dump file not found: $FILE"
[ -n "$DATABASE" ] || fail "--database is required"
[ -n "$USER" ] || fail "--user (or POSTGRES_USER) is required"
: "${PGPASSWORD:=${POSTGRES_PASSWORD:-}}"
[ -n "$PGPASSWORD" ] || fail "password not set (PGPASSWORD or POSTGRES_PASSWORD)"
export PGPASSWORD

if [ "$CONFIRM" != "yes" ]; then
  echo "REFUSING: this OVERWRITES database '${DATABASE}' on ${HOST}:${PORT}." >&2
  echo "Re-run with --confirm once you are certain the target is correct." >&2
  exit 3
fi

echo "[restore] restoring ${FILE} into ${DATABASE} on ${HOST}:${PORT} (user=${USER})"

# --clean --if-exists: drop existing objects first so the restore is a true
# overwrite rather than erroring on collisions. --no-owner: don't try to set
# ownership to roles that may not exist in the target. --exit-on-error to fail
# loudly. Some DROPs on an empty target emit notices; those are harmless.
pg_restore \
  --host "$HOST" --port "$PORT" --username "$USER" \
  --dbname "$DATABASE" \
  --clean --if-exists --no-owner --exit-on-error \
  "$FILE"

echo "[restore] done"
