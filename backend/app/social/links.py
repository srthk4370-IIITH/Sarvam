"""Public line links: one line from a book, with a message and a voice note, readable without an account.

The public reply carries the quote, the book's title and author, the chapter number and the sender's
first name. Nothing else about the sender or the book.
"""

from __future__ import annotations

import functools
import io
import re
import secrets
import time
import wave

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError

from app import access, reading, store, you, you_social
from app.social import books, moderation, profiles, spoilers, store_social as db, voice

router = APIRouter()
User = Depends(you.user_id)

WORDS_UPLOAD = 25
WORDS_CLASSIC = 60
MESSAGE_LIMIT = 300
VOICE_SECONDS = 60
HIDE_AFTER = 2  # distinct readers reporting it
LINE_POSTS_A_DAY = 5
GONE = "This line is no longer here."
_CODE = re.compile(r"^[A-Za-z0-9_-]{16,64}$")
_HEADERS = {"X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=60"}
moderation.LIMITS.setdefault("link", 20)


def public_classic(book: dict) -> bool:
    return bool(book.get("public")) or (not book.get("owner") and access._known_classic(book))


def _flat(s: str) -> str:
    return " ".join(re.sub(r"[^\w]+", " ", (s or "").replace("_", "")).lower().split())


def checked_quote(book_id: str, position: int, text: str) -> tuple[dict, str, bool]:
    """(book, the quote cut to its limit, is a public classic). Refuses a line the reader can't open or
    that isn't in the book at that position."""
    book = store.get_book(book_id) if book_id.isalnum() else None
    if not book or not access.can_read(book):
        raise HTTPException(404, "Book not found.")
    classic = public_classic(book)
    text = " ".join((text or "").replace("_", "").split()).strip(' "“”…')
    wanted = _flat(text)
    if not wanted:
        raise HTTPException(400, "Pick a line first.")
    for ch in book.get("chapters") or []:
        rows = [(p["start"] + i, s) for p in ch.get("passages") or [] for i, s in enumerate(p["sentences"])]
        at = next((n for n, (pos, _) in enumerate(rows) if pos == position), None)
        if at is None:
            continue
        here = _flat(" ".join(s for _, s in rows[at:at + 12]))
        found = f" {here} ".find(f" {wanted} ")
        if 0 <= found <= len(_flat(rows[at][1])):
            return book, moderation.cap_words(text, WORDS_CLASSIC if classic else WORDS_UPLOAD), classic
    raise HTTPException(422, "That line isn't in the book at this place.")


def _wav_seconds(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data)) as w:
            return w.getnframes() / w.getframerate()
    except (wave.Error, EOFError, ZeroDivisionError):
        raise HTTPException(400, "That isn't an audio recording we can read.")


def create(uid: str, book_id: str, position: int, text: str, message: str,
           audio: tuple[bytes, str, str] | None) -> dict:
    profiles.require_handle(uid)
    moderation.require_can_post(uid)
    moderation.require_sharing(uid)
    book, quote, classic = checked_quote(book_id, position, text)
    message = (message or "").strip()
    if len(message) > MESSAGE_LIMIT:
        raise HTTPException(400, f"Keep the message under {MESSAGE_LIMIT} characters.")
    if audio and _wav_seconds(audio[0]) > VOICE_SECONDS + 1:
        raise HTTPException(413, "Voice notes on a link can be one minute at most.")
    moderation.rate_limit(uid, "link")
    said = voice.transcribe(*audio, required=True)["text"] if audio else None
    verdict = moderation.require_ok(message, said)

    index = next((t.get("index", 0) for t in reversed(book.get("chapters") or []) if t.get("start", 0) <= position), 0)
    number = max(1, index - reading.story_start_chapter(book) + 1)
    story = (book.get("genre") or {}).get("primary", "fiction") in ("fiction", "children")
    link = {"id": secrets.token_urlsafe(16), "author_id": uid, "at": time.time(), "book_id": book_id,
            "position": position, "text": quote, "message": message, "chapter": number,
            "spoiler": story and number > 3, "classic": classic, "title": book.get("title") or "",
            "author": book.get("author") or "", "reports": [],
            "audio_id": db.put_audio(audio[0], audio[1], uid) if audio else None}
    db.put("links", link)
    moderation.after(verdict, "link", link["id"])  # judged later if the judge was away
    return _mine(link)


def _mine(link: dict) -> dict:
    return {"code": link["id"], "url": f"/l/{link['id']}", "quote": link["text"], "title": link["title"],
            "message": link["message"], "voice": bool(link.get("audio_id")), "at": link["at"],
            "hidden": bool(link.get("hidden")) or len(link.get("reports") or []) >= HIDE_AFTER}


def _live(code: str) -> dict:
    link = db.get("links", code) if _CODE.match(code) else None
    if not link or link.get("hidden") or len(link.get("reports") or []) >= HIDE_AFTER:
        raise HTTPException(404, GONE, headers={"X-Robots-Tag": "noindex"})
    return link


def _first_name(uid: str) -> str:
    card = profiles.card(uid)
    words = (card.get("display_name") or "").split()
    # a handle is never shown here, so a reader with no name of their own is just "a reader"
    name = words[0] if words and card.get("display_name") != card.get("handle") else ""
    return name or "A reader"


# ---------- signed in ----------

class Link(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    text: str = Field(min_length=1, max_length=2000)
    message: str = Field(default="", max_length=2000)


@router.post("/social/links", dependencies=[Depends(you.require_verified)])
async def new_link(request: Request) -> dict:
    from app.social.routes import _body

    uid = await run_in_threadpool(you.user_id, request)
    data, audio = await _body(request)
    try:
        b = Link(**data)
    except ValidationError:
        raise HTTPException(400, "Send {book_id, position, text, message?}.")
    return await run_in_threadpool(create, uid, b.book_id, b.position, b.text, b.message, audio)


@router.get("/social/links")
def my_links(uid: str = User) -> dict:
    return {"links": [_mine(link) for link in db.find("links", {"author_id": uid}, desc=True, limit=100)]}


@router.delete("/social/links/{code}")
def delete_link(code: str, uid: str = User) -> dict:
    link = db.get("links", code) if _CODE.match(code) else None
    if not link or link["author_id"] != uid:
        raise HTTPException(404, GONE)
    if link.get("audio_id"):
        db.delete_audio(link["audio_id"])
    db.delete("links", code)
    return {"ok": True}


@router.post("/social/links/{code}/report", dependencies=[Depends(you.require_verified)])
def report_link(code: str, uid: str = User) -> dict:
    _live(code)
    moderation.rate_limit(uid, "report")
    db.update("links", code, lambda d: d.__setitem__("reports", sorted({*(d.get("reports") or []), uid})))
    db.put("reports", {"id": db.new_id(), "by": uid, "target_kind": "link", "target_id": code, "reason": "",
                       "at": time.time()})
    return {"ok": True}


# ---------- no sign-in ----------

@functools.lru_cache(maxsize=64)
def _picture(code: str, quote: str, title: str, author: str, message: str, by: str, hidden: int) -> bytes:
    card = {"kicker": "A LINE FOR YOU", "quote": quote, "title": title, "author": author, "take": message,
            "by": f"From {by}", "foot": "The Reading Room"}
    if hidden:
        card.update(quote=f"A line from chapter {hidden}.", take="", plain=True)
    return you_social.draw_card(card, code)


# ".png" and "/audio" come before "{code}", which would otherwise swallow them
@router.get("/public/lines/{code}.png")
def line_png(code: str) -> Response:
    link = _live(code)
    hidden = link["chapter"] if link["spoiler"] else 0
    png = _picture(code, link["text"], link["title"], link["author"], link["message"],
                   _first_name(link["author_id"]), hidden)
    return Response(png, media_type="image/png", headers=_HEADERS)


@router.get("/public/lines/{code}/audio")
def line_audio(code: str) -> Response:
    hit = db.get_audio(_live(code).get("audio_id") or "-")
    if not hit:
        raise HTTPException(404, "No voice note.")
    return Response(hit[0], media_type=hit[1], headers={**_HEADERS, "X-Content-Type-Options": "nosniff"})


@router.get("/public/lines/{code}/open")
def line_open(code: str) -> dict:
    """Where "Read from here" goes. Only for a public classic: an upload is never pointed at."""
    link = _live(code)
    if not link["classic"]:
        raise HTTPException(404, "This book isn't open to everyone.")
    book = store.get_meta(link["book_id"]) or {}
    return {"book_id": link["book_id"], "position": link["position"], "demo": access._demo_can_read(book)}


@router.get("/public/lines/{code}")
def public_line(code: str, response: Response) -> dict:
    link = _live(code)
    response.headers.update(_HEADERS)
    return {"quote": link["text"], "title": link["title"], "author": link["author"], "chapter": link["chapter"],
            "from": _first_name(link["author_id"]), "message": link["message"], "voice": bool(link.get("audio_id")),
            "spoiler": link["spoiler"], "can_read": link["classic"]}


# ---------- a line posted to the book's community ----------

def line_post(uid: str, book_id: str, position: int, line: str, words: str) -> tuple[str, dict]:
    """(work_id, the line) for a post or reply that quotes one. Your own words are required when the book is an
    upload, and a reader posts at most five lines a book a day."""
    from app.forum import store as forum

    book, quote, classic = checked_quote(book_id, position, line)
    words = words.strip()
    if not words and not classic:
        raise HTTPException(400, "Add a few words of your own.")
    work_id = books.need_book(book_id)["work_id"]
    day = time.time() - 86400
    forum.ensure_moved(forum.code_of(work_id))
    where = {"work_id": work_id, "author_id": uid, "line": {"$exists": True}}
    mine = [p for coll in ("forum_posts", "forum_comments") for p in db.find(coll, where) if p["at"] > day]
    if len(mine) >= LINE_POSTS_A_DAY:
        raise HTTPException(429, "That's five lines from this book today. Try again tomorrow.")
    return work_id, {"text": quote, "book_id": book_id, "position": position, "classic": classic,
                     "chapter": spoilers.chapter_of(book_id, position), "title": book.get("title") or "",
                     "author": book.get("author") or ""}
