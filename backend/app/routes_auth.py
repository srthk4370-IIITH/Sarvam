"""Sign-in helpers. GET /auth/media-token: the short-lived token audio and image URLs carry as ?mt=."""

import threading
import time

from fastapi import APIRouter, HTTPException, Request

from app import you

router = APIRouter()


@router.get("/auth/media-token")
def media_token(request: Request) -> dict:
    if "mt" in request.query_params:  # a media token can't mint the next one
        raise HTTPException(401, you.SIGN_IN_MESSAGE)
    return you.media_token(you.user_id(request))


_demo_hits: dict[str, list[float]] = {}
_demo_lock = threading.Lock()
DEMO_PER_IP_HOURLY = 6


@router.post("/auth/demo")
def start_demo(request: Request) -> dict:
    """Try the reading room without an account: a read-only reader for six hours (see you.demo_token).
    A few per address an hour, so demo readers can't be farmed for their Sarvam share."""
    if not you.demo_enabled():
        raise HTTPException(404, "Not found.")
    ip = (request.headers.get("x-forwarded-for", "").split(",")[0].strip()
          or (request.client.host if request.client else "?"))
    now = time.time()
    with _demo_lock:
        recent = [t for t in _demo_hits.get(ip, []) if now - t < 3600]
        if len(recent) >= DEMO_PER_IP_HOURLY:
            raise HTTPException(429, "Too many demos from here. Sign in, or try again in an hour.")
        _demo_hits[ip] = [*recent, now]
    return you.demo_token()
