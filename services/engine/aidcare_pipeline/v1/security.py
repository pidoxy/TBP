"""Internal-call authentication: HMAC-SHA256(key, f"{timestamp}.{path}") with a 60 s replay window (docs/04 §4.1)."""
from __future__ import annotations

import hashlib
import hmac
import time

from fastapi import HTTPException, Request


def sign(key: str, path: str, ts: int | None = None) -> dict[str, str]:
    ts = int(time.time()) if ts is None else ts
    sig = hmac.new(key.encode(), f"{ts}.{path}".encode(), hashlib.sha256).hexdigest()
    return {"x-internal-timestamp": str(ts), "x-internal-signature": sig}


def verify(key: str, path: str, ts_header: str | None, sig_header: str | None, now: float | None = None, window: int = 60) -> bool:
    if not ts_header or not sig_header:
        return False
    try:
        ts = int(ts_header)
    except ValueError:
        return False
    if abs((time.time() if now is None else now) - ts) > window:
        return False
    expected = hmac.new(key.encode(), f"{ts}.{path}".encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, sig_header)


def require_internal(settings):
    async def dep(request: Request) -> None:
        if not settings.auth_required:
            return
        if not verify(settings.internal_key, request.url.path, request.headers.get("x-internal-timestamp"), request.headers.get("x-internal-signature")):
            raise HTTPException(status_code=401, detail="invalid internal credentials")
    return dep
