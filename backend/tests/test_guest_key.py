"""A guest id is public; only the browser holding its private key may act as that guest."""

import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.guest_keys


@pytest.fixture
def client(monkeypatch, tmp_path):
    from app import you
    from app.social import store_social

    monkeypatch.setattr(store_social, "_db", lambda: None)
    monkeypatch.setattr(store_social, "DATA", tmp_path, raising=False)
    store_saved: dict = {}
    monkeypatch.setattr(store_social, "get", lambda coll, _id: store_saved.get((coll, _id)))
    monkeypatch.setattr(store_social, "put", lambda coll, doc: store_saved.__setitem__((coll, doc["id"]), doc) or doc)
    you._keys.clear()
    from app.main import app

    return TestClient(app)


KEY_A = "a" * 64
KEY_B = "b" * 64


def test_first_key_is_kept_and_others_refused(client):
    me = {"X-User": "guest-abcdef123456", "X-Guest-Key": KEY_A}
    assert client.get("/you/me", headers=me).status_code == 200
    assert client.get("/you/me", headers=me).json()["user_id"] == "guest-abcdef123456"
    thief = {"X-User": "guest-abcdef123456", "X-Guest-Key": KEY_B}
    assert client.get("/you/me", headers=thief).status_code == 401


def test_missing_or_malformed_key_refused(client):
    assert client.get("/you/me", headers={"X-User": "guest-000000000001"}).status_code == 401
    assert client.get("/you/me", headers={"X-User": "guest-000000000001", "X-Guest-Key": "short"}).status_code == 401


def test_key_in_query_for_browser_loaded_urls(client):
    assert client.get("/you/me", params={"user": "guest-00000000000f", "key": KEY_A}).status_code == 200
    assert client.get("/you/me", params={"user": "guest-00000000000f", "key": KEY_B}).status_code == 401
