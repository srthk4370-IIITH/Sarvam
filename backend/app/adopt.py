"""POST /you/adopt-guest: move what a guest did onto the account they just signed in to.

Rules: the account's own data is never dropped or overwritten, lists are joined, reading positions take the
furthest. Each step writes the account's copy before deleting the guest's, and nothing is summed, so a call
that failed half way can simply be made again. When the account already has a handle, the guest's profile,
friendships and invite links are dropped instead of moved. Blocks (both ways) always follow the reader.
"""

from __future__ import annotations

import json
import logging
import threading
from collections import Counter

from app import reader_model, reading, reviews, store, user_state, you
from app.forum import store as forum
from app.social import chats, moderation, store_social as db

log = logging.getLogger(__name__)

POSITION_KEYS = {"position", "max_position", "last_position"}
TIME_KEYS = ("ts", "at", "started_at", "created_at", "created")
_lock = threading.Lock()  # one adoption at a time: a double tap must not merge twice over itself


# ---------- merging ----------

def _key(item) -> str:
    """What makes two list entries the same one."""
    if isinstance(item, dict):
        if item.get("id") is not None:
            return f"id:{item['id']}"
        for k in ("word", "endpoint"):
            if isinstance(item.get(k), str):
                return f"{k}:{item[k].lower()}"
    return json.dumps(item, sort_keys=True, ensure_ascii=False)


def _union(mine: list, theirs: list) -> list:
    seen = {_key(x) for x in mine}
    out = list(mine)
    for x in theirs:
        if _key(x) not in seen:
            seen.add(_key(x))
            out.append(x)
    for t in TIME_KEYS:  # keep histories in order, so "the last one" is still the latest
        if len(out) > len(mine) and all(isinstance(x, dict) and isinstance(x.get(t), (int, float)) for x in out):
            out.sort(key=lambda x: x[t])
            break
    return out


def _merge(mine, theirs, key: str | None = None):
    """The account's value (`mine`), filled in from the guest's."""
    if mine is None or mine == "":
        return theirs
    if isinstance(mine, dict) and isinstance(theirs, dict):
        return {**theirs, **{k: _merge(v, theirs[k], k) if k in theirs else v for k, v in mine.items()}}
    if isinstance(mine, list) and isinstance(theirs, list):
        return _union(mine, theirs)
    if key in POSITION_KEYS and isinstance(mine, (int, float)) and isinstance(theirs, (int, float)):
        return max(mine, theirs)
    return mine


def _pick(fn, a, b):
    values = [v for v in (a, b) if v is not None]
    return fn(values) if values else None


# ---------- the reader's own document ----------

def _merge_profile(mine: dict, theirs: dict) -> dict:
    default = you.default_profile()
    out = _merge(mine, theirs)
    for k, v in default.items():
        if k not in ("accessibility", "help_dial_books", "interests") and mine.get(k) == v:
            out[k] = theirs.get(k, v)  # the account never chose this one
    out["accessibility"] = {
        k: theirs["accessibility"].get(k, v) if mine["accessibility"].get(k, v) == v else mine["accessibility"][k]
        for k, v in you.DEFAULT_ACCESSIBILITY.items()}
    out["interests"] = out["interests"][:12]
    consent_from = theirs if mine.get("age_band") is None else mine  # consent belongs to the declared age
    out["guardian_consent"] = bool(consent_from.get("guardian_consent"))
    if you.is_minor(out) and not you.is_minor(mine) and out.get("nudges") is None:
        out["nudges"] = False
    return out


def _merge_user(mine: dict, theirs: dict) -> None:
    """Fold the guest's document into the account's, in place."""
    books = dict(mine["books"])
    for book_id, b in theirs["books"].items():
        a = books.get(book_id)
        if a is None:
            books[book_id] = b
            continue
        row = _merge(a, b)
        for k, fn in (("position", max), ("max_position", max), ("last_at", max), ("seconds", max),
                      ("started_at", min), ("finished_at", min)):
            row[k] = _pick(fn, a.get(k), b.get(k))
        books[book_id] = row
    days = dict(mine["days"])
    for day, d in theirs["days"].items():
        a = days.get(day)
        row = _merge(a, d) if a else d
        for k in ("seconds", "pages"):
            if a and (k in a or k in d):
                row[k] = max(a.get(k, 0), d.get(k, 0))
        days[day] = row
    opted = [s for s in (mine["streak"], theirs["streak"]) if s.get("opt_in")]
    streak = {"opt_in": bool(opted), "since": min((s["since"] for s in opted if s.get("since")), default=None)}
    profile = _merge_profile(mine["profile"], theirs["profile"])
    created = _pick(min, mine.get("created_at"), theirs.get("created_at"))
    merged = _merge(mine, {k: v for k, v in theirs.items() if k != "voice"})
    merged.update(user_id=mine["user_id"], created_at=created, profile=profile, books=books, days=days, streak=streak)
    merged["push"]["subscriptions"] = merged["push"]["subscriptions"][-5:]
    if you.is_minor(profile):  # DPDP, as when a profile becomes a minor's
        merged["days"] = {d: {"seconds": v.get("seconds", 0)} for d, v in days.items()}
    mine.clear()
    mine.update(merged)


def _delete_voice(voice: dict) -> bool:
    from app.sarvam import client as sarvam

    try:
        sarvam.delete_voice(voice["id"])
        return True
    except Exception:
        log.exception("A guest's cloned voice could not be deleted at Sarvam; kept for another try")
        return False


def _adopt_user(guest: str, uid: str, moved: Counter) -> None:
    if store.read_user(guest) is None:
        return
    theirs = you.load_user(guest)
    voice = theirs.get("voice")

    def apply(mine: dict) -> bool:
        _merge_user(mine, theirs)
        if voice and not mine.get("voice") and not you.is_minor(mine["profile"]):
            mine["voice"] = voice
            return True
        return bool(voice) and (mine.get("voice") or {}).get("id") == voice["id"]

    kept = you.update_user(uid, apply)
    moved["books"] += len(theirs["books"])
    moved["words"] += len(theirs["words"])
    moved["profile"] += 1
    if voice and not kept and not _delete_voice(voice):
        you.update_user(guest, lambda d: (d.clear(), d.update(you._blank_user(guest), voice=voice)))
        return
    store.delete_user(guest)


# ---------- sidecars and their recordings ----------

def _adopt_why(book_id: str, guest: str, uid: str, mine: dict, theirs: dict) -> None:
    """"Why I started" is one recording, so it is taken whole; its file is named after its owner."""
    why = theirs.pop("why", None)
    if not why:
        return
    audio = why.get("audio")
    if "why" in mine:
        if audio and audio != mine["why"].get("audio"):
            (reading.MEDIA_DIR / book_id / audio).unlink(missing_ok=True)
        return
    if audio and guest in audio:
        renamed = audio.replace(guest, uid)
        source = reading.MEDIA_DIR / book_id / audio
        if source.exists():
            source.replace(source.with_name(renamed))
        why = {**why, "audio": renamed}
    mine["why"] = why


def _adopt_sidecars(guest: str, uid: str, moved: Counter) -> None:
    minor = you.is_minor(you.load_user(uid)["profile"])
    if minor:  # no behavioural data for under-18s
        store.delete_user_sidecars(guest, "reader")
        store.delete_user_sidecars(uid, "reader")
    for book_id, stored in store.backend.user_sidecars():
        kind, _, owner = stored.partition(user_state.SEP)
        if owner != guest:
            continue
        theirs = store.backend.read_sidecar(book_id, stored) or {}
        target = user_state.name(kind, uid)
        mine = store.backend.read_sidecar(book_id, target)
        mine = {} if mine is None else mine
        if kind == "reading":
            _adopt_why(book_id, guest, uid, mine, theirs)
        merged = _merge(mine, theirs)
        if kind == "reader":
            merged["events"] = merged.get("events", [])[-reader_model.MAX_EVENTS:]
        store.backend.write_sidecar(book_id, target, merged)
        store.backend.delete_sidecar(book_id, stored)
        store._touch(book_id)
        moved["sidecars"] += 1


# ---------- social ----------

def _swap(ids: list, guest: str, uid: str) -> list:
    return list(dict.fromkeys(uid if i == guest else i for i in ids))


def _rewrite(coll: str, field: str, guest: str, uid: str) -> int:
    docs = db.find(coll, {field: guest})
    for doc in docs:
        db.put(coll, {**doc, field: uid})
    return len(docs)


def _adopt_edges(guest: str, uid: str, moved: Counter) -> None:
    """Friendships and invite links follow the guest's handle only; blocks always follow the reader."""
    keep = db.get("profiles", uid) is None
    for row in db.find("friends", {"users": guest}):
        users = sorted(_swap(row["users"], guest, uid))
        if keep and len(users) == 2:
            new_id = "|".join(users)
            old = db.get("friends", new_id)
            if not old or (old["status"] != "friends" and row["status"] == "friends"):
                db.put("friends", {**row, "id": new_id, "users": users,
                                   "from": uid if row["from"] == guest else row["from"]})
                moved["friends"] += 1
        db.delete("friends", row["id"])
    for invite in db.find("invites", {"uid": guest}):
        if keep:
            db.put("invites", {**invite, "uid": uid})
            moved["invites"] += 1
        else:
            db.delete("invites", invite["id"])
    for block in db.find("blocks", {"by": guest}) + db.find("blocks", {"target": guest}):
        by, target = (uid if block[k] == guest else block[k] for k in ("by", "target"))
        if by != target:
            db.put("blocks", {**block, "id": f"{by}|{target}", "by": by, "target": target})
            db.delete("friends", "|".join(sorted((by, target))))
            moved["blocks"] += 1
        db.delete("blocks", block["id"])


def _adopt_chats(guest: str, uid: str, moved: Counter) -> None:
    mine = {c["id"]: c for c in db.find("chats", {"members": guest}) + db.find("chats", {"invited": guest})}
    for old_id, chat in mine.items():
        members = _swap(chat["members"], guest, uid)
        reads = dict(chat.get("reads") or {})
        if guest in reads:
            reads[uid] = max(reads.pop(guest), reads.get(uid, 0))
        chat = {**chat, "members": members, "reads": reads}
        if "invited" in chat:
            chat["invited"] = [i for i in _swap(chat["invited"], guest, uid) if i not in members]
        if chat.get("created_by") == guest:
            chat["created_by"] = uid
        if chat["kind"] != "dm":
            db.put("chats", chat)
            moved["chats"] += 1
            continue
        if len(members) < 2:  # the guest and the account messaging each other
            for m in db.find("messages", {"chat_id": old_id}):
                db.delete("messages", m["id"])
            db.delete("chats", old_id)
            continue
        new_id = chats.dm_id(*members)  # a DM's id is made from its two readers
        other = db.get("chats", new_id)
        if other:
            reads = {k: max(reads.get(k, 0), other["reads"].get(k, 0)) for k in {*reads, *other["reads"]}}
            chat = {**other, "reads": reads, "at": max(chat["at"], other["at"])}
        db.put("chats", {**chat, "id": new_id, "members": sorted(members)})
        _rewrite("messages", "chat_id", old_id, new_id)
        db.delete("chats", old_id)
        moved["chats"] += 1


def _adopt_reviews(guest: str, uid: str, moved: Counter) -> None:
    for doc in db.find("reviews", {"uid": guest}):
        new_id = reviews._id(doc["work_id"], uid)
        if not db.get("reviews", new_id):  # one per reader per work: the account's stays
            helpful = [v for v in _swap(doc.get("helpful") or [], guest, uid) if v != uid]
            db.put("reviews", {**doc, "id": new_id, "uid": uid, "helpful": helpful})
            moved["reviews"] += 1
        db.delete("reviews", doc["id"])
    for doc in db.find("reviews", {"helpful": guest}):
        helpful = [v for v in _swap(doc["helpful"], guest, uid) if v != doc["uid"]]
        db.put("reviews", {**doc, "helpful": helpful})


def _adopt_social(guest: str, uid: str, moved: Counter) -> None:
    with db.lock():
        _adopt_edges(guest, uid, moved)
        _adopt_chats(guest, uid, moved)
        moved["messages"] += _rewrite("messages", "author_id", guest, uid)
        moved["lines"] += _rewrite("lines", "author_id", guest, uid)
        for line in db.find("lines", {"to": guest}):
            db.put("lines", {**line, "to": _swap(line["to"], guest, uid)})
        for fav in db.find("favourites", {"owner": guest}):
            if db.find("favourites", {"owner": uid, "kind": fav["kind"], "ref": fav["ref"]}, limit=1):
                db.delete("favourites", fav["id"])
            else:
                db.put("favourites", {**fav, "owner": uid})
                moved["favourites"] += 1
        _adopt_reviews(guest, uid, moved)
        _rewrite("unseals", "by", guest, uid)
        _rewrite("reports", "by", guest, uid)
        db.move_audio(guest, uid)

        profile = db.get("profiles", guest)
        if profile:
            if db.get("profiles", uid) is None:
                if you.load_user(uid)["profile"].get("age_band") == "under13":
                    profile["public"] = {}
                db.put("profiles", {**profile, "id": uid})
                moved["handle"] += 1
            db.delete("profiles", guest)


def _adopt_forum(guest: str, uid: str, moved: Counter) -> None:
    for code in store.shared_codes(forum.KIND):
        doc = store.read_shared(forum.KIND, code)
        if not doc or f'"{guest}"' not in json.dumps(doc):
            continue

        def apply(d: dict) -> None:
            d["members"] = _swap(d["members"], guest, uid)
            for name in ("posts", "comments"):
                for item in d[name].values():
                    if item["author_id"] == guest:
                        item["author_id"] = uid
                        moved[name] += 1
                    votes = item.get("votes") or {}
                    if guest in votes:
                        votes.setdefault(uid, votes.pop(guest))
                        votes.pop(guest, None)
                        moved["votes"] += 1

        forum.mutate(doc["work_id"], apply)
    forum._catalog = (0.0, {})  # who reads what is cached for a few seconds


def _adopt_shared(guest: str, uid: str, moved: Counter) -> None:
    """Take cards, guess duels, voice-note circles and recommendations (app.you_social)."""
    for kind, owner, entries in (("cards", "user_id", None), ("duels", "created_by", "entries"),
                                 ("circles", "created_by", "notes"), ("recs", "from_user", None)):
        for code in store.shared_codes(kind):
            doc = store.read_shared(kind, code)
            if not doc or f'"{guest}"' not in json.dumps(doc):
                continue

            def apply(d: dict) -> None:
                if d.get(owner) == guest:
                    d[owner] = uid
                if not entries:
                    return
                if kind == "duels" and any(e["user_id"] == uid for e in d[entries]):
                    d[entries] = [e for e in d[entries] if e["user_id"] != guest]  # one guess each
                for e in d[entries]:
                    if e["user_id"] == guest:
                        e["user_id"] = uid

            you.update_shared(kind, code, apply)
            moved[kind] += 1


def adopt(guest: str, uid: str) -> dict:
    """Move `guest`'s data to `uid`. Returns {moved: {what: count}}; empty when there was nothing left."""
    moderation.rate_limit(uid, "adopt")
    moved: Counter = Counter()
    with _lock:
        _adopt_user(guest, uid, moved)  # first: it settles the age band the rest depends on
        _adopt_sidecars(guest, uid, moved)
        _adopt_social(guest, uid, moved)
        _adopt_forum(guest, uid, moved)
        _adopt_shared(guest, uid, moved)
    counts = {k: n for k, n in moved.items() if n}
    log.info("Adopted a guest into %s: %s", uid, counts)  # never the guest id: it grants access
    return {"moved": counts}
