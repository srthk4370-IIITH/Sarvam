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
    """Documents in MongoDB, with a write-through copy in memory (one server process): reads of books and
    sidecars skip the round trip to Atlas. Each read gets its own copy, as the JSON backend does."""

    def __init__(self, db) -> None:
        self.db = db
        self._mem: dict[tuple[str, str], bytes] = {}

    def _remember(self, collection: str, _id: str, value) -> None:
        import pickle

        self._mem[(collection, _id)] = pickle.dumps(value, protocol=pickle.HIGHEST_PROTOCOL)

    def _recall(self, collection: str, _id: str):
        import pickle

        raw = self._mem.get((collection, _id))
        return None if raw is None else pickle.loads(raw)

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
        plain = _plain(book)
        self._put("books", book["id"], {**plain, "_updated": updated or time.time()})
        self._remember("books", book["id"], plain)

    def update_key(self, book_id: str, key: str, value) -> None:
        self.db.books.update_one({"_id": book_id}, {"$set": {key: _plain(value), "_updated": time.time()}})
        self._mem.pop(("books", book_id), None)

    def delete_book(self, book_id: str) -> None:
        self.db.books.delete_one({"_id": book_id})
        self.db.sidecars.delete_many({"book_id": book_id})
        self.db.vectors.delete_many({"book_id": book_id})
        self._mem = {}

    def get_book(self, book_id: str) -> dict | None:
        if not book_id.isalnum():
            return None
        hit = self._recall("books", book_id)
        if hit is not None:
            return hit
        doc = self.db.books.find_one({"_id": book_id})
        if doc is None:
            return None
        book = self._book(doc)
        self._remember("books", book_id, book)
        return book

    def list_books(self) -> list[dict]:
        return [store.summary(self._book(d)) for d in self.db.books.find({}, {"brain": 0}).sort("_updated", -1)]

    def iter_books(self):
        for doc in self.db.books.find({}).sort("_id", 1):
            yield self._book(doc)

    # ---------- sidecars ("vec" lives in its own collection, one document per passage) ----------

    def read_sidecar(self, book_id: str, kind: str):
        if kind == "vec":
            return {str(d["pos"]): d["vec"] for d in self.db.vectors.find({"book_id": book_id}).sort("pos", 1)} or None
        key = f"{book_id}:{kind}"
        if ("sidecars", key) in self._mem:
            return self._recall("sidecars", key)
        data = self._data("sidecars", key)
        self._remember("sidecars", key, data)
        return data

    def write_sidecar(self, book_id: str, kind: str, data, indent: int | None = None) -> None:
        if kind == "vec":
            self._write_vectors(book_id, _plain(data))
        else:
            plain = _plain(data)
            self._put("sidecars", f"{book_id}:{kind}", {"book_id": book_id, "kind": kind, "data": plain})
            self._remember("sidecars", f"{book_id}:{kind}", plain)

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
        self._mem = {k: v for k, v in self._mem.items() if not (k[0] == "sidecars" and k[1].endswith(f":{kind}"))}
        if kind == "vec":
            self.db.vectors.delete_many({})
        else:
            self.db.sidecars.delete_many({"kind": kind})

    def sidecar_ids(self, kind: str) -> list[str]:
        if kind == "vec":
            return sorted(self.db.vectors.distinct("book_id"))
        return sorted(d["book_id"] for d in self.db.sidecars.find({"kind": kind}, {"book_id": 1}))

    def user_sidecars(self) -> list[tuple[str, str]]:
        return sorted((d["book_id"], d["kind"]) for d in self.db.sidecars.find({"kind": {"$regex": "~"}}, {"book_id": 1, "kind": 1}))

    def delete_sidecar(self, book_id: str, kind: str) -> None:
        self.db.sidecars.delete_one({"_id": f"{book_id}:{kind}"})
        self._mem.pop(("sidecars", f"{book_id}:{kind}"), None)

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
