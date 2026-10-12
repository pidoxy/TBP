#!/usr/bin/env bash
# Migrate the database, then deploy the service from service.template.yaml. Needs: 01-setup done, secrets filled, 02-build done.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$(dirname "$0")"
export TAG="${TAG:-$(cat .last-tag)}"
# Migrations use the NON-pooled Neon url (DIRECT_URL), read from the local git-ignored file, never from logs.
( set -a; . ../../.secrets/neon.env; set +a; cd ../../packages/database && npx prisma migrate deploy )
# Optional secrets: referenced only when they have a version (Cloud Run refuses to start on an empty secret).
has() { gcloud secrets versions list "$1" --project "$PROJECT_ID" --limit 1 --format 'value(name)' 2>/dev/null | grep -q .; }
OPTIONAL_ENV=""
has aidcare-vatar-secret && OPTIONAL_ENV+=$'\n            - { name: VATAR_SECRET, valueFrom: { secretKeyRef: { name: aidcare-vatar-secret, key: latest } } }'
has aidcare-vatar-webhook-secret && OPTIONAL_ENV+=$'\n            - { name: VATAR_WEBHOOK_SECRET, valueFrom: { secretKeyRef: { name: aidcare-vatar-webhook-secret, key: latest } } }'
export OPTIONAL_ENV
envsubst < service.template.yaml > .service.yaml
gcloud run services replace .service.yaml --region "$REGION" --project "$PROJECT_ID"
gcloud run services add-iam-policy-binding "$SERVICE" --region "$REGION" --member allUsers --role roles/run.invoker >/dev/null
URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format 'value(status.url)')
echo "Deployed: $URL"
curl -fsS "$URL/health" && echo && curl -fsS "$URL/ready" && echo
