"""Delete everything readers made or did, keeping books and everything made from their text.

    uv run python scripts/wipe_reader_data.py             count what would go (dry run, the default)
    uv run python scripts/wipe_reader_data.py --apply     back up to data/backup-<time>/, then delete

Deleted: profiles, every reader's part of each sidecar (and the old shared copies of it), reader models,
social and forum documents and voice notes, share cards, journal and "why" recordings, cloned voices.
Kept: books, Brains, vectors, cast, scores, annotations, translations of books, the library index.
Uses MongoDB when MONGODB_URI is set, and also clears the old JSON files in backend/data.
Stop the servers first and restart them afterwards: they keep documents in memory.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store, user_state  # noqa: E402

DATA = store.DATA_DIR.parent


class Wipe:
    def __init__(self, dry_run: bool) -> None:
        self.dry_run = dry_run
        self.backup = DATA / f"backup-{time.strftime('%Y%m%d-%H%M%S')}"
        self.counts: dict[str, int] = {}

    def count(self, what: str, n: int = 1) -> None:
        self.counts[what] = self.counts.get(what, 0) + n

    def save(self, rel: str, data) -> None:
        if self.dry_run:
            return
        path = self.backup / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(data, bytes):
            path.write_bytes(data)
        else:
            path.write_text(json.dumps(data, ensure_ascii=False, default=repr, indent=1), encoding="utf-8")

    def file(self, path: Path, what: str) -> None:
        """Back up and delete one file."""
        self.count(what)
        self.save(f"files/{path.relative_to(DATA).as_posix()}", path.read_bytes())
        if not self.dry_run:
            path.unlink()

    def sidecars(self, backend, label: str) -> None:
        for book_id, name in backend.user_sidecars():
            self.count(f"{label}: reader sidecars")
            self.save(f"{label}/sidecars/{book_id}.{name}.json", backend.read_sidecar(book_id, name))
            if not self.dry_run:
                backend.delete_sidecar(book_id, name)
        for kind, keys in user_state.USER_KEYS.items():
            for book_id in backend.sidecar_ids(kind):
                data = backend.read_sidecar(book_id, kind)
                if data is None:
                    continue
                if keys is user_state.ALL:
                    self.count(f"{label}: old reader models")
                    self.save(f"{label}/sidecars/{book_id}.{kind}.json", data)
                    if not self.dry_run:
                        backend.delete_sidecar(book_id, kind)
                    continue
                found = {k: v for k, v in data.items() if k in keys}
                if not found:
                    continue
                self.count(f"{label}: old shared {kind} keys", len(found))
                self.save(f"{label}/sidecars/{book_id}.{kind}.json", data)
                if not self.dry_run:
                    backend.write_sidecar(book_id, kind, {k: v for k, v in data.items() if k not in keys})

    def users(self, backend, label: str) -> None:
        for uid in backend.user_ids():
            data = backend.read_user(uid)
            self.count(f"{label}: profiles")
            self.save(f"{label}/users/{uid}.json", data)
            if self.dry_run:
                continue
            voice = (data or {}).get("voice")
            if voice:  # the cloned voice also lives at Sarvam
                from app.sarvam import client as sarvam

                try:
                    sarvam.delete_voice(voice["id"])
                except Exception as e:
                    print(f"  could not delete cloned voice {voice['id']} at Sarvam: {e}")
            backend.delete_user(uid)

    def mongo(self, db) -> None:
        names = [n for n in db.list_collection_names() if n.startswith("social_")] + ["shared"]
        for name in sorted(names):
            docs = list(db[name].find({}))
            self.count(f"mongodb: {name}", len(docs))
            if name == "social_audio":
                for d in docs:
                    self.save(f"mongodb/{name}/{d['_id']}", bytes(d.pop("data", b"")))
                    self.save(f"mongodb/{name}/{d['_id']}.json", d)
            else:
                self.save(f"mongodb/{name}.json", docs)
            if not self.dry_run:
                db[name].delete_many({})

    def run(self) -> None:
        json_store = store.JsonBackend()
        backends = [(json_store, "json")]
        if not isinstance(store.backend, store.JsonBackend):
            backends.insert(0, (store.backend, "mongodb"))
        for backend, label in backends:
            self.sidecars(backend, label)
            self.users(backend, label)
        db = getattr(store.backend, "db", None)
        if db is not None:
            self.mongo(db)
        for folder, what in ((DATA / "social", "json: social files"), (DATA / "shared", "json: shared files")):
            for path in sorted(p for p in folder.rglob("*") if p.is_file()):
                self.file(path, what)
        media = DATA / "reading_media"
        for path in sorted([*media.glob("*/journal-*"), *media.glob("*/why*")]):
            if path.is_file() and path.parent.name != "jobs":
                self.file(path, "recordings (journal, why)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="count only; change nothing (default)")
    mode.add_argument("--apply", action="store_true", help="back up, then delete")
    args = parser.parse_args()
    args.dry_run = not args.apply
    wipe = Wipe(args.dry_run)
    wipe.run()
    for what, n in sorted(wipe.counts.items()):
        print(f"{n:6}  {what}")
    print("Dry run: nothing changed." if args.dry_run else f"Done. Backup: {wipe.backup}")


if __name__ == "__main__":
    main()
