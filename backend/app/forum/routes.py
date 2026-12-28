"""Forum endpoints (backend/SOCIAL_API.md, "Forums")."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app import catalogue, you
from app import store as books
from app.forum import chapter_check
from app.forum import store as forum
from app.routes_reading import _run
from app.social import gifs, images, links, moderation, notices, profiles, spoilers, store_social, voice

router = APIRouter(prefix="/forum")
Verified = [Depends(you.require_verified)]  # anything other readers will see

PAGE = 20


class Attached(BaseModel):
    """What a post or a reply may carry, at most one of each (the picture and voice note are files)."""
    # a line of the book: the server checks it is there
    line: str = Field(default="", max_length=2000)
    line_book_id: str = Field(default="", max_length=64)
    line_position: int = Field(default=0, ge=0)
    book_gid: int | None = Field(default=None, ge=1)
    book_id: str = Field(default="", max_length=64)
    gif_id: str = Field(default="", max_length=64)
    alt: str = Field(default="", max_length=images.ALT_CHARS)


class PostIn(Attached):
    work_id: str = ""
    title: str = Field(default="", max_length=160)
    body: str = Field(default="", max_length=5000)
    flair: str = "discussion"
    chapter: int = Field(ge=0)


class CommentIn(Attached):
    body: str = Field(default="", max_length=2000)
    parent_id: str | None = None
    chapter: int = Field(default=0, ge=0)


class VoteIn(BaseModel):
    target_kind: str
    target_id: str
    value: int = Field(ge=-1, le=1)


def _may_publish(uid: str, kind: str) -> None:
    profiles.require_handle(uid)
    moderation.require_can_post(uid)
    moderation.rate_limit(uid, kind)


def _screen(work_id: str, text: str, floor: int) -> tuple[int, int | None, dict]:
    """Moderation, then the AI chapter check.
    -> (chapter to use, the author's chapter if it was raised, the moderation verdict)."""
    verdict = moderation.require_ok(text)
    last = forum.work(work_id)["chapters"] - 1
    floor = max(0, min(floor, last))
    found = floor if floor >= last or not text else chapter_check.furthest_chapter(work_id, text)
    return (found, floor, verdict) if found > floor else (floor, None, verdict)


def _book_card(data: Attached) -> dict | None:
    """A catalogue book, or a shelf book anyone may open. A private upload is never attached."""
    gid, book_id = data.book_gid, data.book_id
    if not (gid or book_id):
        return None
    if book_id:
        book = books.get_book(book_id) if book_id.isalnum() else None
        if not book or not links.public_classic(book):
            raise HTTPException(403, "Only books anyone can open can be attached.")
        gid = book.get("gutenberg_id")
    row = catalogue.by_id(gid) if gid else None
    if not (row or book_id):
        raise HTTPException(404, "That book isn't in the catalogue.")
    source = book if book_id else row
    return {"gutenberg_id": gid, "book_id": book_id or None, "title": source.get("title") or "",
            "author": source.get("author") or ""}


def _attach(uid: str, data: Attached, work_id: str, words: str, audio, photo: bytes | None,
            item_id: str) -> tuple[dict, dict]:
    """Check everything attached and read what has to be read, before anything is kept.
    -> (fields for the item, what `_keep` needs)"""
    w = forum.work(work_id)
    fields: dict = {}
    if data.gif_id:
        fields["gif"] = gifs.pick(data.gif_id)
    if card := _book_card(data):
        fields["book"] = card
    picture, seen = None, ""
    if photo is not None:
        moderation.require_sharing(uid)
        images.room_today(uid)
        picture = images.prepare(photo)
    transcript = None
    if audio:
        transcript = forum.cap_quotes(voice.transcribe(*audio, required=True)["text"][:5000], w["book_ids"])
    if picture:
        seen = images.read(picture[0], w["book_ids"])
        if seen is None:
            fields.update(hidden=True, checking=True)
    alt = forum.cap_quotes(data.alt.strip(), w["book_ids"]) if picture else ""
    return fields, {"picture": picture, "alt": alt, "audio": audio, "transcript": transcript,
                    "item": item_id, "uid": uid,
                    "screen": [x for x in (transcript, alt, seen) if x]}


def _keep(item: dict, kept: dict) -> None:
    """Store the files, now that the words have passed."""
    uid = kept["uid"]
    if audio := kept["audio"]:
        audio_id = store_social.put_audio(audio[0], audio[1], uid)
        store_social.put("post_audio", {"id": audio_id, "post_id": item["id"]})  # who may play it
        item["audio_url"] = f"/social/audio/{audio_id}"
        item["transcript"] = kept["transcript"]
    if kept["picture"]:
        item["picture"] = images.save(uid, kept["picture"], item["id"], kept["alt"])


def _after(verdict: dict, kind: str, item: dict) -> None:
    moderation.after(verdict, kind, item["id"])
    if item.get("checking"):
        moderation.queue_picture(item["id"])


# ---------- communities ----------

@router.get("/works")
def works(q: str = "", cursor: str | None = None, uid: str = Depends(you.user_id)) -> dict:
    forum.ensure_all()
    view = forum.View(uid)
    posts = store_social.group_count("forum_posts", "work_id")
    members: dict[str, set[str]] = {}
    for m in store_social.find("forum_members", fields=["work_id", "uid"]):
        members.setdefault(m["work_id"], set()).add(m["uid"])
    found = []
    for wid, w in forum.catalog().items():
        n, joined = posts.get(wid, 0), members.get(wid, set())
        if not (w["readers"] or n or joined):
            continue
        chapter = view.sealer.chapter(wid)
        # a private upload without an author is more likely a personal document: listed only to whoever has it
        if not (w["author"] or w["public_book_id"] or n or uid in w["readers"] or chapter is not None):
            continue
        if q and q.lower() not in f"{w['title']} {w['author'] or ''}".lower():
            continue
        count = forum.reader_count(w, joined, uid)
        key = [int(chapter is None), -n, -count, w["title"] or "", wid]
        found.append((key, w, {"members": count, "posts": n, "your_chapter": chapter}))
    found.sort(key=lambda x: x[0])
    if cursor:
        after = store_social.decode_cursor(cursor, (int, int, int, str, str))
        found = [x for x in found if x[0] > after]
    return {"works": [{"work": forum.work_card(w), **row} for _, w, row in found[:PAGE]],
            "next": store_social.encode_cursor(found[PAGE - 1][0]) if len(found) > PAGE else None}


@router.get("/works/{work_id}")
def community(work_id: str, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        w = forum.work(work_id)
        members = forum.members_of(work_id)
        view = forum.View(uid)
        mine = spoilers.books_of_work(uid, work_id)
        book = books.get_book((mine or w["book_ids"])[0])
        code = forum.code_of(work_id)
        counts = {p["id"]: p.get("comments", 0) for p in store_social.find(
            "forum_posts", {"work_id": work_id, "thread": {"$exists": True}}, fields=["comments"])}
        threads = []
        for c in book["chapters"]:
            n = c["index"]
            # a title ahead of the reader can give the plot away
            title = f"Chapter {n}" if view.sealer.sealed(work_id, n) else c["title"]
            threads.append({"chapter": n, "title": title, "comments": counts.get(f"{code}ch{n}", 0)})
        return {"work": forum.work_card(w), "members": forum.reader_count(w, members, uid),
                "posts": store_social.count("forum_posts", {"work_id": work_id}),
                "flairs": list(forum.FLAIRS), "joined": uid in members,
                "your_chapter": view.sealer.chapter(work_id), "chapter_threads": threads}

    return _run(go)


@router.post("/works/{work_id}/join", dependencies=Verified)
def join(work_id: str, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        forum.work(work_id)
        forum.join(work_id, uid)
        return {"joined": True}

    return _run(go)


@router.post("/works/{work_id}/leave", dependencies=Verified)
def leave(work_id: str, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        forum.work(work_id)
        forum.leave(work_id, uid)
        return {"joined": False}

    return _run(go)


ORDER = {"new": [("at", -1), ("id", -1)], "top": [("score", -1), ("at", -1), ("id", -1)],
         "hot": [("rank", -1), ("id", -1)]}


@router.get("/works/{work_id}/posts")
def posts(work_id: str, sort: str = Query("hot", pattern="^(hot|new|top)$"), flair: str | None = None,
          chapter: int | None = None, cursor: str | None = None, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        forum.work(work_id)
        forum.ensure_moved(forum.code_of(work_id))
        view = forum.View(uid)
        where = {"work_id": work_id, "listed": True, "author_id": {"$nin": sorted(view.hidden)},
                 **forum.visible_to(uid)}
        if flair:
            where["flair"] = {"$in": [flair, *forum.OLD_FLAIRS]} if flair == "discussion" else flair
        if chapter is not None:
            where["chapter"] = chapter
        rows, after = store_social.page("forum_posts", where, ORDER[sort], cursor, PAGE)
        view.prime(rows)
        return {"posts": [view.post(p) for p in rows], "next": after}

    return _run(go)


@router.get("/works/{work_id}/chapters/{n}")
def thread(work_id: str, n: int, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        post = forum.chapter_thread(work_id, n)
        return {"thread": forum.View(uid).post(post)}

    return _run(go)


# ---------- posts ----------

def _create_post(uid: str, data: PostIn, audio: tuple[bytes, str, str] | None, photo: bytes | None) -> dict:
    flair = "discussion" if data.flair in forum.OLD_FLAIRS else data.flair
    if flair not in forum.FLAIRS:
        raise HTTPException(400, f"flair must be one of {', '.join(forum.FLAIRS)}.")
    body, line, floor = data.body.strip(), None, data.chapter
    if data.line:
        data.work_id, line = links.line_post(uid, data.line_book_id, data.line_position, data.line,
                                             body or ("(voice)" if audio else ""))
        floor = max(floor, line["chapter"])
    w = forum.work(data.work_id)
    _may_publish(uid, "post")
    post_id = forum.new_id(data.work_id)
    fields, kept = _attach(uid, data, data.work_id, body, audio, photo, post_id)
    body = forum.cap_quotes(body or kept["transcript"] or "", w["book_ids"])
    title = forum.cap_quotes(data.title.strip(), w["book_ids"])
    if not (title or body or line or fields.get("gif") or fields.get("book") or kept["picture"]):
        raise HTTPException(400, "Write something first.")
    if not title:  # lists need a name for it: the first words, or what it carries
        words = body or (line or {}).get("text") or ""
        title = " ".join(words.split()[:10]) or (fields.get("book") or {}).get("title") \
            or ("A picture" if kept["picture"] else "A GIF")
        fields["untitled"] = True
    screened = [data.title.strip() and title, body, (line or {}).get("text") if body else None, *kept["screen"]]
    chapter, raised, verdict = _screen(data.work_id, "\n".join(dict.fromkeys(x for x in screened if x)), floor)
    post = {"id": post_id, "work_id": data.work_id, "author_id": uid, "at": time.time(),
            "title": title, "body": body, "flair": flair, "chapter": chapter, **fields}
    if raised is not None:
        post["chapter_raised_from"] = raised
    if line:
        post["line"] = line
    _keep(post, kept)

    post = forum.add_post(post)
    forum.join(data.work_id, uid)
    _after(verdict, "post", post)
    notices.add(forum.members_of(data.work_id), uid, "post", f"/post/{post['id']}")
    return forum.View(uid).post(post)


async def _read(request: Request, model: type[Attached]) -> tuple[Attached, tuple | None, bytes | None]:
    """JSON, or a multipart form with an optional `audio` and `picture`."""
    audio = photo = None
    try:
        if request.headers.get("content-type", "").startswith("multipart/"):
            form = await request.form()
            upload = form.get("audio")
            if isinstance(upload, UploadFile):
                audio = await voice.read(upload)
            pictures = [p for p in form.getlist("picture") if isinstance(p, UploadFile)]
            if len(pictures) > 1:
                raise HTTPException(400, "One picture at a time.")
            if pictures:
                photo = await pictures[0].read(images.MAX_BYTES + 1)
            data = model.model_validate({k: v for k, v in form.items() if isinstance(v, str) and v != ""})
        else:
            data = model.model_validate(await request.json())
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False, include_context=False))
    except ValueError:
        raise HTTPException(400, "Send JSON or a multipart form.")
    return data, audio, photo


@router.post("/posts", dependencies=Verified)
async def create_post(request: Request, uid: str = Depends(you.user_id)) -> dict:
    data, audio, photo = await _read(request, PostIn)
    return await run_in_threadpool(_run, _create_post, uid, data, audio, photo)


@router.get("/posts/{post_id}")
def get_post(post_id: str, cursor: str | None = None, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        post = forum.get_post(post_id)
        view = forum.View(uid)
        if not view.ok(post):
            raise HTTPException(404, "That post is gone.")
        where = {"post_id": post_id, "parent_id": None, "author_id": {"$nin": sorted(view.hidden)},
                 **forum.visible_to(uid)}
        roots, after = store_social.page("forum_comments", where, [("at", 1), ("id", 1)], cursor, PAGE)
        ids = [c["id"] for c in roots]
        replies = store_social.find("forum_comments", {"post_id": post_id, "root_id": {"$in": ids},
                                                       "parent_id": {"$ne": None}}) if ids else []
        view.prime([post])
        return {"post": view.post(post), "comments": view.tree(roots + replies), "next": after}

    return _run(go)


@router.delete("/posts/{post_id}")
def delete_post(post_id: str, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        post = forum.get_post(post_id)
        if post["author_id"] != uid:
            raise HTTPException(403, "Only the author can delete this.")
        forum.delete_post(post)
        return {"ok": True}

    return _run(go)


# ---------- comments ----------

def _create_comment(uid: str, work_id: str, data: CommentIn, floor: int, post_id: str | None,
                    where: dict | None = None, audio=None, photo: bytes | None = None) -> dict:
    w = forum.work(work_id)
    forum.ensure_moved(forum.code_of(work_id))
    parent = None
    if data.parent_id:
        parent = store_social.get("forum_comments", data.parent_id)
        same = parent and parent["work_id"] == work_id and parent["post_id"] == post_id and all(parent.get(k) == v for k, v in (where or {}).items())
        if not same:
            raise HTTPException(404, "That comment is gone.")
        floor = max(floor, parent["chapter"])  # a reply under a spoiler is about the spoiler
    body, line = data.body.strip(), None
    if data.line:
        line_work, line = links.line_post(uid, data.line_book_id, data.line_position, data.line,
                                          body or ("(voice)" if audio else ""))
        if line_work != work_id:
            raise HTTPException(400, "That line is from another book.")
        floor = max(floor, line["chapter"])
    _may_publish(uid, "comment")
    comment_id = forum.new_id(work_id)
    fields, kept = _attach(uid, data, work_id, body, audio, photo, comment_id)
    body = forum.cap_quotes(body or kept["transcript"] or "", w["book_ids"])
    if not (body or line or fields.get("gif") or fields.get("book") or kept["picture"]):
        raise HTTPException(400, "Write something first.")
    screened = [body, (line or {}).get("text") if body else None, *kept["screen"]]
    chapter, raised, verdict = _screen(work_id, "\n".join(dict.fromkeys(x for x in screened if x)),
                                       max(data.chapter, floor))
    comment = {"id": comment_id, "work_id": work_id, "post_id": post_id, "parent_id": data.parent_id,
               "author_id": uid, "at": time.time(), "body": body, "chapter": chapter, **fields, **(where or {})}
    if parent:
        comment["root_id"] = parent["root_id"]
    if raised is not None:
        comment["chapter_raised_from"] = raised
    if line:
        comment["line"] = line
    _keep(comment, kept)

    comment = forum.add_comment(comment)
    _after(verdict, "comment", comment)
    if post_id:
        url = f"/post/{post_id}#c-{comment_id}"
        replied = parent["author_id"] if parent else None
        if replied:
            notices.add(replied, uid, "reply", url)
        author = forum.get_post(post_id)["author_id"]
        if author != replied:
            notices.add(author, uid, "comment", url)
    return forum.View(uid).comment(comment)


@router.post("/posts/{post_id}/comments", dependencies=Verified)
async def create_comment(post_id: str, request: Request, uid: str = Depends(you.user_id)) -> dict:
    data, audio, photo = await _read(request, CommentIn)

    def go() -> dict:
        post = forum.get_post(post_id)
        if not forum.View(uid).ok(post):
            raise HTTPException(404, "That post is gone.")
        return _create_comment(uid, post["work_id"], data, post["chapter"], post_id, audio=audio, photo=photo)

    return await run_in_threadpool(_run, go)


@router.post("/vote", dependencies=Verified)
def vote(data: VoteIn, uid: str = Depends(you.user_id)) -> dict:
    if data.target_kind not in ("post", "comment"):
        raise HTTPException(400, "target_kind must be post or comment.")

    return _run(forum.vote, uid, data.target_kind, data.target_id, data.value)


# ---------- paragraph comments ----------

def _work_of(book_id: str) -> dict:
    w = spoilers.work_for_book(book_id)
    if not w:
        raise HTTPException(404, "Book not found.")
    return w


def _passage(book_id: str, passage_start: int) -> None:
    book = books.get_book(book_id) or {"chapters": []}
    if not any(p["start"] == passage_start for c in book["chapters"] for p in c["passages"]):
        raise HTTPException(404, "No paragraph starts there.")


@router.get("/paragraphs")
def paragraph_counts(book_id: str, chapter: int = Query(ge=0), page: int | None = None,
                     uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        work_id = _work_of(book_id)["work_id"]
        chapters = books.get_book(book_id)["chapters"]
        if chapter >= len(chapters):
            raise HTTPException(404, "Chapter not found.")
        ch = chapters[chapter]
        if page is not None and not 0 <= page < len(ch["pages"]):
            raise HTTPException(404, "Page not found.")
        passages = ch["passages"] if page is None else [ch["passages"][i] for i in ch["pages"][page]]
        starts = {p["start"] for p in passages}
        view = forum.View(uid)
        who: dict[str, set] = {}  # "N readers stopped here" counts people, not comments
        forum.ensure_moved(forum.code_of(work_id))
        for c in view.visible(store_social.find("forum_comments", {
                "work_id": work_id, "book_id": book_id, "passage_start": {"$in": sorted(starts)}})):
            if not view.sealer.sealed(work_id, c["chapter"], c["author_id"]):
                who.setdefault(str(c["passage_start"]), set()).add(c["author_id"])
        return {"counts": {k: len(v) for k, v in who.items()}}

    return _run(go)


@router.get("/paragraphs/{book_id}/{passage_start}")
def paragraph_comments(book_id: str, passage_start: int, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        work_id = _work_of(book_id)["work_id"]
        forum.ensure_moved(forum.code_of(work_id))
        return {"comments": forum.View(uid).tree(store_social.find(
            "forum_comments", {"work_id": work_id, "book_id": book_id, "passage_start": passage_start}))}

    return _run(go)


@router.post("/paragraphs/{book_id}/{passage_start}", dependencies=Verified)
def paragraph_comment(book_id: str, passage_start: int, data: CommentIn, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        work_id = _work_of(book_id)["work_id"]
        _passage(book_id, passage_start)
        floor = spoilers.chapter_of(book_id, passage_start)
        words = CommentIn(body=data.body, parent_id=data.parent_id, chapter=data.chapter)  # words only here
        return _create_comment(uid, work_id, words, floor, None,
                               {"book_id": book_id, "passage_start": passage_start})

    return _run(go)
