"""DMs and club chats: messages, voice notes, translation, live delivery.

A message is stored once with its work_id/chapter and sealed per reader on every way out.
"""

from __future__ import annotations

import base64
import hashlib
import io
import re
import time
import wave

from fastapi import HTTPException

from app.sarvam import client as sarvam
from app.sarvam import models
from app.social import books, friends, moderation, profiles, spoilers, store_social as db, voice, ws

TEXT_LIMIT = 2000


def need_chat(uid: str, chat_id: str) -> dict:
    chat = db.get("chats", chat_id)
    if not chat or uid not in chat["members"]:
        raise HTTPException(404, "Chat not found.")
    return chat


def out_message(m: dict, cards: dict | None = None) -> dict:
    """A stored message in the contract's shape, not yet sealed."""
    cards = {} if cards is None else cards
    author = m["author_id"]
    if author not in cards:
        cards[author] = profiles.card(author)
    out = {"id": m["id"], "chat_id": m["chat_id"], "from": cards[author], "at": m["at"], "kind": m["kind"]}
    for k in ("text", "line", "transcript", "work_id", "chapter", "club_id"):
        if m.get(k) not in (None, ""):
            out[k] = m[k]
    if m.get("audio_id"):
        out["audio_url"] = f"/social/audio/{m['audio_id']}"
    return out


def _for_viewer(uid: str, m: dict) -> dict:
    """The "reached your line" note reads the other way round to the one who reached it."""
    return {**m, "text": "You reached their line"} if m.get("reached") and m["author_id"] == uid else m


def sealed_for(uid: str, messages: list[dict]) -> list[dict]:
    ids = {m["reply_to"] for m in messages if m.get("reply_to")}
    found = db.find_many("messages", ids)
    cards: dict = profiles.cards({m["author_id"] for m in [*messages, *found.values()]})
    out = spoilers.seal_all([out_message(_for_viewer(uid, m), cards) for m in messages], uid)
    from app.social import reactions

    reactions.attach(uid, out, messages, cards)
    # the message being answered rides above the reply, under its own seal
    hidden = friends.hidden(uid)
    quoted = {m["id"]: q for m in messages if m.get("reply_to") and (q := found.get(m["reply_to"]))
              and q["author_id"] not in hidden}
    shown = spoilers.seal_all([out_message(q, cards) for q in quoted.values()], uid)
    quoted = dict(zip(quoted, shown))
    return [{**o, "reply_to": quoted[o["id"]]} if o["id"] in quoted else o for o in out]


def deliver(chat: dict, message: dict) -> None:
    author = message["author_id"]
    for member in chat["members"]:
        if member != author and friends.blocked(member, author):
            continue
        if ws.online(member):
            ws.publish(member, {"type": "message", "chat_id": chat["id"], "message": sealed_for(member, [message])[0]})


def typing(uid: str, chat_id: str) -> None:
    chat = db.get("chats", chat_id)
    if not chat or uid not in chat["members"]:
        return
    me = profiles.card(uid)
    for member in chat["members"]:
        if member != uid and ws.online(member) and not friends.blocked(member, uid):
            ws.publish(member, {"type": "typing", "chat_id": chat_id, "user": me})


def add(chat: dict, author: str, kind: str, **fields) -> dict:
    message = {"id": db.new_id(), "chat_id": chat["id"], "author_id": author, "at": time.time(), "kind": kind, **fields}
    with db.lock():  # so that a first count of unread messages can't also count this one twice
        db.put("messages", message)
        now = db.get("chats", chat["id"]) or {}
        # members without a counter yet are counted from the messages when they next look
        db.change("chats", chat["id"], set={"at": message["at"], "last": message["id"]},
                  inc={f"unread.{m}": 1 for m in now.get("unread") or {} if m != author})
    deliver(chat, message)
    return message


def dm_id(a: str, b: str) -> str:
    return "dm" + hashlib.sha256("|".join(sorted((a, b))).encode()).hexdigest()[:30]


def dm_between(a: str, b: str) -> dict:
    """Finds or creates. Callers check friendship."""
    chat_id = dm_id(a, b)
    with db.lock():
        chat = db.get("chats", chat_id)
        if not chat:
            chat = db.put("chats", {"id": chat_id, "kind": "dm", "members": sorted((a, b)), "at": time.time(),
                                    "reads": {}, "unread": {a: 0, b: 0}})
    return chat


def open_dm(uid: str, handle: str) -> dict:
    profiles.require_handle(uid)
    moderation.require_sharing(uid)
    other = profiles.need_handle_of(handle, uid)["id"]
    if not friends.are_friends(uid, other):
        raise HTTPException(403, "You can message friends only.")
    return chat_view(uid, dm_between(uid, other))


def _unread(uid: str, chat: dict, hidden: set[str]) -> int:
    """The stored counter; counted from the messages when there is none yet, or when some of them
    must not show (blocked people, reported messages)."""
    stored = (chat.get("unread") or {}).get(uid)
    careful = hidden or chat.get("flagged")
    if stored is not None and not (careful and stored):
        return min(stored, 100)
    with db.lock():
        where = {"chat_id": chat["id"], "at": {"$gt": (chat.get("reads") or {}).get(uid, 0)},
                 "author_id": {"$nin": sorted(hidden | {uid})}}
        n = db.count("messages", {**where, "hidden": {"$ne": True}})
        if stored is None:
            db.change("chats", chat["id"], set={f"unread.{uid}": n})
    return min(n, 100)


def _lasts(uid: str, chats_: list[dict], hidden: set[str]) -> dict[str, dict]:
    """{chat_id: the newest message this reader may see}, in one query for the usual case."""
    found = db.find_many("messages", [c["last"] for c in chats_ if c.get("last")])
    out = {}
    for c in chats_:
        m = found.get(c.get("last"))
        if not m or m["author_id"] in hidden or (m.get("hidden") and m["author_id"] != uid):
            rows = db.find("messages", {"chat_id": c["id"], "author_id": {"$nin": sorted(hidden)},
                                        "$or": [{"hidden": {"$ne": True}}, {"author_id": uid}]}, desc=True, limit=1)
            m = rows[0] if rows else None
            if m and "last" not in c:  # a chat from before the reference was kept
                if not hidden and not m.get("hidden"):
                    db.change("chats", c["id"], set={"last": m["id"]})
        if m:
            out[c["id"]] = m
    return out


def chat_views(uid: str, chats_: list[dict]) -> list[dict]:
    """Chats in the contract's shape; profile cards and last messages are each read once for all of them."""
    hidden = friends.hidden(uid)
    mine = [c for c in chats_ if uid in c["members"]]
    last = _lasts(uid, mine, hidden)
    cards = profiles.cards({m for c in chats_ for m in c["members"]} | {m["author_id"] for m in last.values()}, uid)
    sealed = dict(zip(last, spoilers.seal_all([out_message(_for_viewer(uid, m), cards) for m in last.values()], uid)))
    out_all = []
    for chat in chats_:
        members = [cards[m] for m in chat["members"] if m not in hidden]
        if chat["kind"] == "dm":
            other = next((m for m in chat["members"] if m != uid), uid)
            title = (cards.get(other) or cards.get(uid) or {}).get("display_name") or "Reader"
        else:
            title = chat["title"] if not chat.get("hidden") or chat.get("created_by") == uid else "Book club"
        out = {"id": chat["id"], "kind": chat["kind"], "title": title, "members": members}
        if chat.get("work_id"):
            work = books.find_work(chat["work_id"], uid)
            if work:
                out["work"] = books.short(work)
        out["unread"] = _unread(uid, chat, hidden) if uid in chat["members"] else 0
        if chat["id"] in sealed:
            out["last"] = sealed[chat["id"]]
        if chat["kind"] == "club":
            from app.social import clubs

            out["club"] = clubs.club_block(uid, chat)
        out_all.append(out)
    return out_all


def chat_view(uid: str, chat: dict) -> dict:
    return chat_views(uid, [chat])[0]


def listing(uid: str) -> dict:
    hidden = friends.hidden(uid)
    mine = [c for c in db.find("chats", {"members": uid}, desc=True)
            if not (c["kind"] == "dm" and hidden.intersection(c["members"]))]
    invites = [c for c in db.find("chats", {"invited": uid}, desc=True) if c.get("created_by") not in hidden]
    from app import character_texts

    character_texts.kick(uid)  # a character may have something to say about the chapter just finished
    views = chat_views(uid, mine + invites)
    return {"chats": views[:len(mine)], "invites": views[len(mine):], "characters": character_texts.talks(uid)}


def history(uid: str, chat_id: str, before: str | None, limit: int) -> list[dict]:
    need_chat(uid, chat_id)
    cut = None
    if before:
        ref = db.get("messages", before)
        if ref:
            cut = ref["at"]
        else:
            try:
                cut = float(before)
            except ValueError:
                raise HTTPException(400, "before must be a message id or a time.")
    rows = db.find("messages", {"chat_id": chat_id}, desc=True, limit=max(1, min(limit, 100)), before=cut)
    hidden = friends.hidden(uid)
    return sealed_for(uid, [m for m in reversed(rows) if m["author_id"] not in hidden
                            and (not m.get("hidden") or m["author_id"] == uid)])


def mark_read(uid: str, chat_id: str) -> None:
    need_chat(uid, chat_id)
    with db.lock():
        db.change("chats", chat_id, set={f"reads.{uid}": time.time(), f"unread.{uid}": 0})


def _may_send(uid: str, chat: dict) -> None:
    profiles.require_handle(uid)
    if chat["kind"] == "club":
        moderation.require_can_post(uid)
    else:
        other = next((m for m in chat["members"] if m != uid), None)
        if not other or not friends.are_friends(uid, other):
            raise HTTPException(403, "You can message friends only.")
        moderation.require_sharing(uid)


def place(uid: str, work_id: str | None, chapter: int | None) -> tuple[str | None, int | None]:
    """(work_id, chapter the author says). No chapter given = as far as the author has read."""
    if not work_id:
        return None, None
    work = books.need_work(work_id, uid)
    if chapter is None:
        chapter = spoilers.viewer_chapter(uid, work_id) or 0
    return work_id, max(0, min(int(chapter), work["chapters"] - 1))


def send(uid: str, chat_id: str, text: str | None, work_id: str | None, chapter: int | None,
         audio: tuple[bytes, str, str] | None = None, reply_to: str | None = None) -> dict:
    chat = need_chat(uid, chat_id)
    _may_send(uid, chat)
    public = chat["kind"] == "club"
    moderation.rate_limit(uid, "message")
    work_id, chapter = place(uid, work_id or chat.get("work_id"), chapter)
    text = moderation.cap_quotes((text or "").strip()[:TEXT_LIMIT])
    fields: dict = {"work_id": work_id, "chapter": chapter}
    if reply_to and (db.get("messages", reply_to) or {}).get("chat_id") == chat_id:
        fields["reply_to"] = reply_to
    if audio:
        stt = voice.transcribe(*audio, required=public)
        said = stt["text"]
        fields.update(transcript=said, language=stt["language"])
    else:
        if not text:
            raise HTTPException(400, "Say something first.")
        said = fields["text"] = text
    verdict = moderation.require_ok(said) if public else None  # friends' DMs are never blocked by the lists
    if work_id:
        fields["chapter"] = moderation.raise_chapter(work_id, said, chapter)
    if audio:
        fields["audio_id"] = db.put_audio(audio[0], audio[1], uid)
    message = add(chat, uid, "voice" if audio else "text", **fields)
    if verdict:
        moderation.after(verdict, "message", message["id"])
    if audio and not public:
        from app.social import mailbox

        mailbox.post(uid, chat["members"], "chat", message["id"], audio_url=f"/social/audio/{fields['audio_id']}",
                     work_id=work_id, chapter=fields["chapter"], chat_id=chat_id)
    return sealed_for(uid, [message])[0]


# ---------- translate a message (Sarvam Translate + Bulbul, cached) ----------

_SCRIPTS = (("hi-IN", "\u0900", "\u097f"), ("bn-IN", "\u0980", "\u09ff"), ("pa-IN", "\u0a00", "\u0a7f"),
            ("gu-IN", "\u0a80", "\u0aff"), ("od-IN", "\u0b00", "\u0b7f"), ("ta-IN", "\u0b80", "\u0bff"),
            ("te-IN", "\u0c00", "\u0c7f"), ("kn-IN", "\u0c80", "\u0cff"), ("ml-IN", "\u0d00", "\u0d7f"))


def _language_of(text: str) -> str:
    """By script; enough to tell Sarvam Translate where it starts from."""
    counts = {code: len(re.findall(f"[{lo}-{hi}]", text)) for code, lo, hi in _SCRIPTS}
    best = max(counts, key=counts.get)
    return best if counts[best] > len(re.findall("[A-Za-z]", text)) else "en-IN"


def _speech(text: str, language: str) -> bytes | None:
    speaker = models.NARRATOR_VOICES.get(language)
    if not speaker:
        return None
    out = io.BytesIO()
    with wave.open(out, "wb") as joined:
        for i, chunk in enumerate(sarvam.split_text(text, 1500)):
            with wave.open(io.BytesIO(base64.b64decode(sarvam.speak_one(chunk, language, speaker)))) as part:
                if i == 0:
                    joined.setparams(part.getparams())
                joined.writeframes(part.readframes(part.getnframes()))
    return out.getvalue()


def translate(uid: str, message_id: str, language: str) -> dict:
    m = db.get("messages", message_id)
    if not m:
        raise HTTPException(404, "Message not found.")
    need_chat(uid, m["chat_id"])
    if friends.blocked(uid, m["author_id"]) or (m.get("hidden") and m["author_id"] != uid):
        raise HTTPException(404, "Message not found.")
    if sealed_for(uid, [m])[0]["sealed"]:
        raise HTTPException(403, "That message is still sealed for you.")
    if language not in models.LANGUAGE_NAMES:
        raise HTTPException(400, f"Language {language} is not supported yet.")
    key = f"{message_id}:{language}"
    hit = db.get("translations", key)
    if not hit:
        line = m.get("line") or {}
        source_text = m.get("transcript") or m.get("text") or " ".join(filter(None, (line.get("text"), line.get("note"))))
        if not source_text:
            raise HTTPException(422, "There are no words to translate in this message.")
        moderation.rate_limit(uid, "translate")
        source = m.get("language") if m.get("language") in models.LANGUAGE_NAMES else _language_of(source_text)
        text = sarvam.translate(source_text, language, source)
        spoken = _speech(text, language)
        hit = db.put("translations", {"id": key, "message_id": message_id, "language": language, "text": text,
                                      "audio_id": db.put_audio(spoken, "audio/wav", m["author_id"]) if spoken else None})
    return {"language": language, "text": hit["text"],
            "audio_url": f"/social/audio/{hit['audio_id']}" if hit["audio_id"] else None}
