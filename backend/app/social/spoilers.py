"""
The spoiler rule for everything social (PRD 7.14).

Every social item (post, comment, chat message, shared line, voice note, club prompt) carries the
`work_id` of the book it is about and `chapter`: the furthest chapter it references. A viewer who has
not reached that chapter of that work does not see it, unless they turned protection off for that
work or everywhere. Chapters, not positions, so different editions of the same book still line up.

Shared by app.social.* and app.forum.*: import from here, don't re-implement.
"""
from __future__ import annotations

import re

from app import store, you

# --- book identity: the same book uploaded twice (or a classic) is one "work" -------------------


def _slug(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (s or "").lower()).strip("-")
    return s[:60] or "untitled"


def work_id_for(title: str, author: str | None) -> str:
    """'pride-and-prejudice__jane-austen'. Same title+author, same work, whoever uploaded it."""
    return f"{_slug(title)}__{_slug(author or 'unknown')}"


def work_for_book(book_id: str) -> dict | None:
    """{work_id, book_id, title, author, chapters} for a stored book, or None."""
    b = store.get_book(book_id)
    if not b:
        return None
    return {
        "work_id": work_id_for(b.get("title", ""), b.get("author")),
        "book_id": book_id,
        "title": b.get("title"),
        "author": b.get("author"),
        "chapters": len(b.get("chapters") or []),
    }


def chapter_of(book_id: str, position: int) -> int:
    """The toc index that holds a sentence position (0 if unknown)."""
    b = store.get_book(book_id) or {}
    ch = 0
    for t in b.get("chapters") or []:
        if t.get("start", 0) <= position:
            ch = t.get("index", ch)
    return ch


# --- the viewer --------------------------------------------------------------------------------


def books_of_work(uid: str, work_id: str) -> list[str]:
    """Ids of the viewer's books that are this work."""
    user = you.load_user(uid)
    return [bid for bid in (user.get("books") or {}) if (w := work_for_book(bid)) and w["work_id"] == work_id]


def viewer_chapter(uid: str, work_id: str) -> int | None:
    """Furthest chapter the viewer has reached in this work (any of their copies), None if never opened."""
    user = you.load_user(uid)
    best: int | None = None
    for bid, rec in (user.get("books") or {}).items():
        w = work_for_book(bid)
        if not w or w["work_id"] != work_id:
            continue
        pos = max(int(rec.get("max_position") or 0), int(rec.get("position") or 0))
        ch = chapter_of(bid, pos)
        best = ch if best is None else max(best, ch)
    return best


def settings(uid: str) -> dict:
    """{global_off: bool, works_off: [work_id]} (protection is on by default)."""
    user = you.load_user(uid)
    s = user.get("spoilers") or {}
    return {"global_off": bool(s.get("global_off")), "works_off": list(s.get("works_off") or [])}


def save_settings(uid: str, global_off: bool | None = None, works_off: list[str] | None = None) -> dict:
    def fn(user: dict) -> None:
        s = user.get("spoilers") or {}
        if global_off is not None:
            s["global_off"] = bool(global_off)
        if works_off is not None:
            s["works_off"] = sorted(set(works_off))
        user["spoilers"] = s

    you.update_user(uid, fn)
    return settings(uid)


def is_sealed(uid: str, work_id: str, chapter: int | None, author_id: str | None = None) -> bool:
    """True if this viewer must not see an item about `work_id` that references `chapter`."""
    if chapter is None or chapter <= 0 or author_id == uid:
        return False
    s = settings(uid)
    if s["global_off"] or work_id in s["works_off"]:
        return False
    have = viewer_chapter(uid, work_id)
    return have is None or have < chapter


def seal(item: dict, uid: str, body_keys: tuple[str, ...] = ("text", "body", "title", "line", "audio_url", "transcript", "translated", "note")) -> dict:
    """Return the item as this viewer may see it: sealed items keep id/kind/author/chapter/work but lose their body."""
    if not is_sealed(uid, item.get("work_id", ""), item.get("chapter"), item.get("author_id") or (item.get("from") or {}).get("user_id")):
        return {**item, "sealed": False}
    out = {k: v for k, v in item.items() if k not in body_keys}
    out["sealed"] = True
    out["sealed_reason"] = f"From chapter {item.get('chapter')}. Opens when you get there."
    return out


# --- many items at once ------------------------------------------------------------------------


class Sealer:
    """`is_sealed` / `seal` for one viewer over a whole list: settings and chapters are loaded once."""

    def __init__(self, uid: str) -> None:
        self.uid = uid
        self.settings = settings(uid)
        self._have: dict[str, int] | None = None

    def chapter(self, work_id: str) -> int | None:
        """Same answer as `viewer_chapter`."""
        if self._have is None:
            self._have = {}
            for bid, rec in (you.load_user(self.uid).get("books") or {}).items():
                w = work_for_book(bid)
                if not w:
                    continue
                pos = max(int(rec.get("max_position") or 0), int(rec.get("position") or 0))
                self._have[w["work_id"]] = max(chapter_of(bid, pos), self._have.get(w["work_id"], 0))
        return self._have.get(work_id)

    def sealed(self, work_id: str, chapter: int | None, author_id: str | None = None) -> bool:
        if chapter is None or chapter <= 0 or author_id == self.uid:
            return False
        if self.settings["global_off"] or work_id in self.settings["works_off"]:
            return False
        have = self.chapter(work_id)
        return have is None or have < chapter

    def seal(self, item: dict, body_keys: tuple[str, ...] = ("text", "body", "title", "line", "audio_url", "transcript", "translated", "note")) -> dict:
        author = item.get("author_id") or (item.get("from") or {}).get("user_id")
        if not self.sealed(item.get("work_id", ""), item.get("chapter"), author):
            return {**item, "sealed": False}
        out = {k: v for k, v in item.items() if k not in body_keys}
        out["sealed"] = True
        out["sealed_reason"] = f"From chapter {item.get('chapter')}. Opens when you get there."
        return out


def seal_all(items: list[dict], uid: str, body_keys: tuple[str, ...] = ("text", "body", "title", "line", "audio_url", "transcript", "translated", "note")) -> list[dict]:
    """`seal` for a list, reading the viewer's settings and progress only once."""
    if not items:
        return []
    sealer = Sealer(uid)
    return [sealer.seal(item, body_keys) for item in items]
