"""Favourites, and the reader's own notes gathered for the You page."""

from __future__ import annotations

import time

from fastapi import HTTPException

from app import reading, state, you, user_state
from app.social import books, chats, moderation, spoilers, store_social as db

KINDS = ("line", "page", "post", "comment", "message")


def _out(f: dict) -> dict:
    return {k: f.get(k) for k in ("id", "kind", "ref", "book_id", "work_id", "title", "chapter", "text", "at")}


def add(uid: str, body: dict) -> dict:
    kind, ref = body.get("kind"), str(body.get("ref") or "")[:120]
    if kind not in KINDS or not ref:
        raise HTTPException(400, f"kind must be one of {', '.join(KINDS)}, with a ref.")
    book_id, work_id = body.get("book_id"), body.get("work_id")
    title, chapter = body.get("title"), body.get("chapter")
    if book_id:
        work = books.need_book(str(book_id))
        work_id, title = work["work_id"], title or work["title"]
    elif work_id:
        work = books.find_work(str(work_id), uid)
        title = title or (work and work["title"])
    text = str(body.get("text") or "").strip()[:600]
    text = moderation.cap_words(text) if kind in ("line", "page") else moderation.cap_quotes(text[:300])
    with db.lock():
        same = db.find("favourites", {"owner": uid, "kind": kind, "ref": ref}, limit=1)
        fav = {"id": same[0]["id"] if same else db.new_id(), "owner": uid, "kind": kind, "ref": ref,
               "book_id": book_id, "work_id": work_id, "title": str(title)[:200] if title else None,
               "chapter": int(chapter) if chapter is not None else None, "text": text or None,
               "at": same[0]["at"] if same else time.time()}
        db.put("favourites", fav)
    return _out(fav)


def remove(uid: str, fav_id: str) -> None:
    f = db.get("favourites", fav_id)
    if not f or f["owner"] != uid:
        raise HTTPException(404, "Not in your favourites.")
    db.delete("favourites", fav_id)


def listing(uid: str, kind: str | None, cursor: str | None = None) -> dict:
    where = {"owner": uid, **({"kind": kind} if kind else {})}
    # author_id = the owner, so their own saved items are never sealed against them.
    found, after = db.page("favourites", where, [("at", -1), ("id", -1)], cursor)
    rows = [_out(f) for f in found]
    groups: dict[str, list] = {}
    for f in rows:
        if f["work_id"]:
            groups.setdefault(f["work_id"], []).append(f)
    by_work = []
    for work_id, items in groups.items():
        work = books.find_work(work_id, uid)
        by_work.append({"work": books.short(work) if work else
                        {"work_id": work_id, "title": items[0]["title"], "author": None}, "items": items})
    return {"favourites": rows, "by_work": by_work, "next": after}


# ---------- my notes: pins, guesses, journal (per book) and my voice notes ----------

def notes(uid: str) -> list[dict]:
    records = you.load_user(uid).get("books") or {}
    mine: dict[str, list[dict]] = {}
    voice = [m for m in db.find("messages", {"author_id": uid, "kind": "voice"}, desc=True, limit=200) if m.get("work_id")]
    for m in chats.sealed_for(uid, voice):
        mine.setdefault(m["work_id"], []).append(m)

    out, done = [], set()
    for book_id, rec in sorted(records.items(), key=lambda kv: kv[1].get("last_at") or 0, reverse=True):
        work = spoilers.work_for_book(book_id)
        if not work:
            continue
        upto = max(int(rec.get("max_position") or 0), int(rec.get("position") or 0))
        with user_state.as_user(uid):  # each reader has their own pins, guesses and journal
            s, journal_all = state.load(book_id), reading.load(book_id).get("journal", [])
        pins = []
        for p in s.get("pins", []):
            if p["position"] <= upto:
                known = p.get("answer_position") is not None and p["answer_position"] <= upto
                pins.append({**p, "answered": known, "answer_position": p["answer_position"] if known else None})
        guesses = []
        for e in s.get("envelopes", []):
            if e["position"] <= upto:
                if (e.get("opened_at") or 0) > upto:  # opened further on than this reader has been
                    e = {k: v for k, v in e.items() if k not in ("outcome", "closeness", "correct", "opened_at")}
                    e["status"] = "sealed"
                guesses.append(e)
        journal = [j for j in journal_all if j["position"] <= upto]
        voice_notes = [] if work["work_id"] in done else mine.pop(work["work_id"], [])
        done.add(work["work_id"])
        if pins or guesses or journal or voice_notes:
            out.append({"work": books.short(work), "book_id": book_id, "pins": pins, "guesses": guesses,
                        "journal": journal, "voice_notes": voice_notes})
    for work_id, voice_notes in mine.items():  # voice notes about books they haven't opened
        work = books.find_work(work_id)
        if work:
            out.append({"work": books.short(work), "book_id": work["book_id"], "pins": [], "guesses": [],
                        "journal": [], "voice_notes": voice_notes})
    return out
