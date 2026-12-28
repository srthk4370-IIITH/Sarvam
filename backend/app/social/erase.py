"""Remove everything social a user made (called when they erase their account, PRD 4.3)."""

from __future__ import annotations

from app.social import store_social as db


def _drop_message(m: dict) -> None:
    for t in db.find("translations", {"message_id": m["id"]}):
        db.delete("translations", t["id"])
    db.delete("messages", m["id"])


def erase(uid: str) -> None:
    from app.forum import store as forum  # posts, comments and votes go with the account

    forum.erase(uid)
    from app import reviews  # their book reviews and "helpful" marks (PRD 7.15)

    reviews.erase(uid)
    for chat in db.find("chats", {"members": uid}) + db.find("chats", {"invited": uid}):
        chat["members"] = [m for m in chat["members"] if m != uid]
        chat["invited"] = [m for m in chat.get("invited", []) if m != uid]
        chat.get("reads", {}).pop(uid, None)
        chat.get("unread", {}).pop(uid, None)
        chat.pop("last", None)  # found again from the messages that remain
        if chat["kind"] == "dm" or not chat["members"]:  # a DM goes entirely, audio and all
            for m in db.find("messages", {"chat_id": chat["id"]}):
                _drop_message(m)
            db.delete("chats", chat["id"])
        else:
            db.put("chats", chat)
    for m in db.find("messages", {"author_id": uid}):
        _drop_message(m)
    for coll, field in (("lines", "author_id"), ("links", "author_id"), ("favourites", "owner"),
                        ("friends", "users"), ("blocks", "by"), ("blocks", "target"), ("invites", "uid"),
                        ("unseals", "by"), ("reached", "uid")):
        for doc in db.find(coll, {field: uid}):
            db.delete(coll, doc["id"])
    db.delete_audio_of(uid)
    for coll in ("lines", "messages"):  # reactions on what others wrote
        for doc in db.find(coll, {f"reactions.{uid}": {"$exists": True}}) if db._db() is not None else \
                [d for d in db.find(coll) if uid in (d.get("reactions") or {})]:
            db.change(coll, doc["id"], unset=[f"reactions.{uid}"])
    db.delete("reel_seen", uid)
    db.delete("profiles", uid)
