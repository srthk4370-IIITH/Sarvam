"""Who has which book open right now. In memory only, nothing is stored; an entry lapses without a heartbeat."""

from __future__ import annotations

import threading
import time

from fastapi import HTTPException

from app import access, store, you
from app.social import friends, profiles, spoilers, store_social as db, ws

TTL = 90
WAVE_GAP = 60
# uid -> {socket: (work_id, book_id, until)}
_reading: dict[str, dict[object, tuple[str, str, float]]] = {}
_waved: dict[tuple[str, str], float] = {}
_guard = threading.Lock()


def shows(uid: str) -> bool:
    """"Show friends when I'm reading": on for adults and off under 18 until they choose."""
    profile = you.load_user(uid)["profile"]
    if not you.sharing_allowed(profile):
        return False
    chosen = (db.get("profiles", uid) or {}).get("show_reading")
    return not you.is_minor(profile) if chosen is None else bool(chosen)


def open_works(uid: str) -> dict[str, str]:
    """{work_id: book_id} this reader has open now."""
    now = time.time()
    with _guard:
        return {work: book for work, book, until in (_reading.get(uid) or {}).values() if until > now}


def here(uid: str, work_id: str) -> list[dict]:
    """Friends with the same book open, who show it. Cards only: never a page or a chapter."""
    ids = [f for f in friends.friend_ids(uid)
           if work_id in open_works(f) and not friends.blocked(uid, f) and shows(f)]
    cards = profiles.cards(ids, uid)
    return [{k: cards[f].get(k) for k in ("user_id", "handle", "display_name", "avatar_url")} for f in ids]


def _tell(uid: str) -> None:
    for work_id, book_id in open_works(uid).items():
        ws.publish(uid, {"type": "together", "book_id": book_id, "friends": here(uid, work_id)})


def reading(uid: str, key: object, book_id: str | None) -> None:
    """The reader page's heartbeat: a book id while it is open, nothing once it closes."""
    entry = None
    if book_id and book_id.isalnum():
        book = store.get_book(book_id)
        work = spoilers.work_for_book(book_id) if book else None
        if work and access.can_read(book, uid):
            entry = (work["work_id"], book_id, time.time() + TTL)
    with _guard:
        mine = _reading.setdefault(uid, {})
        before = mine.pop(key, None)
        if entry:
            mine[key] = entry
        if not mine:
            _reading.pop(uid, None)
    if entry:
        _tell(uid)
    old, new = before and before[0], entry and entry[0]
    if old != new:
        for friend in friends.friend_ids(uid):
            if {old, new} & set(open_works(friend)):
                _tell(friend)


def wave(uid: str, handle: str, book_id: str) -> None:
    other = profiles.need_handle_of(handle, uid)["id"]
    if not friends.are_friends(uid, other):
        raise HTTPException(403, "You can wave to friends only.")
    work = spoilers.work_for_book(book_id) if book_id.isalnum() else None
    theirs = open_works(other)
    if not work or work["work_id"] not in open_works(uid) or work["work_id"] not in theirs or not shows(other):
        raise HTTPException(409, "They have closed the book.")
    now = time.time()
    with _guard:
        if now - _waved.get((uid, other), 0) < WAVE_GAP:
            raise HTTPException(429, "You just waved. Give it a minute.")
        _waved[(uid, other)] = now
    title = (spoilers.work_for_book(theirs[work["work_id"]]) or work)["title"]
    name = profiles.card(uid, other)["display_name"] or "A friend"
    ws.publish(other, {"type": "notify", "text": f"{name} waved. You're both in {title}."})
