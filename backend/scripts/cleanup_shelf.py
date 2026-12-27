"""Tidy the shared shelf before judging (R20).

    uv run python scripts/cleanup_shelf.py            dry run: print what would change (the default)
    uv run python scripts/cleanup_shelf.py --apply    do it (back up first: scripts/backup_mongo.py)

1. removes duplicate copies of "As a Man Thinketh" (keeps the one most readers opened) and the "Scan Page" test
2. re-imports "Stray Birds" without the Gutenberg front matter, keeping its id
3. renames the seeded "Demo: <name>" readers to plain names marked "sample reader"
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import catalogue, ingest, store, you  # noqa: E402
from app.social import store_social as db  # noqa: E402

STRAY_BIRDS_GID = 6524
DERIVED = ("brain", "vec", "annotations")


def opened() -> dict[str, int]:
    counts: dict[str, int] = {}
    for uid in store.user_ids():
        try:
            books = you.load_user(uid).get("books") or {}
        except Exception:  # a stray file whose name is no user id
            continue
        for bid in books:
            counts[bid] = counts.get(bid, 0) + 1
    return counts


def remove(apply: bool) -> None:
    books = list(store.iter_books())
    thinketh = [b for b in books if catalogue.title_key(b.get("title") or "") == "as a man thinketh"]
    readers = opened()
    thinketh.sort(key=lambda b: (-readers.get(b["id"], 0), not b.get("author"), b["id"]))
    gone = thinketh[1:] + [b for b in books if catalogue.title_key(b.get("title") or "") == "scan page"]
    for b in gone:
        print(f"remove {b['id']}  {b.get('title')}  (opened by {readers.get(b['id'], 0)})")
        if apply:
            store.delete_book(b["id"])


def reimport(apply: bool) -> None:
    for b in list(store.iter_books()):
        if catalogue.title_key(b.get("title") or "") != "stray birds":
            continue
        gid = b.get("gutenberg_id") or STRAY_BIRDS_GID
        print(f"re-import {b['id']}  {b['title']} from Project Gutenberg #{gid}")
        if not apply:
            continue
        fresh = ingest.ingest("Stray Birds.txt", catalogue.fetch_text(gid), b.get("language") or "en-IN")
        keep = {k: b[k] for k in ("id", "title", "author", "language", "public", "source", "blurb", "subjects",
                                  "license", "genre") if k in b}
        fresh.update({**keep, "gutenberg_id": gid, "author": b.get("author") or "Rabindranath Tagore"})
        for kind in DERIVED:  # made from the old text
            store.backend.delete_sidecar(b["id"], kind)
        store.save_book(fresh)
        print(f"    {len(fresh['chapters'])} chapters")


def rename_samples(apply: bool) -> None:
    for p in db.find("profiles"):
        name = p.get("display_name") or ""
        if name.startswith("Demo: "):
            print(f"rename {name!r} -> {name[6:]!r} (sample reader)")
            if apply:
                db.put("profiles", {**p, "display_name": name[6:], "sample": True})


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="only print (the default)")
    mode.add_argument("--apply", action="store_true", help="do it")
    args = ap.parse_args()
    for step in (remove, reimport, rename_samples):
        step(args.apply)
    print("Done." if args.apply else "Dry run: nothing was changed.")


if __name__ == "__main__":
    main()
