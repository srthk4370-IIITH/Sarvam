"""Friends' voice notes that arrive by themselves. One row per recipient and recording, written when it is sent,
so a reader hears of it anywhere in the app. A note further on than the reader carries no audio."""

from __future__ import annotations

import time

from app import you
from app.social import friends, profiles, spoilers, store_social as db, ws

DAYS = 30


def post(sender: str, to: list[str], kind: str, ref: str, **item) -> None:
    """`kind`: "note" (left on a page), "line" (sent with a line) or "chat". `ref` names the recording."""
    for uid in set(to) - {sender}:
        if friends.blocked(sender, uid):
            continue
        db.put("voicemail", {"id": f"{ref}-{uid}", "to": uid, "from": sender, "kind": kind, "at": time.time(),
                             "heard": False, **item})
        ws.publish(uid, {"type": "voice"})


def waiting(uid: str, book_id: str | None = None, position: int = 0) -> list[dict]:
    """Unheard recordings, newest first. `book_id` + `position`: the page open now, maybe not saved yet."""
    rows = db.find("voicemail", {"to": uid, "heard": False, "at": {"$gt": time.time() - DAYS * 86400}},
                   desc=True, limit=20)
    if not rows:
        return []
    books = you.load_user(uid).get("books") or {}
    hidden = friends.hidden(uid)
    out = []
    for r in rows:
        if r["from"] in hidden:
            continue
        ready = True
        if r.get("work_id"):  # by chapter, the rule every social item follows
            ready = not spoilers.is_sealed(uid, r["work_id"], r.get("chapter"), r["from"])
        if r.get("position") is not None and r["kind"] != "chat":  # left on a page: it waits for that page
            rec = books.get(r["book_id"]) or {}
            have = max(int(rec.get("max_position") or 0), int(rec.get("position") or 0),
                       position if book_id == r["book_id"] else 0)
            ready = have >= r["position"]
        card = profiles.card(r["from"], uid)
        item = {"id": r["id"], "kind": r["kind"], "from": card["display_name"] or card["handle"] or "A friend",
                "ready": ready, "at": r["at"], "position": r.get("position"), "title": r.get("title"), "chapter": r.get("chapter"), "book_id": r.get("book_id"),
                "chat_id": r.get("chat_id")}
        if ready:
            item["audio_url"] = r["audio_url"]
        out.append(item)
    return out


def heard(uid: str, item_id: str) -> None:
    db.change("voicemail", item_id, set={"heard": True}, where={"to": uid})
