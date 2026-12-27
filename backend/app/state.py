"""Reader state per book (envelopes, pins, echoes, character memory).

Stored next to the book in backend/data/books/<id>.state.json so it never races with Brain
building. Single reader for now; per-user state arrives with Firebase Auth + MongoDB.
"""

from __future__ import annotations

import threading
import uuid

from app import store

_lock = threading.Lock()


def load(book_id: str) -> dict:
    data = store.read_sidecar(book_id, "state")
    if data is not None:
        return data
    return {"envelopes": [], "pins": [], "echoes": {}, "chats": {}}


def update(book_id: str, fn) -> dict:
    with _lock:
        s = load(book_id)
        result = fn(s)
        store.write_sidecar(book_id, "state", s)
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]
