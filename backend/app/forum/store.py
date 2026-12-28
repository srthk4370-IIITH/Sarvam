"""Forum data. One shared document per work (kind "forum"), so either backend of app.store holds it.

doc = {work_id, title, author, members: [uid], posts: {id: post}, comments: {id: comment}}
Post and comment ids start with the work's 16-character code, so an id finds its own document.
A paragraph comment has post_id None and carries book_id + passage_start.
"""

from __future__ import annotations

import hashlib
import re
import threading
import time
import uuid
from typing import Any, Callable

from app import store, you
from app.social import friends, moderation, profiles, spoilers
from app.social import store_social

KIND = "forum"
FLAIRS = ("theory", "question", "discussion", "fan_take", "meme", "review")
QUOTE_WORDS = 25
SYSTEM_ID = "system"
SYSTEM_CARD = {"user_id": SYSTEM_ID, "handle": None, "display_name": "Farsight", "avatar_url": None}


def code_of(work_id: str) -> str:
    return hashlib.sha1(work_id.encode()).hexdigest()[:16]


def new_id(work_id: str) -> str:
    return code_of(work_id) + uuid.uuid4().hex[:8]


# ---------- the catalogue of works ----------

_catalog: tuple[float, dict] = (0.0, {})
_catalog_lock = threading.Lock()


def catalog(max_age: float = 30) -> dict[str, dict]:
    """{work_id: {work_id, title, author, chapters, book_ids, public_book_id, genre, readers: {uid}}}"""
    global _catalog
    with _catalog_lock:
        at, works = _catalog
        if time.time() - at < max_age:
            return works
        works, by_book = {}, {}
        for s in store.list_books():
            wid = spoilers.work_id_for(s.get("title", ""), s.get("author"))
            w = works.setdefault(wid, {"work_id": wid, "title": s.get("title"), "author": s.get("author"), "chapters": 0,
                                       "book_ids": [], "public_book_id": None, "genre": None, "readers": set()})
            w["book_ids"].append(s["id"])
            by_book[s["id"]] = wid
            w["chapters"] = max(w["chapters"], s.get("chapters") or 0)
            book = store.get_book(s["id"]) or {}
            if book.get("public"):
                w["public_book_id"] = s["id"]
            if isinstance(book.get("genre"), dict):
                w["genre"] = book["genre"].get("primary")
        for uid in store.user_ids():
            try:
                books = you.load_user(uid).get("books") or {}
            except Exception:  # a stray file whose name is no user id
                continue
            for bid in books:
                if bid in by_book:
                    works[by_book[bid]]["readers"].add(uid)
        _catalog = (time.time(), works)
        return works


def reader_count(w: dict, doc: dict, uid: str) -> int:
    """One count for every screen: everyone who opened the book or joined its room, the current reader included."""
    mine = {uid} if spoilers.books_of_work(uid, w["work_id"]) else set()
    return len(w["readers"] | set(doc["members"]) | mine)


def work(work_id: str) -> dict:
    w = catalog().get(work_id) or catalog(max_age=0).get(work_id)
    if not w:
        raise LookupError("No such book community.")
    return w


def work_card(w: dict) -> dict:
    from app import catalogue

    # shown only: work_id stays made from what the stored copy says
    return {"work_id": w["work_id"], "title": w["title"],
            "author": w["author"] or catalogue.author_for(w["title"] or "")}


# ---------- documents ----------

def read(work_id: str) -> dict:
    data = store.read_shared(KIND, code_of(work_id))
    return data or {"work_id": work_id, "members": [], "posts": {}, "comments": {}}


def mutate(work_id: str, fn: Callable[[dict], Any]) -> Any:
    with you._lock(f"{KIND}:{code_of(work_id)}"):
        doc = read(work_id)
        result = fn(doc)
        store.write_shared(KIND, code_of(work_id), doc)
        return result


def doc_of(item_id: str) -> dict:
    if not re.fullmatch(r"[a-f0-9]{16}[a-z0-9]{1,12}", item_id or ""):
        raise LookupError("Not found.")
    doc = store.read_shared(KIND, item_id[:16])
    if not doc:
        raise LookupError("Not found.")
    return doc


def get_post(post_id: str) -> tuple[dict, dict]:
    doc = doc_of(post_id)
    post = doc["posts"].get(post_id)
    if not post:
        raise LookupError("That post is gone.")
    return doc, post


def chapter_thread(work_id: str, n: int) -> dict:
    """The thread for chapter n, made the first time someone opens it."""
    w = work(work_id)
    if not 0 <= n < w["chapters"]:
        raise LookupError("That chapter isn't in this book.")
    pid = f"{code_of(work_id)}ch{n}"
    post = read(work_id)["posts"].get(pid)
    if post:
        return post

    def make(doc: dict) -> dict:
        return doc["posts"].setdefault(pid, {
            "id": pid, "work_id": work_id, "author_id": SYSTEM_ID, "at": time.time(), "title": f"Chapter {n}: discussion",
            "body": "What stayed with you from this chapter?", "flair": "discussion", "chapter": n, "votes": {},
            "thread": n})

    return mutate(work_id, make)


# ---------- ranking and shapes ----------

def score(item: dict) -> int:
    return sum(item.get("votes", {}).values())


def hot(post: dict, now: float | None = None) -> float:
    age_h = max(0.0, ((now or time.time()) - post["at"]) / 3600)
    return (score(post) + 1) / (age_h + 2) ** 1.5


class View:
    """Shapes stored items for one viewer: cards, votes, sealing."""

    def __init__(self, uid: str) -> None:
        self.uid = uid
        self.sealer = spoilers.Sealer(uid)
        self._cards: dict[str, dict] = {SYSTEM_ID: SYSTEM_CARD}
        self.hidden = friends.hidden(uid)  # blocked either way

    def visible(self, comments: list[dict]) -> list[dict]:
        """Without blocked people, and without the replies under them."""
        gone: set[str] = set()
        kept = []
        for c in sorted(comments, key=lambda c: c["at"]):
            if c["author_id"] in self.hidden or c["parent_id"] in gone:
                gone.add(c["id"])
            else:
                kept.append(c)
        return kept

    def card(self, uid: str) -> dict:
        if uid not in self._cards:
            self._cards[uid] = profiles.user_card(uid)
        return self._cards[uid]

    def _shape(self, item: dict, kind: str, keys: tuple[str, ...]) -> dict:
        out = {"id": item["id"], "kind": kind, "work_id": item["work_id"], "author_id": item["author_id"],
               "author": self.card(item["author_id"]), "at": item["at"], "chapter": item["chapter"],
               "score": score(item), "my_vote": item.get("votes", {}).get(self.uid, 0)}
        out.update({k: item[k] for k in keys if item.get(k) is not None})
        out = self.sealer.seal(out)
        out.pop("author_id")
        return out

    def post(self, post: dict, doc: dict) -> dict:
        out = self._shape(post, "post", ("title", "body", "flair", "chapter_raised_from", "audio_url", "transcript"))
        out["comments"] = len(self.visible([c for c in doc["comments"].values() if c["post_id"] == post["id"]]))
        return out

    def comment(self, c: dict) -> dict:
        out = self._shape(c, "comment", ("body", "chapter_raised_from", "book_id", "passage_start"))
        return {**out, "post_id": c["post_id"], "parent_id": c["parent_id"], "children": []}

    def tree(self, comments: list[dict]) -> list[dict]:
        nodes = {c["id"]: self.comment(c) for c in self.visible(comments)}
        roots = []
        for n in nodes.values():
            parent = nodes.get(n["parent_id"])
            (parent["children"] if parent else roots).append(n)
        return roots


# ---------- for other modules (social: unseal, report, favourites, public profiles) ----------

def get_item(item_id: str) -> dict | None:
    """The stored post or comment, unsealed, or None. For reports and moderation."""
    try:
        doc = doc_of(item_id)
    except LookupError:
        return None
    return doc["posts"].get(item_id) or doc["comments"].get(item_id)


def unsealed(uid: str, item_id: str) -> dict | None:
    """The full Post or Comment whatever the viewer's chapter (POST /social/unseal)."""
    item = get_item(item_id)
    if not item:
        return None
    view = View(uid)
    view.sealer.settings = {"global_off": True, "works_off": []}
    return view.post(item, doc_of(item_id)) if "title" in item else view.comment(item)


def posts_by(author_id: str, viewer_uid: str, limit: int = 20) -> list[dict]:
    view = View(viewer_uid)
    found = []
    for wid in catalog():
        doc = read(wid)
        found += [(p, doc) for p in doc["posts"].values() if p["author_id"] == author_id]
    found.sort(key=lambda x: -x[0]["at"])
    return [view.post(p, d) for p, d in found[:limit]]


# ---------- the 25-word cap on book text ----------

_book_words: dict[str, str] = {}


def _words_of(book_id: str) -> str:
    if book_id not in _book_words:
        book = store.get_book(book_id) or {"chapters": []}
        text = " ".join(s for c in book["chapters"] for p in c["passages"] for s in p["sentences"])
        _book_words[book_id] = " " + " ".join(re.findall(r"\w+", text.lower())) + " "
    return _book_words[book_id]


def cap_quotes(text: str, book_ids: list[str]) -> str:
    """Cut quoted spans, and unquoted word-for-word runs from the book, down to 25 words."""
    text = moderation.cap_quotes(text) or ""
    for book_id in book_ids:
        hay = _words_of(book_id)
        i = 0
        while True:
            tokens = list(re.finditer(r"\w+", text))
            if i + QUOTE_WORDS >= len(tokens):
                break

            def found(j: int) -> bool:  # tokens i..j appear in the book, in order
                return " " + " ".join(t.group().lower() for t in tokens[i:j + 1]) + " " in hay

            j = i + QUOTE_WORDS
            if found(j):
                while j + 1 < len(tokens) and found(j + 1):
                    j += 1
                text = text[:tokens[i + QUOTE_WORDS - 1].end()] + "…" + text[tokens[j].end():]
                i += QUOTE_WORDS
            else:
                i += 1
    return text


# ---------- audio and erasing ----------

def delete_audio(url: str) -> None:
    """Remove the recording behind a /social/audio/{id} link."""
    audio_id = url.rsplit("/", 1)[-1]
    db = store_social._db()
    if db is not None:
        db.social_audio.delete_one({"_id": audio_id})
    elif audio_id.isalnum():
        (store_social.DIR / "audio" / audio_id).unlink(missing_ok=True)
        store_social.delete("audio_meta", audio_id)


def erase(uid: str) -> None:
    """Remove a reader's posts, comments, votes and memberships (account erase, PRD 4.3)."""
    for work_id in catalog(max_age=0):
        if store.read_shared(KIND, code_of(work_id)) is None:
            continue

        def fn(doc: dict) -> None:
            for p in doc["posts"].values():
                if p["author_id"] == uid and p.get("audio_url"):
                    delete_audio(p["audio_url"])
            doc["posts"] = {k: p for k, p in doc["posts"].items() if p["author_id"] != uid}
            doc["comments"] = {k: c for k, c in doc["comments"].items()
                               if c["author_id"] != uid and (c["post_id"] is None or c["post_id"] in doc["posts"])}
            for item in [*doc["posts"].values(), *doc["comments"].values()]:
                item.get("votes", {}).pop(uid, None)
            doc["members"] = [m for m in doc["members"] if m != uid]

        mutate(work_id, fn)
