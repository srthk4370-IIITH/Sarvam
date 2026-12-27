"""POST /you/adopt-guest (no network). Runs against the JSON store and MongoDB (mongomock)."""

import mongomock
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import adopt, reading, reviews, store, user_state, you
from app.forum import store as forum
from app.main import app
from app.you import guest_key_ok as REAL_GUEST_KEY_OK  # captured before conftest relaxes it
from app.social import chats, moderation, store_social as db
from app.store_mongo import MongoBackend

GUEST, OTHER, UID = "guest-aaaaaaaaaaaa", "guest-bbbbbbbbbbbb", "fb_abc123"
BOOK, WORK = "abc123", "a-tale__someone"


@pytest.fixture(params=["json", "mongo"])
def data(request, tmp_path, monkeypatch):
    for d in ("books", "users", "shared", "media"):
        (tmp_path / d).mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    backend = store.JsonBackend() if request.param == "json" else MongoBackend(mongomock.MongoClient().db)
    monkeypatch.setattr(store, "backend", backend)
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(you, "USERS_DIR", tmp_path / "users")
    monkeypatch.setattr(you, "SHARED_DIR", tmp_path / "shared")
    monkeypatch.setattr(reading, "MEDIA_DIR", tmp_path / "media")
    monkeypatch.setattr(moderation, "_hits", {})
    store.save_book({"id": BOOK, "title": "A Tale", "author": "Someone", "total_positions": 100,
                     "chapters": [{"index": 0, "title": "One", "start": 0, "end": 100, "passages": [], "pages": []}]})
    return tmp_path


def put_state(uid, **keys):
    with user_state.as_user(uid):
        store.write_sidecar(BOOK, "state", keys)


def get_state(uid):
    with user_state.as_user(uid):
        return store.read_sidecar(BOOK, "state")


def pin(i, position=5):
    return {"id": i, "question": f"why {i}?", "position": position, "at": position}


def read_to(uid, position, **extra):
    def apply(d):
        d["books"][BOOK] = {"position": position, "max_position": position, "started_at": position,
                            "last_at": position, "finished_at": None, "seconds": float(position)}
        d.update(extra)

    you.update_user(uid, apply)


def guest_with_everything(media):
    read_to(GUEST, 40, why={BOOK: "for the sea"})
    you.patch_profile(GUEST, {"age_band": "18plus", "daily_goal_minutes": 30})
    put_state(GUEST, pins=[pin("p1")])
    (media / BOOK).mkdir(exist_ok=True)
    (media / BOOK / f"why-{GUEST}.webm").write_bytes(b"me")
    with user_state.as_user(GUEST):
        store.write_sidecar(BOOK, "reading", {"last_position": 40, "why": {"audio": f"why-{GUEST}.webm", "at": 1}})
    db.put("profiles", {"id": GUEST, "handle": "ann", "public": {"shelf": True}})
    db.put("profiles", {"id": OTHER, "handle": "bob", "public": {}})
    db.put("friends", {"id": "|".join(sorted((GUEST, OTHER))), "users": sorted((GUEST, OTHER)), "status": "friends",
                       "from": GUEST, "at": 1})
    chat = chats.dm_between(GUEST, OTHER)
    audio = db.put_audio(b"hello", "audio/webm", GUEST)
    db.put("messages", {"id": "m1", "chat_id": chat["id"], "author_id": GUEST, "at": 1, "kind": "voice",
                        "audio_id": audio})
    db.put("chats", {"id": "club1", "kind": "club", "members": [GUEST, OTHER], "invited": [], "created_by": GUEST,
                     "reads": {GUEST: 3}, "at": 1, "title": "C", "work_id": WORK})
    db.put("favourites", {"id": "f1", "owner": GUEST, "kind": "line", "ref": "r1", "at": 1})
    db.put("blocks", {"id": f"guest-cccccccccccc|{GUEST}", "by": "guest-cccccccccccc", "target": GUEST, "at": 1})
    db.put("invites", {"id": "inv1", "uid": GUEST, "at": 1})
    db.put("reviews", {"id": reviews._id(WORK, GUEST), "work_id": WORK, "uid": GUEST, "rating": 4, "text": "good",
                       "helpful": [OTHER], "at": 1})
    forum.mutate(WORK, lambda d: (
        d["members"].append(GUEST),
        d["posts"].update(p1={"id": "p1", "author_id": GUEST, "votes": {GUEST: 1, OTHER: 1}}),
        d["comments"].update(c1={"id": "c1", "author_id": OTHER, "post_id": "p1", "votes": {GUEST: -1}})))
    you.save_shared("cards", "CARD1234", {"code": "CARD1234", "user_id": GUEST})
    you.save_shared("duels", "DUEL12", {"created_by": GUEST, "entries": [{"user_id": GUEST, "guess": "x"}]})
    return chat, audio


def test_into_an_empty_account_then_again(data):
    old_chat, audio = guest_with_everything(data / "media")
    moved = adopt.adopt(GUEST, UID)["moved"]
    assert moved["handle"] == 1 and moved["friends"] == 1 and moved["reviews"] == 1 and moved["posts"] == 1

    user = you.load_user(UID)
    assert user["books"][BOOK]["max_position"] == 40 and user["why"] == {BOOK: "for the sea"}
    assert user["profile"]["age_band"] == "18plus" and user["profile"]["daily_goal_minutes"] == 30
    assert get_state(UID)["pins"] == [pin("p1")]
    with user_state.as_user(UID):
        why = store.read_sidecar(BOOK, "reading")["why"]
    assert why["audio"] == f"why-{UID}.webm" and (data / "media" / BOOK / why["audio"]).read_bytes() == b"me"

    assert db.get("profiles", UID)["handle"] == "ann" and db.get("profiles", GUEST) is None
    assert db.find("friends", {"users": UID, "status": "friends"}) and not db.find("friends", {"users": GUEST})
    dm = chats.dm_between(UID, OTHER)
    assert dm["id"] != old_chat["id"] and db.get("chats", old_chat["id"]) is None
    assert db.get("messages", "m1") == {"id": "m1", "chat_id": dm["id"], "author_id": UID, "at": 1, "kind": "voice",
                                        "audio_id": audio}
    club = db.get("chats", "club1")
    assert club["members"] == [UID, OTHER] and club["created_by"] == UID and club["reads"] == {UID: 3}
    assert db.get("favourites", "f1")["owner"] == UID and db.get("invites", "inv1")["uid"] == UID
    assert db.get("blocks", f"guest-cccccccccccc|{UID}")
    assert db.get("reviews", reviews._id(WORK, UID))["helpful"] == [OTHER]
    doc = forum.read(WORK)
    assert doc["members"] == [UID] and doc["posts"]["p1"]["author_id"] == UID
    assert doc["posts"]["p1"]["votes"] == {UID: 1, OTHER: 1} and doc["comments"]["c1"]["votes"] == {UID: -1}
    assert you.load_shared("cards", "CARD1234")["user_id"] == UID
    assert you.load_shared("duels", "DUEL12")["entries"][0]["user_id"] == UID
    db.delete_audio_of(GUEST)
    assert db.get_audio(audio)  # now the account's

    assert store.read_user(GUEST) is None and get_state(GUEST) is None
    before = you.load_user(UID)
    assert adopt.adopt(GUEST, UID) == {"moved": {}}
    assert you.load_user(UID) == before


def test_into_an_account_with_data_nothing_of_it_is_lost(data):
    guest_with_everything(data / "media")
    read_to(UID, 70, why={BOOK: "a gift"})
    you.patch_profile(UID, {"age_band": "18plus", "daily_goal_minutes": 45})
    put_state(UID, pins=[pin("p9", 60)], why={"text": "mine"})
    with user_state.as_user(UID):
        store.write_sidecar(BOOK, "reading", {"last_position": 70, "why": {"audio": None, "text": "mine", "at": 2}})
    db.put("profiles", {"id": UID, "handle": "annie", "public": {}})
    db.put("reviews", {"id": reviews._id(WORK, UID), "work_id": WORK, "uid": UID, "rating": 2, "text": "mine",
                       "helpful": [GUEST], "at": 2})
    db.put("favourites", {"id": "f2", "owner": UID, "kind": "line", "ref": "r1", "at": 2})

    adopt.adopt(GUEST, UID)

    user = you.load_user(UID)
    assert user["books"][BOOK]["max_position"] == 70 and user["why"] == {BOOK: "a gift"}
    assert user["profile"]["daily_goal_minutes"] == 45
    assert [p["id"] for p in get_state(UID)["pins"]] == ["p1", "p9"]
    with user_state.as_user(UID):
        saved = store.read_sidecar(BOOK, "reading")
    assert saved["last_position"] == 70 and saved["why"] == {"audio": None, "text": "mine", "at": 2}
    assert db.get("profiles", UID)["handle"] == "annie" and db.get("profiles", GUEST) is None
    assert not db.find("friends", {"users": GUEST}) and not db.find("friends", {"users": UID})
    assert db.get("invites", "inv1") is None
    mine = db.find("reviews", {"work_id": WORK})
    assert len(mine) == 1 and mine[0]["text"] == "mine" and mine[0]["helpful"] == []
    assert [f["id"] for f in db.find("favourites", {"owner": UID})] == ["f2"]
    assert db.get("messages", "m1")["author_id"] == UID and db.get("blocks", f"guest-cccccccccccc|{UID}")
    assert forum.read(WORK)["posts"]["p1"]["author_id"] == UID


def test_under_18_brings_no_behavioural_data(data):
    with user_state.as_user(GUEST):
        store.write_sidecar(BOOK, "reader", {"events": [{"type": "ask", "ts": 1}]})
    you.update_user(GUEST, lambda d: d["days"].update({"2026-12-27": {"seconds": 60, "pages": 3}}))
    you.patch_profile(UID, {"age_band": "13to17"})
    adopt.adopt(GUEST, UID)
    assert you.load_user(UID)["days"] == {"2026-12-27": {"seconds": 60}}
    assert store.sidecar_users(BOOK, "reader") == []


def test_dms_with_the_same_person_are_joined(data):
    for uid, mid in ((GUEST, "m1"), (UID, "m2")):
        chat = chats.dm_between(uid, OTHER)
        db.put("messages", {"id": mid, "chat_id": chat["id"], "author_id": uid, "at": 1, "kind": "text", "text": mid})
    adopt.adopt(GUEST, UID)
    dm = chats.dm_between(UID, OTHER)
    assert {m["id"] for m in db.find("messages", {"chat_id": dm["id"]})} == {"m1", "m2"}
    assert len(db.find("chats", {"members": OTHER})) == 1


def test_route_rules(data, monkeypatch):
    client = TestClient(app)
    body = {"guest_id": GUEST}
    assert client.post("/you/adopt-guest", json=body, headers={"X-User": GUEST}).status_code == 403
    assert client.post("/you/adopt-guest", json=body, headers={"X-User": UID}).status_code == 403

    monkeypatch.setenv("FIREBASE_PROJECT_ID", "demo")

    def verify(token):
        if token != "good":
            raise ValueError("bad token")
        return {"uid": "abc123"}

    monkeypatch.setattr(you, "_verify_firebase", verify)
    bad = client.post("/you/adopt-guest", json=body, headers={"Authorization": "Bearer junk"})
    assert bad.status_code == 401
    signed_in = {"Authorization": "Bearer good"}
    for guest_id in ("local", "fb_someone", "guest-short", "guest-AAAAAAAAAAAA", GUEST + "\n", "guest-../../etc"):
        assert client.post("/you/adopt-guest", json={"guest_id": guest_id}, headers=signed_in).status_code == 400
    read_to(GUEST, 10)
    # guest ids are public: adopting needs this guest's own key, and an unknown guest fails closed
    monkeypatch.setattr(you, "guest_key_ok", REAL_GUEST_KEY_OK)
    monkeypatch.setattr(you, "_keys", {})
    key = "k" * 40
    assert client.post("/you/adopt-guest", json=body, headers=signed_in).status_code == 403
    assert client.post("/you/adopt-guest", json=body, headers={**signed_in, "X-Guest-Key": key}).status_code == 403
    assert you.guest_key_ok(GUEST, key)  # this browser's key is registered on first use
    assert client.post("/you/adopt-guest", json=body, headers={**signed_in, "X-Guest-Key": "w" * 40}).status_code == 403
    signed_in = {**signed_in, "X-Guest-Key": key}
    ok = client.post("/you/adopt-guest", json=body, headers=signed_in)
    assert ok.status_code == 200 and ok.json()["moved"]["books"] == 1
    assert you.load_user(UID)["books"][BOOK]["position"] == 10

    monkeypatch.setitem(moderation.LIMITS, "adopt", 1)
    with pytest.raises(HTTPException):
        adopt.adopt(GUEST, UID)
    assert client.post("/you/adopt-guest", json=body, headers=signed_in).status_code == 429
