"""Storage for social documents, mirroring app.store: MongoDB when the app uses it, JSON files otherwise.

Documents are plain dicts with an "id". Each collection is `social_<name>` in Mongo, or
data/social/<name>.json. Voice notes are bytes: the `social_audio` collection, or data/social/audio/.
One server process, so read-modify-write is guarded by in-process locks.
"""

from __future__ import annotations

import json
import threading
import uuid
from typing import Any, Callable

from app import store

DIR = store.DATA_DIR.parent / "social"

_lock = threading.RLock()


def _db():
    return getattr(store.backend, "db", None)


def new_id() -> str:
    return uuid.uuid4().hex


# ---------- JSON fallback ----------

def _load(coll: str) -> dict:
    path = DIR / f"{coll}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def _save(coll: str, docs: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    store._atomic_write(DIR / f"{coll}.json", docs)


def _matches(doc: dict, where: dict) -> bool:
    """Mongo equality: a list field matches when it contains the value."""
    for k, v in where.items():
        have = doc.get(k)
        if isinstance(have, list) and not isinstance(v, list):
            if v not in have:
                return False
        elif have != v:
            return False
    return True


# ---------- documents ----------

def get(coll: str, _id: str) -> dict | None:
    db = _db()
    if db is not None:
        d = db[f"social_{coll}"].find_one({"_id": _id})
        if d:
            d.pop("_id")
        return d
    with _lock:
        return _load(coll).get(_id)


def put(coll: str, doc: dict) -> dict:
    db = _db()
    if db is not None:
        db[f"social_{coll}"].replace_one({"_id": doc["id"]}, {"_id": doc["id"], **doc}, upsert=True)
        return doc
    with _lock:
        docs = _load(coll)
        docs[doc["id"]] = doc
        _save(coll, docs)
    return doc


def delete(coll: str, _id: str) -> None:
    db = _db()
    if db is not None:
        db[f"social_{coll}"].delete_one({"_id": _id})
        return
    with _lock:
        docs = _load(coll)
        if docs.pop(_id, None) is not None:
            _save(coll, docs)


def find(coll: str, where: dict | None = None, *, sort: str = "at", desc: bool = False,
         limit: int = 0, before: float | None = None) -> list[dict]:
    where = where or {}
    db = _db()
    if db is not None:
        query = dict(where)
        if before is not None:
            query[sort] = {"$lt": before}
        cur = db[f"social_{coll}"].find(query).sort(sort, -1 if desc else 1)
        if limit:
            cur = cur.limit(limit)
        return [{k: v for k, v in d.items() if k != "_id"} for d in cur]
    with _lock:
        docs = [d for d in _load(coll).values() if _matches(d, where)]
    if before is not None:
        docs = [d for d in docs if (d.get(sort) or 0) < before]
    docs.sort(key=lambda d: d.get(sort) or 0, reverse=desc)
    return docs[:limit] if limit else docs


def update(coll: str, _id: str, fn: Callable[[dict], Any]) -> dict | None:
    """Apply fn to the stored document under the lock; returns the new document, or None if missing."""
    with _lock:
        doc = get(coll, _id)
        if doc is None:
            return None
        fn(doc)
        return put(coll, doc)


def lock() -> threading.RLock:
    """For check-then-write sequences (unique handle, find-or-create)."""
    return _lock


# ---------- audio ----------

def put_audio(data: bytes, mime: str, owner: str) -> str:
    audio_id = new_id()
    db = _db()
    if db is not None:
        db.social_audio.insert_one({"_id": audio_id, "data": data, "mime": mime, "owner": owner})
    else:
        d = DIR / "audio"
        d.mkdir(parents=True, exist_ok=True)
        (d / audio_id).write_bytes(data)
        put("audio_meta", {"id": audio_id, "mime": mime, "owner": owner})
    return audio_id


def get_audio(audio_id: str) -> tuple[bytes, str] | None:
    if not audio_id.isalnum():
        return None
    db = _db()
    if db is not None:
        d = db.social_audio.find_one({"_id": audio_id})
        return (bytes(d["data"]), d["mime"]) if d else None
    path = DIR / "audio" / audio_id
    meta = get("audio_meta", audio_id)
    return (path.read_bytes(), meta["mime"]) if meta and path.exists() else None


def delete_audio(audio_id: str) -> None:
    db = _db()
    if db is not None:
        db.social_audio.delete_one({"_id": audio_id})
    elif audio_id.isalnum():
        (DIR / "audio" / audio_id).unlink(missing_ok=True)
        delete("audio_meta", audio_id)


def move_audio(owner: str, to: str) -> None:
    db = _db()
    if db is not None:
        db.social_audio.update_many({"owner": owner}, {"$set": {"owner": to}})
        return
    for m in find("audio_meta", {"owner": owner}):
        put("audio_meta", {**m, "owner": to})


def delete_audio_of(owner: str) -> None:
    db = _db()
    if db is not None:
        db.social_audio.delete_many({"owner": owner})
        return
    for m in find("audio_meta", {"owner": owner}):
        (DIR / "audio" / m["id"]).unlink(missing_ok=True)
        delete("audio_meta", m["id"])
