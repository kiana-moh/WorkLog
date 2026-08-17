#!/usr/bin/env bash
set -euo pipefail
#
# Nightly overtime evaluation (cron job).
#
# Triggers the internal cron endpoint on the app container, which calls the
# existing overtimeService.evaluateDayForAllUsers for the PREVIOUS completed day
# (computed server-side in APP_TIMEZONE — never "today", per the Step 8 rule).
# The detection logic is NOT reimplemented here. Endpoint is private to the
# Docker network and authenticated with CRON_SECRET.
#
# Non-fatal on failure: logs and exits 0 so the container and the next run are
# unaffected.

APP_URL="${APP_INTERNAL_URL:-http://app:3000}"
: "${CRON_SECRET:?CRON_SECRET is required}"

echo "[cron:overtime] start $(date -u +%Y-%m-%dT%H:%M:%SZ)"

if ! code=$(curl -sS -o /tmp/ot-eval.out -w '%{http_code}' \
  -X POST "${APP_URL}/api/internal/cron/overtime-eval" \
  -H "Authorization: Bearer ${CRON_SECRET}"); then
  echo "[cron:overtime] request failed to reach the app; next run will retry"
  echo "[cron:overtime] finish $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  exit 0
fi

echo "[cron:overtime] http=${code} body=$(cat /tmp/ot-eval.out 2>/dev/null || true)"
if [ "$code" != "200" ]; then
  echo "[cron:overtime] non-200 response (not fatal); next run will retry"
fi
echo "[cron:overtime] finish $(date -u +%Y-%m-%dT%H:%M:%SZ)"
