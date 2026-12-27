"""A few labelled demo discussions in the Pride and Prejudice, Macbeth and Alice communities.

    uv run python scripts/seed_forum_demo.py             add the posts in demo_posts.json (safe to run again)
    uv run python scripts/seed_forum_demo.py --draft     have sarvam-105b write any post the file lacks
    uv run python scripts/seed_forum_demo.py --remove    take every demo post, reply, vote and account out

The accounts are @demo_..., shown by first name with a "sample reader" tag. sarvam-105b wrote each post from the text of one
chapter (scripts/demo_posts.json); a post is kept only if every quoted span is at most 25 words, copied exactly from that chapter.
Removing a demo post removes the replies under it, a real reader's included.
Uses the same store as the server (MongoDB when MONGODB_URI is set); no restart needed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import store  # noqa: E402
from app.forum import store as forum  # noqa: E402
from app.sarvam import client as sarvam  # noqa: E402
from app.social import spoilers, store_social  # noqa: E402

DRAFTS = Path(__file__).with_name("demo_posts.json")  # what sarvam-105b wrote, kept so it can be read and edited
PEOPLE = ["meera", "arjun", "tara", "kabir"]
# book title -> [(chapter index, [flairs])]. A new reader sees chapter 1; the later ones show as sealed.
PLAN = {
    "Pride and Prejudice": [(1, ["theory", "question"]), (3, ["question"]), (34, ["theory"])],
    "Alice's Adventures in Wonderland": [(1, ["theory", "question"]), (7, ["question"])],
    "Macbeth": [(1, ["theory", "question"]), (3, ["theory"])],
}
PROMPT = (
    "You write posts for a book club forum, in the voices of ordinary readers who have just finished one chapter. "
    "Use ONLY the chapter text given. Do not mention or hint at anything that happens later, and do not use what you "
    "know about the rest of the book. Do not state any fact that is not in the text. Keep each post short (2 to 4 "
    "sentences), casual and specific, with a real point others could argue with. A theory post has a title that is a "
    "yes-or-no question and a body that takes a side. A question post asks something open. A discussion post shares a "
    "reaction and asks what others made of it. Each post has exactly 2 short replies from other readers; one of them "
    "disagrees. You may quote the chapter at most once per post or reply, inside double quotes, copied character for "
    "character, at most 20 words. Never put anything inside double quotes that is not copied from the text. "
    'Reply JSON: {"posts": [{"flair": str, "title": str, "body": str, "replies": [str, str]}]}')


def uid(name: str) -> str:
    return f"demo-u-{name}"


def plain(text: str) -> str:
    text = text.replace("_", "").replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", text).lower()


def chapter_text(chapter: dict) -> str:
    return " ".join(s for p in chapter["passages"] for s in p["sentences"])


def bad_quotes(post: dict, text: str) -> list[str]:
    """Quoted spans that are over 25 words or not in the chapter."""
    hay, bad = plain(text), []
    for part in (post["title"], post["body"], *post.get("replies", [])):
        for span in re.findall(r'[“"]([^“”"]+)[”"]', part):
            needle = plain(span).strip(" ,.;:!?—-…")
            if len(span.split()) > forum.QUOTE_WORDS or needle not in hay:
                bad.append(span)
    return bad


def write(title: str, chapter: dict, flair: str) -> dict | None:
    """One post, asked for on its own so that one bad quote costs only that post."""
    text = chapter_text(chapter)[:24000]
    ask = f"Book: {title}\nWrite 1 post with the flair {flair}.\n\nChapter text:\n{text}"
    note = ""
    for attempt in range(5):
        posts = sarvam.chat_json(PROMPT, ask + note, max_tokens=10000, cache=attempt == 0).get("posts") or [{}]
        p = posts[0]
        if len(p.get("title") or "") > 8 and len(p.get("body") or "") > 40 and len(p.get("replies") or []) >= 2:
            bad = bad_quotes(p, text)
            if not bad:
                return {"flair": flair, "title": p["title"], "body": p["body"], "replies": p["replies"][:2]}
            note = f"\n\nThese were in double quotes but are not in the text: {bad}. Use no double quotes at all."
            print(f"  attempt {attempt + 1}: not in the text: {bad}")
        else:
            print(f"  attempt {attempt + 1}: incomplete")
    return None


def books_by_title() -> dict[str, str]:
    found: dict[str, str] = {}
    for s in store.list_books():
        found.setdefault((s.get("title") or "").strip().lower(), s["id"])
    return found


def draft() -> None:
    """Ask sarvam-105b for the posts that demo_posts.json doesn't have yet."""
    drafts = json.loads(DRAFTS.read_text(encoding="utf-8")) if DRAFTS.exists() else {}
    books = books_by_title()
    for title, slots in PLAN.items():
        if title.lower() not in books:
            print(f"{title}: not in the library, skipped")
            continue
        chapters = {c["index"]: c for c in store.get_book(books[title.lower()])["chapters"]}
        for n, flairs in slots:
            for flair in flairs:
                key = f"{title}|{n}|{flair}"
                if key in drafts or n not in chapters:
                    continue
                print(key)
                post = write(title, chapters[n], flair)
                if post:
                    drafts[key] = post
                    DRAFTS.write_text(json.dumps(drafts, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
                    print(json.dumps(post, ensure_ascii=False, indent=1))


def seed() -> None:
    drafts = json.loads(DRAFTS.read_text(encoding="utf-8"))
    for name in PEOPLE:
        store_social.put("profiles", {"id": uid(name), "handle": f"demo_{name}", "display_name": name.title(), "sample": True,
                                      "bio": "A demo account, not a real reader.", "avatar_url": None, "public": {},
                                      "at": time.time()})
    books, added = books_by_title(), 0
    for number, (key, p) in enumerate(sorted(drafts.items())):
        title, n, _ = key.split("|")
        n = int(n)
        if title.lower() not in books:
            print(f"{title}: not in the library, skipped")
            continue
        book_id = books[title.lower()]
        work = spoilers.work_for_book(book_id)
        work_id, code = work["work_id"], forum.code_of(work["work_id"])
        chapter = next((c for c in store.get_book(book_id)["chapters"] if c["index"] == n), None)
        if not chapter or bad_quotes(p, chapter_text(chapter)):
            print(f"{key}: this copy's chapter {n} doesn't hold its quotes, skipped")
            continue
        tag = hashlib.sha1(key.encode()).hexdigest()[:6]
        pid = f"{code}demo{tag}"
        who = [PEOPLE[(number + j) % len(PEOPLE)] for j in range(len(PEOPLE))]
        at = time.time() - 3600 * (3 + 5 * (number % 7))
        post = {"id": pid, "work_id": work_id, "author_id": uid(who[0]), "at": at, "title": p["title"][:160],
                "body": p["body"], "flair": p["flair"], "chapter": n,
                "votes": {uid(w): 1 for w in who[1:2 + number % 3]}}
        replies = [{"id": f"{code}demo{tag}{j}", "work_id": work_id, "post_id": pid, "parent_id": None,
                    "author_id": uid(who[j + 1]), "at": at + 600 * (j + 1), "body": body, "chapter": n,
                    "votes": {uid(who[0]): 1} if j == 0 else {}} for j, body in enumerate(p["replies"])]

        def fn(doc: dict) -> bool:
            if pid in doc["posts"]:
                return False
            doc["posts"][pid] = post
            doc["comments"].update({r["id"]: r for r in replies})
            return True

        added += forum.mutate(work_id, fn)
    print(f"{added} demo posts added ({len(drafts)} drafted).")


def remove() -> None:
    demo_users = {uid(n) for n in PEOPLE}
    posts = comments = 0
    for work_id in forum.catalog(max_age=0):
        if store.read_shared(forum.KIND, forum.code_of(work_id)) is None:
            continue
        code = forum.code_of(work_id)

        def fn(doc: dict) -> None:
            nonlocal posts, comments
            gone = {k for k, p in doc["posts"].items() if k.startswith(f"{code}demo") or p["author_id"] in demo_users}
            posts += len(gone)
            keep = {k: c for k, c in doc["comments"].items()
                    if c.get("post_id") not in gone and c["author_id"] not in demo_users}
            comments += len(doc["comments"]) - len(keep)
            doc["posts"] = {k: p for k, p in doc["posts"].items() if k not in gone}
            doc["comments"] = keep
            for item in [*doc["posts"].values(), *keep.values()]:
                for u in demo_users:
                    item.get("votes", {}).pop(u, None)
            doc["members"] = [m for m in doc.get("members", []) if m not in demo_users]

        forum.mutate(work_id, fn)
    for u in demo_users:
        store_social.delete("profiles", u)
    print(f"Removed {posts} demo posts, {comments} replies and {len(demo_users)} demo accounts.")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--draft", action="store_true")
    args.add_argument("--remove", action="store_true")
    opts = args.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    remove() if opts.remove else draft() if opts.draft else seed()
