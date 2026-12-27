"""Reader state per book and per reader (envelopes, pins, echoes, character memory).

The "state" sidecar. app.user_state keeps each reader's part apart; only the character posts are shared.
"""

from __future__ import annotations

import threading
import uuid

from app import store

_lock = threading.Lock()


def load(book_id: str) -> dict:
    data = store.read_sidecar(book_id, "state") or {}
    for key, empty in (("envelopes", []), ("pins", []), ("echoes", {}), ("chats", {})):
        data.setdefault(key, empty)
    return data


def update(book_id: str, fn) -> dict:
    with _lock:
        s = load(book_id)
        result = fn(s)
        store.write_sidecar(book_id, "state", s)
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]
