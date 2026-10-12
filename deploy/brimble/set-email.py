#!/usr/bin/env python3
"""Give the AidCare API on Brimble its e-mail settings (Resend SMTP) and redeploy it.
The API refuses to start in production with EMAIL_DRIVER=console (sign-up and reset links must never be printed in logs), so this
is required before it can run.

  .secrets/brimble.env must contain  RESEND_API_KEY=re_…   (resend.com → API keys; sending access to aidcare.pidoxy.com)
  python3 deploy/brimble/set-email.py
The key goes straight to Brimble (encrypted at rest) and is never printed."""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE, UA = "https://api.brimble.io/core", "aidcare-deploy/1.0 (+https://aidcare.pidoxy.com)"
env = dict(l.strip().split("=", 1) for l in (ROOT / ".secrets/brimble.env").read_text().splitlines() if "=" in l)
if not env.get("RESEND_API_KEY", "").startswith("re_"): sys.exit("RESEND_API_KEY (starting re_) is missing from .secrets/brimble.env")


def call(method: str, path: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"x-brimble-key": env["BRIMBLE_API_KEY"], "Content-Type": "application/json", "Accept": "application/json", "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e: sys.exit(f"Brimble {method} {path} -> {e.code}: {e.read().decode(errors='replace')[:300]}")


api = next(p for p in call("GET", "/v1/projects?limit=100")["data"]["projects"] if p["name"] == "aidcare-api")
pid = api.get("_id") or api.get("id")
call("POST", f"/v1/envs/{pid}", {"environments": [
    {"name": "EMAIL_DRIVER", "value": "smtp"}, {"name": "EMAIL_HOST", "value": "smtp.resend.com"}, {"name": "EMAIL_PORT", "value": "587"},
    {"name": "EMAIL_USERNAME", "value": "resend"}, {"name": "EMAIL_PASSWORD", "value": env["RESEND_API_KEY"]},
    {"name": "EMAIL_FROM", "value": "AidCare <no-reply@aidcare.pidoxy.com>"}]})
print("email settings saved on aidcare-api")
call("POST", f"/v1/projects/{pid}/redeploy", {})
print("redeploy started: follow it in the Brimble dashboard, then:  curl https://api.aidcare.pidoxy.com/ready")
