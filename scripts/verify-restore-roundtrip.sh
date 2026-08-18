#!/usr/bin/env bash
set -euo pipefail
#
# Restore verification: prove a backup can actually be restored.
#
# A backup that has never been restored is not a backup. This:
#   1. runs the real backup job (backup-db.sh) inside the cron container,
#   2. spins up a THROWAWAY postgres container on the stack network,
#   3. restores the dump into it with the real restore-backup.sh,
#   4. compares per-table row counts between the live DB and the restored copy,
#   5. tears the throwaway down and reports PASS/FAIL.
#
# Run on the Docker host against a running prod stack. Configurable via env:
#   PROJECT    compose project name          (default: worklog)
#   NETWORK    stack docker network          (default: worklog_net)
#   DB_NAME    source database               (default: worklog)
#   DB_USER    source db user                (default: POSTGRES_USER or worklog)
#
# Requires: the docker CLI and a running prod stack. All psql runs over each
# container's trusted local socket, so no passwords are needed by this script.

PROJECT="${PROJECT:-worklog}"
NETWORK="${NETWORK:-worklog_net}"
DB_NAME="${DB_NAME:-worklog}"
DB_USER="${DB_USER:-${POSTGRES_USER:-worklog}}"

DB_CONTAINER="${DB_CONTAINER:-${PROJECT}-db-1}"
CRON_CONTAINER="${CRON_CONTAINER:-${PROJECT}-cron-1}"
THROWAWAY="worklog-restore-verify"

cleanup() {
  docker rm -f "$THROWAWAY" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== 1/5  Running the real backup job in ${CRON_CONTAINER} ==="
docker exec "$CRON_CONTAINER" bash /app/scripts/cron/backup-db.sh

DUMP=$(docker exec "$CRON_CONTAINER" sh -c 'ls -1t /backups/worklog-*.dump | head -1' | tr -d '\r')
[ -n "$DUMP" ] || { echo "no dump produced" >&2; exit 1; }
echo "Latest dump: ${DUMP}"

echo "=== 2/5  Starting a throwaway postgres (${THROWAWAY}) on ${NETWORK} ==="
docker run -d --rm --name "$THROWAWAY" --network "$NETWORK" \
  -e POSTGRES_USER=verify -e POSTGRES_PASSWORD=verify -e POSTGRES_DB=verify \
  postgres:16-alpine >/dev/null

echo -n "Waiting for it to accept connections"
for _ in $(seq 1 30); do
  if docker exec "$THROWAWAY" pg_isready -U verify -d verify >/dev/null 2>&1; then
    echo " ready"; break
  fi
  echo -n "."; sleep 1
done

echo "=== 3/5  Restoring the dump into the throwaway with restore-backup.sh ==="
docker exec -e PGPASSWORD=verify "$CRON_CONTAINER" \
  bash /app/scripts/restore-backup.sh \
    --file "$DUMP" --database verify --host "$THROWAWAY" --user verify --confirm

echo "=== 4/5  Comparing per-table row counts (source vs restored) ==="
counts() {
  # Args: docker-exec-target user db  -> prints "table<space>count" per table.
  local target="$1" user="$2" db="$3" tbls t n
  tbls=$(docker exec "$target" psql -U "$user" -d "$db" -At \
    -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
  while IFS= read -r t; do
    [ -n "$t" ] || continue
    n=$(docker exec "$target" psql -U "$user" -d "$db" -At -c "SELECT count(*) FROM \"$t\"")
    printf '%s %s\n' "$t" "$n"
  done <<< "$tbls"
}

# Counts run via `docker exec ... psql` over each container's local unix socket,
# which the postgres image trusts — so no password is needed here.
src=$(counts "$DB_CONTAINER" "$DB_USER" "$DB_NAME")
dst=$(counts "$THROWAWAY" verify verify)

# The throwaway restore also contains _prisma_migrations etc.; compare the full
# public-schema table sets. They must match exactly, name and count.
printf '%s\n' "$src" | sort > /tmp/zt-src-counts.txt
printf '%s\n' "$dst" | sort > /tmp/zt-dst-counts.txt

echo "--- source (${DB_NAME}) ---"
cat /tmp/zt-src-counts.txt
echo "--- restored (throwaway) ---"
cat /tmp/zt-dst-counts.txt

echo "=== 5/5  Verdict ==="
if diff -u /tmp/zt-src-counts.txt /tmp/zt-dst-counts.txt; then
  echo "RESTORE VERIFICATION: PASS — every table's row count matches the source."
  exit 0
else
  echo "RESTORE VERIFICATION: FAIL — row counts differ (see diff above)." >&2
  exit 1
fi
