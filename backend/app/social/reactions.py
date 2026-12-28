"""Reactions on chat messages and on lines: one per reader, kept on the document as {uid: kind}.

A line's reactions live on the line, so the chat card and the book's margin show the same ones.
Anything sealed for a reader takes no reaction from them and shows them none.
"""

from __future__ import annotations

from fastapi import HTTPException

from app.social import chats, friends, lines, moderation, profiles, spoilers, store_social as db, ws

KINDS = ("heart", "laugh", "wow", "sad", "fire", "clap")


def shaped(uid: str, doc: dict, audience: set[str], cards: dict) -> list[dict]:
    """What `uid` may see of a document's reactions: only from people in `audience`, blocked ones left out."""
    by = {who: kind for who, kind in (doc.get("reactions") or {}).items()
          if who in audience and not friends.blocked(uid, who)}
    cards.update(profiles.cards([w for w in by if w not in cards], uid))
    out = []
    for kind in KINDS:
        who = [w for w, k in by.items() if k == kind]
        if who:
            out.append({"reaction": kind, "count": len(who), "mine": uid in who,
                        "names": ["You" if w == uid else cards[w]["display_name"] or "Reader" for w in who]})
    return out


def line_audience(uid: str, line: dict) -> set[str]:
    """Who this viewer may see reacting to a line in the margin: the author sees everyone it went to,
    anyone else sees themselves, the author and their own friends."""
    if uid == line["author_id"]:
        return set(line.get("reactions") or {})
    return {uid, line["author_id"], *friends.friend_ids(uid)}


def attach(uid: str, outs: list[dict], messages: list[dict], cards: dict) -> None:
    """Add `reactions` to the messages (already sealed for `uid`) that may show them."""
    open_ = [(o, m) for o, m in zip(outs, messages) if not o.get("sealed")]
    ids = [m["line"]["line_id"] for _, m in open_ if (m.get("line") or {}).get("line_id")]
    found = db.find_many("lines", ids) if ids else {}
    pairs = []
    for o, m in open_:
        doc = found.get((m.get("line") or {}).get("line_id")) or m
        if doc.get("reactions"):
            pairs.append((o, m, doc))
    if not pairs:
        return
    rooms = db.find_many("chats", {m["chat_id"] for _, m, _ in pairs})
    for o, m, doc in pairs:
        members = set((rooms.get(m["chat_id"]) or {}).get("members") or ()) | {uid}
        if rows := shaped(uid, doc, members, cards):
            o["reactions"] = rows


def _unsealed(uid: str, item_id: str) -> bool:
    return bool(db.find("unseals", {"by": uid, "item": item_id}, limit=1))


def _set(coll: str, doc_id: str, uid: str, kind: str | None) -> dict:
    """One field of one document, in one step: two people reacting together both stay."""
    path = f"reactions.{uid}"
    doc = db.change(coll, doc_id, set={path: kind}) if kind else db.change(coll, doc_id, unset=[path])
    if not doc:
        raise HTTPException(404, "Not found.")
    return doc


def _check(kind: str | None) -> None:
    if kind is not None and kind not in KINDS:
        raise HTTPException(400, f"A reaction is one of: {', '.join(KINDS)}.")


def on_message(uid: str, message_id: str, kind: str | None) -> list[dict]:
    _check(kind)
    m = db.get("messages", message_id)
    if not m or m["kind"] == "system":
        raise HTTPException(404, "Message not found.")
    chat = chats.need_chat(uid, m["chat_id"])
    if friends.blocked(uid, m["author_id"]) or (m.get("hidden") and m["author_id"] != uid):
        raise HTTPException(404, "Message not found.")
    if chats.sealed_for(uid, [m])[0]["sealed"] and not _unsealed(uid, message_id):
        raise HTTPException(403, "That message is still sealed for you.")
    chats._may_send(uid, chat)
    moderation.rate_limit(uid, "reaction")
    line_id = (m.get("line") or {}).get("line_id")
    if line_id and db.get("lines", line_id):
        line = _set("lines", line_id, uid, kind)
        _push_line(line, uid)
        return shaped(uid, line, set(chat["members"]), {})
    m = _set("messages", message_id, uid, kind)
    _push_message(chat, m, uid)
    return shaped(uid, m, set(chat["members"]), {})


def on_line(uid: str, line_id: str, kind: str | None) -> list[dict]:
    _check(kind)
    line = db.get("lines", line_id)
    if not line or not lines.visible_to(uid, line):
        raise HTTPException(404, "Line not found.")
    author = line["author_id"]
    if author != uid and not friends.are_friends(uid, author):
        raise HTTPException(403, "You can react to friends' lines only.")
    if spoilers.is_sealed(uid, line["work_id"], line["chapter"], author) and not _unsealed(uid, line_id):
        raise HTTPException(403, "That line is still sealed for you.")
    moderation.require_sharing(uid)
    moderation.rate_limit(uid, "reaction")
    line = _set("lines", line_id, uid, kind)
    _push_line(line, uid)
    return shaped(uid, line, line_audience(uid, line), {})


def _push_message(chat: dict, m: dict, by: str) -> None:
    for member in chat["members"]:
        if not ws.online(member) or friends.blocked(member, by):
            continue
        view = chats.sealed_for(member, [m])[0]
        if not view.get("sealed"):
            ws.publish(member, {"type": "reaction", "chat_id": chat["id"], "message_id": m["id"],
                                "reactions": view.get("reactions", [])})


def _push_line(line: dict, by: str) -> None:
    """Every chat card of this line, and every margin it sits in."""
    author = line["author_id"]
    for other in line.get("to") or []:
        chat = db.get("chats", chats.dm_id(author, other))
        if not chat or not (ws.online(author) or ws.online(other)):
            continue
        for m in db.find("messages", {"chat_id": chat["id"], "kind": "line"}, desc=True, limit=200):
            if (m.get("line") or {}).get("line_id") == line["id"]:
                _push_message(chat, m, by)
    for person in {author, *(line.get("to") or [])}:
        if ws.online(person) and lines.visible_to(person, line) and not friends.blocked(person, by) \
                and not spoilers.is_sealed(person, line["work_id"], line["chapter"], author):
            ws.publish(person, {"type": "line_reaction", "line_id": line["id"],
                                "reactions": shaped(person, line, line_audience(person, line), {})})
