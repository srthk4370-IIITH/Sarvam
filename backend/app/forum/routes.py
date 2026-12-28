"""Forum endpoints (backend/SOCIAL_API.md, "Forums")."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from app import store as books
from app import you
from app.forum import chapter_check
from app.forum import store as forum
from app.routes_reading import _run
from app.social import moderation, profiles, spoilers, store_social, voice

router = APIRouter(prefix="/forum")
Verified = [Depends(you.require_verified)]  # anything other readers will see

PAGE = 20


class PostIn(BaseModel):
    work_id: str = ""
    # a post that quotes a line: the server checks the quote and writes the body around it
    line: str = Field(default="", max_length=2000)
    line_book_id: str = Field(default="", max_length=64)
    line_position: int = Field(default=0, ge=0)
    title: str = Field(default="", max_length=160)
    body: str = Field(default="", max_length=5000)
    flair: str = "discussion"
    chapter: int = Field(ge=0)


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=2000)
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
    found = floor if floor >= last else chapter_check.furthest_chapter(work_id, text)
    return (found, floor, verdict) if found > floor else (floor, None, verdict)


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
            where["flair"] = flair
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

def _create_post(uid: str, data: PostIn, audio: tuple[bytes, str, str] | None) -> dict:
    if data.flair not in forum.FLAIRS:
        raise HTTPException(400, f"flair must be one of {', '.join(forum.FLAIRS)}.")
    quoted = ""
    if data.line:
        from app.social import links

        data.work_id, quoted = links.line_post(uid, data.line_book_id, data.line_position, data.line,
                                               data.body or ("(voice)" if audio else ""))
    w = forum.work(data.work_id)
    _may_publish(uid, "post")
    body, transcript = data.body.strip(), None
    if audio:
        heard = voice.transcribe(*audio, required=True)["text"][:5000]
        transcript = forum.cap_quotes(heard, w["book_ids"])
        body = body or transcript
    if data.line:  # the quote first, then their own words
        body = f"{quoted.split(chr(10))[0]}\n\n{body}" if body else quoted
    title = data.title.strip() or (" ".join(body.split()[:10]) if audio or data.line else "")
    if not title:
        raise HTTPException(400, "A post needs a title.")
    body = forum.cap_quotes(body, w["book_ids"])
    title = forum.cap_quotes(title, w["book_ids"])
    chapter, raised, verdict = _screen(data.work_id, "\n".join(dict.fromkeys(x for x in (title, body, transcript) if x)),
                                       data.chapter)
    post = {"id": forum.new_id(data.work_id), "work_id": data.work_id, "author_id": uid, "at": time.time(),
            "title": title, "body": body, "flair": data.flair, "chapter": chapter}
    if raised is not None:
        post["chapter_raised_from"] = raised
    if data.line:
        post["line"] = True  # counted against the daily limit
    if audio:
        audio_id = store_social.put_audio(audio[0], audio[1], uid)
        store_social.put("post_audio", {"id": audio_id, "post_id": post["id"]})  # who may play it
        post["audio_url"] = f"/social/audio/{audio_id}"
        post["transcript"] = transcript

    post = forum.add_post(post)
    forum.join(data.work_id, uid)
    moderation.after(verdict, "post", post["id"])
    return forum.View(uid).post(post)


@router.post("/posts", dependencies=Verified)
async def create_post(request: Request, uid: str = Depends(you.user_id)) -> dict:
    audio = None
    try:
        if request.headers.get("content-type", "").startswith("multipart/"):
            form = await request.form()
            upload = form.get("audio")
            if isinstance(upload, UploadFile):
                audio = await voice.read(upload)
            data = PostIn.model_validate({k: v for k, v in form.items() if k != "audio"})
        else:
            data = PostIn.model_validate(await request.json())
    except ValidationError as e:
        raise HTTPException(422, e.errors(include_url=False, include_context=False))
    except ValueError:
        raise HTTPException(400, "Send JSON or a multipart form.")
    return await run_in_threadpool(_run, _create_post, uid, data, audio)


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
                    where: dict | None = None) -> dict:
    w = forum.work(work_id)
    forum.ensure_moved(forum.code_of(work_id))
    parent = None
    if data.parent_id:
        parent = store_social.get("forum_comments", data.parent_id)
        same = parent and parent["work_id"] == work_id and parent["post_id"] == post_id and all(parent.get(k) == v for k, v in (where or {}).items())
        if not same:
            raise HTTPException(404, "That comment is gone.")
        floor = max(floor, parent["chapter"])  # a reply under a spoiler is about the spoiler
    _may_publish(uid, "comment")
    body = forum.cap_quotes(data.body.strip(), w["book_ids"])
    if not body:
        raise HTTPException(400, "Write something first.")
    chapter, raised, verdict = _screen(work_id, body, max(data.chapter, floor))
    comment = {"id": forum.new_id(work_id), "work_id": work_id, "post_id": post_id, "parent_id": data.parent_id,
               "author_id": uid, "at": time.time(), "body": body, "chapter": chapter, **(where or {})}
    if parent:
        comment["root_id"] = parent["root_id"]
    if raised is not None:
        comment["chapter_raised_from"] = raised

    comment = forum.add_comment(comment)
    moderation.after(verdict, "comment", comment["id"])
    return forum.View(uid).comment(comment)


@router.post("/posts/{post_id}/comments", dependencies=Verified)
def create_comment(post_id: str, data: CommentIn, uid: str = Depends(you.user_id)) -> dict:
    def go() -> dict:
        post = forum.get_post(post_id)
        return _create_comment(uid, post["work_id"], data, post["chapter"], post_id)

    return _run(go)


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
        return _create_comment(uid, work_id, data, floor, None,
                               {"book_id": book_id, "passage_start": passage_start})

    return _run(go)
