"""Characters text you (R10): after a big chapter, one person from the book writes into Chats.

The text knows only what the reader has read: the prompt holds nothing past the chapter they finished, and a reply
that names anyone from further on is thrown away. It is stored with the reader's own talk history, so answering it
is an ordinary conversation (POST /books/{id}/talk).
"""

from __future__ import annotations

import logging
import threading
import time

from app import brain, define, state, store, user_state, you
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

BIG_CHAPTER = 40          # sentences; shorter chapters don't earn a message
GAP_SECONDS = 12 * 3600   # at most one unprompted text in this time, over all books
_busy: set[str] = set()

SYSTEM = """You are {name} from "{title}", sending a short text message to the reader, a friend following your story.
Write 1 or 2 sentences in your own voice about something that happened in the chapter below, and end with a small question.
You know ONLY what is written below. Never mention anything that might happen later. No greeting formula, no quotation
marks, no invented events. Reply with the message only.

Who you are so far: {about}

The end of the chapter the reader just finished:
{excerpt}"""


def talks(uid: str) -> list[dict]:
    """This reader's conversations with book characters, newest first."""
    out = []
    for book_id, rec in (you.load_user(uid).get("books") or {}).items():
        book = store.get_book(book_id)
        if not book:
            continue
        with user_state.as_user(uid):
            chats = state.load(book_id).get("chats") or {}
        position = max(int(rec.get("max_position") or 0), int(rec.get("position") or 0))
        names = {p["name"].lower(): p["name"] for p in brain.view(book_id, position)["people"]}
        for key, turns in chats.items():
            if turns:
                out.append({"book_id": book_id, "title": book.get("title"), "character": names.get(key, key.title()),
                            "position": position, "at": turns[-1].get("at") or rec.get("last_at") or 0,
                            # set while their text waits for an answer
                            "texted_at": turns[-1].get("at") if turns[-1].get("unprompted") else None,
                            "language": book.get("language") or "en-IN",
                            "messages": [{"role": t["role"], "content": t["content"]} for t in turns[-30:]]})
    out.sort(key=lambda c: -c["at"])
    return out


def _due(uid: str) -> tuple[str, dict, dict] | None:
    """(book id, book, finished chapter) that deserves a text, or None."""
    user = you.load_user(uid)
    sent = user.get("texts") or {}
    if time.time() - (sent.get("at") or 0) < GAP_SECONDS:
        return None
    books = sorted((user.get("books") or {}).items(), key=lambda kv: -(kv[1].get("last_at") or 0))
    for book_id, rec in books[:3]:
        book = store.get_book(book_id)
        if not book or not book.get("brain"):
            continue
        read_to = int(rec.get("max_position") or 0)
        done = [c for c in book["chapters"] if c["end"] <= read_to + 1 and c["end"] - c["start"] >= BIG_CHAPTER]
        if done and f"{book_id}:{done[-1]['index']}" not in (sent.get("done") or []):
            return book_id, book, done[-1]
    return None


def write_one(uid: str) -> dict | None:
    """Write at most one new character text. Returns {book_id, character, text} when it did."""
    converse = getattr(sarvam, "converse", None)
    due = _due(uid)
    if not converse or not due:
        return None
    book_id, book, chapter = due
    position = chapter["end"] - 1
    text_of = " ".join(s for p in chapter["passages"] for s in p["sentences"])
    people = brain.view(book_id, position)["people"]
    counts = {}
    for p in people:
        other = p.get("aliases") or []
        other = other.split(",") if isinstance(other, str) else other
        counts[p["name"]] = sum(text_of.count(n.strip()) for n in [p["name"], *other] if n.strip())
    person = max(people, key=lambda p: counts[p["name"]], default=None)
    if not person or not counts[person["name"]]:
        return None
    system = SYSTEM.format(name=person["name"], title=book["title"], about=person["about"], excerpt=text_of[-4000:])
    with user_state.as_user(uid):
        text = (converse([{"role": "user", "content": "Send your message."}], system,
                         book.get("language") or "en-IN") or "").strip().strip('"')[:400]
        if not text or define.future_names(book, position, text, ""):
            return None
        state.update(book_id, lambda s: s["chats"].setdefault(person["name"].lower(), []).append(
            {"role": "assistant", "content": text, "at": time.time(), "unprompted": True}))

    def mark(user: dict) -> None:
        sent = user.setdefault("texts", {})
        sent["at"] = time.time()
        sent.setdefault("done", []).append(f"{book_id}:{chapter['index']}")

    you.update_user(uid, mark)
    return {"book_id": book_id, "character": person["name"], "text": text}


def kick(uid: str) -> None:
    """Write in the background, so opening Chats never waits for it."""
    if uid in _busy or not getattr(sarvam, "converse", None) or not _due(uid):
        return
    _busy.add(uid)

    def run() -> None:
        try:
            write_one(uid)
        except Exception:
            log.warning("character text failed", exc_info=True)
        finally:
            _busy.discard(uid)

    threading.Thread(target=run, daemon=True).start()
