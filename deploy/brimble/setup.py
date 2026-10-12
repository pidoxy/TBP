#!/usr/bin/env python3
"""Create AidCare's backend on Brimble through its API (https://api.brimble.io/core), in the Germany region next to Neon:

  1. bucket `aidcare-documents` (Frankfurt, private) + an Editor credential  -> the API's document storage
  2. project `aidcare-engine`  built from the private repo pidoxy/aidcare-engine-kb (engine + pre-built index; see sync-engine-repo.sh).
                               Public HTTPS address, but every real endpoint needs a signed request (HMAC with ENGINE_INTERNAL_KEY);
                               /health and /ready are open, /docs is off. (Brimble's internal network between services does not
                               connect on the Hacker plan: the API's pre-flight check cannot reach `*.brimble.internal`.)
  3. project `aidcare-api`     built from pidoxy/Engine (branch core/2.0, services/api/Dockerfile), public, wired to the engine,
                               Neon and the bucket
(The Hacker plan cannot run pre-built Docker images, so both services are built by Brimble from GitHub; Brimble's GitHub app must
 have access to both repositories.)
  4. custom domain api.aidcare.pidoxy.com on the API (prints the DNS record to add on Vercel)

Secrets go straight from local files into Brimble (encrypted at rest there); nothing secret is printed or written to disk.
  .secrets/brimble.env   BRIMBLE_API_KEY=…        (Brimble → Settings → API keys; scopes: project.*, storage.*, domain.*)
  .secrets/neon.env      DATABASE_URL=…           (pooled Neon url)
  services/engine/.env   OPENAI_API_KEY=…
ENGINE_INTERNAL_KEY and SESSION_SECRET are generated here. Re-running skips what already exists (matched by name).

  python3 deploy/brimble/setup.py            # dry run: shows what it would create
  python3 deploy/brimble/setup.py --apply    # creates it"""
from __future__ import annotations

import argparse
import json
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = "https://api.brimble.io/core"
OWNER = "pidoxy"
API_REPO, API_BRANCH = "pidoxy/Engine", "core/2.0"
ENGINE_REPO, ENGINE_BRANCH = "pidoxy/aidcare-engine-kb", "main"
WEB_ORIGIN = "https://aidcare.pidoxy.com"
API_DOMAIN = "api.aidcare.pidoxy.com"
ENGINE, API, BUCKET = "aidcare-engine", "aidcare-api", "aidcare-documents"
SIZE = {"cpu": 0.5, "memory": 1, "storage": 1}   # Hacker plan = shared CPU in 0.5 units; a full vCPU needs a higher plan
# Brimble sits behind Cloudflare, which rejects the default Python user agent (error 1010).
UA = "aidcare-deploy/1.0 (+https://aidcare.pidoxy.com)"


def read_env(path: Path) -> dict[str, str]:
    out = {}
    if path.exists():
        for line in path.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                out[k.strip()] = v.strip().strip('"').strip("'")
    return out


class Brimble:
    def __init__(self, key: str):
        self.key = key

    def call(self, method: str, path: str, body: dict | None = None) -> dict:
        req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"x-brimble-key": self.key, "Content-Type": "application/json", "Accept": "application/json", "User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:400]
            sys.exit(f"Brimble {method} {path} -> {e.code}: {detail}")


def items(resp: dict) -> list[dict]:
    d = resp.get("data")
    if isinstance(d, list): return d
    if isinstance(d, dict):
        for k in ("projects", "buckets", "data", "items", "docs"):
            if isinstance(d.get(k), list): return d[k]
    return []


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    b_env, neon, eng = read_env(ROOT / ".secrets/brimble.env"), read_env(ROOT / ".secrets/neon.env"), read_env(ROOT / "services/engine/.env")
    missing = [n for n, v in [("BRIMBLE_API_KEY in .secrets/brimble.env", b_env.get("BRIMBLE_API_KEY")),
                              ("DATABASE_URL in .secrets/neon.env", neon.get("DATABASE_URL")),
                              ("OPENAI_API_KEY in services/engine/.env", eng.get("OPENAI_API_KEY"))] if not v]
    if missing: sys.exit("missing: " + ", ".join(missing))
    bm = Brimble(b_env["BRIMBLE_API_KEY"])

    regions = json.loads(urllib.request.urlopen(urllib.request.Request(BASE + "/v1/regions", headers={"User-Agent": UA}), timeout=30).read())["data"]["providers"]
    region = next(r["_id"] for p in regions for r in p["regions"] if r.get("type") == "web" and r.get("country") == "Germany" and r.get("available", True))
    projects = {p.get("name"): p for p in items(bm.call("GET", "/v1/projects?limit=100"))}
    buckets = {x.get("name"): x for x in items(bm.call("GET", "/v1/storage/buckets"))}
    plan = [f"region Germany ({region})",
            f"bucket {BUCKET}: {'exists' if BUCKET in buckets else 'create (fra, private) + Editor credential'}",
            f"project {ENGINE}: {'exists' if ENGINE in projects else 'create (public, key-protected, 0.5 vCPU / 1 GB)'}",
            f"project {API}: {'exists' if API in projects else 'create (public, 0.5 vCPU / 1 GB)'}",
            f"domain {API_DOMAIN} on {API}"]
    print("\n".join("  " + x for x in plan))
    if not a.apply:
        print("dry run: add --apply to create"); return 0

    install = bm.call("GET", "/v1/accounts/GITHUB")["data"]["accounts"][0]["installationId"]

    def repo_ref(full: str, branch: str) -> dict:
        found = [x for x in bm.call("GET", "/v1/repos/GITHUB?search=" + full.split("/")[1])["data"]["repositories"] if x["full_name"] == full]
        if not found: sys.exit(f"Brimble's GitHub app cannot see {full}: grant it access in GitHub → Settings → Applications → Brimble")
        return {"id": found[0]["id"], "name": full, "branch": branch, "installationId": install, "git": "GITHUB"}
    engine_key, session_secret = secrets.token_urlsafe(48), secrets.token_urlsafe(48)

    engine_new = ENGINE not in projects
    if engine_new:
        r = bm.call("POST", "/v1/projects", {
            "name": ENGINE, "git": "GITHUB", "installationId": install, "framework": "docker", "dockerfile": "Dockerfile",
            "serviceType": "web-service", "public": True, "healthCheckPath": "/health",
            "repo": repo_ref(ENGINE_REPO, ENGINE_BRANCH), "configurations": {**SIZE, "region": region},
            "environments": [{"name": "ENV", "value": "production"}, {"name": "PROVIDER_MODE", "value": "real"},
                             {"name": "LLM_PROVIDER_ORDER", "value": "openai"}, {"name": "ENGINE_INTERNAL_KEY", "value": engine_key},
                             {"name": "OPENAI_API_KEY", "value": eng["OPENAI_API_KEY"]}]})["data"]
        projects[ENGINE] = r.get("project") or r
        print(f"  {ENGINE} created, first deployment started")
    eslug = projects[ENGINE].get("slug") or ENGINE
    if API not in projects and not engine_new:
        # The engine already exists but its key was never stored (it is generated per run): set a fresh one on it; the API gets the same.
        bm.call("POST", f"/v1/envs/{projects[ENGINE].get('_id') or projects[ENGINE].get('id')}", {"environments": [{"name": "ENGINE_INTERNAL_KEY", "value": engine_key}]})
        # Brimble only applies changed variables to a NEW deployment: without this the engine keeps the old key and rejects the API.
        bm.call("POST", f"/v1/projects/{projects[ENGINE].get('_id') or projects[ENGINE].get('id')}/redeploy", {})
        print(f"  {ENGINE}: engine key rotated, engine redeploying")

    storage: list[dict] = []
    if API not in projects:
        bucket = buckets.get(BUCKET) or bm.call("POST", "/v1/storage/buckets", {"name": BUCKET, "region": "fra", "isPublic": False})["data"]
        bid = bucket.get("id") or bucket.get("_id")
        cred = bm.call("POST", f"/v1/storage/buckets/{bid}/credentials", {"role": "Editor"})["data"]
        storage = [{"name": "STORAGE_DRIVER", "value": "s3"}, {"name": "STORAGE_ENDPOINT", "value": cred["endpoint"]},
                   {"name": "STORAGE_REGION", "value": cred["region"]}, {"name": "STORAGE_BUCKET", "value": cred["bucketName"]},
                   {"name": "STORAGE_FORCE_PATH_STYLE", "value": "true"},
                   {"name": "STORAGE_KEY_ID", "value": cred["accessKeyId"]}, {"name": "STORAGE_SECRET", "value": cred["secretAccessKey"]}]
        print(f"  bucket {BUCKET} ready, Editor credential created")


    if API not in projects:
        r = bm.call("POST", "/v1/projects", {
            "name": API, "git": "GITHUB", "installationId": install, "framework": "docker", "dockerfile": "Dockerfile.api",
            "serviceType": "web-service", "public": True, "healthCheckPath": "/health",
            "repo": repo_ref(API_REPO, API_BRANCH), "configurations": {**SIZE, "region": region},
            "environments": [
                {"name": "NODE_ENV", "value": "production"},
                {"name": "ENGINE_URL", "value": f"https://{eslug}.brimble.app"},
                {"name": "ENGINE_INTERNAL_KEY", "value": engine_key}, {"name": "SESSION_SECRET", "value": session_secret},
                {"name": "DATABASE_URL", "value": neon["DATABASE_URL"]},
                {"name": "APP_BASE_URL", "value": WEB_ORIGIN}, {"name": "CORS_ORIGIN", "value": WEB_ORIGIN},
                {"name": "RATE_LIMIT_ENABLED", "value": "true"}, {"name": "PUBLIC_TRIAGE_DAILY_CAP", "value": "500"},
                {"name": "ORG_DAILY_AI_TURNS", "value": "1000"}, {"name": "EMAIL_DRIVER", "value": "console"},
                *storage]})["data"]
        projects[API] = r.get("project") or r
        print(f"  {API} created (public), first deployment started")
    del engine_key, session_secret

    api_id = projects[API].get("_id") or projects[API].get("id")
    dom = bm.call("POST", f"/v1/domains/{api_id}", {"name": API_DOMAIN})
    print(f"  domain {API_DOMAIN} added. DNS instructions from Brimble:")
    print(json.dumps(dom.get("data"), indent=1)[:1500])
    print(f"\nAPI project id {api_id}. Follow the deployments in the Brimble dashboard; then: curl https://{API_DOMAIN}/ready")
    return 0


if __name__ == "__main__":
    sys.exit(main())
