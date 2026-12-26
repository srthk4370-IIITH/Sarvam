"""Cliffhanger nudge (PRD G4, guardrail 4.2a, 4.3): at most ONE Web Push a day, spoiler-free.

The text is written by sarvam-105b from the last open question at the reader's page (a question
the reader has already met, so it can't spoil anything) and never contains guilt ("you missed…").
Keys: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (base64url raw P-256) / VAPID_SUBJECT in backend/.env.
"""

from __future__ import annotations

import json
import os
import time

from fastapi import HTTPException

from app import brain as brain_mod
from app import store
from app import you
from app.sarvam import client as sarvam


def public_key() -> str:
    key = os.getenv("VAPID_PUBLIC_KEY")
    if not key:
        raise HTTPException(503, "Push isn't set up on this server (VAPID keys missing).")
    return key


def subscribe(uid: str, sub: dict) -> dict:
    if not isinstance(sub, dict) or not sub.get("endpoint") or not isinstance(sub.get("keys"), dict):
        raise HTTPException(400, "Send the browser's PushSubscription JSON.")
    clean = {"endpoint": str(sub["endpoint"])[:1000],
             "keys": {"p256dh": str(sub["keys"].get("p256dh", ""))[:200], "auth": str(sub["keys"].get("auth", ""))[:100]}}

    def apply(data: dict) -> int:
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
    pos = b["position"]
    v = brain_mod.view(book["id"], pos)
    open_q = [t["question"] for t in v["threads"] if not t["resolved"]]
    lang = data["profile"].get("ui_language") or "en-IN"
    url = f"/read/{book['id']}"
    if not open_q:
        return {"title": book["title"], "body": "Your page is saved. One scene tonight?", "url": url,
                "book_id": book["id"], "source": "fallback"}
    q = open_q[-1]
    res = sarvam.chat_json(
        "Write ONE short phone notification (max 110 characters) that makes a reader curious to return to their book. "
        "Build it only from the open question given; do NOT answer it, guess at it, or add any plot facts. "
        "No guilt, no streak talk, no 'you missed'. Warm, intriguing, like a friend. "
        f"Write it in the language with code {lang}. Reply JSON: {{\"body\": str}}",
        f"Book: {book['title']}\nOpen question the reader already has: {q}",
    )
    body = (res.get("body") or "").strip()[:140] or f"{q}"
    return {"title": book["title"], "body": body, "url": url, "book_id": book["id"], "question": q, "source": "sarvam-105b"}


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
        try:
            webpush(subscription_info=s, data=json.dumps({**msg, "tag": "cliffhanger"}),
                    vapid_private_key=private, vapid_claims=dict(claims), ttl=12 * 3600)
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
