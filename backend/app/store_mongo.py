"""MongoDB backend for app.store (PRD 9.3), used when MONGODB_URI is set.

Collections: books (one document per book, passages and Brain embedded), sidecars (book_id, kind),
vectors (one per embedded passage), users, shared, meta.
"""

from __future__ import annotations

import json
import time

from app import store


def _plain(value):
    """Exactly what the JSON store would give back: int keys become strings, tuples become lists."""
    return json.loads(json.dumps(value, ensure_ascii=False))


class MongoBackend:
    def __init__(self, db) -> None:
        self.db = db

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

    # ---------- books ----------

    @staticmethod
    def _book(doc: dict) -> dict:
        doc.pop("_id", None)
        doc.pop("_updated", None)
        return doc

    def save_book(self, book: dict, updated: float | None = None) -> None:
        self._put("books", book["id"], {**_plain(book), "_updated": updated or time.time()})

    def update_key(self, book_id: str, key: str, value) -> None:
        self.db.books.update_one({"_id": book_id}, {"$set": {key: _plain(value), "_updated": time.time()}})

    def get_book(self, book_id: str) -> dict | None:
        if not book_id.isalnum():
            return None
        doc = self.db.books.find_one({"_id": book_id})
        return None if doc is None else self._book(doc)

    def list_books(self) -> list[dict]:
        return [store.summary(self._book(d)) for d in self.db.books.find({}, {"brain": 0}).sort("_updated", -1)]

    def iter_books(self):
        for doc in self.db.books.find({}).sort("_id", 1):
            yield self._book(doc)

    # ---------- sidecars ("vec" lives in its own collection, one document per passage) ----------

    def read_sidecar(self, book_id: str, kind: str):
        if kind == "vec":
            return {str(d["pos"]): d["vec"] for d in self.db.vectors.find({"book_id": book_id}).sort("pos", 1)} or None
        return self._data("sidecars", f"{book_id}:{kind}")

    def write_sidecar(self, book_id: str, kind: str, data, indent: int | None = None) -> None:
        if kind == "vec":
            self._write_vectors(book_id, _plain(data))
        else:
            self._put("sidecars", f"{book_id}:{kind}", {"book_id": book_id, "kind": kind, "data": _plain(data)})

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

    def sidecar_ids(self, kind: str) -> list[str]:
        if kind == "vec":
            return sorted(self.db.vectors.distinct("book_id"))
        return sorted(d["book_id"] for d in self.db.sidecars.find({"kind": kind}, {"book_id": 1}))

    # ---------- users, shared documents, library index ----------

    def read_user(self, uid: str) -> dict | None:
        return self._data("users", uid)

    def write_user(self, uid: str, data: dict) -> None:
        self._put("users", uid, {"data": _plain(data)})

    def delete_user(self, uid: str) -> bool:
        return self.db.users.delete_one({"_id": uid}).deleted_count > 0

    def user_ids(self) -> list[str]:
        return sorted(d["_id"] for d in self.db.users.find({}, {"_id": 1}))

    def read_shared(self, kind: str, code: str) -> dict | None:
        return self._data("shared", f"{kind}:{code}")

    def write_shared(self, kind: str, code: str, data: dict) -> None:
        self._put("shared", f"{kind}:{code}", {"kind": kind, "data": _plain(data)})

    def read_library(self) -> dict | None:
        return self._data("meta", "reading_library")

    def write_library(self, data: dict) -> None:
        self._put("meta", "reading_library", {"data": _plain(data)})
