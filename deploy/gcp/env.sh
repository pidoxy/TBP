# Shared settings for the Google Cloud deployment. Source this file; it holds NO secrets.
export PROJECT_ID="${PROJECT_ID:-clinical-project-504516}"
export REGION="${REGION:-europe-west1}"                 # Belgium: lowest-price tier, ~10 ms from Neon (Frankfurt)
export SERVICE="${SERVICE:-aidcare-api}"                # one Cloud Run service: API (public) + engine (sidecar on localhost)
export REPO="${REPO:-aidcare}"                          # Artifact Registry repository
export BUCKET="${BUCKET:-${PROJECT_ID}-aidcare-documents}"
export RUN_SA="aidcare-run@${PROJECT_ID}.iam.gserviceaccount.com"
export WEB_ORIGIN="${WEB_ORIGIN:-https://aidcare.pidoxy.com}"
export API_DOMAIN="${API_DOMAIN:-api.aidcare.pidoxy.com}"
export MAX_INSTANCES="${MAX_INSTANCES:-1}"              # cost ceiling for the pilot; raise deliberately (see docs/17-cost-model.md)
export IMAGE_API="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/api"
export IMAGE_ENGINE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/engine"
