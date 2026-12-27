"""The reader's memory: what is kept, what never is, and that the reader can edit and delete it."""

import uuid

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app import memory, routes_memory, user_state, you
from app.sarvam import client as sarvam


@pytest.fixture
def uid():
    return f"guest-mem-{uuid.uuid4().hex[:10]}"


@pytest.fixture(autouse=True)
def _no_model(monkeypatch):
    monkeypatch.setattr(sarvam, "is_yes", lambda *a, **k: (False, 0.0))


def _says(monkeypatch, *facts):
    monkeypatch.setattr(sarvam, "chat_json", lambda *a, **k: {"facts": [{"key": k_, "value": v} for k_, v in facts]})


def test_learn_edit_delete(monkeypatch, uid):
    _says(monkeypatch, ("city", "Pune"), ("likes", "mysteries"), ("nonsense", "x"))
    noted = memory.learn(uid, "I live in Pune and I love mysteries", "said")
    assert [(f["key"], f["value"]) for f in noted] == [("city", "Pune"), ("likes", "mysteries")]
    assert you.load_user(uid)["profile"]["city"] == "Pune"
    assert "Pune" in memory.hints(uid)
    assert memory.learn(uid, "I live in Pune", "said") == []  # nothing new
    assert memory.delete(uid, noted[0]["id"])
    assert memory.get(uid, "city") is None and "Pune" not in memory.hints(uid)


@pytest.mark.parametrize("value", [
    "has diabetes", "therapy on Fridays", "Hindu", "goes to temple", "Brahmin", "votes BJP", "earns 12 lakh",
    "has a home loan", "with my wife", "visits temples", "follows elections", "has asthma", "wedding planning", "recently divorced", "शादी के बाद",
])
def test_sensitive_is_never_stored(monkeypatch, uid, value):
    _says(monkeypatch, ("interests", value))
    assert memory.learn(uid, f"I am {value}", "said") == []
    with pytest.raises(HTTPException) as e:
        memory.put(uid, "interests", value)
    assert e.value.status_code == 422
    assert memory.list_facts(uid) == [] and memory.hints(uid) == ""


def test_model_check_blocks_and_fails_closed(monkeypatch, uid):
    _says(monkeypatch, ("interests", "insulin pumps"))
    monkeypatch.setattr(sarvam, "is_yes", lambda *a, **k: (True, 0.9))
    assert memory.learn(uid, "I use insulin pumps", "said") == []

    def down(*a, **k):
        raise sarvam.SarvamError("down", 503)

    monkeypatch.setattr(sarvam, "is_yes", down)
    assert memory.learn(uid, "I use insulin pumps", "said") == []
    with pytest.raises(HTTPException) as e:
        memory.put(uid, "city", "Pune")
    assert e.value.status_code == 503 and memory.list_facts(uid) == []


def test_minors_are_not_learned_from(monkeypatch, uid):
    you.update_user(uid, lambda d: d["profile"].update(age_band="13to17"))
    _says(monkeypatch, ("city", "Pune"))
    assert memory.learn(uid, "I live in Pune", "said") == []


def test_talk_language(uid):
    token = user_state.uid_var.set(uid)
    try:
        assert sarvam.reply_language("hi-IN") == "hi-IN"  # nothing chosen: what was asked for
        memory.put(uid, "talk_language", "ta-IN")
        assert sarvam.reply_language("en-IN") == "ta-IN"
    finally:
        user_state.uid_var.reset(token)


def test_routes(uid):
    app = FastAPI()
    app.include_router(routes_memory.router)
    app.dependency_overrides[you.user_id] = lambda: uid
    c = TestClient(app)
    fact = c.put("/memory/city", json={"value": "Pune"}).json()
    assert c.get("/memory").json()["facts"][0]["value"] == "Pune"
    assert c.delete(f"/memory/{fact['id']}").status_code == 200
    assert c.get("/memory").json()["facts"] == []
    assert c.delete("/memory/nope").status_code == 404
    assert c.put("/memory/religion", json={"value": "x"}).status_code == 404


def test_talk_language_forgotten_or_changed(uid):
    memory.put(uid, "talk_language", "ta-IN")
    you.update_user(uid, lambda d: d["profile"].update(talk_language="en-IN"))  # changed back in Settings
    assert memory.chosen_language(uid) == "en-IN"
    fact = memory.put(uid, "talk_language", "hi-IN")
    assert memory.delete(uid, fact["id"])
    assert memory.chosen_language(uid) is None
