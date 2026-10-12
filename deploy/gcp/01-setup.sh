#!/usr/bin/env bash
# One-time project setup: services, image repository, runtime service account, private document bucket, secrets.
# Secret VALUES that only the owner has (OpenAI key, Resend key, Neon URL) are created EMPTY here and filled by the owner with
# `gcloud secrets versions add NAME --data-file=-` — they never pass through scripts or logs. Generated secrets are piped
# straight into Secret Manager and never printed.
set -euo pipefail
source "$(dirname "$0")/env.sh"
gcloud config set project "$PROJECT_ID" >/dev/null

gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com \
  storage.googleapis.com billingbudgets.googleapis.com pubsub.googleapis.com cloudfunctions.googleapis.com eventarc.googleapis.com

gcloud artifacts repositories describe "$REPO" --location "$REGION" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "$REPO" --repository-format docker --location "$REGION" --description "AidCare images"
# keep only the 3 newest images per name (storage stays inside the free 0.5 GB)
gcloud artifacts repositories set-cleanup-policies "$REPO" --location "$REGION" --policy=- <<'P' || true
[{"name":"keep-3","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":3}},
 {"name":"delete-old","action":{"type":"Delete"},"condition":{"olderThan":"7d"}}]
P

gcloud iam service-accounts describe "$RUN_SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create aidcare-run --display-name "AidCare Cloud Run runtime"

# Private bucket for patient documents (uniform access, no public access, versioning for accidental deletes)
gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 || \
  gcloud storage buckets create "gs://$BUCKET" --location "$REGION" --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets update "gs://$BUCKET" --versioning >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$RUN_SA" --role roles/storage.objectAdmin >/dev/null

secret() {  # create the secret if missing; optional 2nd arg = a command whose stdout becomes the first version
  gcloud secrets describe "$1" >/dev/null 2>&1 || gcloud secrets create "$1" --replication-policy automatic >/dev/null
  gcloud secrets add-iam-policy-binding "$1" --member "serviceAccount:$RUN_SA" --role roles/secretmanager.secretAccessor >/dev/null
  if [ -n "${2:-}" ] && ! gcloud secrets versions list "$1" --limit 1 --format 'value(name)' | grep -q .; then eval "$2" | gcloud secrets versions add "$1" --data-file=- >/dev/null; fi
}
secret aidcare-session-secret "openssl rand -base64 48 | tr -d '\n'"
secret aidcare-engine-key "openssl rand -base64 48 | tr -d '\n'"
# S3-interoperable HMAC key for the bucket: created once and piped straight into Secret Manager (never printed or stored on disk)
secret aidcare-storage-key-id; secret aidcare-storage-secret
if ! gcloud secrets versions list aidcare-storage-secret --limit 1 --format 'value(name)' | grep -q .; then
  HMAC_JSON=$(gcloud storage hmac create "$RUN_SA" --format json)
  printf %s "$HMAC_JSON" | python3 -c 'import sys,json;sys.stdout.write(json.load(sys.stdin)["metadata"]["accessId"])' | gcloud secrets versions add aidcare-storage-key-id --data-file=- >/dev/null
  printf %s "$HMAC_JSON" | python3 -c 'import sys,json;sys.stdout.write(json.load(sys.stdin)["secret"])' | gcloud secrets versions add aidcare-storage-secret --data-file=- >/dev/null
  unset HMAC_JSON
fi
# Owner-supplied (created empty; fill with: gcloud secrets versions add NAME --data-file=-  then paste, Ctrl-D)
for s in aidcare-database-url aidcare-openai-key aidcare-resend-key; do secret "$s"; done
# Optional: Lagos Life (Vatar) game secrets from the Vatar developer dashboard; 03-deploy wires them in once they have a version.
for s in aidcare-vatar-secret aidcare-vatar-webhook-secret; do secret "$s"; done
echo "Setup done. Owner: add versions for aidcare-database-url (Neon POOLED url), aidcare-openai-key, aidcare-resend-key (and later aidcare-vatar-secret, aidcare-vatar-webhook-secret)."
