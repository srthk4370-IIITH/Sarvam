"""Book storage (PRD 9.1, 9.3).

The functions at the bottom are the interface the rest of the code uses. Two backends sit behind them:
`JsonBackend` (files in backend/data/, the default) and `MongoBackend` (store_mongo.py), used when
MONGODB_URI is set. Binary files (audio, scans, covers, exports) stay on disk with either backend.

A "sidecar" is a per-book document next to the book, named by kind: cast, fiction, nonfiction, page,
reader, reading, state, study, vec.
"""

from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path

from dotenv import load_dotenv

from app import user_state

load_dotenv()  # before MONGODB_URI is read below

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "books"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _atomic_write(path: Path, data, indent: int | None = None) -> None:
    """Atomic write: readers never see a half-written file."""
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=indent), encoding="utf-8")
    for attempt in range(20):  # Windows refuses the swap while another process is reading the file
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.05 * (attempt + 1))


def _read(path: Path):
    """The parsed file, or None if it doesn't exist. Corrupt files raise json.JSONDecodeError."""
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


class JsonBackend:
    """Development store. Paths derive from DATA_DIR at call time."""

    def __init__(self) -> None:
        self._write_lock = threading.RLock()
        self._heads: dict[Path, tuple] = {}

    # books
    def save_book(self, book: dict) -> None:
        with self._write_lock:
            _atomic_write(DATA_DIR / f"{book['id']}.json", book)

    def update_key(self, book_id: str, key: str, value) -> None:
        with self._write_lock:
            fresh = self.get_book(book_id)
            if fresh is None:
                return
            fresh[key] = value
            self.save_book(fresh)

    def get_book(self, book_id: str) -> dict | None:
        path = DATA_DIR / f"{book_id}.json"
        if not path.exists() or not book_id.isalnum():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    def _book_paths(self) -> list[Path]:
        return [p for p in DATA_DIR.glob("*.json") if p.name.count(".") == 1]

    def _head(self, path: Path) -> dict:
        """(meta, contents) of one book file, re-read only when the file changes."""
        stat = path.stat()
        stamp = (stat.st_mtime_ns, stat.st_size)
        hit = self._heads.get(path)
        if hit and hit[0] == stamp:
            return hit[1]
        head = contents(json.loads(path.read_text(encoding="utf-8")))
        self._heads[path] = (stamp, head)
        return head

    def list_summaries(self) -> list[dict]:
        paths = sorted(self._book_paths(), key=lambda p: p.stat().st_mtime, reverse=True)
        return [{k: v for k, v in self._head(p).items() if k != "toc"} for p in paths]

    def get_meta(self, book_id: str) -> dict | None:
        head = self.get_contents(book_id)
        if head is not None:
            head.pop("toc")
        return head

    def get_contents(self, book_id: str) -> dict | None:
        path = DATA_DIR / f"{book_id}.json"
        if not book_id.isalnum() or not path.exists():
            return None
        return dict(self._head(path))

    def get_chapter(self, book_id: str, chapter: int) -> dict | None:
        book = self.get_book(book_id)
        if book is None or not 0 <= chapter < len(book["chapters"]):
            return None
        return book["chapters"][chapter]

    def iter_books(self):
        for p in sorted(self._book_paths()):
            try:
                yield json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue

    def delete_book(self, book_id: str) -> None:
        """The book and every sidecar beside it."""
        if not book_id.isalnum():
            return
        for p in DATA_DIR.glob(f"{book_id}.*"):
            p.unlink(missing_ok=True)

    # sidecars
    def read_sidecar(self, book_id: str, kind: str):
        return _read(DATA_DIR / f"{book_id}.{kind}.json")

    def write_sidecar(self, book_id: str, kind: str, data, indent: int | None = None) -> None:
        _atomic_write(DATA_DIR / f"{book_id}.{kind}.json", data, indent)

    def delete_sidecars(self, kind: str) -> None:
        for p in DATA_DIR.glob(f"*.{kind}.json"):
            p.unlink(missing_ok=True)

    def sidecar_ids(self, kind: str) -> list[str]:
        return sorted(p.name.split(".")[0] for p in DATA_DIR.glob(f"*.{kind}.json"))

    def user_sidecars(self) -> list[tuple[str, str]]:
        """(book id, "<kind>~<user id>") for every reader's part of a sidecar."""
        return sorted((p.name.split(".")[0], p.name[len(p.name.split(".")[0]) + 1:-5])
                      for p in DATA_DIR.glob(f"*.*{user_state.SEP}*.json"))

    def delete_sidecar(self, book_id: str, kind: str) -> None:
        (DATA_DIR / f"{book_id}.{kind}.json").unlink(missing_ok=True)

    # users
    def _user(self, uid: str) -> Path:
        return DATA_DIR.parent / "users" / f"{uid}.json"

    def read_user(self, uid: str) -> dict | None:
        return _read(self._user(uid))

    def write_user(self, uid: str, data: dict) -> None:
        self._user(uid).parent.mkdir(parents=True, exist_ok=True)
        _atomic_write(self._user(uid), data)

    def delete_user(self, uid: str) -> bool:
        p = self._user(uid)
        if not p.exists():
            return False
        p.unlink()
        return True

    def user_ids(self) -> list[str]:
        return sorted(p.stem for p in (DATA_DIR.parent / "users").glob("*.json"))

    # shared documents (cards, duels, circles, ...)
    def _shared(self, kind: str, code: str) -> Path:
        return DATA_DIR.parent / "shared" / kind / f"{code}.json"

    def read_shared(self, kind: str, code: str) -> dict | None:
        return _read(self._shared(kind, code))

    def write_shared(self, kind: str, code: str, data: dict) -> None:
        self._shared(kind, code).parent.mkdir(parents=True, exist_ok=True)
        _atomic_write(self._shared(kind, code), data)

    def shared_codes(self, kind: str) -> list[str]:
        return sorted(p.stem for p in (DATA_DIR.parent / "shared" / kind).glob("*.json"))

    # book catalogue (FY3): metadata only, never text. Not reader data, so wiping readers leaves it.
    def read_catalogue(self) -> list[dict]:
        return (_read(DATA_DIR.parent / "catalogue" / "books.json") or {}).get("books", [])

    def write_catalogue(self, books: list[dict]) -> None:
        path = DATA_DIR.parent / "catalogue" / "books.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        _atomic_write(path, {"books": books})

    # library index (upload hashes and fingerprints); outside books/ so list_books never reads it
    def read_library(self) -> dict | None:
        return _read(DATA_DIR.parent / "reading_library.json")

    def write_library(self, data: dict) -> None:
        _atomic_write(DATA_DIR.parent / "reading_library.json", data)


def _select_backend():
    uri = os.getenv("MONGODB_URI")
    if not uri:
        return JsonBackend()
    from app.store_mongo import MongoBackend

    return MongoBackend.connect(uri, os.getenv("MONGODB_DB") or "reading_companion")


def summary(b: dict) -> dict:
    return {
        "id": b["id"],
        "title": b["title"],
        "author": b.get("author"),
        "format": b.get("format"),
        "language": b.get("language", "en-IN"),
        "chapters": len(b["chapters"]),
        "total_positions": b["total_positions"],
        "image_pages": b.get("image_pages", []),
        # the category the app decided (PRD 7.15: every book shows it); None until classified
        "genre": {k: (b.get("genre") or {}).get(k) for k in ("primary", "secondary", "subgenre")} if b.get("genre") else None,
    }


# kept beside the summary so access, duplicates and recommendations never need the book itself
ACCESS_KEYS = ("public", "owner", "readers", "file_hash", "gutenberg_id", "subjects")
_SUMMARY_KEYS = ("id", "title", "author", "format", "language", "chapters", "total_positions", "image_pages", "genre")


def meta(b: dict) -> dict:
    """The summary plus what access.can_read needs."""
    return {**summary(b), **{k: b.get(k) for k in ACCESS_KEYS}}


def toc(chapters: list[dict]) -> list[dict]:
    return [{"index": c["index"], "title": c["title"], "pages": len(c["pages"]), "start": c["start"],
             "end": c.get("end", c["start"])} for c in chapters]


def contents(b: dict) -> dict:
    return {**meta(b), "toc": toc(b["chapters"])}


def meta_field(key: str, value):
    """The summary's value for book[key], or None when the summary doesn't hold that key."""
    if key == "chapters":
        return len(value)
    if key == "genre":
        return summary({"id": 0, "title": 0, "chapters": [], "total_positions": 0, "genre": value})["genre"]
    return value


def is_meta_key(key: str) -> bool:
    return key in _SUMMARY_KEYS or key in ACCESS_KEYS


backend = _select_backend()

# Bumped on writes a page's annotations depend on (pins, clues, words, first impressions, the book's Brain).
_revisions: dict[str, int] = {}


def revision(book_id: str) -> int:
    return _revisions.get(book_id, 0)


def _touch(book_id: str) -> None:
    _revisions[book_id] = _revisions.get(book_id, 0) + 1


def save_book(book: dict) -> str:
    book_id = book.get("id") or uuid.uuid4().hex[:12]
    book["id"] = book_id
    backend.save_book(book)
    _touch(book_id)
    return book_id


def delete_book(book_id: str) -> None:
    """Used by scripts/cleanup_shelf.py only."""
    backend.delete_book(book_id)
    _touch(book_id)


def update_key(book_id: str, key: str, value) -> None:
    """Set one top-level key on the stored book without clobbering keys other modules wrote meanwhile."""
    backend.update_key(book_id, key, value)
    _touch(book_id)


def get_book(book_id: str) -> dict | None:
    book = backend.get_book(book_id)
    if book:  # books stored before headings were cleaned still carry "Chapter I.]"
        _clean(book.get("chapters") or [])
    return book


def _clean(chapters: list[dict]) -> None:
    from app.ingest import clean_title

    for ch in chapters:
        if ch.get("title"):
            ch["title"] = clean_title(ch["title"])


def list_summaries() -> list[dict]:
    """Every book's summary and access fields, newest first. Never loads book text."""
    return backend.list_summaries()


def list_books() -> list[dict]:
    return [{k: b.get(k) for k in _SUMMARY_KEYS} for b in backend.list_summaries()]


def get_meta(book_id: str) -> dict | None:
    """One book's summary and access fields, without its text."""
    return backend.get_meta(book_id)


def get_contents(book_id: str) -> dict | None:
    """get_meta plus the table of contents."""
    head = backend.get_contents(book_id)
    if head:
        _clean(head["toc"])
    return head


def get_chapter(book_id: str, chapter: int) -> dict | None:
    """One chapter, without copying the rest of the book."""
    ch = backend.get_chapter(book_id, chapter)
    if ch:
        _clean([ch])
    return ch


def iter_books():
    """Every full book, ordered by id."""
    return backend.iter_books()


def read_sidecar(book_id: str, kind: str):
    """The sidecar document as the current reader sees it (app.user_state), or None if there isn't one."""
    return user_state.read(backend, book_id, kind)


def write_sidecar(book_id: str, kind: str, data, indent: int | None = None) -> None:
    """Replace the sidecar. Callers hold their own lock around read-modify-write."""
    user_state.write(backend, book_id, kind, data, indent)
    if kind in ("state", "fiction", "genre"):
        _touch(book_id)


def delete_sidecars(kind: str) -> None:
    """Delete this kind of sidecar for every book and every reader."""
    backend.delete_sidecars(kind)
    for book_id, n in backend.user_sidecars():
        if n.partition(user_state.SEP)[0] == kind:
            backend.delete_sidecar(book_id, n)


def sidecar_ids(kind: str) -> list[str]:
    """Book ids that have this kind of sidecar, shared or the current reader's."""
    mine = user_state.name(kind)
    return sorted({*backend.sidecar_ids(kind), *(b for b, n in backend.user_sidecars() if n == mine)})


def sidecar_users(book_id: str, kind: str) -> list[str]:
    """Readers who have their own part of this book's sidecar."""
    prefix = kind + user_state.SEP
    return [n[len(prefix):] for b, n in backend.user_sidecars() if b == book_id and n.startswith(prefix)]


def delete_user_sidecars(uid: str, kind: str | None = None) -> None:
    """Delete one reader's data for every book (or just one kind of it)."""
    for book_id, n in backend.user_sidecars():
        k, _, owner = n.partition(user_state.SEP)
        if owner == uid and kind in (None, k):
            backend.delete_sidecar(book_id, n)
            _touch(book_id)


def read_user(uid: str) -> dict | None:
    return backend.read_user(uid)


def write_user(uid: str, data: dict) -> None:
    if user_state.is_demo(uid) or user_state.is_demo():  # no account: nothing is kept
        return
    backend.write_user(uid, data)


def delete_user(uid: str) -> bool:
    return backend.delete_user(uid)


def user_ids() -> list[str]:
    return backend.user_ids()


def read_shared(kind: str, code: str) -> dict | None:
    return backend.read_shared(kind, code)


def write_shared(kind: str, code: str, data: dict) -> None:
    if user_state.is_demo():
        return
    backend.write_shared(kind, code, data)


def shared_codes(kind: str) -> list[str]:
    """Codes of every shared document of this kind."""
    return backend.shared_codes(kind)


def read_catalogue() -> list[dict]:
    """Every catalogue entry (title, author, description, category...), or [] before the first download."""
    return backend.read_catalogue()


def write_catalogue(books: list[dict]) -> None:
    backend.write_catalogue(books)


def read_library() -> dict | None:
    return backend.read_library()


def write_library(data: dict) -> None:
    backend.write_library(data)
