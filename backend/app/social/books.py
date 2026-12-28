"""Works (any copy of a book) for social features."""

from __future__ import annotations

import time

from fastapi import HTTPException

from app import store, you
from app.social import spoilers

_index: tuple[float, dict[str, list[str]]] = (0.0, {})


def _by_work() -> dict[str, list[str]]:
    global _index
    at, index = _index
    if time.time() - at > 60:
        index = {}
        for b in store.list_books():
            index.setdefault(spoilers.work_id_for(b.get("title", ""), b.get("author")), []).append(b["id"])
        _index = (time.time(), index)
    return index


def find_work(work_id: str, uid: str | None = None) -> dict | None:
    """{work_id, book_id, title, author, chapters}, preferring the viewer's own copy."""
    global _index
    mine = spoilers.books_of_work(uid, work_id) if uid else []
    ids = mine or _by_work().get(work_id)
    if not ids:  # uploaded in the last minute
        _index = (0.0, {})
        ids = _by_work().get(work_id)
    return spoilers.work_for_book(ids[0]) if ids else None


def need_work(work_id: str, uid: str | None = None) -> dict:
    work = find_work(work_id, uid)
    if not work:
        raise HTTPException(404, "That book isn't in the library.")
    return work


def need_book(book_id: str) -> dict:
    work = spoilers.work_for_book(book_id) if book_id.isalnum() else None
    if not work:
        raise HTTPException(404, "Book not found.")
    return work


def short(work: dict) -> dict:
    return {"work_id": work["work_id"], "title": work["title"], "author": work["author"]}


def shelf(uid: str) -> dict[str, dict]:
    """work_id -> {work, book_id, chapter, last_at, finished} for everything this reader has opened."""
    out: dict[str, dict] = {}
    for bid, rec in (you.load_user(uid).get("books") or {}).items():
        w = spoilers.work_for_book(bid)
        if not w:
            continue
        ch = spoilers.chapter_of(bid, max(int(rec.get("max_position") or 0), int(rec.get("position") or 0)))
        cur = out.get(w["work_id"])
        row = {"work": short(w), "book_id": bid, "chapter": ch, "chapters": w["chapters"], "last_at": rec.get("last_at") or 0,
               "finished": bool(rec.get("finished_at"))}
        if cur:
            row["chapter"] = max(ch, cur["chapter"])
            row["finished"] = row["finished"] or cur["finished"]
            if cur["last_at"] > row["last_at"]:
                row["book_id"], row["last_at"] = cur["book_id"], cur["last_at"]
        out[w["work_id"]] = row
    return out
