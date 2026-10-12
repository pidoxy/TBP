#!/usr/bin/env bash
# Apply database migrations to Neon before (re)deploying. Uses the NON-pooled url (DIRECT_URL) from the git-ignored
# .secrets/neon.env; nothing is printed.   bash deploy/brimble/migrate.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
( set -a; . .secrets/neon.env; set +a; cd packages/database && npx prisma migrate deploy )
