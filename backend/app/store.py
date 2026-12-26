"""Book storage.

Development store: JSON files in backend/data/. MongoDB replaces this in roadmap step 3
(PRD 9.1); the functions below are the interface the rest of the code uses.
"""

from __future__ import annotations

import json
import os
import threading
import time
import uuid
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "books"
DATA_DIR.mkdir(parents=True, exist_ok=True)


_write_lock = threading.RLock()


def _write(book: dict) -> None:
    """Atomic write: readers never see a half-written file."""
    path = DATA_DIR / f"{book['id']}.json"
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
    for attempt in range(20):  # Windows refuses the swap while another process is reading the file
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.05 * (attempt + 1))


def save_book(book: dict) -> str:
    book_id = book.get("id") or uuid.uuid4().hex[:12]
    book["id"] = book_id
    with _write_lock:
        _write(book)
    return book_id


def update_key(book_id: str, key: str, value) -> None:
    """Set one top-level key on the stored book without clobbering keys other modules wrote meanwhile."""
    with _write_lock:
        fresh = get_book(book_id)
        if fresh is None:
            return
        fresh[key] = value
        _write(fresh)


def get_book(book_id: str) -> dict | None:
    path = DATA_DIR / f"{book_id}.json"
    if not path.exists() or not book_id.isalnum():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def list_books() -> list[dict]:
    books = []
    for path in sorted((p for p in DATA_DIR.glob("*.json") if p.name.count(".") == 1), key=lambda p: p.stat().st_mtime, reverse=True):
        b = json.loads(path.read_text(encoding="utf-8"))
        books.append(summary(b))
    return books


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
    }
