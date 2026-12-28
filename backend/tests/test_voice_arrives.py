"""A friend's voice note reaches them without sharing a code, and waits for its page. No Sarvam calls."""

from app import store
from app.social import friends, voice
from tests.test_social_store import HDR, world  # noqa: F401

ANN, BOB = "fb_ann", "fb_bob"
WAV = b"RIFF\x24\x00\x00\x00WAVE" + b"\0" * 100


def test_a_note_left_on_a_page_reaches_friends(world, client, monkeypatch):  # noqa: F811
    store.save_book({**store.get_book("abc123"), "public": True})
    friends._befriend(ANN, BOB)
    monkeypatch.setattr(voice, "transcribe", lambda *a, **k: {"text": "hello", "language": "en-IN"})
    made = client.post("/you/notes", data={"book_id": "abc123", "position": "50"},
                       files={"audio": ("note.wav", WAV, "audio/wav")}, headers=HDR[ANN])
    assert made.status_code == 200, made.text
    assert made.json()["sent"] == ["bob"]

    (early,) = client.get("/social/voice", headers=HDR[BOB]).json()["items"]
    assert not early["ready"] and "audio_url" not in early and "hello" not in str(early)
    there = client.get("/social/voice", params={"book_id": "abc123", "position": 50}, headers=HDR[BOB])
    (item,) = there.json()["items"]
    assert item["ready"] and client.get(item["audio_url"], headers=HDR[BOB]).content == WAV

    assert client.get("/social/voice", headers=HDR[ANN]).json()["items"] == []
    client.post(f"/social/voice/{item['id']}/heard", headers=HDR[BOB])
    assert client.get("/social/voice", headers=HDR[BOB]).json()["items"] == []


def test_a_chat_voice_note_is_announced(world, client, monkeypatch):  # noqa: F811
    friends._befriend(ANN, BOB)
    monkeypatch.setattr(voice, "transcribe", lambda *a, **k: {"text": "hello", "language": "en-IN"})
    chat = client.post("/social/chats/dm", json={"handle": "bob"}, headers=HDR[ANN]).json()["id"]
    sent = client.post(f"/social/chats/{chat}/messages", files={"audio": ("note.wav", WAV, "audio/wav")},
                       headers=HDR[ANN])
    assert sent.status_code == 200, sent.text
    (item,) = client.get("/social/voice", headers=HDR[BOB]).json()["items"]
    assert item["ready"] and item["kind"] == "chat" and item["chat_id"] == chat
