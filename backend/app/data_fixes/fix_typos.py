"""Fix glued digits in generated cards ("One of the3 witches"). Dry run unless --apply is given.

    uv run python -m app.data_fixes.fix_typos [--dry-run | --apply]
"""

from __future__ import annotations

import re
import sys

from app import store

GLUED = re.compile(r"\b(the|of|The)(\d+)(?= (?:witch|witches)\b)")


def fix(value):
    """Return (fixed copy, number of fixes) for any nested JSON value."""
    if isinstance(value, str):
        return GLUED.subn(r"\1 \2", value)
    if isinstance(value, list):
        pairs = [fix(v) for v in value]
        return [p[0] for p in pairs], sum(p[1] for p in pairs)
    if isinstance(value, dict):
        pairs = {k: fix(v) for k, v in value.items()}
        return {k: p[0] for k, p in pairs.items()}, sum(p[1] for p in pairs.values())
    return value, 0


def main(apply: bool) -> None:
    for row in store.list_books():
        book = store.get_book(row["id"]) or {}
        for key in ("brain", "cast"):  # generated text only, never the book's own
            fixed, n = fix(book.get(key))
            if n:
                print(f"{row['id']} {key}: {n} fix(es){'' if apply else ' (dry run)'}")
                if apply:
                    store.update_key(row["id"], key, fixed)


if __name__ == "__main__":
    main("--apply" in sys.argv)
