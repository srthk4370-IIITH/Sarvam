"""The notification centre (PRD 7.14). A notice says who did what and links there; it never carries their words,
so it can't spoil a book. Voice notes are read from the mailbox, so they open only when the page is reached."""

from __future__ import annotations

import time
import uuid

from app.social import friends, mailbox, profiles, store_social as db, ws

DAYS = 30


def add(to, sender: str, kind: str, url: str) -> None:
    """`kind`: request, accepted, comment, reply or post. `to`: one reader or many."""
    for uid in ({to} if isinstance(to, str) else set(to)) - {sender, None}:
        if friends.blocked(sender, uid):
            continue
        db.put("notices", {"id": uuid.uuid4().hex, "to": uid, "from": sender, "kind": kind, "url": url,
                           "at": time.time(), "read": False})
        ws.publish(uid, {"type": "notice"})


def listing(uid: str) -> list[dict]:
    hidden = friends.hidden(uid)
    rows = db.find("notices", {"to": uid, "at": {"$gt": time.time() - DAYS * 86400}}, desc=True, limit=30)
    out = []
    for r in rows:
        if r["from"] in hidden:
            continue
        card = profiles.card(r["from"], uid)
        out.append({"id": r["id"], "kind": r["kind"], "url": r["url"], "at": r["at"], "read": r["read"],
                    "from": card["display_name"] or card["handle"] or "A friend",
                    "handle": card["handle"] if r["kind"] == "request" and friends.status(uid, r["from"]) == "incoming" else None})
    voice = []
    for v in mailbox.waiting(uid):
        url = None
        if v["ready"] and v["book_id"]:
            url = f"/read/{v['book_id']}" + (f"?at={v['position']}" if v["position"] is not None else "")
        elif v["ready"] and v["chat_id"]:
            url = "/community"
        voice.append({"id": v["id"], "kind": "voice", "url": url, "at": v["at"], "read": False,
                      "from": v["from"], "ready": v["ready"]})
    return sorted(out + voice, key=lambda n: -n["at"])


def read_all(uid: str) -> None:
    for r in db.find("notices", {"to": uid, "read": False}, limit=100):
        db.change("notices", r["id"], set={"read": True})
