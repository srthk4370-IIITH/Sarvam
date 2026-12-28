"""A line or voice note sent to a friend shows to both, in chat and in the book. No Sarvam calls."""

from app import store
from app.social import voice
from app.social import friends, lines
from tests.test_social_store import HDR, world  # noqa: F401

ANN, BOB = "fb_ann", "fb_bob"


def test_line_and_own_voice_note_in_chat(world, client, monkeypatch):  # noqa: F811
    store.save_book({**store.get_book("abc123"), "public": True})
    friends._befriend(ANN, BOB)
    monkeypatch.setattr(voice, "transcribe", lambda *a, **k: {"text": "hello", "language": "en-IN"})
    sent = client.post("/social/lines", json={"book_id": "abc123", "position": 0, "to": ["bob"],
                       "text": "A plain sentence in chapter 0."}, headers=HDR[ANN])
    assert sent.status_code == 200, sent.text
    chat = sent.json()["messages"][0]["chat_id"]
    wav = b"RIFF\x24\x00\x00\x00WAVE" + b"\0" * 100
    note = client.post(f"/social/chats/{chat}/messages", files={"audio": ("note.wav", wav, "audio/wav")},
                       headers=HDR[ANN])
    assert note.status_code == 200, note.text
    for who in (ANN, BOB):
        got = client.get(f"/social/chats/{chat}/messages", headers=HDR[who]).json()["messages"]
        assert [m["kind"] for m in got] == ["line", "voice"]
        assert client.get(got[1]["audio_url"], headers=HDR[who]).content == wav
        assert client.get("/social/chats", headers=HDR[who]).json()["chats"][0]["id"] == chat


def test_a_sent_line_waits_ahead_then_opens_on_its_page(world, client):  # noqa: F811
    store.save_book({**store.get_book("abc123"), "public": True})
    friends._befriend(ANN, BOB)
    lines.share(ANN, "abc123", 50, "A plain sentence in chapter 5.", None, ["bob"], None)

    early = client.get("/social/lines", params={"book_id": "abc123", "chapter": 0, "page": 0}, headers=HDR[BOB]).json()
    assert early["lines"] == []
    assert [(x["from"]["handle"], x["chapter"]) for x in early["ahead"]] == [("ann", 5)]
    assert "plain sentence" not in str(early)

    # Bob is on the page, his new place not saved yet
    there = client.get("/social/lines", params={"book_id": "abc123", "chapter": 5, "page": 0}, headers=HDR[BOB]).json()
    assert there["ahead"] == []
    (line,) = there["lines"]
    assert line["for_you"] and not line["sealed"] and line["text"] == "A plain sentence in chapter 5."
