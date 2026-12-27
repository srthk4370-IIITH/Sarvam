"""One-time fix: clean chapter titles of books stored before ingest did it (B4).

Usage: uv run python scripts/fix_chapter_titles.py [--apply]   (without --apply: only count)

Only titles change; passages and positions stay. Restart the server afterwards (books are cached in memory).
"""

import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store  # noqa: E402
from app.ingest import clean_title  # noqa: E402

APPLY = "--apply" in sys.argv
TITLE_KEYS = {"chapter_title", "end_chapter_title", "to_chapter_title", "hook_chapter_title", "chapter_titles"}


def rewrite(node, renames: dict[str, str], count: list[int]):
    """Replace old titles in stored copies: *chapter_title fields, and "title" next to a chapter number."""
    if isinstance(node, list):
        return [rewrite(x, renames, count) for x in node]
    if not isinstance(node, dict):
        return node
    out = {}
    numbered = "chapter" in node or "index" in node
    for k, v in node.items():
        if k in TITLE_KEYS or (k == "title" and numbered):
            if isinstance(v, str) and v in renames:
                count[0] += 1
                v = renames[v]
            elif isinstance(v, list):
                count[0] += sum(isinstance(x, str) and x in renames for x in v)
                v = [renames.get(x, x) if isinstance(x, str) else x for x in v]
        out[k] = rewrite(v, renames, count)
    return out


def main() -> None:
    backend = store.backend
    print("store:", type(backend).__name__, "apply" if APPLY else "dry run")
    renames: dict[str, str] = {}
    totals: Counter = Counter()
    for book in list(backend.iter_books()):
        changed = 0
        for i, ch in enumerate(book["chapters"]):
            new = clean_title(ch["title"])
            if new != ch["title"]:
                renames[ch["title"]] = new
                changed += 1
                if APPLY and hasattr(backend, "db"):
                    backend.db.books.update_one({"_id": book["id"]}, {"$set": {f"chapters.{i}.title": new}})
                ch["title"] = new
        if changed:
            totals["books"] += 1
            totals["chapter titles"] += changed
            print(f"  {book['title']}: {changed}")
            if APPLY and not hasattr(backend, "db"):
                backend.save_book(book)
    if hasattr(backend, "db"):
        for name in ("sidecars", "users", "shared", "vectors"):
            for doc in list(backend.db[name].find({})):
                count = [0]
                new = {k: (v if k == "_id" else rewrite(v, renames, count)) for k, v in doc.items()}
                if count[0]:
                    totals[f"{name} documents"] += 1
                    totals[f"{name} fields"] += count[0]
                    if APPLY:
                        backend.db[name].replace_one({"_id": doc["_id"]}, new)
    print(dict(totals) or "nothing to fix")


if __name__ == "__main__":
    main()
