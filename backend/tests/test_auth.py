"""Sign-in first: no guests, media tokens, verify-to-post, and who may play a recording."""

import pytest
from fastapi.testclient import TestClient

from app import you
from app.main import app
from app.social import store_social as db


@pytest.fixture
def anon():
    return TestClient(app)


@pytest.fixture
def social(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DIR", tmp_path)
    monkeypatch.setattr(db, "_db", lambda: None)


def firebase(monkeypatch, **claims):
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "test")
    monkeypatch.delenv("ALLOW_DEV_USER", raising=False)
    monkeypatch.setattr(you, "_verify_firebase", lambda token: {"uid": "abc", **claims})
    return {"Authorization": "Bearer t"}


def test_signed_out_is_turned_away_except_public_routes(anon, monkeypatch):
    monkeypatch.delenv("ALLOW_DEV_USER")
    assert anon.get("/you/profile", headers={"X-User": "guest-abcdef123456"}).status_code == 401
    assert anon.get("/books").status_code == 401
    assert anon.get("/health").status_code == 200
    assert anon.get("/languages").status_code == 200


def test_media_token_works_for_get_only(anon, auth_headers):
    token = anon.get("/auth/media-token", headers=auth_headers("fb_test")).json()["token"]
    assert anon.get(f"/you/profile?mt={token}").json()["user_id"] == "fb_test"
    assert anon.patch(f"/you/profile?mt={token}", json={}).status_code == 401
    assert anon.get(f"/auth/media-token?mt={token}").status_code == 401
    assert anon.get(f"/you/profile?mt={token[:-1]}x").status_code == 401
    assert you.media_user("fb_test.1." + you._sign("fb_test.1")) is None  # expired


@pytest.mark.parametrize("claims,demo,allowed", [
    ({"email": "a@b.co"}, "", False),
    ({"email": "a@b.co", "email_verified": True}, "", True),
    ({"email": "a@b.co", "firebase": {"sign_in_provider": "google.com"}}, "", True),
    ({"email": "Demo@b.co"}, "demo@b.co", True),
])
def test_posting_needs_a_verified_email(anon, social, monkeypatch, claims, demo, allowed):
    headers = firebase(monkeypatch, **claims)
    monkeypatch.setenv("DEMO_EMAILS", demo)
    r = anon.post("/social/invite", headers=headers)
    assert (r.status_code != 403) == allowed
    if not allowed:
        assert r.json()["detail"] == "Verify your email to post."
        assert anon.post("/forum/works/x/join", headers=headers).status_code == 403
        assert anon.patch("/social/me", headers=headers, json={"handle": "reader_1"}).status_code == 200


def test_only_people_it_was_shared_with_can_play_a_recording(anon, social, auth_headers):
    audio = db.put_audio(b"RIFF", "audio/wav", "fb_a")
    db.put("chats", {"id": "c1", "members": ["fb_a", "fb_b"], "kind": "dm"})
    db.put("messages", {"id": "m1", "chat_id": "c1", "author_id": "fb_a", "audio_id": audio, "at": 0})
    assert anon.get(f"/social/audio/{audio}", headers=auth_headers("fb_b")).status_code == 200
    assert anon.get(f"/social/audio/{audio}", headers=auth_headers("fb_c")).status_code == 403
    assert anon.get(f"/social/audio/{audio}").status_code == 401


def test_public_you_posts_need_verified_email():
    """Cards, duels, voice notes and recommendations are seen by others."""
    from app import you
    from app.routes_you import router

    gated = {r.path for r in router.routes if any(d.call is you.require_verified for d in r.dependant.dependencies)}
    assert gated == {"/you/cards", "/you/duels", "/you/duels/{code}/join", "/you/notes", "/you/recommend"}
