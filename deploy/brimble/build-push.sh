#!/usr/bin/env bash
# Build both images for linux/amd64 and push them to GitHub's container registry (private), for Brimble to pull.
#   ghcr.io/<owner>/aidcare-api:<sha>    and  :latest
#   ghcr.io/<owner>/aidcare-engine:<sha> and  :latest
# The engine image builds its knowledge index from data/knowledge/raw (git-ignored, never in the repo); only the built index
# reaches the runtime layer. Needs: Docker running, and `gh auth refresh -h github.com -s write:packages,read:packages` once.
# Run from anywhere:  bash deploy/brimble/build-push.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
OWNER="${GHCR_OWNER:-$(gh api user -q .login | tr '[:upper:]' '[:lower:]')}"
SHA="$(git rev-parse --short HEAD)"
test -f data/knowledge/raw/chew.layout.txt || { echo "data/knowledge/raw is missing: the engine would ship the weak summary-only index" >&2; exit 1; }
git diff --quiet HEAD -- services packages || echo "warning: uncommitted changes in services/ or packages/ will be in the image but not in $SHA" >&2

# Log in with the GitHub CLI token (piped, never printed).
gh auth token | docker login ghcr.io -u "$OWNER" --password-stdin >/dev/null

for svc in api engine; do
  fulltext=false; [ "$svc" = engine ] && fulltext=true      # (no empty arrays: macOS bash 3.2 + set -u rejects them)
  docker buildx build --platform linux/amd64 -f "services/$svc/Dockerfile" --build-arg "REQUIRE_FULLTEXT=$fulltext" \
    --provenance=false --sbom=false --output type=registry,oci-mediatypes=false \
    -t "ghcr.io/$OWNER/aidcare-$svc:$SHA" -t "ghcr.io/$OWNER/aidcare-$svc:latest" .
  # Plain Docker v2 manifest, no attestation entry: Brimble's image check rejects OCI indexes with attestations.
done
echo "Pushed ghcr.io/$OWNER/aidcare-api:$SHA and ghcr.io/$OWNER/aidcare-engine:$SHA (also :latest)."
echo "In Brimble: Redeploy both projects (they pull :latest)."
