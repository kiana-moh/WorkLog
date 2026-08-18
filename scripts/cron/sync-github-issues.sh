#!/usr/bin/env bash
set -euo pipefail
#
# Nightly GitHub issue sync (cron job).
#
# Triggers the internal cron endpoint on the app container. That endpoint calls
# the existing githubSyncService.syncOpenIssues — the sync logic is NOT here.
# The endpoint is reachable only on the private Docker network (Nginx blocks
# /api/internal/ from the LAN) and is authenticated with CRON_SECRET.
#
# Resilience: the sync service reports a GitHub outage as { ok:false } with HTTP
# 200 (the cache stays served), and a transient network error just logs. Either
# way this exits 0 — supercronic runs the job again on the next schedule and the
# container is never affected.

APP_URL="${APP_INTERNAL_URL:-http://app:3000}"
: "${CRON_SECRET:?CRON_SECRET is required}"

echo "[cron:github-sync] start $(date -u +%Y-%m-%dT%H:%M:%SZ)"

if ! code=$(curl -sS -o /tmp/gh-sync.out -w '%{http_code}' \
  -X POST "${APP_URL}/api/internal/cron/github-sync" \
  -H "Authorization: Bearer ${CRON_SECRET}"); then
  echo "[cron:github-sync] request failed to reach the app; next run will retry"
  echo "[cron:github-sync] finish $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  exit 0
fi

echo "[cron:github-sync] http=${code} body=$(cat /tmp/gh-sync.out 2>/dev/null || true)"
if [ "$code" != "200" ]; then
  echo "[cron:github-sync] non-200 response (not fatal); next run will retry"
fi
echo "[cron:github-sync] finish $(date -u +%Y-%m-%dT%H:%M:%SZ)"
