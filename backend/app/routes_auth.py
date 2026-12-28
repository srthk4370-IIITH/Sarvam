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
DEMO_ALL_HOURLY = 300  # across every address, so rotating addresses can't mint without end


def _client_ip(request: Request) -> str:
    """The caller's address. Behind Azure's front end the last X-Forwarded-For entry is the one it appended
    (anything to its left came from the client and can be forged); with no proxy, the socket address."""
    hops = [h.strip() for h in request.headers.get("x-forwarded-for", "").split(",") if h.strip()]
    ip = hops[-1] if hops else (request.client.host if request.client else "?")
    return ip.rsplit(":", 1)[0] if ip.count(":") == 1 else ip  # drop a port from "1.2.3.4:5678"


@router.post("/auth/demo")
def start_demo(request: Request) -> dict:
    """Try the reading room without an account: a read-only reader for six hours (see you.demo_token).
    A few per address an hour, so demo readers can't be farmed for their Sarvam share."""
    if not you.demo_enabled():
        raise HTTPException(404, "Not found.")
    ip = _client_ip(request)
    now = time.time()
    with _demo_lock:
        for k in [k for k, v in _demo_hits.items() if not v or now - v[-1] > 3600]:  # forget stale addresses
            del _demo_hits[k]
        recent = [t for t in _demo_hits.get(ip, []) if now - t < 3600]
        everyone = sum(1 for v in _demo_hits.values() for t in v if now - t < 3600)
        if len(recent) >= DEMO_PER_IP_HOURLY:
            raise HTTPException(429, "Too many demos from here. Sign in, or try again in an hour.")
        if everyone >= DEMO_ALL_HOURLY:
            raise HTTPException(429, "The demo is busy right now. Sign in, or try again in a while.")
        _demo_hits[ip] = [*recent, now]
    return you.demo_token()
