"""Friends, invites, blocks and reports. A friendship is one document per pair."""

from __future__ import annotations

import secrets
import time

from fastapi import HTTPException

from app.social import books, moderation, profiles, store_social as db, ws

INVITE_DAYS = 7


def _pair(a: str, b: str) -> str:
    return "|".join(sorted((a, b)))


def _row(a: str, b: str) -> dict | None:
    return db.get("friends", _pair(a, b))


def are_friends(a: str, b: str) -> bool:
    row = _row(a, b)
    return bool(row and row["status"] == "friends")


def friend_ids(uid: str) -> list[str]:
    return [next(u for u in r["users"] if u != uid)
            for r in db.find("friends", {"users": uid, "status": "friends"})]


def hidden(uid: str) -> set[str]:
    """Everyone this user blocked or was blocked by."""
    return ({b["target"] for b in db.find("blocks", {"by": uid})}
            | {b["by"] for b in db.find("blocks", {"target": uid})})


def blocked(a: str, b: str) -> bool:
    return a != b and bool(db.get("blocks", f"{a}|{b}") or db.get("blocks", f"{b}|{a}"))


def status(uid: str, other: str) -> str:
    row = _row(uid, other)
    if not row:
        return "none"
    if row["status"] == "friends":
        return "friends"
    return "outgoing" if row["from"] == uid else "incoming"


def _announce(to: str, event: str, who: str) -> None:
    from app.social import notices  # it asks who is blocked, so it is loaded after this module

    if event in ("request", "accepted"):
        notices.add(to, who, event, "/community")
    ws.publish(to, {"type": "friend", "event": event, "user": profiles.card(who)})


def _befriend(a: str, b: str) -> None:
    db.put("friends", {"id": _pair(a, b), "users": sorted((a, b)), "status": "friends", "from": a, "at": time.time()})


def request(uid: str, handle: str) -> str:
    profiles.require_handle(uid)
    moderation.require_sharing(uid)
    other = profiles.need_handle_of(handle, uid)["id"]
    if other == uid:
        raise HTTPException(400, "That's you.")
    moderation.rate_limit(uid, "request")
    with db.lock():
        now = status(uid, other)
        if now == "incoming":
            _befriend(uid, other)
            _announce(other, "accepted", uid)
            return "friends"
        if now == "none":
            db.put("friends", {"id": _pair(uid, other), "users": sorted((uid, other)), "status": "pending",
                               "from": uid, "at": time.time()})
            _announce(other, "request", uid)
            return "outgoing"
        return now


def respond(uid: str, handle: str, accept: bool) -> str:
    profiles.require_handle(uid)
    other = profiles.need_handle_of(handle, uid)["id"]
    if status(uid, other) != "incoming":
        raise HTTPException(404, "No request from them.")
    if not accept:
        db.delete("friends", _pair(uid, other))
        return "none"
    moderation.require_sharing(uid)
    _befriend(uid, other)
    _announce(other, "accepted", uid)
    return "friends"


def remove(uid: str, handle: str) -> None:
    p = profiles.need_handle_of(handle, uid)
    db.delete("friends", _pair(uid, p["id"]))
    _announce(p["id"], "removed", uid)


def listing(uid: str, cursor: str | None = None) -> dict:
    """Friends 20 at a time, newest first; the requests either way come with the first page."""
    from app.social import presence  # presence asks who is a friend, so it is loaded after this module

    mine = books.shelf(uid)
    out: dict = {"friends": [], "incoming": [], "outgoing": []}
    rows, out["next"] = db.page("friends", {"users": uid, "status": "friends"}, [("at", -1), ("id", -1)], cursor)
    if not cursor:
        rows += db.find("friends", {"users": uid, "status": "pending"}, desc=True)
    others = {r["id"]: next(u for u in r["users"] if u != uid) for r in rows}
    cards = profiles.cards(others.values(), uid)
    for row in rows:
        other = others[row["id"]]
        if row["status"] != "friends":
            out["outgoing" if row["from"] == uid else "incoming"].append(cards[other])
            continue
        theirs = books.shelf(other)
        now = presence.open_works(other) if presence.shows(other) else {}
        shared = [{"work_id": w, "title": mine[w]["work"]["title"], "their_chapter": theirs[w]["chapter"],
                   "your_chapter": mine[w]["chapter"], "chapters": mine[w]["chapters"]} for w in mine if w in theirs]
        card = cards[other]
        if theirs:  # friends see what each other is reading
            r = max(theirs.values(), key=lambda r: (r["work"]["work_id"] in now, r["last_at"]))
            card["now_reading"] = {"work_id": r["work"]["work_id"], "title": r["work"]["title"], "chapter": r["chapter"]}
        card["reading_now"] = bool(now)
        out["friends"].append({**card, "shared": shared})
    out["friends"].sort(key=lambda c: not c["reading_now"])  # stable: newest friends first after that
    return out


def invite(uid: str) -> dict:
    profiles.require_handle(uid)
    moderation.require_sharing(uid)
    moderation.rate_limit(uid, "invite")
    code = secrets.token_hex(8)
    db.put("invites", {"id": code, "uid": uid, "at": time.time()})
    return {"code": code, "url": f"/join/{code}"}


def _usable_invite(uid: str, code: str) -> dict:
    inv = db.get("invites", code)
    if not inv or time.time() - inv["at"] > INVITE_DAYS * 86400 or blocked(uid, inv["uid"]):
        raise HTTPException(404, "That invite link has expired.")
    if inv["uid"] == uid:
        raise HTTPException(400, "That's your own invite.")
    return inv


def check_invite(uid: str, code: str) -> dict:
    """Is this link still good? Asked before the reader is offered Accept; writes nothing."""
    inv = _usable_invite(uid, code)
    card = profiles.card(inv["uid"], inv["uid"], reading=True)
    return {"ok": True, "from": {k: card.get(k) for k in ("display_name", "handle", "avatar_url", "now_reading")}}


def accept_invite(uid: str, code: str) -> dict:
    profiles.require_handle(uid)
    moderation.require_sharing(uid)
    inv = _usable_invite(uid, code)
    _befriend(inv["uid"], uid)
    _announce(inv["uid"], "accepted", uid)
    return profiles.card(inv["uid"], uid, reading=True)


def block(uid: str, handle: str) -> None:
    p = profiles.by_handle(handle)
    if not p or p["id"] == uid:
        raise HTTPException(404, "No reader with that handle.")
    db.put("blocks", {"id": f"{uid}|{p['id']}", "by": uid, "target": p["id"], "at": time.time()})
    db.delete("friends", _pair(uid, p["id"]))


def report(uid: str, target_kind: str, target_id: str, reason: str) -> None:
    moderation.rate_limit(uid, "report")
    db.put("reports", {"id": db.new_id(), "by": uid, "target_kind": target_kind[:30], "target_id": target_id[:80],
                       "reason": reason[:500], "at": time.time()})
    reporters = {r["by"] for r in db.find("reports", {"target_id": target_id[:80]})}
    if len(reporters) >= 2:  # hidden from everyone but its author until looked at; the reports stay
        moderation.hide(target_kind, target_id[:80])
