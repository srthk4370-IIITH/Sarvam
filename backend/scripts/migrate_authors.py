"""Give shelf books their authors, and move posts and forum documents to the new work ids.

    uv run python scripts/migrate_authors.py            dry run: print what would change (the default)
    uv run python scripts/migrate_authors.py --apply    write the changes (back up first: scripts/backup_mongo.py)

A work id is made from title and author, so filling an author changes it. Forum post ids start with a code made
from the work id, so they are rewritten with it.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import catalogue, store  # noqa: E402
from app.forum import store as forum  # noqa: E402
from app.social import spoilers, store_social as db  # noqa: E402

COLLECTIONS = ["reviews", "lines", "messages", "chats", "favourites", "unseals", "reports"]


def plan() -> list[dict]:
    rows = []
    for b in store.iter_books():
        author = None if b.get("author") else catalogue.author_for(b.get("title") or "")
        if author:
            rows.append({"book_id": b["id"], "title": b["title"], "author": author,
                         "old": spoilers.work_id_for(b["title"], None), "new": spoilers.work_id_for(b["title"], author)})
    return rows


def renamed(value, old: str, new: str):
    """The same document with the old work id, and the post ids made from it, replaced."""
    text = json.dumps(value, ensure_ascii=False)
    text = text.replace(json.dumps(old, ensure_ascii=False)[1:-1], json.dumps(new, ensure_ascii=False)[1:-1])
    return json.loads(text.replace(forum.code_of(old), forum.code_of(new)))


def move(old: str, new: str, apply: bool) -> None:
    doc = store.read_shared(forum.KIND, forum.code_of(old))
    if doc and (doc["posts"] or doc["members"]):
        print(f"    forum: {len(doc['posts'])} posts, {len(doc['members'])} members")
        if apply:
            moved, into = renamed(doc, old, new), forum.read(new)
            into["members"] = list(dict.fromkeys([*into["members"], *moved["members"]]))
            into["posts"].update(moved["posts"])
            into["comments"].update(moved["comments"])
            store.write_shared(forum.KIND, forum.code_of(new), into)
            # the old document is emptied, not removed, so nothing points at stale posts
            store.write_shared(forum.KIND, forum.code_of(old), {**doc, "members": [], "posts": {}, "comments": {}})
    for coll in COLLECTIONS:
        hits = [d for d in db.find(coll) if renamed(d, old, new) != d]
        if not hits:
            continue
        print(f"    {coll}: {len(hits)} documents")
        for d in hits if apply else []:
            out = renamed(d, old, new)
            if coll == "reviews":  # one per reader per work, and the id says which
                out["id"] = hashlib.sha256(f"{new}|{out['uid']}".encode()).hexdigest()[:32]
                db.delete(coll, d["id"])
            db.put(coll, out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="only print (the default)")
    mode.add_argument("--apply", action="store_true", help="write the changes")
    args = ap.parse_args()
    rows = plan()
    for r in rows:
        print(f"{r['title']} -> {r['author']}   {r['old']} => {r['new']}")
        move(r["old"], r["new"], args.apply)
        if args.apply:
            store.update_key(r["book_id"], "author", r["author"])
    print(f"{len(rows)} books {'updated' if args.apply else 'would change (dry run)'}.")


if __name__ == "__main__":
    main()
