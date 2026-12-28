"""GIF search through GIPHY, from the server: the key stays here and GIPHY learns nothing about readers.

A post keeps a GIPHY id and sizes. Only ids a search here returned (rated g) can be attached, and the
media address is always built here, on GIPHY's media host.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import time
import urllib.parse
import urllib.request

from fastapi import APIRouter, Depends, HTTPException, Query

from app import you
from app.social import moderation, store_social as db

log = logging.getLogger(__name__)
router = APIRouter()
User = Depends(you.user_id)

API = "https://api.giphy.com/v1/gifs/"
MEDIA = "https://media.giphy.com/media/"
QUERY_SECONDS = 86400
TRENDING_SECONDS = 6 * 3600
LIMIT = 24
_ID = re.compile(r"^[A-Za-z0-9]{1,64}$")
moderation.LIMITS.setdefault("gif", 100)


def key() -> str:
    return (os.getenv("GIPHY_API_KEY") or "").strip()


def shape(gif: dict) -> dict:
    return {**gif, "url": f"{MEDIA}{gif['id']}/giphy.webp", "preview": f"{MEDIA}{gif['id']}/200w.webp"}


def _fetch(path: str, params: dict) -> list[dict]:
    url = f"{API}{path}?{urllib.parse.urlencode({**params, 'api_key': key()})}"
    with urllib.request.urlopen(url, timeout=8) as r:
        return json.load(r)["data"]


def _size(value) -> int:
    try:
        return max(1, min(int(value), 2000))
    except (TypeError, ValueError):
        return 200


def search(uid: str, q: str) -> list[dict]:
    q = " ".join(q.lower().split())
    cache = hashlib.sha256(q.encode()).hexdigest()[:32]
    hit = db.get("gif_cache", cache)
    if hit and time.time() - hit["at"] < (QUERY_SECONDS if q else TRENDING_SECONDS):
        return hit["gifs"]
    moderation.rate_limit(uid, "gif")
    try:
        data = _fetch("search", {"q": q, "limit": LIMIT, "rating": "g"}) if q else \
            _fetch("trending", {"limit": LIMIT, "rating": "g"})
    except Exception as e:
        log.warning("GIPHY did not answer: %s", type(e).__name__)  # the address holds the key
        raise HTTPException(502, "GIFs didn't load. Try again.") from None
    found = []
    for d in data:
        if not _ID.match(str(d.get("id") or "")):
            continue
        image = (d.get("images") or {}).get("original") or {}
        gif = {"id": d["id"], "w": _size(image.get("width")), "h": _size(image.get("height"))}
        db.put("gifs", gif)
        found.append(gif)
    db.put("gif_cache", {"id": cache, "at": time.time(), "gifs": found})
    return found


def pick(gif_id: str) -> dict:
    """What a post stores, for an id that a search here returned."""
    gif = db.get("gifs", gif_id) if key() and _ID.match(gif_id) else None
    if not gif:
        raise HTTPException(400, "That GIF isn't available. Pick another.")
    return {"id": gif["id"], "w": gif["w"], "h": gif["h"]}


@router.get("/social/gifs/on")
def on(uid: str = User) -> dict:
    return {"on": bool(key())}


@router.get("/social/gifs", dependencies=[Depends(you.require_verified)])
def gifs(q: str = Query("", max_length=50), uid: str = User) -> dict:
    if not key():
        return {"on": False, "gifs": []}
    return {"on": True, "gifs": [shape(g) for g in search(uid, q)]}
