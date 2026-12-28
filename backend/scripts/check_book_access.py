"""Before deploying the deny-by-default access rule: list every ownerless book and whether it stays open.

Run on the server that holds the live store: uv run python scripts/check_book_access.py
Open = a seed classic everyone can read. Private = treated as an old upload (only re-adding the file opens it).
To open a book that should be public, run with --make-public <book_id> [<book_id> ...].
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import access, store  # noqa: E402

if "--make-public" in sys.argv:
    for book_id in sys.argv[sys.argv.index("--make-public") + 1:]:
        store.update_key(book_id, "public", True)
        print("public:", book_id)
    sys.exit(0)

for b in store.iter_books():
    if b.get("owner") or b.get("public"):
        continue
    state = "open" if access.can_read(b, "someone-else") else "PRIVATE"
    print(f"{state:8} {b['id']}  {b.get('title')!r} by {b.get('author')!r}  format={b.get('format')}")
