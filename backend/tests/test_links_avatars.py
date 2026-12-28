import io
import wave

import pytest
from PIL import Image

from app import store
from app.sarvam import client as sarvam
from app.social import links, moderation, store_social as db

LINE = "It is a truth universally acknowledged that a single man must be in want of a wife."
LONG = " ".join(f"word{i}" for i in range(80)) + "."


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(sarvam, "chat_json", lambda *a, **k: {"category": "none"})
    monkeypatch.setattr("app.forum.chapter_check.furthest_chapter", lambda *a: 0)
    moderation._hits.clear()
    moderation._verdicts.clear()
    links._picture.cache_clear()


def _book(bid, owner=None, public=False, chapters=6):
    chs = [{"index": i, "title": f"Chapter {i + 1}", "start": i * 2, "pages": [[0]],
            "passages": [{"start": i * 2, "sentences": [LINE if i != 1 else LONG, "Another sentence."]}]}
           for i in range(chapters)]
    book = {"id": bid, "title": f"Book {bid}", "author": "Jane", "total_positions": chapters * 2, "language": "en-IN", "chapters": chs, "genre": {"primary": "fiction"}}
    if owner:
        book["owner"] = owner
    if public:
        book["public"] = True
    store.backend.save_book(book)


def _who(client, uid, name):
    assert client.patch("/social/me", json={"handle": uid[-8:], "display_name": name},
                        headers={"X-User": uid}).status_code == 200


def _make(client, uid, **kw):
    body = {"book_id": "classic1", "position": 0, "text": LINE, "message": "Read this", **kw}
    return client.post("/social/links", json=body, headers={"X-User": uid})


def test_link_is_public_and_says_little(client):
    from fastapi.testclient import TestClient

    from app.main import app

    _book("classic1", public=True)
    _who(client, "fb_asha1234", "Asha Rao")
    made = _make(client, "fb_asha1234")
    assert made.status_code == 200, made.text
    code = made.json()["code"]
    assert len(code) >= 16
    anon = TestClient(app)
    got = anon.get(f"/public/lines/{code}")
    assert got.status_code == 200 and got.headers["x-robots-tag"] == "noindex"
    assert set(got.json()) == {"quote", "title", "author", "chapter", "from", "message", "voice", "spoiler", "can_read"}
    assert got.json()["from"] == "Asha" and got.json()["spoiler"] is False and got.json()["can_read"] is True
    assert anon.get(f"/public/lines/{code}.png").content[:4] == b"\x89PNG"
    assert anon.get(f"/public/lines/{code}/audio").status_code == 404
    assert anon.get(f"/public/lines/{code}/open").json() == {"book_id": "classic1", "position": 0, "demo": False}
    assert anon.get("/social/links").status_code == 401
    assert client.delete(f"/social/links/{code}", headers={"X-User": "fb_other123"}).status_code == 404
    assert client.delete(f"/social/links/{code}", headers={"X-User": "fb_asha1234"}).status_code == 200
    assert anon.get(f"/public/lines/{code}").status_code == 404


def test_quote_must_be_there_and_is_capped(client):
    _book("classic1", public=True)
    _book("upload1", owner="fb_asha1234")
    _who(client, "fb_asha1234", "Asha")
    assert _make(client, "fb_asha1234", text="Words that are not in it").status_code == 422
    assert _make(client, "fb_asha1234", position=2).status_code == 422
    classic = _make(client, "fb_asha1234", position=2, text=LONG).json()["quote"]
    upload = _make(client, "fb_asha1234", book_id="upload1", position=2, text=LONG).json()["quote"]
    assert len(classic.split()) == 61 and len(upload.split()) == 26  # the ellipsis
    _who(client, "fb_mallory1", "M")
    assert _make(client, "fb_mallory1", book_id="upload1").status_code == 404


def test_spoiler_and_reports(client):
    _book("classic1", public=True)
    for u in ("fb_asha1234", "fb_bela1234", "fb_chand123"):
        _who(client, u, u[3:7])
    code = _make(client, "fb_asha1234", position=8).json()["code"]
    assert client.get(f"/public/lines/{code}").json()["spoiler"] is True
    for u, status in (("fb_bela1234", 200), ("fb_bela1234", 200), ("fb_chand123", 200)):
        assert client.post(f"/social/links/{code}/report", headers={"X-User": u}).status_code == status
    assert client.get(f"/public/lines/{code}").status_code == 404
    assert client.get("/social/links", headers={"X-User": "fb_asha1234"}).json()["links"][0]["hidden"]


def test_voice_is_screened_and_timed(client, monkeypatch):
    _book("classic1", public=True)
    _who(client, "fb_asha1234", "Asha")
    monkeypatch.setattr(sarvam, "transcribe", lambda *a, **k: {"text": "lovely", "language": "en-IN"})

    def note(seconds):
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setparams((1, 2, 8000, 0, "NONE", ""))
            w.writeframes(b"\0\0" * 8000 * seconds)
        return {"audio": ("note.wav", buf.getvalue(), "audio/wav")}

    data = {"book_id": "classic1", "position": "0", "text": LINE}
    h = {"X-User": "fb_asha1234"}
    assert client.post("/social/links", data=data, files=note(70), headers=h).status_code == 413
    made = client.post("/social/links", data=data, files=note(2), headers=h).json()
    assert client.get(f"/public/lines/{made['code']}/audio").content[:4] == b"RIFF"


def test_line_post_needs_own_words_and_stops_at_five(client):
    _book("upload1", owner="fb_asha1234")
    _who(client, "fb_asha1234", "Asha")
    h = {"X-User": "fb_asha1234"}
    body = {"line": LINE, "line_book_id": "upload1", "line_position": 0, "chapter": 0}
    assert client.post("/forum/posts", json=body, headers=h).status_code == 400
    for _ in range(5):
        r = client.post("/forum/posts", json={**body, "body": "I love this"}, headers=h)
        assert r.status_code == 200, r.text
    assert r.json()["line"]["text"] == LINE and r.json()["body"] == "I love this"
    assert client.post("/forum/posts", json={**body, "body": "again"}, headers=h).status_code == 429


def _picture(fmt="JPEG", size=(640, 400)):
    buf = io.BytesIO()
    img = Image.new("RGB", size, (200, 10, 10))
    exif = Image.Exif()
    exif[0x0112], exif[0x010F] = 6, "SecretCam"
    img.save(buf, fmt, exif=exif)
    return buf.getvalue()


def test_avatar_is_square_clean_and_public(client, monkeypatch):
    _who(client, "fb_asha1234", "Asha")
    h = {"X-User": "fb_asha1234"}
    send = lambda data: client.post("/social/me/avatar", files={"file": ("p", data)}, headers=h)
    assert send(b"GIF89a not a picture").status_code == 400
    assert send(b"\0" * (5 * 1024 * 1024 + 1)).status_code == 413
    url = send(_picture()).json()["avatar_url"]
    got = client.get(url)
    assert "immutable" in got.headers["cache-control"]
    img = Image.open(io.BytesIO(got.content))
    assert img.format == "WEBP" and img.size == (256, 256) and b"SecretCam" not in got.content
    second = send(_picture("PNG")).json()["avatar_url"]
    assert client.get(url).status_code == 404 and client.get(second).status_code == 200
    monkeypatch.setattr("app.social.avatars.MAX_PIXELS", 1000)
    assert send(_picture()).status_code == 413
    assert client.delete("/social/me/avatar", headers=h).status_code == 200
    assert client.get(second).status_code == 404


def test_only_googles_photo_host_is_taken(client):
    _who(client, "fb_asha1234", "Asha")
    h = {"X-User": "fb_asha1234"}
    bad = client.patch("/social/me", json={"avatar_url": "https://evil.example/a.png"}, headers=h)
    assert bad.status_code == 400
    ok = client.patch("/social/me", json={"avatar_url": "https://lh3.googleusercontent.com/a/x"}, headers=h)
    assert ok.status_code == 200 and client.patch("/social/me", json={"avatar_url": ""}, headers=h).status_code == 200


def test_a_quoted_message_keeps_its_own_seal(client):
    _book("classic1", public=True)
    for u in ("fb_asha1234", "fb_bela1234"):
        _who(client, u, u[3:7])
    a, b = {"X-User": "fb_asha1234"}, {"X-User": "fb_bela1234"}
    client.post("/social/friends/request", json={"handle": "bela1234"}, headers=a)
    client.post("/social/friends/respond", json={"handle": "asha1234", "accept": True}, headers=b)
    chat = client.post("/social/chats/dm", json={"handle": "bela1234"}, headers=a).json()["id"]
    url = f"/social/chats/{chat}/messages"
    work = "book-classic1__jane"
    first = client.post(url, json={"text": "the ending", "work_id": work, "chapter": 5}, headers=a).json()
    client.post(url, json={"text": "no idea yet", "reply_to": first["id"]}, headers=b)
    mine = client.get(url, headers=a).json()["messages"][-1]["reply_to"]
    theirs = client.get(url, headers=b).json()["messages"][-1]["reply_to"]
    assert mine["text"] == "the ending" and theirs["sealed"] and "text" not in theirs
