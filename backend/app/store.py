"""Book storage.

Development store: JSON files in backend/data/. MongoDB replaces this in roadmap step 3
(PRD 9.1); the functions below are the interface the rest of the code uses.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "books"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def save_book(book: dict) -> str:
    book_id = book.get("id") or uuid.uuid4().hex[:12]
    book["id"] = book_id
    (DATA_DIR / f"{book_id}.json").write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")
    return book_id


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
