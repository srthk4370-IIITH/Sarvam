"""Handles and public profiles (PRD 7.14). Profiles live in the `profiles` collection, keyed by user id."""

from __future__ import annotations

import re
import time

from fastapi import HTTPException

from app import you
from app.social import books, moderation, spoilers, store_social as db

HANDLE = re.compile(r"^[a-z0-9_]{3,20}$")
GOOGLE_PHOTO = re.compile(r"^https://lh[0-9]\.googleusercontent\.com/")
PUBLIC_KEYS = ("shelf", "lines", "progress")


def get(uid: str) -> dict | None:
    return db.get("profiles", uid)


def require_handle(uid: str) -> dict:
    p = get(uid)
    if not p:
        raise HTTPException(409, "Pick a handle first.")
    return p


def by_handle(handle: str) -> dict | None:
    hit = db.find("profiles", {"handle": (handle or "").strip().lstrip("@").lower()}, limit=1)
    return hit[0] if hit else None


def need_handle_of(handle: str, viewer: str) -> dict:
    """The profile behind a handle, as this viewer may know it (blocked either way = not there)."""
    from app.social import friends

    p = by_handle(handle)
    if not p or friends.blocked(viewer, p["id"]):
        raise HTTPException(404, "No reader with that handle.")
    return p


def card(uid: str, viewer: str | None = None, reading: bool = False) -> dict:
    """UserCard. `reading` adds now_reading for the reader themselves, friends, or public progress."""
    p = get(uid) or {}
    out = {"user_id": uid, "handle": p.get("handle"), "display_name": p.get("display_name") or p.get("handle"),
           "avatar_url": p.get("avatar_url")}
    if p.get("sample"):
        out["sample"] = True  # a seeded example reader, marked as one on every screen
    if reading and viewer:
        from app.social import friends

        if viewer == uid or (p.get("public") or {}).get("progress") or friends.are_friends(viewer, uid):
            rows = sorted(books.shelf(uid).values(), key=lambda r: r["last_at"], reverse=True)
            if rows:
                r = rows[0]
                out["now_reading"] = {"work_id": r["work"]["work_id"], "title": r["work"]["title"],
                                      "chapter": r["chapter"]}
    return out


def user_card(uid: str) -> dict:
    """For other modules (forum, feed)."""
    return card(uid)


def me(uid: str, signed_in: bool) -> dict:
    from app.social import friends

    p = get(uid)
    return {
        "user": card(uid, uid, reading=True) if p else None,
        "bio": (p or {}).get("bio") or "",
        "public": {k: bool(((p or {}).get("public") or {}).get(k)) for k in PUBLIC_KEYS},
        "spoilers": spoilers.settings(uid),
        "friends_count": len(friends.friend_ids(uid)),
        "signed_in": signed_in,
    }


def handle_available(handle: str, uid: str) -> bool:
    handle = handle.strip().lower()
    taken = by_handle(handle)
    return bool(HANDLE.match(handle)) and (not taken or taken["id"] == uid)


def patch(uid: str, body: dict) -> None:
    changes: dict = {}
    if body.get("handle") is not None:
        handle = str(body["handle"]).strip().lower()
        if not HANDLE.match(handle):
            raise HTTPException(400, "Handles are 3-20 characters: a-z, 0-9 and _.")
        changes["handle"] = handle
    if body.get("display_name") is not None:
        changes["display_name"] = str(body["display_name"]).strip()[:40]
    if body.get("bio") is not None:
        changes["bio"] = moderation.cap_quotes(str(body["bio"]).strip()[:300]) or ""
    if body.get("avatar_url") is not None:
        url = str(body["avatar_url"]).strip()[:500]
        # pictures are uploaded (app.social.avatars); the only outside address taken is Google's photo host
        if url and url != (get(uid) or {}).get("avatar_url") and not GOOGLE_PHOTO.match(url):
            raise HTTPException(400, "Choose a picture to upload.")
        changes["avatar_url"] = url or None
    public = None
    if isinstance(body.get("public"), dict):
        public = {k: bool(v) for k, v in body["public"].items() if k in PUBLIC_KEYS}
        if any(public.values()):
            moderation.require_can_post(uid)
    moderation.require_ok(changes.get("handle"), changes.get("display_name"), changes.get("bio"))

    with db.lock():  # handles are unique
        p = get(uid)
        if not p and "handle" not in changes:
            raise HTTPException(409, "Pick a handle first.")
        if "handle" in changes:
            taken = by_handle(changes["handle"])
            if taken and taken["id"] != uid:
                raise HTTPException(409, "That handle is taken.")
        p = p or {"id": uid, "at": time.time(), "public": {}, "bio": "", "display_name": None, "avatar_url": None}
        p.update(changes)
        if public is not None:
            p["public"] = {**(p.get("public") or {}), **public}
        db.put("profiles", p)


def search(uid: str, q: str) -> list[dict]:
    from app.social import friends

    q = q.strip().lstrip("@").lower()
    if len(q) < 2:
        return []
    hidden = friends.hidden(uid)
    out = []
    for p in db.find("profiles"):
        if p["id"] == uid or p["id"] in hidden:
            continue
        if q in p["handle"] or q in (p.get("display_name") or "").lower():
            if you.sharing_allowed(you.load_user(p["id"])["profile"]):
                out.append(card(p["id"]))
        if len(out) >= 20:
            break
    return out


def view(uid: str, handle: str) -> dict:
    """Someone's profile: only what they made public, sealed for the viewer."""
    from app.social import friends

    p = need_handle_of(handle, uid)
    other = p["id"]
    public = p.get("public") or {}
    out = {"user": card(other, uid, reading=True), "bio": p.get("bio") or "", "friend": friends.status(uid, other),
           "posts": _posts(other, uid)}
    if public.get("shelf"):
        out["shelf"] = [
            {"work": r["work"], "finished": r["finished"], **({"chapter": r["chapter"]} if public.get("progress") else {})}
            for r in sorted(books.shelf(other).values(), key=lambda r: r["last_at"], reverse=True)
        ]
    if public.get("lines"):
        favs = db.find("favourites", {"owner": other, "kind": "line"}, desc=True, limit=50)
        sealed = spoilers.seal_all([{**f, "author_id": other} for f in favs], uid)
        out["favourite_lines"] = [{k: v for k, v in f.items() if k not in ("author_id", "owner", "ref")} for f in sealed]
    return out


def _posts(author: str, viewer: str) -> list[dict]:
    """Their forum posts, if the forum module offers them."""
    try:
        from app.forum import store as forum

        return forum.posts_by(author, viewer)
    except (ImportError, AttributeError):
        return []
