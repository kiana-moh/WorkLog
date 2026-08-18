#!/usr/bin/env bash
set -euo pipefail
#
# Generate a self-signed TLS certificate for Worklog's internal hostname.
#
#   scripts/gen-selfsigned-cert.sh [hostname]
#
# The hostname defaults to $WORKLOG_HOST, then to worklog.example.internal. The
# cert includes Subject Alternative Names for both the hostname and the static
# IP, because modern browsers ignore the CN and require a SAN match.
#
# Output (the two files Nginx references — replace these with a real cert later):
#   docker/nginx/certs/worklog.crt
#   docker/nginx/certs/worklog.key
#
# To suppress browser warnings on client machines, install worklog.crt into each
# machine's Trusted Root store (see the README).

HOST="${1:-${WORKLOG_HOST:-worklog.example.internal}}"
IP="${WORKLOG_IP:-203.0.113.10}"
ORG="${CERT_ORG:-Worklog}"
OUT_DIR="${OUT_DIR:-docker/nginx/certs}"
DAYS="${DAYS:-825}"

mkdir -p "$OUT_DIR"

openssl req -x509 -nodes -newkey rsa:2048 -sha256 \
  -keyout "$OUT_DIR/worklog.key" \
  -out    "$OUT_DIR/worklog.crt" \
  -days   "$DAYS" \
  -subj   "/CN=${HOST}/O=${ORG}" \
  -addext "subjectAltName=DNS:${HOST},IP:${IP}"

chmod 600 "$OUT_DIR/worklog.key"
echo "Wrote:"
echo "  $OUT_DIR/worklog.crt"
echo "  $OUT_DIR/worklog.key"
echo "CN=${HOST}  SAN: DNS:${HOST}, IP:${IP}  (valid ${DAYS} days)"
