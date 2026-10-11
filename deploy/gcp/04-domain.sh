#!/usr/bin/env bash
# Map api.aidcare.pidoxy.com to the service and print the DNS record to add (pidoxy.com DNS is on Vercel).
set -euo pipefail
source "$(dirname "$0")/env.sh"
gcloud beta run domain-mappings create --service "$SERVICE" --domain "$API_DOMAIN" --region "$REGION" --project "$PROJECT_ID" || true
gcloud beta run domain-mappings describe --domain "$API_DOMAIN" --region "$REGION" --format 'yaml(status.resourceRecords)'
echo "Add the record above:  vercel dns add pidoxy.com api.aidcare CNAME ghs.googlehosted.com --scope pidoxys-projects"
