"""Book clubs: a group chat tied to a work, with a pace and a weekly spoiler-safe discussion prompt."""

from __future__ import annotations

import logging
import re
import time
from datetime import datetime

from fastapi import HTTPException

from app import brain, store, you
from app.sarvam import client as sarvam
from app.social import books, chats, friends, moderation, profiles, spoilers, store_social as db, ws

log = logging.getLogger(__name__)

MAX_MEMBERS = 30
PROMPT_TEXT_CHARS = 14000


def need_club(uid: str, club_id: str, member: bool = True) -> dict:
    club = db.get("chats", club_id)
    if not club or club["kind"] != "club" or (
            uid not in club["members"] and (member or uid not in club.get("invited", []))):
        raise HTTPException(404, "Club not found.")
    return club


def _clean_pace(pace: dict | None, chapters: int) -> dict | None:
    if not pace:
        return None
    try:
        by = datetime.strptime(str(pace["by"]), "%Y-%m-%d").date().isoformat()
        return {"chapter": max(0, min(int(pace["chapter"]), chapters - 1)), "by": by}
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, 'pace is {chapter, by: "YYYY-MM-DD"}.')


def _clean_name(name: str | None) -> tuple[str, dict]:
    name = (name or "").strip()[:60]
    if not name:
        raise HTTPException(400, "Give the club a name.")
    return name, moderation.require_ok(name)


def club_block(uid: str, club: dict) -> dict:
    hidden = friends.hidden(uid)
    member = uid in club["members"]
    shown = [m for m in club["members"] if m not in hidden]
    cards = profiles.cards(shown, uid)
    out = {"pace": club.get("pace"), "members_progress": [
        {"user": cards[m], "chapter": spoilers.viewer_chapter(m, club["work_id"])} for m in shown]}
    cached = club.get("prompt")
    if member and cached and _upto(club) >= cached["upto"]:
        out["prompt"] = cached["text"]
    return out


def create(uid: str, work_id: str, name: str, pace: dict | None, invitees: list[str]) -> dict:
    profiles.require_handle(uid)
    moderation.require_can_post(uid)
    moderation.require_sharing(uid)
    work = books.need_work(work_id, uid)
    moderation.rate_limit(uid, "post")
    title, verdict = _clean_name(name)
    club = db.put("chats", {
        "id": "club" + db.new_id()[:28], "kind": "club", "title": title, "work_id": work_id, "unread": {uid: 0},
        "members": [uid], "invited": [], "pace": _clean_pace(pace, work["chapters"]), "created_by": uid,
        "at": time.time(), "reads": {},
    })
    moderation.after(verdict, "club", club["id"])
    for handle in invitees[:MAX_MEMBERS]:
        try:
            invite(uid, club["id"], handle)
        except HTTPException:  # not a friend or unknown: the club is still made
            log.info("Skipped a club invite")
    return chats.chat_view(uid, db.get("chats", club["id"]))


def invite(uid: str, club_id: str, handle: str) -> None:
    club = need_club(uid, club_id)
    other = profiles.need_handle_of(handle, uid)["id"]
    if not friends.are_friends(uid, other):
        raise HTTPException(403, "You can invite friends only.")
    if other in club["members"] or other in club.get("invited", []):
        return
    if len(club["members"]) + len(club.get("invited", [])) >= MAX_MEMBERS:
        raise HTTPException(400, f"A club holds up to {MAX_MEMBERS} readers.")
    moderation.rate_limit(uid, "invite")
    db.update("chats", club_id, lambda c: c.setdefault("invited", []).append(other))
    chats.add(chats.dm_between(uid, other), uid, "system", text=f"Invited you to the club “{club['title']}”.",
              club_id=club_id)
    ws.publish(other, {"type": "notify", "text": f"{profiles.card(uid)['display_name']} invited you to “{club['title']}”."})


def join(uid: str, club_id: str) -> dict:
    profiles.require_handle(uid)
    moderation.require_can_post(uid)
    club = need_club(uid, club_id, member=False)
    if uid not in club["members"]:
        def apply(c: dict) -> None:
            c["members"].append(uid)
            c["invited"] = [i for i in c.get("invited", []) if i != uid]
        club = db.update("chats", club_id, apply)
        chats.add(club, uid, "system", text=f"{profiles.card(uid)['display_name']} joined.")
    return chats.chat_view(uid, db.get("chats", club_id))


def leave(uid: str, club_id: str) -> None:
    need_club(uid, club_id, member=False)

    def apply(c: dict) -> None:
        c["members"] = [m for m in c["members"] if m != uid]
        c["invited"] = [m for m in c.get("invited", []) if m != uid]

    club = db.update("chats", club_id, apply)
    if not club["members"]:
        db.delete("chats", club_id)


def patch(uid: str, club_id: str, pace: dict | None, name: str | None) -> dict:
    club = need_club(uid, club_id)
    if club["created_by"] != uid and club["created_by"] in club["members"]:
        raise HTTPException(403, "Only the person who started the club can change it.")
    changes: dict = {}
    verdict = None
    if name is not None:
        changes["title"], verdict = _clean_name(name)
        changes["hidden"] = False
    if pace is not None:
        changes["pace"] = _clean_pace(pace, books.need_work(club["work_id"], uid)["chapters"])
    db.update("chats", club_id, lambda c: c.update(changes))
    if verdict:
        moderation.after(verdict, "club", club_id)
    return chats.chat_view(uid, db.get("chats", club_id))


# ---------- weekly prompt ----------

def _upto(club: dict) -> int:
    """The last chapter every member has finished (the one they're in doesn't count)."""
    reached = [spoilers.viewer_chapter(m, club["work_id"]) for m in club["members"]]
    return -1 if not reached or any(c is None for c in reached) else min(reached) - 1


def _passed_text(book: dict, upto: int) -> str:
    """Story text of chapters passed by all: Brain events if they cover them, else the latest passages."""
    first = brain._first_story_chapter(book)
    wanted = [c for c in book["chapters"] if first <= c["index"] <= upto]
    if not wanted:
        return ""
    events = [e for e in (book.get("brain") or {}).get("events") or [] if first <= e.get("chapter", -1) <= upto]
    if {c["index"] for c in wanted} <= {e["chapter"] for e in events}:
        return "\n".join(f"Chapter {e['chapter']}: {e['summary']}" for e in events)[-PROMPT_TEXT_CHARS:]
    text = "\n\n".join(f"{c['title']}\n" + " ".join(s for p in c["passages"] for s in p["sentences"]) for c in wanted)
    return text[-PROMPT_TEXT_CHARS:]


def weekly_prompt(club: dict) -> str | None:
    upto = _upto(club)
    if upto < 0:
        return None
    now = datetime.now(you.IST).isocalendar()
    week = f"{now.year}-{now.week:02d}"
    cached = club.get("prompt")
    # Keep this week's prompt unless someone further behind has joined since.
    if cached and cached["week"] == week and cached["upto"] <= upto:
        return cached["text"]
    work = books.find_work(club["work_id"])
    book = store.get_book(work["book_id"]) if work else None
    text = _passed_text(book, upto) if book else ""
    if not text:
        return None
    try:
        data = sarvam.chat_json(
            "You host a book club. Write one open discussion question (at most 45 words) from the text given, "
            "which is all that every member has read. Use only that text. Never hint at anything that happens "
            "later, even if you know the book. Quote no more than 25 words. "
            'Reply JSON: {"prompt": str}',
            f"Book: {work['title']}\nRead so far:\n{text}",
        )
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        log.exception("Club prompt failed")
        return None
    prompt = moderation.cap_quotes(str(data.get("prompt") or "").strip()) or None
    if prompt:
        prompt = re.sub(r"\s+", " ", prompt)[:500]
        db.update("chats", club["id"], lambda c: c.__setitem__("prompt", {"week": week, "upto": upto, "text": prompt}))
    return prompt


def get(uid: str, club_id: str) -> dict:
    club = need_club(uid, club_id, member=False)
    if uid in club["members"]:
        weekly_prompt(club)
    return chats.chat_view(uid, db.get("chats", club_id))
