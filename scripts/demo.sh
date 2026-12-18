#!/usr/bin/env bash
# AidCare — one-command demo on a laptop: a CLEAN demo database, fictional patients, the REAL AI providers, and a production web build.
# Usage:  scripts/demo.sh            start (keeps the demo data from last time)
#         scripts/demo.sh --reset    wipe the demo database first (clean slate)
#         scripts/demo.sh --fake     canned AI instead of the real providers (offline fallback; voice then returns the same fixed sentence)
# Ctrl-C stops everything. Open http://localhost:3000 in Chrome (the microphone works on localhost). Your normal dev database is never touched.
# Real mode needs OPENAI_API_KEY and SAHARA_API_KEY in services/engine/.env (already there if the dev stack ran in real mode).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RESET=0; MODE=real
for a in "$@"; do case "$a" in --reset) RESET=1 ;; --fake) MODE=fake ;; *) echo "unknown option: $a"; exit 2 ;; esac; done

DB_NAME="aidcare_demo"
export DATABASE_URL="postgresql://${USER}@localhost:5432/${DB_NAME}"
export DIRECT_URL="$DATABASE_URL"
ADMIN_URL="postgresql://${USER}@localhost:5432/postgres"
# NODE_ENV is deliberately NOT set here: a production `next build` breaks under a non-standard value (dev-stack.sh sets it for the API itself).
unset NODE_ENV

echo "▶ demo database: ${DB_NAME} (AI: ${MODE})"
psql "$ADMIN_URL" -Atc "select 1" >/dev/null 2>&1 || { echo "✗ Postgres is not running on localhost:5432. Start it first (e.g. brew services start postgresql)."; exit 1; }
[ "$RESET" = 1 ] && psql "$ADMIN_URL" -qc "drop database if exists \"${DB_NAME}\" with (force)"
psql "$ADMIN_URL" -Atc "select 1 from pg_database where datname='${DB_NAME}'" | grep -q 1 || psql "$ADMIN_URL" -qc "create database \"${DB_NAME}\""
(cd "$ROOT" && node_modules/.bin/prisma migrate deploy --schema=packages/database/prisma/schema.prisma 2>&1 | tail -1)
(cd "$ROOT/services/api" && "$ROOT/node_modules/.bin/tsx" scripts/dev-seed.ts && "$ROOT/node_modules/.bin/tsx" scripts/demo-patients.ts)

if [ "$MODE" = real ]; then
  for k in OPENAI_API_KEY SAHARA_API_KEY; do
    grep -qE "^${k}=.+" "$ROOT/services/engine/.env" 2>/dev/null || echo "⚠ ${k} is not set in services/engine/.env — that part of the real mode will fail; use --fake to demo offline."
  done
fi

echo "▶ web build (production, ~1 min the first time)"
export NEXT_PUBLIC_API_URL="http://localhost:4000" NEXT_PUBLIC_WEBSOCKET_URL="http://localhost:4000" NEXT_PUBLIC_CONSULT_LANGUAGES=true
(cd "$ROOT/apps/web" && rm -rf .next && "$ROOT/node_modules/.bin/next" build >/tmp/aidcare-demo-web-build.log 2>&1) || { tail -20 /tmp/aidcare-demo-web-build.log; echo "✗ web build failed"; exit 1; }

web_pid=""
cleanup() { [ -n "$web_pid" ] && kill "$web_pid" 2>/dev/null || true; }
trap cleanup EXIT INT TERM
echo "▶ web     http://localhost:3000"
(cd "$ROOT/apps/web" && "$ROOT/node_modules/.bin/next" start -p 3000 >/tmp/aidcare-demo-web.log 2>&1) & web_pid=$!

cat <<EOF

  Sign in at http://localhost:3000/login  (password for all three: Dev-Seed-Passw0rd!)
    Community health worker   chw@demo.aidcare.test      ← the main demo
    Team admin                admin@demo.aidcare.test
  Public (no login) patient page:  http://localhost:3000/triage

EOF
PROVIDER_MODE="$MODE" "$ROOT/scripts/dev-stack.sh"
