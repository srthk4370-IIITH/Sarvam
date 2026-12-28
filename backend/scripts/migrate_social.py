"""Move the old forum documents into their collections and fill the new social counters.

    uv run python scripts/migrate_social.py            # dry run: says what it would do
    uv run python scripts/migrate_social.py --apply    # writes

Safe to run twice. The old documents are never deleted. Back up first (scripts/backup_mongo.py).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import indexes, store, you  # noqa: E402
from app.forum import store as forum  # noqa: E402
from app.social import chats, friends, profiles, store_social as db  # noqa: E402


def run(apply: bool) -> dict:
    todo = [c for c in store.shared_codes(forum.KIND) if not db.get("forum_moved", c)]
    out = {"old_documents": len(todo), "posts": 0, "comments": 0, "votes": 0, "members": 0,
           "chats_without_counters": 0, "profiles_without_name_keys": 0, "reader_records": 0}
    for code in todo:
        doc = store.read_shared(forum.KIND, code)
        if not doc:
            continue
        for key, rows in zip(("posts", "comments", "votes", "members"), forum.old_rows(doc)):
            out[key] += len(rows)
        if apply:
            forum.ensure_moved(code)
    stale = [c for c in db.find("chats") if "last" not in c or set(c["members"]) - set(c.get("unread") or {})]
    out["chats_without_counters"] = len(stale)
    out["profiles_without_name_keys"] = db.count("profiles", {"name_keys": {"$exists": False}})
    for uid in store.user_ids():
        try:
            out["reader_records"] += len(you.load_user(uid).get("books") or {})
        except Exception:  # a stray file whose name is no user id
            continue
    if apply:
        for chat in stale:
            hidden_of = {m: friends.hidden(m) for m in chat["members"]}
            for member, hidden in hidden_of.items():
                chats._unread(member, db.get("chats", chat["id"]), hidden)
            last = db.find("messages", {"chat_id": chat["id"]}, desc=True, limit=1)
            if last and "last" not in chat:
                db.change("chats", chat["id"], set={"last": last[0]["id"]})
        profiles.backfill_name_keys()
        forum.rebuild_readers()
        indexes.ensure()
    return out


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--apply", action="store_true", help="write (the default only counts)")
    apply = args.parse_args().apply
    for key, value in run(apply).items():
        print(f"{key.replace('_', ' ')}: {value}")
    print("Written." if apply else "Dry run, nothing written. Add --apply to write.")


if __name__ == "__main__":
    main()
