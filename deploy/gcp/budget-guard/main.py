"""Budget hard stop for AidCare on Cloud Run.

Google budgets only ALERT; they never stop spending. This function receives the budget's Pub/Sub notifications and, once the
month's cost reaches HARD_STOP_USD, removes public access (allUsers -> run.invoker) from the API service: traffic stops, so cost
stops. Nothing is deleted and billing stays on (disabling billing project-wide can delete resources). Re-open with:
  gcloud run services add-iam-policy-binding aidcare-api --region europe-west1 --member allUsers --role roles/run.invoker"""
import base64
import json
import os

import functions_framework
from google.cloud import run_v2
from google.iam.v1 import iam_policy_pb2

HARD_STOP_USD = float(os.environ.get("HARD_STOP_USD", "20"))
SERVICE = os.environ["SERVICE_PATH"]          # projects/<p>/locations/<r>/services/<name>


@functions_framework.cloud_event
def guard(event):
    data = json.loads(base64.b64decode(event.data["message"]["data"]).decode())
    cost = float(data.get("costAmount", 0))
    print(json.dumps({"cost": cost, "budget": data.get("budgetAmount"), "hard_stop": HARD_STOP_USD}))
    if cost < HARD_STOP_USD:
        return
    client = run_v2.ServicesClient()
    policy = client.get_iam_policy(request=iam_policy_pb2.GetIamPolicyRequest(resource=SERVICE))
    changed = False
    for b in policy.bindings:
        if b.role == "roles/run.invoker" and "allUsers" in b.members:
            b.members.remove("allUsers"); changed = True
    if changed:
        client.set_iam_policy(request=iam_policy_pb2.SetIamPolicyRequest(resource=SERVICE, policy=policy))
        print(f"HARD STOP: month-to-date cost {cost} >= {HARD_STOP_USD}; public access to {SERVICE} removed")
