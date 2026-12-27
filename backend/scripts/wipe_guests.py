"""Delete every guest-* reader: profile, their part of each book, social and forum documents, voice notes.

    uv run python scripts/wipe_guests.py            count what would go (--dry-run, the default)
    uv run python scripts/wipe_guests.py --apply    delete (run backup_mongo.py --apply first)

Prints counts only. Books, signed-in readers and share cards are left alone.
Stop the servers first and restart them afterwards: they keep documents in memory.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store, you  # noqa: E402
from app.social import store_social as db  # noqa: E402

PREFIX = "guest-"
# collection -> the fields that name a reader
FIELDS = {"profiles": ("id",), "messages": ("author_id",), "chats": ("members", "invited"), "lines": ("author_id",),
          "favourites": ("owner",), "friends": ("users",), "blocks": ("by", "target"), "invites": ("uid",),
          "unseals": ("by",), "guest_keys": ("id",), "audio_meta": ("owner",)}


def _named(doc: dict, fields: tuple[str, ...]) -> set[str]:
    values = [v for f in fields for v in (doc.get(f) if isinstance(doc.get(f), list) else [doc.get(f)])]
    return {v for v in values if isinstance(v, str) and v.startswith(PREFIX)}


def find_guests() -> tuple[set[str], dict[str, int]]:
    guests = {u for u in store.backend.user_ids() if u.startswith(PREFIX)}
    counts = {"profiles (reader)": len(guests)}
    sidecars = [name.rsplit("~", 1)[-1] for _, name in store.backend.user_sidecars()]
    mine = [u for u in sidecars if u.startswith(PREFIX)]
    guests |= set(mine)
    counts["reader sidecars"] = len(mine)
    for coll, fields in FIELDS.items():
        hits = [n for d in db.find(coll) if (n := _named(d, fields))]
        counts[f"social: {coll}"] = len(hits)
        guests.update(*hits)
    mongo = db._db()
    if mongo is not None:
        owners = [d["owner"] for d in mongo.social_audio.find({"owner": {"$regex": f"^{PREFIX}"}}, {"owner": 1})]
        counts["social: audio"] = len(owners)
        guests.update(owners)
    from app.forum import store as forum

    posts = comments = 0
    for work_id in forum.catalog(max_age=0):
        if store.read_shared(forum.KIND, forum.code_of(work_id)) is None:
            continue
        doc = forum.read(work_id)
        for kind in ("posts", "comments"):
            found = [i["author_id"] for i in doc[kind].values() if i["author_id"].startswith(PREFIX)]
            guests.update(found)
            if kind == "posts":
                posts += len(found)
            else:
                comments += len(found)
    counts["forum: posts"], counts["forum: comments"] = posts, comments
    return guests, counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="count only (default)")
    mode.add_argument("--apply", action="store_true", help="delete")
    args = parser.parse_args()

    guests, counts = find_guests()
    for what, n in counts.items():
        print(f"{n:6}  {what}")
    print(f"{len(guests):6}  guest ids in all")
    if not args.apply:
        print("Dry run: nothing changed.")
        return
    failed = 0
    for uid in guests:
        try:
            you.delete_user(uid)  # social, forum, reviews, audio, book notes, profile
            db.delete("guest_keys", uid)
        except Exception as e:  # keep going; report without naming anyone
            failed += 1
            print(f"  one guest could not be erased: {type(e).__name__}")
    print(f"Erased {len(guests) - failed} guests; {failed} failed.")


if __name__ == "__main__":
    main()
