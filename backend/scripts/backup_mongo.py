"""Copy every MongoDB collection to data/backup-<time>/ (gitignored). Reads only.

    uv run python scripts/backup_mongo.py            count what would be saved (--dry-run, the default)
    uv run python scripts/backup_mongo.py --apply    write the backup
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="count only (default)")
    mode.add_argument("--apply", action="store_true", help="write the backup")
    args = parser.parse_args()

    db = getattr(store.backend, "db", None)
    if db is None:
        print("MONGODB_URI is not set: nothing to back up.")
        return
    from bson import json_util

    folder = store.DATA_DIR.parent / f"backup-{time.strftime('%Y%m%d-%H%M%S')}"
    for name in sorted(db.list_collection_names()):
        if args.apply:
            folder.mkdir(parents=True, exist_ok=True)
            n = 0
            with open(folder / f"{name}.jsonl", "w", encoding="utf-8") as out:  # one document per line
                for doc in db[name].find({}):
                    out.write(json_util.dumps(doc) + "\n")
                    n += 1
        else:
            n = db[name].count_documents({})
        print(f"{n:6}  {name}")
    print(f"Backup: {folder}" if args.apply else "Dry run: nothing written.")


if __name__ == "__main__":
    main()
