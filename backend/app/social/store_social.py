"""Storage for social documents, mirroring app.store: MongoDB when the app uses it, JSON files otherwise.

Documents are plain dicts with an "id". Each collection is `social_<name>` in Mongo, or
data/social/<name>.json. Voice notes are bytes: the `social_audio` collection, or data/social/audio/.
One server process, so read-modify-write is guarded by in-process locks.
"""

from __future__ import annotations

import base64
import binascii
import json
import operator
import re
import threading
import uuid
from collections import Counter
from typing import Any, Callable

from fastapi import HTTPException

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


def _has(have: Any, op: str, want: Any) -> bool:
    """One query operator against one stored value; a list field matches when any element does (as in Mongo)."""
    if op == "$exists":
        return (have is not None) == want
    values = have if isinstance(have, list) else [have]
    if op == "$in":
        return any(v in want for v in values)
    if op == "$nin":
        return not any(v in want for v in values)
    if op == "$ne":
        return want not in values
    if op == "$regex":
        return any(isinstance(v, str) and re.search(want, v) for v in values)
    test = {"$gt": operator.gt, "$gte": operator.ge, "$lt": operator.lt, "$lte": operator.le}[op]
    return any(v is not None and test(v, want) for v in values)


def _matches(doc: dict, where: dict) -> bool:
    """The part of Mongo's query language used here: equality, the operators above, $or and $and."""
    for k, v in where.items():
        if k == "$or":
            if not any(_matches(doc, w) for w in v):
                return False
        elif k == "$and":
            if not all(_matches(doc, w) for w in v):
                return False
        elif isinstance(v, dict) and v and all(x.startswith("$") for x in v):
            if not all(_has(doc.get(k), op, want) for op, want in v.items()):
                return False
        else:
            have = doc.get(k)
            if isinstance(have, list) and not isinstance(v, list):
                if v not in have:
                    return False
            elif have != v:
                return False
    return True


def _query(where: dict) -> dict:
    """The same query for Mongo, where a document's "id" is its "_id" (indexed for free)."""
    return {("_id" if k == "id" else k): ([_query(w) for w in v] if k in ("$or", "$and") else v)
            for k, v in where.items()}


def _clean(d: dict) -> dict:
    d.pop("_id", None)
    return d


def _keep(d: dict, fields: list[str] | None) -> dict:
    return d if fields is None else {k: d[k] for k in ("id", *fields) if k in d}


def _projection(fields: list[str] | None) -> dict | None:
    return None if fields is None else {k: 1 for k in ("id", *fields)}


def _order(sort: str | list, desc: bool) -> list[tuple[str, int]]:
    return [(sort, -1 if desc else 1)] if isinstance(sort, str) else list(sort)


# ---------- documents ----------

def get(coll: str, _id: str) -> dict | None:
    db = _db()
    if db is not None:
        d = db[f"social_{coll}"].find_one({"_id": _id})
        return _clean(d) if d else None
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


def insert_new(coll: str, doc: dict) -> bool:
    """Store it only if the id is free. True when this call stored it."""
    db = _db()
    if db is not None:
        r = db[f"social_{coll}"].update_one({"_id": doc["id"]}, {"$setOnInsert": doc}, upsert=True)
        return r.upserted_id is not None
    with _lock:
        docs = _load(coll)
        if doc["id"] in docs:
            return False
        docs[doc["id"]] = doc
        _save(coll, docs)
    return True


def delete(coll: str, _id: str) -> None:
    db = _db()
    if db is not None:
        db[f"social_{coll}"].delete_one({"_id": _id})
        return
    with _lock:
        docs = _load(coll)
        if docs.pop(_id, None) is not None:
            _save(coll, docs)


def delete_where(coll: str, where: dict) -> None:
    db = _db()
    if db is not None:
        db[f"social_{coll}"].delete_many(_query(where))
        return
    with _lock:
        docs = _load(coll)
        left = {k: d for k, d in docs.items() if not _matches(d, where)}
        if len(left) != len(docs):
            _save(coll, left)


def swap(coll: str, _id: str, doc: dict | None) -> dict | None:
    """Replace (or with None, remove) a document and return what was there, as one step."""
    db = _db()
    if db is not None:
        c = db[f"social_{coll}"]
        old = c.find_one_and_delete({"_id": _id}) if doc is None else \
            c.find_one_and_replace({"_id": _id}, {"_id": _id, **doc}, upsert=True)
        return _clean(old) if old else None
    with _lock:
        docs = _load(coll)
        old = docs.pop(_id, None)
        if doc is not None:
            docs[_id] = doc
        if old is not None or doc is not None:
            _save(coll, docs)
        return old


def change(coll: str, _id: str, *, set: dict | None = None, inc: dict | None = None,  # noqa: A002
           unset: list[str] | None = None, where: dict | None = None) -> dict | None:
    """Atomic $set / $inc / $unset on one document (dotted paths allowed). -> the new document, or None
    when it is missing or `where` no longer matches."""
    db = _db()
    if db is not None:
        from pymongo import ReturnDocument

        ops = {op: v for op, v in (("$set", set), ("$inc", inc), ("$unset", {k: "" for k in unset or []})) if v}
        d = db[f"social_{coll}"].find_one_and_update({"_id": _id, **_query(where or {})}, ops,
                                                     return_document=ReturnDocument.AFTER)
        return _clean(d) if d else None
    with _lock:
        docs = _load(coll)
        doc = docs.get(_id)
        if doc is None or not _matches(doc, where or {}):
            return None
        for path, value, how in [*((k, v, "set") for k, v in (set or {}).items()),
                                 *((k, v, "inc") for k, v in (inc or {}).items()),
                                 *((k, None, "unset") for k in unset or [])]:
            *parents, leaf = path.split(".")
            at = doc
            for p in parents:
                at = at.setdefault(p, {})
            if how == "set":
                at[leaf] = value
            elif how == "inc":
                at[leaf] = at.get(leaf, 0) + value
            else:
                at.pop(leaf, None)
        _save(coll, docs)
        return doc


def find(coll: str, where: dict | None = None, *, sort: str | list = "at", desc: bool = False,
         limit: int = 0, before: float | None = None, fields: list[str] | None = None) -> list[dict]:
    """`sort` is a field name, or [(field, 1 | -1), ...]. `fields` keeps only those (and the id)."""
    where = dict(where or {})
    order = _order(sort, desc)
    if before is not None:
        where[order[0][0]] = {"$lt": before}
    db = _db()
    if db is not None:
        cur = db[f"social_{coll}"].find(_query(where), _projection(fields)).sort(
            [("_id" if k == "id" else k, d) for k, d in order])
        if limit:
            cur = cur.limit(limit)
        return [_clean(d) for d in cur]
    with _lock:
        docs = [d for d in _load(coll).values() if _matches(d, where)]
    for key, direction in reversed(order):
        docs.sort(key=lambda d: d.get(key) or 0, reverse=direction < 0)
    return [_keep(d, fields) for d in (docs[:limit] if limit else docs)]


def find_many(coll: str, ids, fields: list[str] | None = None) -> dict[str, dict]:
    """{id: document} for the ids that exist, in one query."""
    ids = list(dict.fromkeys(ids))
    if not ids:
        return {}
    db = _db()
    if db is not None:
        return {d["_id"]: _clean(dict(d)) for d in db[f"social_{coll}"].find({"_id": {"$in": ids}}, _projection(fields))}
    with _lock:
        docs = _load(coll)
    return {i: _keep(docs[i], fields) for i in ids if i in docs}


def count(coll: str, where: dict | None = None) -> int:
    db = _db()
    if db is not None:
        return db[f"social_{coll}"].count_documents(_query(where or {}))
    with _lock:
        return sum(1 for d in _load(coll).values() if _matches(d, where or {}))


def group_count(coll: str, field: str, where: dict | None = None) -> dict:
    db = _db()
    if db is not None:
        rows = db[f"social_{coll}"].aggregate([{"$match": _query(where or {})},
                                               {"$group": {"_id": f"${field}", "n": {"$sum": 1}}}])
        return {r["_id"]: r["n"] for r in rows}
    return dict(Counter(d.get(field) for d in find(coll, where, fields=[field])))


# ---------- pages ----------

def encode_cursor(values: list) -> str:
    return base64.urlsafe_b64encode(json.dumps(values).encode()).decode().rstrip("=")


def decode_cursor(cursor: str, like: tuple) -> list:
    """The values in a cursor, checked against the types expected in `like`. 400 if it is not one of ours."""
    try:
        values = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
        if len(values) == len(like) and all(isinstance(v, t) for v, t in zip(values, like)):
            return values
    except (ValueError, TypeError, binascii.Error):
        pass
    raise HTTPException(400, "That page link is no longer valid.")


def page(coll: str, where: dict, order: list[tuple[str, int]], cursor: str | None = None,
         limit: int = 20) -> tuple[list[dict], str | None]:
    """The rows after the item the cursor names (not after an offset, so arrivals never shift a page).
    `order` ends with "id" so no two rows tie. -> (rows, next cursor or None at the end)."""
    if cursor:
        values = decode_cursor(cursor, tuple(str if k == "id" else (int, float) for k, _ in order))
        after = [{**{k: v for (k, _), v in zip(order[:i], values)},
                  order[i][0]: {"$lt" if order[i][1] < 0 else "$gt": values[i]}} for i in range(len(order))]
        where = {"$and": [where, {"$or": after}]}
    rows = find(coll, where, sort=order, limit=limit + 1)
    if len(rows) <= limit:
        return rows, None
    rows = rows[:limit]
    return rows, encode_cursor([rows[-1].get(k) or 0 for k, _ in order])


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
