"""MongoDB backend for app.store (PRD 9.3), used when MONGODB_URI is set.

Collections: books (one document per book, passages and Brain embedded), book_summaries, sidecars (book_id, kind),
vectors (one per embedded passage), users, shared, meta.
"""

from __future__ import annotations

import json
import os
import pickle
import threading
import time
from collections import OrderedDict

from app import store


def _plain(value):
    """Exactly what the JSON store would give back: int keys become strings, tuples become lists."""
    return json.loads(json.dumps(value, ensure_ascii=False))


def _pack(value) -> bytes:
    return pickle.dumps(value, protocol=pickle.HIGHEST_PROTOCOL)


SUMMARY_TTL = 60  # seconds: how soon a write made by another process (a script) reaches the shelf


class _Cache:
    """Least recently used, bounded by bytes. Entries are never changed in place, only replaced, so a
    reader holding one is unaffected by a write. `gen` stops a slow read from putting back old data."""

    def __init__(self, limit: int) -> None:
        self.limit, self.size = limit, 0
        self.items: OrderedDict = OrderedDict()  # key -> (entry, bytes)
        self.gen: dict = {}
        self.lock = threading.RLock()

    def get(self, key):
        with self.lock:
            hit = self.items.get(key)
            if hit is None:
                return None
            self.items.move_to_end(key)
            return hit[0]

    def _set(self, key, entry) -> None:
        old = self.items.pop(key, None)
        if old:
            self.size -= old[1]
        if entry is None:
            return
        n = len(entry) if isinstance(entry, bytes) else sum(
            map(len, [entry["head"], *entry["parts"].values(), *entry["chapters"]]))
        if n > self.limit:
            return
        self.items[key] = (entry, n)
        self.size += n
        while self.size > self.limit:
            self.size -= self.items.popitem(last=False)[1][1]

    def stamp(self, key) -> int:
        with self.lock:
            return self.gen.get(key, 0)

    def fill(self, key, entry, stamp: int) -> None:
        """What was just read, unless something was written since `stamp`."""
        with self.lock:
            if self.gen.get(key, 0) == stamp:
                self._set(key, entry)

    def put(self, key, entry) -> None:
        """What was just written (None: forget it)."""
        with self.lock:
            self.gen[key] = self.gen.get(key, 0) + 1
            self._set(key, entry)

    def drop(self, match) -> None:
        with self.lock:
            for key in [k for k in self.items if match(k)]:
                self.put(key, None)


def _entry(book: dict) -> dict:
    """A book cached in parts, so one chapter or the contents can be read without the rest."""
    return {"head": _pack(store.contents(book)),
            "parts": {k: _pack(v) if k != "chapters" else b"" for k, v in book.items()},
            "chapters": [_pack(c) for c in book["chapters"]]}


def _whole(entry: dict) -> dict:
    return {k: [pickle.loads(c) for c in entry["chapters"]] if k == "chapters" else pickle.loads(v)
            for k, v in entry["parts"].items()}


class MongoBackend:
    """Documents in MongoDB, with a write-through copy in memory (one server process): reads of books,
    sidecars, users and shared documents skip the round trip to Atlas. Each read gets its own copy, as the
    JSON backend does."""

    def __init__(self, db) -> None:
        self.db = db
        self._cache = _Cache(int(float(os.getenv("CACHE_MB") or 150) * 1024 * 1024))
        self._writing = [threading.Lock() for _ in range(32)]  # keeps one book's database and cache in the same order
        self._summaries: dict[str, dict] | None = None  # id -> {**store.meta, _updated}
        self._summaries_at = 0.0
        self._summaries_gen = 0
        self._summaries_lock = threading.Lock()

    @classmethod
    def connect(cls, uri: str, db_name: str) -> "MongoBackend":
        from pymongo import MongoClient

        # Lazy: no network traffic until the first operation.
        return cls(MongoClient(uri, serverSelectionTimeoutMS=10000, appname="reading-companion")[db_name])

    def _put(self, collection: str, _id: str, doc: dict) -> None:
        self.db[collection].replace_one({"_id": _id}, {"_id": _id, **doc}, upsert=True)

    def _data(self, collection: str, _id: str):
        doc = self.db[collection].find_one({"_id": _id})
        return None if doc is None else doc["data"]

    def _cached(self, collection: str, _id: str):
        key = (collection, _id)
        hit = self._cache.get(key)
        if hit is not None:
            return pickle.loads(hit)
        stamp = self._cache.stamp(key)
        data = self._data(collection, _id)
        self._cache.fill(key, _pack(data), stamp)
        return data

    def _lock_for(self, book_id: str) -> threading.Lock:
        return self._writing[hash(book_id) % len(self._writing)]

    # ---------- books ----------

    @staticmethod
    def _book(doc: dict) -> dict:
        doc.pop("_id", None)
        doc.pop("_updated", None)
        return doc

    def _summarise(self, book_id: str, change) -> None:
        """Apply `change` to the in-memory summaries, if they are loaded."""
        with self._summaries_lock:
            self._summaries_gen += 1
            if self._summaries is not None:
                copy = dict(self._summaries)
                change(copy)
                self._summaries = copy

    def save_book(self, book: dict, updated: float | None = None) -> None:
        plain = _plain(book)
        at = updated or time.time()
        with self._lock_for(book["id"]):
            self._put("books", book["id"], {**plain, "_updated": at})
            summary = {**store.meta(plain), "_updated": at}
            self._put("book_summaries", book["id"], {"data": summary, "_updated": at})
            self._cache.put(("books", book["id"]), _entry(plain))
            self._summarise(book["id"], lambda all_: all_.__setitem__(book["id"], summary))

    def update_key(self, book_id: str, key: str, value) -> None:
        plain, at = _plain(value), time.time()
        with self._lock_for(book_id):
            self.db.books.update_one({"_id": book_id}, {"$set": {key: plain, "_updated": at}})
            changed = {"_updated": at}
            if store.is_meta_key(key):
                changed[key] = store.meta_field(key, plain)
            self.db.book_summaries.update_one(
                {"_id": book_id}, {"$set": {"_updated": at, **{f"data.{k}": v for k, v in changed.items()}}})

            def change(all_: dict) -> None:
                if book_id in all_:
                    all_[book_id] = {**all_[book_id], **changed}

            self._summarise(book_id, change)
            self._cache_key(book_id, key, plain)

    def _cache_key(self, book_id: str, key: str, value) -> None:
        """Change one key of the cached book where it is, without reading or re-packing the rest."""
        with self._cache.lock:
            old = self._cache.get(("books", book_id))
            if old is None:
                self._cache.put(("books", book_id), None)  # still turns away a read already on its way
                return
            new = {**old, "parts": {**old["parts"], key: b"" if key == "chapters" else _pack(value)}}
            if key == "chapters" or store.is_meta_key(key):
                head = pickle.loads(old["head"])
                if store.is_meta_key(key):
                    head[key] = store.meta_field(key, value)
                if key == "chapters":
                    head["toc"] = store.toc(value)
                    new["chapters"] = [_pack(c) for c in value]
                new["head"] = _pack(head)
            self._cache.put(("books", book_id), new)

    def delete_book(self, book_id: str) -> None:
        with self._lock_for(book_id):
            self.db.books.delete_one({"_id": book_id})
            self.db.book_summaries.delete_one({"_id": book_id})
            self.db.sidecars.delete_many({"book_id": book_id})
            self.db.vectors.delete_many({"book_id": book_id})
            self._cache.put(("books", book_id), None)
            self._cache.drop(lambda k: k[0] == "sidecars" and k[1].startswith(f"{book_id}:"))
            self._summarise(book_id, lambda all_: all_.pop(book_id, None))

    def _load(self, book_id: str) -> dict | None:
        """The cached entry, fetched if need be."""
        if not book_id.isalnum():
            return None
        key = ("books", book_id)
        hit = self._cache.get(key)
        if hit is not None:
            return hit
        stamp = self._cache.stamp(key)
        doc = self.db.books.find_one({"_id": book_id})
        if doc is None:
            return None
        entry = _entry(self._book(doc))
        self._cache.fill(key, entry, stamp)
        return entry

    def get_book(self, book_id: str) -> dict | None:
        entry = self._load(book_id)
        return None if entry is None else _whole(entry)

    def get_contents(self, book_id: str) -> dict | None:
        entry = self._load(book_id)
        return None if entry is None else pickle.loads(entry["head"])

    def get_chapter(self, book_id: str, chapter: int) -> dict | None:
        entry = self._load(book_id)
        if entry is None or not 0 <= chapter < len(entry["chapters"]):
            return None
        return pickle.loads(entry["chapters"][chapter])

    def get_meta(self, book_id: str) -> dict | None:
        entry = self._cache.get(("books", book_id))
        if entry is not None:
            head = pickle.loads(entry["head"])
            head.pop("toc")
            return head
        found = (self._summaries or {}).get(book_id)
        if found is None or time.time() - self._summaries_at > SUMMARY_TTL:
            head = self.get_contents(book_id)
            if head is not None:
                head.pop("toc")
            return head
        return {k: v for k, v in found.items() if k != "_updated"}

    def _all_summaries(self) -> dict[str, dict]:
        """The stored summaries, building any that are missing or older than their book (old books, once)."""
        with self._summaries_lock:
            if self._summaries is not None and time.time() - self._summaries_at <= SUMMARY_TTL:
                return self._summaries
            gen = self._summaries_gen
        kept = {d["_id"]: d["data"] for d in self.db.book_summaries.find({})}
        out = {}
        for d in list(self.db.books.find({}, {"_updated": 1})):
            book_id, at = d["_id"], d.get("_updated", 0)
            summary = kept.get(book_id)
            if summary is None or summary.get("_updated") != at:
                doc = self.db.books.find_one({"_id": book_id}, {"brain": 0})
                if doc is None:
                    continue
                at = doc.get("_updated", 0)
                summary = {**store.meta(self._book(doc)), "_updated": at}
                self._put("book_summaries", book_id, {"data": summary, "_updated": at})
            out[book_id] = summary
        with self._summaries_lock:
            if self._summaries_gen == gen:
                self._summaries, self._summaries_at = out, time.time()
        return out

    def list_summaries(self) -> list[dict]:
        rows = sorted(self._all_summaries().values(), key=lambda s: s.get("_updated", 0), reverse=True)
        return [{k: v for k, v in s.items() if k != "_updated"} for s in rows]

    def iter_books(self):
        for doc in self.db.books.find({}).sort("_id", 1):
            yield self._book(doc)

    # ---------- sidecars ("vec" lives in its own collection, one document per passage) ----------

    def read_sidecar(self, book_id: str, kind: str):
        if kind == "vec":
            return {str(d["pos"]): d["vec"] for d in self.db.vectors.find({"book_id": book_id}).sort("pos", 1)} or None
        return self._cached("sidecars", f"{book_id}:{kind}")

    def write_sidecar(self, book_id: str, kind: str, data, indent: int | None = None) -> None:
        if kind == "vec":
            self._write_vectors(book_id, _plain(data))
        else:
            plain = _plain(data)
            self._put("sidecars", f"{book_id}:{kind}", {"book_id": book_id, "kind": kind, "data": plain})
            self._cache.put(("sidecars", f"{book_id}:{kind}"), _pack(plain))

    def _write_vectors(self, book_id: str, data: dict) -> None:
        """Only send what changed: the index grows chapter by chapter."""
        have = self.read_sidecar(book_id, "vec") or {}
        new = [{"_id": f"{book_id}:{pos}", "book_id": book_id, "pos": int(pos), "vec": vec}
               for pos, vec in data.items() if pos not in have]
        if new:
            self.db.vectors.insert_many(new)
        for pos, vec in data.items():
            if pos in have and have[pos] != vec:
                self.db.vectors.update_one({"_id": f"{book_id}:{pos}"}, {"$set": {"vec": vec}})
        gone = [f"{book_id}:{pos}" for pos in have if pos not in data]
        if gone:
            self.db.vectors.delete_many({"_id": {"$in": gone}})

    def delete_sidecars(self, kind: str) -> None:
        if kind == "vec":
            self.db.vectors.delete_many({})
        else:
            self.db.sidecars.delete_many({"kind": kind})
        self._cache.drop(lambda k: k[0] == "sidecars" and k[1].endswith(f":{kind}"))

    def sidecar_ids(self, kind: str) -> list[str]:
        if kind == "vec":
            return sorted(self.db.vectors.distinct("book_id"))
        return sorted(d["book_id"] for d in self.db.sidecars.find({"kind": kind}, {"book_id": 1}))

    def user_sidecars(self) -> list[tuple[str, str]]:
        return sorted((d["book_id"], d["kind"]) for d in self.db.sidecars.find({"kind": {"$regex": "~"}}, {"book_id": 1, "kind": 1}))

    def delete_sidecar(self, book_id: str, kind: str) -> None:
        self.db.sidecars.delete_one({"_id": f"{book_id}:{kind}"})
        self._cache.put(("sidecars", f"{book_id}:{kind}"), None)

    # ---------- users, shared documents, library index ----------

    def read_user(self, uid: str) -> dict | None:
        return self._cached("users", uid)

    def write_user(self, uid: str, data: dict) -> None:
        plain = _plain(data)
        self._put("users", uid, {"data": plain})
        self._cache.put(("users", uid), _pack(plain))

    def delete_user(self, uid: str) -> bool:
        gone = self.db.users.delete_one({"_id": uid}).deleted_count > 0
        self._cache.put(("users", uid), None)
        return gone

    def user_ids(self) -> list[str]:
        return sorted(d["_id"] for d in self.db.users.find({}, {"_id": 1}))

    def read_shared(self, kind: str, code: str) -> dict | None:
        return self._cached("shared", f"{kind}:{code}")

    def write_shared(self, kind: str, code: str, data: dict) -> None:
        plain = _plain(data)
        self._put("shared", f"{kind}:{code}", {"kind": kind, "data": plain})
        self._cache.put(("shared", f"{kind}:{code}"), _pack(plain))

    def shared_codes(self, kind: str) -> list[str]:
        return sorted(d["_id"].partition(":")[2] for d in self.db.shared.find({"kind": kind}, {"_id": 1}))

    # ---------- book catalogue (FY3), in parts of 500 to stay under the document size limit ----------

    def read_catalogue(self) -> list[dict]:
        return [b for d in sorted(self.db.catalogue.find({}), key=lambda d: d["n"]) for b in d["books"]]

    def write_catalogue(self, books: list[dict]) -> None:
        plain = _plain(books)
        parts = [plain[i : i + 500] for i in range(0, len(plain), 500)]
        for n, part in enumerate(parts):
            self._put("catalogue", f"part{n}", {"n": n, "books": part})
        self.db.catalogue.delete_many({"n": {"$gte": len(parts)}})

    def read_library(self) -> dict | None:
        return self._data("meta", "reading_library")

    def write_library(self, data: dict) -> None:
        self._put("meta", "reading_library", {"data": _plain(data)})
