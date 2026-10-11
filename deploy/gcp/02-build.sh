#!/usr/bin/env bash
# Build both images with Cloud Build (free tier: 120 build-minutes/day). The upload is whitelisted by /.gcloudignore:
# the raw knowledge texts go up (the engine builds its index from them in a build stage), the source PDFs do not.
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$(dirname "$0")/../.."
TAG="$(git rev-parse --short HEAD)"
test -f data/knowledge/raw/chew.layout.txt || { echo "data/knowledge/raw is missing: the engine would ship the weak summary-only index" >&2; exit 1; }
gcloud builds submit --project "$PROJECT_ID" --region "$REGION" --config deploy/gcp/cloudbuild.yaml \
  --substitutions "_IMAGE_API=$IMAGE_API,_IMAGE_ENGINE=$IMAGE_ENGINE,_TAG=$TAG" .
echo "$TAG" > deploy/gcp/.last-tag
