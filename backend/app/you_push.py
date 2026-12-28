"""Cliffhanger nudge (PRD G4, guardrail 4.2a, 4.3): at most ONE Web Push a day, spoiler-free.

The text is the book's own line at the reader's page (already read, so it can't spoil anything),
sent at the reader's chosen time, and never contains guilt ("you missed…").
Keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (base64url raw P-256) / VAPID_SUBJECT in backend/.env.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

import requests
from fastapi import HTTPException

from app import search, store
from app import you
from app.ingest import split_sentences

log = logging.getLogger(__name__)


PUSH_HOSTS = ("fcm.googleapis.com",)
PUSH_SUFFIXES = (".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com")


def allowed_endpoint(url: str) -> bool:
    """Only https addresses of the browsers' own push services: the server posts to this URL (SSRF)."""
    if not isinstance(url, str) or len(url) > 1000 or "\\" in url or any(c <= " " for c in url):
        return False
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = parts.hostname or ""
    return (parts.scheme == "https" and port in (None, 443) and parts.netloc.lower() in (host, f"{host}:443")
            and bool(re.fullmatch(r"[a-z0-9.-]+", host)) and (host in PUSH_HOSTS or host.endswith(PUSH_SUFFIXES)))


class _NoRedirects(requests.Session):
    def request(self, method, url, **kwargs):
        kwargs["allow_redirects"] = False
        return super().request(method, url, **kwargs)


def public_key() -> str:
    key = os.getenv("VAPID_PUBLIC_KEY")
    if not key:
        raise HTTPException(503, "Push isn't set up on this server (VAPID keys missing).")
    return key


def _clock(value) -> str | None:
    return value if isinstance(value, str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value) else None


def set_time(uid: str, value: str) -> dict:
    at = _clock(value)
    if not at:
        raise HTTPException(400, "Time must be HH:MM.")
    you.update_user(uid, lambda d: d["push"].__setitem__("time", at))
    return {"time": at}


def now_ist() -> str:
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%H:%M")


def send_due() -> int:
    """Send to every reader whose chosen time has passed today. Run by cron or PUSH_SCHEDULER=1."""
    sent = 0
    for path in you.USERS_DIR.glob("*.json"):
        try:
            push = you.load_user(path.stem)["push"]
            if push.get("time") and push.get("subscriptions") and push["time"] <= now_ist():
                sent += send_today(path.stem)["sent"]
        except Exception:
            log.warning("push failed for one reader", exc_info=True)
    return sent


def subscribe(uid: str, sub: dict) -> dict:
    if not isinstance(sub, dict) or not sub.get("endpoint") or not isinstance(sub.get("keys"), dict):
        raise HTTPException(400, "Send the browser's PushSubscription JSON.")
    if not allowed_endpoint(sub["endpoint"]):
        raise HTTPException(400, "That isn't a browser push service address.")
    clean = {"endpoint": sub["endpoint"],
             "keys": {"p256dh": str(sub["keys"].get("p256dh", ""))[:200], "auth": str(sub["keys"].get("auth", ""))[:100]}}

    at = _clock(sub.get("time"))

    def apply(data: dict) -> int:
        if at:
            data["push"]["time"] = at
        subs = [s for s in data["push"]["subscriptions"] if s["endpoint"] != clean["endpoint"]]
        subs.append(clean)
        data["push"]["subscriptions"] = subs[-5:]  # a few devices
        return len(data["push"]["subscriptions"])
    n = you.update_user(uid, apply)
    prof = you.load_user(uid)["profile"]
    return {"subscribed": True, "devices": n, "nudges_on": you.nudges_on(prof)}


def unsubscribe(uid: str, endpoint: str | None) -> dict:
    def apply(data: dict) -> int:
        data["push"]["subscriptions"] = [s for s in data["push"]["subscriptions"] if endpoint and s["endpoint"] != endpoint]
        return len(data["push"]["subscriptions"])
    return {"subscribed": False, "devices": you.update_user(uid, apply)}


def _latest_book(data: dict) -> tuple[dict, dict] | None:
    best = None
    for book_id, b in data["books"].items():
        if b.get("finished_at"):
            continue
        if best is None or b.get("last_at", 0) > best[1].get("last_at", 0):
            best = (book_id, b)
    if best is None:
        return None
    book = store.get_book(best[0])
    return (book, best[1]) if book else None


def compose(uid: str) -> dict:
    """Today's nudge text, from the last open question at the reader's page."""
    data = you.load_user(uid)
    lb = _latest_book(data)
    if lb is None:
        return {"title": "A story is waiting", "body": "Pick a free classic and read the first page. Two minutes is enough.",
                "url": "/", "book_id": None, "source": "fallback"}
    book, b = lb
    url = f"/read/{book['id']}"
    line = _last_line(book, b["position"])
    return {"title": book["title"], "body": f"“{line}”" if line else "Your page is saved. One scene tonight?",
            "url": url, "book_id": book["id"], "source": "book" if line else "fallback"}


def _last_line(book: dict, position: int) -> str | None:
    """The book's own words: the latest sentence at or before the reader's line that fits a notification."""
    for p in reversed(search.passages_upto(book, position)):
        for s in reversed(split_sentences(p["text"])):
            s = s.strip().strip('"“”')
            if 30 <= len(s) <= 130 and s[-1] in ".!?।":
                return s
    return None


def send_today(uid: str, dry_run: bool = False) -> dict:
    """Send today's one nudge. Refuses a second one the same day (4.3: max one push a day)."""
    from pywebpush import WebPushException, webpush

    data = you.load_user(uid)
    prof = data["profile"]
    day = you.today_ist()
    if not you.nudges_on(prof):
        return {"sent": 0, "reason": "Nudges are off for this profile."}
    if data["push"].get("last_sent_day") == day and not dry_run:
        return {"sent": 0, "reason": "Already sent today's nudge. One a day is the limit.", "text": data["push"].get("last_text")}
    if not dry_run and data["push"].get("time", "") > now_ist():
        return {"sent": 0, "reason": "Not the reader's time yet."}
    msg = compose(uid)
    if dry_run:
        return {"sent": 0, "dry_run": True, "message": msg}
    subs = data["push"]["subscriptions"]
    if not subs:
        return {"sent": 0, "reason": "No device has turned on notifications yet.", "message": msg}
    private = os.getenv("VAPID_PRIVATE_KEY")
    if not private:
        raise HTTPException(503, "Push isn't set up on this server (VAPID keys missing).")
    claims = {"sub": os.getenv("VAPID_SUBJECT", "mailto:team@example.com")}
    sent, dead, errors = 0, [], []
    for s in subs:
        if not allowed_endpoint(s["endpoint"]):  # saved before the check existed
            dead.append(s["endpoint"])
            continue
        try:
            webpush(subscription_info=s, data=json.dumps({**msg, "tag": "cliffhanger"}),
                    vapid_private_key=private, vapid_claims=dict(claims), ttl=12 * 3600,
                    timeout=15, requests_session=_NoRedirects())
            sent += 1
        except WebPushException as e:
            status = getattr(e.response, "status_code", None)
            if status in (404, 410):
                dead.append(s["endpoint"])
            else:
                errors.append(str(status or e)[:120])

    def apply(d: dict) -> None:
        d["push"]["subscriptions"] = [x for x in d["push"]["subscriptions"] if x["endpoint"] not in dead]
        if sent:
            d["push"]["last_sent_day"] = day
            d["push"]["last_text"] = msg["body"]
            d["push"]["last_sent_at"] = time.time()
    you.update_user(uid, apply)
    return {"sent": sent, "removed_expired": len(dead), "errors": errors, "message": msg}
