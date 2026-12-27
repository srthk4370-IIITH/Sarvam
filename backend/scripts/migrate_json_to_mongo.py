"""Copy the JSON data in backend/data/ into MongoDB and project every Brain into Neo4j.

    uv run python scripts/migrate_json_to_mongo.py --dry-run     # list what would be copied
    uv run python scripts/migrate_json_to_mongo.py               # copy what Mongo doesn't have yet
    uv run python scripts/migrate_json_to_mongo.py --overwrite   # replace Mongo's copies with the JSON files

Safe to run again. Binary files (audio, scans, covers, exports) stay on disk.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import graph, store  # noqa: E402  (store loads .env)


def documents(source: store.JsonBackend):
    """(label, read from JSON, exists in target?, write to target) for every document."""
    data = store.DATA_DIR
    for p in sorted(data.glob("*.json")):
        book_id, _, kind = p.stem.partition(".")
        if not book_id.isalnum():
            continue  # e.g. desktop.ini-style strays
        if not kind:
            mtime = p.stat().st_mtime  # keeps the shelf order
            yield (f"book {book_id}", lambda i=book_id: source.get_book(i),
                   lambda t, i=book_id: t.get_book(i) is not None,
                   lambda t, d, m=mtime: t.save_book(d, updated=m))
        else:
            yield (f"sidecar {book_id} {kind}", lambda i=book_id, k=kind: source.read_sidecar(i, k),
                   lambda t, i=book_id, k=kind: t.read_sidecar(i, k) is not None,
                   lambda t, d, i=book_id, k=kind: t.write_sidecar(i, k, d))
    for uid in source.user_ids():
        yield (f"user {uid}", lambda u=uid: source.read_user(u), lambda t, u=uid: t.read_user(u) is not None,
               lambda t, d, u=uid: t.write_user(u, d))
    for p in sorted((data.parent / "shared").glob("*/*.json")):
        kind, code = p.parent.name, p.stem
        yield (f"shared {kind} {code}", lambda k=kind, c=code: source.read_shared(k, c),
               lambda t, k=kind, c=code: t.read_shared(k, c) is not None,
               lambda t, d, k=kind, c=code: t.write_shared(k, c, d))
    if (data.parent / "reading_library.json").exists():
        yield ("library index", source.read_library, lambda t: t.read_library() is not None,
               lambda t, d: t.write_library(d))


def copy(source: store.JsonBackend, target, overwrite: bool = False, dry_run: bool = False) -> dict[str, int]:
    """target is a MongoBackend (may be None for a dry run with no MONGODB_URI)."""
    counts = {"copied": 0, "skipped": 0, "failed": 0}
    for label, read, exists, write in documents(source):
        try:
            doc = read()
            if target is not None and not overwrite and exists(target):
                counts["skipped"] += 1
                continue
            if not dry_run:
                write(target, doc)
            print(f"  {'would copy' if dry_run else 'copied'} {label}")
            counts["copied"] += 1
        except (OSError, json.JSONDecodeError, ValueError) as e:
            print(f"  FAILED {label}: {e}")
            counts["failed"] += 1
    return counts


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="change nothing")
    ap.add_argument("--overwrite", action="store_true", help="replace documents already in Mongo")
    args = ap.parse_args()

    source = store.JsonBackend()
    target = None
    if os.getenv("MONGODB_URI"):
        target = store.backend
    elif not args.dry_run:
        print("MONGODB_URI is not set: skipping MongoDB.")

    if target is not None or args.dry_run:
        print("MongoDB:")
        counts = copy(source, target, args.overwrite, args.dry_run)
        print(f"  {counts}")
    else:
        counts = {"failed": 0}

    if not graph.enabled():
        print("NEO4J_URI / NEO4J_PASSWORD not set: skipping Neo4j.")
    failed = counts["failed"]
    if graph.enabled() or args.dry_run:
        print("Neo4j:")
        # Project from whatever the app now reads: Mongo when configured, else the JSON files.
        reader = source if args.dry_run or target is None else target
        for book in reader.iter_books():
            if not book.get("brain"):
                continue
            try:
                fiction = reader.read_sidecar(book["id"], "fiction")
                if args.dry_run:
                    n = {k: len(v) for k, v in graph.rows(book, fiction).items()}
                else:
                    n = graph.project(book, fiction)
                print(f"  {'would project' if args.dry_run else 'projected'} {book['id']} {n}")
            except Exception as e:
                print(f"  FAILED {book['id']}: {e}")
                failed += 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
