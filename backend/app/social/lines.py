"""Lines: a short quote with a note (typed or spoken), sent to friends' DMs or posted to the work."""

from __future__ import annotations

import re
import time

from fastapi import HTTPException

from app import store
from app.social import books, chats, friends, mailbox, moderation, presence, profiles, spoilers, store_social as db, voice, ws


def share(uid: str, book_id: str, position: int, text: str, note: str | None, to: list[str] | str,
          chapter: int | None, audio: tuple[bytes, str, str] | None = None) -> dict:
    profiles.require_handle(uid)
    work = books.need_book(book_id)
    public = to == "public"
    if public:
        moderation.require_can_post(uid)
        recipients: list[str] = []
    else:
        moderation.require_sharing(uid)
        recipients = []
        for handle in [to] if isinstance(to, str) else to:
            other = profiles.need_handle_of(str(handle), uid)["id"]
            if not friends.are_friends(uid, other):
                raise HTTPException(403, "You can send lines to friends only.")
            if other not in recipients:
                recipients.append(other)
        if not recipients:
            raise HTTPException(400, "Choose who to send it to.")
    quote = moderation.cap_words((text or "").strip()[:600])
    if not quote:
        raise HTTPException(400, "Pick a line first.")
    note = moderation.cap_quotes((note or "").strip()[:500]) or None
    moderation.rate_limit(uid, "post" if public else "message")

    stt = voice.transcribe(*audio, required=public) if audio else None
    verdict = None
    if public:  # the book's own words are not screened; anything else sent as a "quote" is
        verdict = moderation.require_ok(None if _in_book(book_id, quote) else quote, note, stt and stt["text"])
    # The line itself sets the floor; the author's chapter or the check of their words can only raise it.
    floor = spoilers.chapter_of(book_id, position)
    claimed = max(floor, min(int(chapter if chapter is not None else floor), work["chapters"] - 1))
    words = " ".join(filter(None, (note, stt and stt["text"])))
    at_chapter = moderation.raise_chapter(work["work_id"], words, claimed) if words else claimed

    line = {"id": db.new_id(), "author_id": uid, "work_id": work["work_id"], "book_id": book_id,
            "chapter": at_chapter, "position": position, "text": quote, "note": note, "public": public,
            "to": recipients, "at": time.time(), "transcript": stt["text"] if stt else None,
            "audio_id": db.put_audio(audio[0], audio[1], uid) if audio else None}
    db.put("lines", line)
    if verdict:
        moderation.after(verdict, "line", line["id"])

    sent = []
    for other in recipients:
        chat = chats.dm_between(uid, other)
        payload = {k: line[k] for k in ("work_id", "book_id", "chapter", "position", "text", "note")}
        message = chats.add(chat, uid, "line", work_id=work["work_id"], chapter=at_chapter,
                            line={**payload, "line_id": line["id"]}, audio_id=line["audio_id"],
                            transcript=line["transcript"])
        sent.append(chats.sealed_for(uid, [message])[0])
        if line["audio_id"]:
            mailbox.post(uid, [other], "line", line["id"], audio_url=f"/social/audio/{line['audio_id']}",
                         work_id=work["work_id"], chapter=at_chapter, book_id=book_id, position=position,
                         title=work["title"], chat_id=chat["id"])
    return {"line_id": line["id"], "messages": sent}


def _in_book(book_id: str, quote: str) -> bool:
    words = _flat(quote.rstrip(" …"))
    book = store.get_book(book_id) or {"chapters": []}
    return bool(words) and f" {words} " in \
        f" {_flat(' '.join(s for c in book['chapters'] for p in c['passages'] for s in p['sentences']))} "


def visible_to(uid: str, line: dict) -> bool:
    """Mine, sent to me, or posted publicly by a friend."""
    author = line["author_id"]
    if author == uid:
        return True
    if line.get("hidden") or friends.blocked(uid, author):
        return False
    return uid in line["to"] or (line["public"] and friends.are_friends(uid, author))


def out_line(line: dict, cards: dict | None = None) -> dict:
    cards = {} if cards is None else cards
    author = line["author_id"]
    if author not in cards:
        cards[author] = profiles.card(author)
    out = {"id": line["id"], "from": cards[author], "author_id": author, "work_id": line["work_id"],
           "book_id": line["book_id"], "position": line["position"], "text": line["text"], "note": line["note"],
           "chapter": line["chapter"], "at": line["at"]}
    if line.get("audio_id"):
        out["audio_url"] = f"/social/audio/{line['audio_id']}"
        out["transcript"] = line.get("transcript")
    return out


def public_line(line: dict) -> dict:
    """Drop the internal author id once the line has been sealed."""
    return {k: v for k, v in line.items() if k != "author_id"}


def _flat(s: str) -> str:
    return re.sub(r"[^\w]+", " ", (s or "").replace("_", "")).strip().lower()


def for_page(uid: str, book_id: str, chapter: int, page: int) -> list[dict]:
    work = books.need_book(book_id)
    book = store.get_book(book_id)
    if not 0 <= chapter < len(book["chapters"]) or not 0 <= page < len(book["chapters"][chapter]["pages"]):
        raise HTTPException(404, "Page not found.")
    ch = book["chapters"][chapter]
    passages = [ch["passages"][i] for i in ch["pages"][page]]
    if not passages:
        return []
    first = passages[0]["start"]
    end = passages[-1]["start"] + len(passages[-1]["sentences"])
    page_text = _flat(" ".join(" ".join(p["sentences"]) for p in passages))

    def here(line: dict) -> bool:
        if line["book_id"] == book_id:
            return first <= line["position"] < end
        quote = _flat(line["text"].rstrip(" …"))  # another copy of the book: positions differ, the words don't
        return len(quote) > 12 and quote in page_text

    cards: dict = {}
    found = [line for line in db.find("lines", {"work_id": work["work_id"]}, limit=500, desc=True)
             if here(line) and visible_to(uid, line)]
    # A line on the page being read has been reached, even before the new place is saved. One whose note
    # or voice gives away a later chapter stays sealed.
    out = [out_line(line, cards) for line in found]
    rows = [{**o, "sealed": False} if o["chapter"] <= chapter else s for o, s in zip(out, spoilers.seal_all(out, uid))]
    from app.social import reactions

    for line, row in zip(found, rows):
        if row["sealed"]:
            continue
        if _for_me(uid, line):
            row["for_you"] = True
        if shown := reactions.shaped(uid, line, reactions.line_audience(uid, line), {}):
            row["reactions"] = shown
        if _reached(uid, line):
            row["reached"] = True
    return [public_line(line) for line in rows]


def _for_me(uid: str, line: dict) -> bool:
    return line["author_id"] != uid and uid in line["to"] and visible_to(uid, line)


def ahead(uid: str, book_id: str, chapter: int, page: int) -> list[dict]:
    """Lines sent to me that wait further on in this book: who and which chapter, never the words."""
    book = store.get_book(book_id)
    ch = book["chapters"][chapter]
    last = ch["passages"][ch["pages"][page][-1]] if ch["pages"][page] else None
    end = last["start"] + len(last["sentences"]) if last else 0
    found = db.find("lines", {"work_id": books.need_book(book_id)["work_id"]}, limit=500, desc=True)

    def later(line: dict) -> bool:
        return line["position"] >= end if line["book_id"] == book_id else line["chapter"] > chapter

    waiting = sorted((x for x in found if later(x) and _for_me(uid, x)), key=lambda x: (x["chapter"], x["position"]))
    return [{"id": x["id"], "from": profiles.card(x["author_id"]), "chapter": x["chapter"]} for x in waiting[:3]]


def _reached(uid: str, line: dict) -> bool:
    """Same page: the first time a reader gets to a line a friend sent them, both hear of it. Never for
    public lines, nor when either of them does not show their reading."""
    author = line["author_id"]
    if author == uid or line.get("public") or uid not in line["to"] or not friends.are_friends(uid, author) \
            or not (presence.shows(uid) and presence.shows(author)):
        return False
    if not db.insert_new("reached", {"id": f"{line['id']}:{uid}", "uid": uid, "line_id": line["id"],
                                     "at": time.time()}):
        return False
    name = profiles.card(uid, author)["display_name"] or "Your friend"
    text = f"{name} reached your line"
    chats.add(chats.dm_between(uid, author), uid, "system", text=text, reached=True)
    ws.publish(author, {"type": "notify", "text": text})
    return True


def friend_lines(uid: str, limit: int = 30) -> list[dict]:
    """For the feed: friends' lines this user may see, newest first. NOT sealed: the caller seals."""
    rows: list[dict] = []
    for friend in friends.friend_ids(uid):
        rows += [line for line in db.find("lines", {"author_id": friend}, desc=True, limit=limit)
                 if visible_to(uid, line)]
    rows.sort(key=lambda line: line["at"], reverse=True)
    cards: dict = {}
    return [out_line(line, cards) for line in rows[:limit]]
