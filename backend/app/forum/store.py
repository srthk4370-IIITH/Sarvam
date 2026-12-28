"""Forum data, one row per thing (app.social.store_social):

    forum_posts     score, up, down, comments (count), rank ("hot", fixed when the score changes), listed
    forum_comments  post_id, parent_id, root_id (the top-level comment it hangs under)
    forum_votes     id "target:uid"
    forum_members   id "work_id:uid"
    readers         id "book_id:uid", who has opened which book

Post and comment ids start with the work's 16-character code. A paragraph comment has post_id None and
carries book_id + passage_start. Until scripts/migrate_social.py has run, a work may still be in the old
shared document (kind "forum"); it is moved the first time it is asked for, and the document is kept.
"""

from __future__ import annotations

import hashlib
import math
import re
import threading
import time
import uuid
from typing import Callable

from app import store, you
from app.social import friends, moderation, profiles, spoilers
from app.social import store_social as db

KIND = "forum"  # the old shared documents
FLAIRS = ("discussion", "theory", "question", "review")  # the labels
OLD_FLAIRS = ("fan_take", "meme")  # stored posts keep them; they read as "discussion"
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


def _book_facts() -> list[dict]:
    """Title, author, genre and chapter count of every stored book, without loading its text."""
    mongo = getattr(store.backend, "db", None)
    if mongo is not None:
        return list(mongo.books.aggregate([{"$project": {
            "title": 1, "author": 1, "public": 1, "genre": 1, "chapters": {"$size": {"$ifNull": ["$chapters", []]}}}}]))
    return [{"_id": b["id"], "title": b.get("title"), "author": b.get("author"), "public": b.get("public"),
             "genre": b.get("genre"), "chapters": len(b.get("chapters") or [])} for b in store.iter_books()]


def reader_opened(uid: str, book_id: str) -> None:
    db.insert_new("readers", {"id": f"{book_id}:{uid}", "uid": uid, "book_id": book_id})


def rebuild_readers() -> int:
    """Fill `readers` from every user record. For data from before it; safe to run again."""
    n = 0
    for uid in store.user_ids():
        try:
            books = you.load_user(uid).get("books") or {}
        except Exception:  # a stray file whose name is no user id
            continue
        for book_id in books:
            reader_opened(uid, book_id)
            n += 1
    db.put("meta", {"id": "readers", "at": time.time()})
    return n


def catalog(max_age: float = 30) -> dict[str, dict]:
    """{work_id: {work_id, title, author, chapters, book_ids, public_book_id, genre, readers: {uid}}}"""
    global _catalog
    with _catalog_lock:
        at, works = _catalog
        if time.time() - at < max_age:
            return works
        works, by_book = {}, {}
        for s in sorted(_book_facts(), key=lambda b: str(b["_id"])):
            wid = spoilers.work_id_for(s.get("title") or "", s.get("author"))
            w = works.setdefault(wid, {"work_id": wid, "title": s.get("title"), "author": s.get("author"), "chapters": 0,
                                       "book_ids": [], "public_book_id": None, "genre": None, "readers": set()})
            w["book_ids"].append(s["_id"])
            by_book[s["_id"]] = wid
            w["chapters"] = max(w["chapters"], s.get("chapters") or 0)
            if s.get("public"):
                w["public_book_id"] = s["_id"]
            if isinstance(s.get("genre"), dict):
                w["genre"] = s["genre"].get("primary")
        if not db.get("meta", "readers"):
            rebuild_readers()
        for r in db.find("readers", fields=["uid", "book_id"]):
            if r["book_id"] in by_book:
                works[by_book[r["book_id"]]]["readers"].add(r["uid"])
        _catalog = (time.time(), works)
        return works


def reader_count(w: dict, members: set[str], uid: str) -> int:
    """One count for every screen: everyone who opened the book or joined its room, the current reader included."""
    mine = {uid} if spoilers.books_of_work(uid, w["work_id"]) else set()
    return len(w["readers"] | members | mine)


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


# ---------- moving the old documents ----------

_moved: set[tuple] = set()  # (where the data lives, code) already looked at


def _seen(code: str) -> tuple:
    return id(store.backend), str(db.DIR), code


def _rank(score: int, at: float) -> float:
    """Reddit's "hot": newer beats older by itself and ten times the votes is worth 12.5 hours,
    so nothing has to be recomputed on read and the value can be indexed."""
    order = math.log10(max(abs(score), 1))
    return round((order if score >= 0 else -order) + (at - 1_700_000_000) / 45_000, 7)


def _tally(votes: dict) -> dict:
    up = sum(1 for v in votes.values() if v > 0)
    down = sum(1 for v in votes.values() if v < 0)
    return {"up": up, "down": down, "score": up - down}


def old_rows(doc: dict) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """(posts, comments, votes, members) rows for one old document."""
    work_id = doc["work_id"]
    comments, votes = doc.get("comments") or {}, []

    def take(item: dict) -> dict:
        had = item.get("votes") or {}
        votes.extend({"id": f"{item['id']}:{u}", "target": item["id"], "uid": u, "value": v}
                     for u, v in had.items() if v)
        return {**{k: v for k, v in item.items() if k != "votes"}, **_tally(had)}

    def root(c: dict) -> str:
        seen = set()
        while c.get("parent_id") in comments and c["id"] not in seen:
            seen.add(c["id"])
            c = comments[c["parent_id"]]
        return c["id"]

    posts = []
    for p in (doc.get("posts") or {}).values():
        row = take(p)
        under = [c for c in comments.values() if c.get("post_id") == p["id"]]
        row.update(comments=len(under), listed="thread" not in p or bool(under),
                   last_at=max([p["at"], *(c["at"] for c in under)]), rank=_rank(row["score"], p["at"]))
        posts.append(row)
    rows = [{**take(c), "root_id": root(c), "parent_id": c.get("parent_id") if c.get("parent_id") in comments else None}
            for c in comments.values()]
    members = [{"id": f"{work_id}:{u}", "work_id": work_id, "uid": u} for u in doc.get("members") or []]
    return posts, rows, votes, members


def ensure_moved(code: str) -> bool:
    """Move this work's old document into the collections, once. Rows already there are left as they are."""
    if _seen(code) in _moved:
        return False
    with you._lock(f"{KIND}:{code}"):
        moved = False
        if not db.get("forum_moved", code):
            doc = store.read_shared(KIND, code)
            if doc is None:  # nothing old, and nothing writes the old shape any more
                _moved.add(_seen(code))
                return False
            posts, comments, votes, members = old_rows(doc)
            for coll, rows in (("forum_votes", votes), ("forum_members", members), ("forum_comments", comments),
                               ("forum_posts", posts)):
                for row in rows:
                    db.insert_new(coll, row)
            db.put("forum_moved", {"id": code, "at": time.time()})
            moved = True
        _moved.add(_seen(code))
        return moved


def ensure_all() -> None:
    """For questions across every work (the works list, a reader's posts, account erase)."""
    if _seen("*") in _moved:
        return
    for code in store.shared_codes(KIND):
        ensure_moved(code)
    _moved.add(_seen("*"))


def _scrub(code: str, gone: Callable[[dict], bool]) -> None:
    """Take deleted things out of the old document too, so that no copy of them stays behind."""
    with you._lock(f"{KIND}:{code}"):
        doc = store.read_shared(KIND, code)
        if not doc:
            return
        posts = {k: p for k, p in doc["posts"].items() if not gone(p)}
        comments = {k: c for k, c in doc["comments"].items()
                    if not gone(c) and (c.get("post_id") is None or c["post_id"] in posts)}
        store.write_shared(KIND, code, {**doc, "posts": posts, "comments": comments})


# ---------- reading ----------

def visible_to(uid: str) -> dict:
    """The query part that keeps reported items to their author."""
    return {"$or": [{"hidden": {"$ne": True}}, {"author_id": uid}]}


def _need_code(item_id: str) -> str:
    if not re.fullmatch(r"[a-f0-9]{16}[a-z0-9]{1,12}", item_id or ""):
        raise LookupError("Not found.")
    ensure_moved(item_id[:16])
    return item_id[:16]


def get_post(post_id: str) -> dict:
    _need_code(post_id)
    post = db.get("forum_posts", post_id)
    if not post:
        raise LookupError("That post is gone.")
    return post


def get_comment(comment_id: str) -> dict | None:
    _need_code(comment_id)
    return db.get("forum_comments", comment_id)


def members_of(work_id: str) -> set[str]:
    ensure_moved(code_of(work_id))
    return {m["uid"] for m in db.find("forum_members", {"work_id": work_id}, fields=["uid"])}


# ---------- writing ----------

def join(work_id: str, uid: str) -> None:
    ensure_moved(code_of(work_id))
    db.insert_new("forum_members", {"id": f"{work_id}:{uid}", "work_id": work_id, "uid": uid})


def leave(work_id: str, uid: str) -> None:
    ensure_moved(code_of(work_id))
    db.delete("forum_members", f"{work_id}:{uid}")


def add_post(post: dict) -> dict:
    ensure_moved(code_of(post["work_id"]))
    post = {"score": 0, "up": 0, "down": 0, "comments": 0, "listed": True, "last_at": post["at"],
            "rank": _rank(0, post["at"]), **post}
    db.put("forum_posts", post)
    return post


def add_comment(comment: dict) -> dict:
    ensure_moved(code_of(comment["work_id"]))
    comment = {"score": 0, "up": 0, "down": 0, "root_id": comment["id"], **comment}
    if comment["post_id"] and not (db.get("forum_posts", comment["post_id"]) if comment.get("checking") else
                                   _count_reply(comment)):
        raise LookupError("That post is gone.")
    db.put("forum_comments", comment)
    return comment


def _count_reply(comment: dict) -> dict | None:
    return db.change("forum_posts", comment["post_id"], inc={"comments": 1},
                     set={"listed": True, "last_at": comment["at"]})


def vote(uid: str, kind: str, item_id: str, value: int) -> dict:
    """One row per reader and item; the item's counts move by the difference, atomically."""
    _need_code(item_id)
    coll = f"forum_{kind}s"
    item = db.get(coll, item_id)
    if not item:
        raise LookupError("Not found.")
    key = f"{item_id}:{uid}"
    old = db.swap("forum_votes", key, {"id": key, "target": item_id, "uid": uid, "value": value} if value else None)
    was = old["value"] if old else 0
    if was != value:
        item = _move_score(coll, item_id, was, value) or item
    return {"score": item["score"], "my_vote": value}


def _move_score(coll: str, item_id: str, was: int, value: int) -> dict | None:
    item = db.change(coll, item_id, inc={"score": value - was, "up": (value > 0) - (was > 0),
                                         "down": (value < 0) - (was < 0)})
    if item and coll == "forum_posts":  # only while the score is still this one; else the later vote sets it
        db.change(coll, item_id, set={"rank": _rank(item["score"], item["at"])}, where={"score": item["score"]})
    return item


def drop_media(item: dict) -> None:
    """The recording and picture of a post or comment that is going."""
    from app.social import images

    if item.get("audio_url"):
        delete_audio(item["audio_url"])
        db.delete("post_audio", item["audio_url"].rsplit("/", 1)[-1])
    if item.get("picture"):
        images.forget(item["picture"]["id"])


def delete_post(post: dict) -> None:
    replies = db.find("forum_comments", {"post_id": post["id"]})
    under = [c["id"] for c in replies]
    for item in (post, *replies):
        drop_media(item)
    db.delete_where("forum_votes", {"target": {"$in": [post["id"], *under]}})
    db.delete_where("forum_comments", {"post_id": post["id"]})
    db.delete("forum_posts", post["id"])
    _scrub(post["id"][:16], lambda item: item["id"] == post["id"])


def hide(item_id: str) -> None:
    """Reported or refused on a second look: only the author sees it from now on."""
    try:
        _need_code(item_id)
    except LookupError:
        return
    if db.change("forum_posts", item_id, set={"hidden": True, "checking": False}):
        return
    if db.change("forum_comments", item_id, set={"checking": False}, where={"checking": True}):
        return  # never counted, never shown
    comment = db.change("forum_comments", item_id, set={"hidden": True}, where={"hidden": {"$ne": True}})
    if comment and comment["post_id"]:
        db.change("forum_posts", comment["post_id"], inc={"comments": -1})


def refuse(item_id: str) -> None:
    """A second look said no: the author is told, nobody else ever sees it."""
    for coll in ("forum_posts", "forum_comments"):
        db.change(coll, item_id, set={"refused": True, "checking": False}, where={"checking": True})


def release(item_id: str, chapter: int) -> None:
    """A checked picture: show what was waiting. Nothing a report has hidden since comes back."""
    shown = {"hidden": False, "checking": False, "chapter": chapter}
    if db.change("forum_posts", item_id, set=shown, where={"checking": True}):
        return
    comment = db.change("forum_comments", item_id, set=shown, where={"checking": True})
    if comment and comment["post_id"]:
        _count_reply(comment)


def chapter_thread(work_id: str, n: int) -> dict:
    """The thread for chapter n, made the first time someone opens it."""
    w = work(work_id)
    if not 0 <= n < w["chapters"]:
        raise LookupError("That chapter isn't in this book.")
    ensure_moved(code_of(work_id))
    pid = f"{code_of(work_id)}ch{n}"
    post = db.get("forum_posts", pid)
    if post:
        return post
    at = time.time()
    db.insert_new("forum_posts", {
        "id": pid, "work_id": work_id, "author_id": SYSTEM_ID, "at": at, "title": f"Chapter {n}: discussion",
        "body": "What stayed with you from this chapter?", "flair": "discussion", "chapter": n, "thread": n,
        "score": 0, "up": 0, "down": 0, "comments": 0, "listed": False, "last_at": at, "rank": _rank(0, at)})
    return db.get("forum_posts", pid)


# ---------- shapes ----------

class View:
    """Shapes stored items for one viewer: cards, votes, sealing."""

    def __init__(self, uid: str) -> None:
        self.uid = uid
        self.sealer = spoilers.Sealer(uid)
        self._cards: dict[str, dict] = {SYSTEM_ID: SYSTEM_CARD}
        self._votes: dict[str, int] = {}
        self._asked: set[str] = set()
        self.hidden = friends.hidden(uid)  # blocked either way

    def prime(self, items: list[dict]) -> None:
        """Cards and the viewer's votes for a whole list, one query each."""
        new = [i for i in items if i["id"] not in self._asked]
        if not new:
            return
        ids = [i["id"] for i in new]
        self._asked.update(ids)
        self._votes.update({v["target"]: v["value"] for v in
                            db.find("forum_votes", {"uid": self.uid, "target": {"$in": ids}})})
        self._cards.update(profiles.cards({i["author_id"] for i in new} - self._cards.keys()))

    def ok(self, item: dict) -> bool:
        """Not from someone blocked, and not hidden by reports (the author still sees their own)."""
        return item["author_id"] not in self.hidden and (not item.get("hidden") or item["author_id"] == self.uid)

    def visible(self, comments: list[dict]) -> list[dict]:
        """Without blocked people and hidden comments, and without the replies under them."""
        gone: set[str] = set()
        kept = []
        for c in sorted(comments, key=lambda c: c["at"]):
            if not self.ok(c) or c["parent_id"] in gone:
                gone.add(c["id"])
            else:
                kept.append(c)
        return kept

    def card(self, uid: str) -> dict:
        if uid not in self._cards:
            self._cards[uid] = profiles.user_card(uid)
        return self._cards[uid]

    def _shape(self, item: dict, kind: str, keys: tuple[str, ...]) -> dict:
        self.prime([item])
        out = {"id": item["id"], "kind": kind, "work_id": item["work_id"], "author_id": item["author_id"],
               "author": self.card(item["author_id"]), "at": item["at"], "chapter": item["chapter"],
               "score": item.get("score", 0), "my_vote": self._votes.get(item["id"], 0)}
        out.update({k: item[k] for k in keys if item.get(k) is not None})
        out.update(self._attached(item))
        out = self.sealer.seal(out)
        out.pop("author_id")
        return out

    def _attached(self, item: dict) -> dict:
        from app.social import gifs, images

        out = {}
        if isinstance(item.get("line"), dict):  # old line posts hold True here, the quote being in the body
            out["line"] = {**item["line"], "work_id": item["work_id"]}
        if item.get("book"):
            out["book"] = item["book"]
        if item.get("gif"):
            out["gif"] = gifs.shape(item["gif"])
        if item.get("picture"):
            p = item["picture"]
            out["picture"] = {"url": images.PREFIX + p["id"], "w": p["w"], "h": p["h"], "alt": p.get("alt") or ""}
        return out

    def post(self, post: dict) -> dict:
        out = self._shape(post, "post", ("title", "body", "flair", "chapter_raised_from", "audio_url", "transcript",
                                         "untitled", "checking", "refused"))
        if out.get("flair") in OLD_FLAIRS:
            out["flair"] = "discussion"
        n = post.get("comments", 0)
        if n and self.hidden and db.count("forum_comments",
                                          {"post_id": post["id"], "author_id": {"$in": sorted(self.hidden)}}):
            n = len(self.visible(db.find("forum_comments", {"post_id": post["id"]})))
        out["comments"] = n
        return out

    def comment(self, c: dict) -> dict:
        out = self._shape(c, "comment", ("body", "chapter_raised_from", "book_id", "passage_start", "audio_url",
                                         "transcript", "checking", "refused"))
        return {**out, "post_id": c["post_id"], "parent_id": c["parent_id"], "children": []}

    def tree(self, comments: list[dict]) -> list[dict]:
        seen = self.visible(comments)
        self.prime(seen)
        nodes = {c["id"]: self.comment(c) for c in seen}
        roots = []
        for n in nodes.values():
            parent = nodes.get(n["parent_id"])
            (parent["children"] if parent else roots).append(n)
        return roots


# ---------- for other modules (social: unseal, report, favourites, public profiles) ----------

def get_item(item_id: str) -> dict | None:
    """The stored post or comment, unsealed, or None. For reports and moderation."""
    try:
        _need_code(item_id)
    except LookupError:
        return None
    return db.get("forum_posts", item_id) or db.get("forum_comments", item_id)


def unsealed(uid: str, item_id: str) -> dict | None:
    """The full Post or Comment whatever the viewer's chapter (POST /social/unseal)."""
    item = get_item(item_id)
    if not item:
        return None
    view = View(uid)
    view.sealer.settings = {"global_off": True, "works_off": []}
    return view.post(item) if "title" in item else view.comment(item)


def posts_by(author_id: str, viewer_uid: str, limit: int = 20) -> list[dict]:
    ensure_all()
    view = View(viewer_uid)
    found = db.find("forum_posts", {"author_id": author_id, **visible_to(viewer_uid)}, desc=True, limit=limit)
    view.prime(found)
    return [view.post(p) for p in found]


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


def holds_book_text(text: str, book_ids: list[str]) -> bool:
    """More than 25 words in a row, word for word from one of these books."""
    words = re.findall(r"\w+", text.lower())
    runs = [" " + " ".join(words[i:i + QUOTE_WORDS + 1]) + " " for i in range(len(words) - QUOTE_WORDS)]
    return any(run in _words_of(book_id) for book_id in book_ids for run in runs)


# ---------- audio and erasing ----------

def delete_audio(url: str) -> None:
    """Remove the recording behind a /social/audio/{id} link."""
    audio_id = url.rsplit("/", 1)[-1]
    mongo = db._db()
    if mongo is not None:
        mongo.social_audio.delete_one({"_id": audio_id})
    elif audio_id.isalnum():
        (db.DIR / "audio" / audio_id).unlink(missing_ok=True)
        db.delete("audio_meta", audio_id)


def _reroot(post_id: str) -> None:
    """After comments vanish: replies to them become top-level, and the post's count is taken again."""
    rows = {c["id"]: c for c in db.find("forum_comments", {"post_id": post_id})}
    for c in rows.values():
        if c["parent_id"] and c["parent_id"] not in rows:
            c["parent_id"] = None
    for c in rows.values():
        top = c
        while top["parent_id"]:
            top = rows[top["parent_id"]]
        db.change("forum_comments", c["id"], set={"parent_id": c["parent_id"], "root_id": top["id"]})
    post = db.get("forum_posts", post_id)
    if post:
        db.change("forum_posts", post_id, set={"comments": sum(1 for c in rows.values() if not c.get("hidden")),
                                               "listed": "thread" not in post or bool(rows)})


def erase(uid: str) -> None:
    """Remove a reader's posts, comments, votes and memberships (account erase, PRD 4.3)."""
    ensure_all()
    for post in db.find("forum_posts", {"author_id": uid}):
        delete_post(post)
    mine = db.find("forum_comments", {"author_id": uid})
    db.delete_where("forum_votes", {"target": {"$in": [c["id"] for c in mine]}})
    for c in mine:
        drop_media(c)
    db.delete_where("forum_comments", {"author_id": uid})
    db.delete_where("picture_uploads", {"uid": uid})
    for post_id in {c["post_id"] for c in mine if c["post_id"]}:
        _reroot(post_id)
    for v in db.find("forum_votes", {"uid": uid}):
        for coll in ("forum_posts", "forum_comments"):
            _move_score(coll, v["target"], v["value"], 0)
    db.delete_where("forum_votes", {"uid": uid})
    db.delete_where("forum_members", {"uid": uid})
    db.delete_where("readers", {"uid": uid})
    for code in store.shared_codes(KIND):
        with you._lock(f"{KIND}:{code}"):
            doc = store.read_shared(KIND, code) or {}
            if doc.get("members") is not None:
                doc["members"] = [m for m in doc["members"] if m != uid]
                for item in [*doc["posts"].values(), *doc["comments"].values()]:
                    item.get("votes", {}).pop(uid, None)
                store.write_shared(KIND, code, doc)
        _scrub(code, lambda item: item["author_id"] == uid)
