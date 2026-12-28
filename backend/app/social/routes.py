"""HTTP routes for profiles, friends, spoilers, chats, lines, clubs, favourites (see backend/SOCIAL_API.md)."""

from __future__ import annotations

import json
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError
from starlette.datastructures import UploadFile

from app import you
from app.social import (books, chats, clubs, favourites, friends, lines, mailbox, notices, presence, profiles, reactions, spoilers,
                        store_social as db, voice, ws)

router = APIRouter()
router.include_router(ws.router)
User = Depends(you.user_id)
Verified = [Depends(you.require_verified)]  # anything other readers will see


# ---------- profile ----------

@router.get("/social/me")
def get_me(request: Request) -> dict:
    ident = you.identify(request)
    return profiles.me(ident["user_id"], ident["auth"] == "firebase")


@router.patch("/social/me")
def patch_me(body: dict[str, Any], request: Request) -> dict:
    if set(body) - {"handle", "show_reading"}:  # a handle is picked right after sign-in; anything published needs a verified email
        you.require_verified(request)
    profiles.patch(you.identify(request)["user_id"], body)
    return get_me(request)


@router.get("/social/handle-available")
def handle_available(handle: str, uid: str = User) -> dict:
    return {"available": profiles.handle_available(handle, uid)}


@router.get("/social/users/{handle}")
def user_profile(handle: str, uid: str = User) -> dict:
    return profiles.view(uid, handle)


@router.get("/social/users")
def search_users(q: str = "", uid: str = User) -> dict:
    return profiles.search(uid, q)


# ---------- friends ----------

class Handle(BaseModel):
    handle: str = Field(min_length=1, max_length=40)


class Respond(Handle):
    accept: bool


class Report(BaseModel):
    target_kind: str
    target_id: str
    reason: str = ""


@router.post("/social/friends/request", dependencies=Verified)
def friend_request(body: Handle, uid: str = User) -> dict:
    return {"status": friends.request(uid, body.handle)}


@router.post("/social/friends/respond", dependencies=Verified)
def friend_respond(body: Respond, uid: str = User) -> dict:
    return {"status": friends.respond(uid, body.handle, body.accept)}


@router.delete("/social/friends/{handle}")
def friend_remove(handle: str, uid: str = User) -> dict:
    friends.remove(uid, handle)
    return {"ok": True}


@router.get("/social/friends")
def friend_list(cursor: str | None = None, uid: str = User) -> dict:
    return friends.listing(uid, cursor)


@router.post("/social/invite", dependencies=Verified)
def invite(uid: str = User) -> dict:
    return friends.invite(uid)


@router.get("/social/invite/{code}")
def check_invite(code: str, uid: str = User) -> dict:
    return friends.check_invite(uid, code)


@router.post("/social/invite/{code}/accept", dependencies=Verified)
def accept_invite(code: str, uid: str = User) -> dict:
    return {"friend": friends.accept_invite(uid, code)}


@router.post("/social/block")
def block(body: Handle, uid: str = User) -> dict:
    friends.block(uid, body.handle)
    return {"ok": True}


@router.post("/social/report")
def report(body: Report, uid: str = User) -> dict:
    friends.report(uid, body.target_kind, body.target_id, body.reason)
    return {"ok": True}


# ---------- spoilers ----------

class SpoilerPatch(BaseModel):
    global_off: bool | None = None
    works_off: list[str] | None = Field(default=None, max_length=500)


class Unseal(BaseModel):
    kind: str
    id: str


@router.get("/social/spoilers")
def get_spoilers(uid: str = User) -> dict:
    return spoilers.settings(uid)


@router.patch("/social/spoilers")
def patch_spoilers(body: SpoilerPatch, uid: str = User) -> dict:
    return spoilers.save_settings(uid, body.global_off, body.works_off)


def _unsealed(uid: str, kind: str, item_id: str) -> dict | None:
    """The full item, if this viewer could see it at all (spoiler seal aside)."""
    if kind == "message":
        m = db.get("messages", item_id)
        if not m or friends.blocked(uid, m["author_id"]) or (m.get("hidden") and m["author_id"] != uid):
            return None
        chats.need_chat(uid, m["chat_id"])
        return chats.out_message(m)
    if kind == "line":
        line = db.get("lines", item_id)
        return lines.public_line(lines.out_line(line)) if line and lines.visible_to(uid, line) else None
    if kind == "favourite_line":  # from someone's public profile
        f = db.get("favourites", item_id)
        if not f or friends.blocked(uid, f["owner"]):
            return None
        public = (profiles.get(f["owner"]) or {}).get("public") or {}
        return {k: v for k, v in f.items() if k not in ("owner", "ref")} if public.get("lines") else None
    if kind in ("post", "comment"):
        try:
            from app.forum import store as forum

            item = forum.get_item(item_id)
            if not item or friends.blocked(uid, item["author_id"]) or ("title" in item) != (kind == "post") \
                    or (item.get("hidden") and item["author_id"] != uid):
                return None
            return forum.unsealed(uid, item_id)
        except (ImportError, AttributeError):
            return None
    return None


@router.post("/social/unseal")
def unseal(body: Unseal, uid: str = User) -> dict:
    item = _unsealed(uid, body.kind, body.id)
    if not item:
        raise HTTPException(404, "Not found.")
    db.put("unseals", {"id": db.new_id(), "by": uid, "kind": body.kind, "item": body.id, "at": time.time()})
    return {**item, "sealed": False}


# ---------- chats ----------

class Translate(BaseModel):
    language: str


class Text(BaseModel):
    text: str = Field(max_length=4000)
    work_id: str | None = None
    chapter: int | None = None
    reply_to: str | None = Field(default=None, max_length=64)


async def _body(request: Request) -> tuple[dict, tuple[bytes, str, str] | None]:
    """A JSON body, or multipart fields plus the `audio` file."""
    if request.headers.get("content-type", "").startswith("multipart/"):
        form = await request.form()
        fields: dict = {k: v for k, v in form.items() if isinstance(v, str) and v != ""}
        if len(to := [v for v in form.getlist("to") if isinstance(v, str)]) > 1:
            fields["to"] = to
        upload = form.get("audio")
        return fields, await voice.read(upload) if isinstance(upload, UploadFile) else None
    try:
        data = await request.json()
    except json.JSONDecodeError:
        raise HTTPException(400, "Send JSON or a multipart form.")
    if not isinstance(data, dict):
        raise HTTPException(400, "Send a JSON object.")
    return data, None


@router.get("/social/chats")
def chat_list(uid: str = User) -> dict:
    return chats.listing(uid)


@router.post("/social/chats/dm", dependencies=Verified)
def chat_dm(body: Handle, uid: str = User) -> dict:
    return chats.open_dm(uid, body.handle)


@router.get("/social/chats/{chat_id}/messages")
def messages(chat_id: str, before: str | None = None, limit: int = 50, uid: str = User) -> dict:
    return {"messages": chats.history(uid, chat_id, before, limit)}


@router.post("/social/chats/{chat_id}/messages", dependencies=Verified)
async def send_message(chat_id: str, request: Request) -> dict:
    uid = await run_in_threadpool(you.user_id, request)
    data, audio = await _body(request)
    try:
        body = Text(**{"text": "", **data})
    except ValidationError:
        raise HTTPException(400, "Send {text, work_id?, chapter?}.")
    return await run_in_threadpool(chats.send, uid, chat_id, body.text, body.work_id, body.chapter, audio,
                                   body.reply_to)


@router.post("/social/chats/{chat_id}/read")
def read(chat_id: str, uid: str = User) -> dict:
    chats.mark_read(uid, chat_id)
    return {"ok": True}


def _unsealed_by(uid: str, item_id: str) -> bool:
    return bool(db.find("unseals", {"by": uid, "item": item_id}))


def _may_hear(uid: str, audio_id: str) -> bool:
    """A member of the chat it was sent in, or a reader who can see the line or post and isn't sealed from it."""
    shared = db.find("messages", {"audio_id": audio_id})
    shared += [m for t in db.find("translations", {"audio_id": audio_id}) if (m := db.get("messages", t["message_id"]))]
    for m in shared:
        chat = db.get("chats", m["chat_id"])
        if chat and uid in chat["members"] and not friends.blocked(uid, m["author_id"]) \
                and (not m.get("hidden") or m["author_id"] == uid):
            return True
    for line in db.find("lines", {"audio_id": audio_id}):
        if lines.visible_to(uid, line) and (not spoilers.is_sealed(uid, line["work_id"], line["chapter"], line["author_id"])
                                            or _unsealed_by(uid, line["id"])):
            return True
    ref = db.get("post_audio", audio_id)
    if ref:
        from app.forum import store as forum

        post = forum.get_item(ref["post_id"])
        if post and not friends.blocked(uid, post["author_id"]) \
                and (not post.get("hidden") or post["author_id"] == uid) and (
                not spoilers.is_sealed(uid, post["work_id"], post["chapter"], post["author_id"])
                or _unsealed_by(uid, post["id"])):
            return True
    return False


@router.get("/social/notices")
def notice_list(uid: str = User) -> dict:
    return {"items": notices.listing(uid)}


@router.post("/social/notices/read")
def notices_read(uid: str = User) -> dict:
    notices.read_all(uid)
    return {"ok": True}


@router.get("/social/voice")
def voice_waiting(book_id: str | None = None, position: int = 0, uid: str = User) -> dict:
    return {"items": mailbox.waiting(uid, book_id, position)}


@router.post("/social/voice/{item_id}/heard")
def voice_heard(item_id: str, uid: str = User) -> dict:
    mailbox.heard(uid, item_id)
    return {"ok": True}


@router.get("/social/audio/{audio_id}")
def audio(audio_id: str, uid: str = User) -> Response:
    hit = db.get_audio(audio_id)
    if not hit:
        raise HTTPException(404, "Recording not found.")
    if not _may_hear(uid, audio_id):
        raise HTTPException(403, "You can't play this recording.")
    return Response(hit[0], media_type=hit[1], headers={"Cache-Control": "private, max-age=86400",
                                                        "X-Content-Type-Options": "nosniff"})


@router.post("/social/messages/{message_id}/translate")
def translate(message_id: str, body: Translate, uid: str = User) -> dict:
    return chats.translate(uid, message_id, body.language)


# ---------- reactions and waving ----------

class Reaction(BaseModel):
    reaction: str | None = Field(default=None, max_length=10)


class Wave(Handle):
    book_id: str = Field(max_length=64)


@router.post("/social/messages/{message_id}/reaction", dependencies=Verified)
def react_message(message_id: str, body: Reaction, uid: str = User) -> dict:
    return {"reactions": reactions.on_message(uid, message_id, body.reaction)}


@router.post("/social/lines/{line_id}/reaction", dependencies=Verified)
def react_line(line_id: str, body: Reaction, uid: str = User) -> dict:
    return {"reactions": reactions.on_line(uid, line_id, body.reaction)}


@router.post("/social/wave", dependencies=Verified)
def wave(body: Wave, uid: str = User) -> dict:
    presence.wave(uid, body.handle, body.book_id)
    return {"ok": True}


# ---------- lines ----------

class Line(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    text: str = Field(min_length=1, max_length=2000)
    note: str | None = None
    to: list[str] | str = Field(max_length=200)
    chapter: int | None = None


@router.post("/social/lines", dependencies=Verified)
async def send_line(request: Request) -> dict:
    uid = await run_in_threadpool(you.user_id, request)
    data, recording = await _body(request)
    to = data.get("to")
    if isinstance(to, str) and to.startswith("["):  # multipart: a JSON list in a field
        try:
            data["to"] = json.loads(to)
        except json.JSONDecodeError:
            raise HTTPException(400, "to must be a list of handles or \"public\".")
    try:
        b = Line(**data)
    except ValidationError:
        raise HTTPException(400, "Send {book_id, position, text, note?, to, chapter?}.")
    return await run_in_threadpool(lines.share, uid, b.book_id, b.position, b.text, b.note, b.to, b.chapter, recording)


@router.get("/social/lines")
def page_lines(book_id: str, chapter: int, page: int, uid: str = User) -> dict:
    found = lines.for_page(uid, book_id, chapter, page)  # first: it checks the page exists
    return {"lines": found, "ahead": lines.ahead(uid, book_id, chapter, page)}


# ---------- clubs ----------

class Club(BaseModel):
    work_id: str
    name: str
    pace: dict | None = None
    invite: list[str] = Field(default_factory=list, max_length=30)


class ClubPatch(BaseModel):
    pace: dict | None = None
    name: str | None = None


@router.post("/social/clubs", dependencies=Verified)
def club_create(body: Club, uid: str = User) -> dict:
    return clubs.create(uid, body.work_id, body.name, body.pace, body.invite)


@router.get("/social/clubs/{club_id}")
def club(club_id: str, uid: str = User) -> dict:
    return clubs.get(uid, club_id)


@router.post("/social/clubs/{club_id}/invite", dependencies=Verified)
def club_invite(club_id: str, body: Handle, uid: str = User) -> dict:
    clubs.invite(uid, club_id, body.handle)
    return {"ok": True}


@router.post("/social/clubs/{club_id}/join", dependencies=Verified)
def club_join(club_id: str, uid: str = User) -> dict:
    return clubs.join(uid, club_id)


@router.post("/social/clubs/{club_id}/leave")
def club_leave(club_id: str, uid: str = User) -> dict:
    clubs.leave(uid, club_id)
    return {"ok": True}


@router.patch("/social/clubs/{club_id}", dependencies=Verified)
def club_patch(club_id: str, body: ClubPatch, uid: str = User) -> dict:
    return clubs.patch(uid, club_id, body.pace, body.name)


# ---------- favourites and notes ----------

@router.post("/social/favourites")
def favourite(body: dict[str, Any], uid: str = User) -> dict:
    try:
        return favourites.add(uid, body)
    except (TypeError, ValueError):
        raise HTTPException(400, "chapter must be a number.")


@router.delete("/social/favourites/{fav_id}")
def unfavourite(fav_id: str, uid: str = User) -> dict:
    favourites.remove(uid, fav_id)
    return {"ok": True}


@router.get("/social/favourites")
def favourite_list(kind: str | None = None, cursor: str | None = None, uid: str = User) -> dict:
    return favourites.listing(uid, kind, cursor)


@router.get("/social/me/notes")
def my_notes(uid: str = User) -> dict:
    return {"books": favourites.notes(uid)}
