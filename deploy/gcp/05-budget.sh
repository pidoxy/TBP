#!/usr/bin/env bash
# Monthly budget with e-mail alerts and an automatic hard stop.
#   alerts (to billing-account admins) at 10%, 50%, 90%, 100% of BUDGET_USD
#   hard stop at HARD_STOP_USD: budget-guard removes public access to the API (see budget-guard/main.py)
# OpenAI is billed separately: also set a monthly budget / hard limit in the OpenAI dashboard (Settings -> Limits).
set -euo pipefail
source "$(dirname "$0")/env.sh"
BUDGET_USD="${BUDGET_USD:-10}"; HARD_STOP_USD="${HARD_STOP_USD:-20}"
BILLING=$(gcloud billing projects describe "$PROJECT_ID" --format 'value(billingAccountName)' | sed 's#billingAccounts/##')
TOPIC="aidcare-budget"
gcloud pubsub topics describe "$TOPIC" >/dev/null 2>&1 || gcloud pubsub topics create "$TOPIC"
if ! gcloud billing budgets list --billing-account "$BILLING" --format 'value(displayName)' | grep -qx "aidcare-monthly"; then
  gcloud billing budgets create --billing-account "$BILLING" --display-name "aidcare-monthly" \
    --budget-amount "${BUDGET_USD}USD" --filter-projects "projects/$PROJECT_ID" \
    --threshold-rule percent=0.1 --threshold-rule percent=0.5 --threshold-rule percent=0.9 --threshold-rule percent=1.0 \
    --notifications-rule-pubsub-topic "projects/$PROJECT_ID/topics/$TOPIC"
fi
GUARD_SA="aidcare-budget-guard@${PROJECT_ID}.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$GUARD_SA" >/dev/null 2>&1 || gcloud iam service-accounts create aidcare-budget-guard --display-name "AidCare budget hard stop"
# least privilege: may change IAM on the one service only
gcloud run services add-iam-policy-binding "$SERVICE" --region "$REGION" --member "serviceAccount:$GUARD_SA" --role roles/run.admin >/dev/null
gcloud functions deploy aidcare-budget-guard --gen2 --region "$REGION" --runtime python312 --source "$(dirname "$0")/budget-guard" \
  --entry-point guard --trigger-topic "$TOPIC" --service-account "$GUARD_SA" --max-instances 1 --memory 256Mi \
  --set-env-vars "HARD_STOP_USD=$HARD_STOP_USD,SERVICE_PATH=projects/$PROJECT_ID/locations/$REGION/services/$SERVICE"
echo "Budget aidcare-monthly: alerts at 10/50/90/100% of \$$BUDGET_USD, hard stop at \$$HARD_STOP_USD."
