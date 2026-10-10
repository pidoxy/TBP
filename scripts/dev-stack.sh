#!/usr/bin/env bash
# AidCare Core — run the whole backend natively (no Docker): Postgres (already running) + Engine v1 (fake providers) + API.
# Usage:  scripts/dev-stack.sh            (Ctrl-C stops both servers)
# Env overrides: DATABASE_URL, API_PORT (4000), ENGINE_PORT (8000), PROVIDER_MODE (fake|real)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export DATABASE_URL="${DATABASE_URL:-postgresql://${USER}@localhost:5432/aidcare_core_dev}"
export DIRECT_URL="${DIRECT_URL:-$DATABASE_URL}"
API_PORT="${API_PORT:-4000}"; ENGINE_PORT="${ENGINE_PORT:-8000}"
export ENGINE_INTERNAL_KEY="${ENGINE_INTERNAL_KEY:-dev-internal-key-change-me-0123456789}"
export SESSION_SECRET="${SESSION_SECRET:-dev-session-secret-change-me-0123456789abcdef}"
DB_NAME="${DATABASE_URL##*/}"; DB_NAME="${DB_NAME%%\?*}"
ADMIN_URL="${DATABASE_URL%/*}/postgres"

echo "▶ database: ${DB_NAME}"
psql "$ADMIN_URL" -Atc "select 1 from pg_database where datname='${DB_NAME}'" | grep -q 1 || psql "$ADMIN_URL" -qc "create database \"${DB_NAME}\""
(cd "$ROOT" && node_modules/.bin/prisma migrate deploy --schema=packages/database/prisma/schema.prisma 2>&1 | tail -2)

PY="$ROOT/services/engine/.venv-core/bin/python"
if [ ! -x "$PY" ]; then
  echo "▶ creating engine venv (one time)"; python3 -m venv "$ROOT/services/engine/.venv-core"
  "$PY" -m pip install -q -r "$ROOT/services/engine/requirements-dev.txt"
fi

pids=()
cleanup() { echo; echo "▶ stopping"; kill "${pids[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap cleanup EXIT INT TERM

KB_DIR="$ROOT/services/engine/.kb"
echo "▶ knowledge index (deterministic build; uses data/knowledge/raw extracts when present)"
(cd "$ROOT/services/engine" && "$PY" -m aidcare_pipeline.kb.build --repo-root "$ROOT" --out "$KB_DIR") || echo "  (KB build failed — engine falls back to canned/legacy retrieval)"
export KB_LEXICAL_DIR="$KB_DIR"
echo "▶ engine  http://localhost:${ENGINE_PORT}  (PROVIDER_MODE=${PROVIDER_MODE:-fake}; private — only the API calls it)"
(cd "$ROOT/services/engine" && ENV=development PROVIDER_MODE="${PROVIDER_MODE:-fake}" "$PY" -m uvicorn aidcare_pipeline.v1.app:create_app --factory --host 127.0.0.1 --port "$ENGINE_PORT" --log-level warning) & pids+=($!)

for i in $(seq 1 50); do curl -fs "http://127.0.0.1:${ENGINE_PORT}/health" >/dev/null 2>&1 && break; sleep 0.2; done

echo "▶ api     http://localhost:${API_PORT}   (verification/invite emails are printed below)"
(cd "$ROOT/services/api" && NODE_ENV=development PORT="$API_PORT" ENGINE_URL="http://127.0.0.1:${ENGINE_PORT}" EMAIL_DRIVER=console STORAGE_DRIVER=fs STORAGE_DIR="$ROOT/.storage" \
   APP_BASE_URL="${APP_BASE_URL:-http://localhost:3000}" CORS_ORIGIN="${CORS_ORIGIN:-http://localhost:3000}" LOG_LEVEL="${LOG_LEVEL:-info}" \
   "$ROOT/node_modules/.bin/tsx" src/index.ts) & pids+=($!)

wait
