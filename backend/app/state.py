"""Reader state per book (envelopes, pins, echoes, character memory).

Stored next to the book in backend/data/books/<id>.state.json so it never races with Brain
building. Single reader for now; per-user state arrives with Firebase Auth + MongoDB.
"""

from __future__ import annotations

import json
import threading
import uuid

from app.store import DATA_DIR

_lock = threading.Lock()


def _path(book_id: str):
    return DATA_DIR / f"{book_id}.state.json"


def load(book_id: str) -> dict:
    p = _path(book_id)
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return {"envelopes": [], "pins": [], "echoes": {}, "chats": {}}


def update(book_id: str, fn) -> dict:
    with _lock:
        s = load(book_id)
        result = fn(s)
        _path(book_id).write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]
