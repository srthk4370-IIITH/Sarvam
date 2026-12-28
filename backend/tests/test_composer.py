"""Attachments on posts and replies: labels, line, book, picture, GIF, and the spoiler rule over them."""

import io

import pytest
from PIL import Image

from app import catalogue, store
from app.forum import chapter_check
from app.forum import store as forum
from app.sarvam import client as sarvam
from app.social import gifs, images, moderation, profiles, spoilers, store_social as db

BOOK_LINE = "It is a truth universally acknowledged that a single man must be in want of a wife."
PAGE = " ".join(f"word{i}" for i in range(40))
HDR = {u: {"X-User": u} for u in ("fb_ann", "fb_bob", "fb_cat")}


@pytest.fixture
def work(tmp_path, monkeypatch, client):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(forum, "_catalog", (0.0, {}))
    monkeypatch.setattr(forum, "_moved", set())
    monkeypatch.setattr(forum, "_book_words", {})
    monkeypatch.setattr(moderation, "_hits", {})
    monkeypatch.setattr(moderation, "_verdicts", {})
    monkeypatch.setattr(moderation, "judge", lambda text: "nasty" not in text)
    monkeypatch.setattr(moderation, "kick", lambda: None)
    monkeypatch.setattr(chapter_check, "furthest_chapter", lambda *a: 0)
    monkeypatch.setattr(sarvam, "parse_document", lambda *a, **k: "")
    monkeypatch.setattr(catalogue, "by_id", lambda gid: {"title": "Emma", "author": "Jane Austen"}
                        if gid == 158 else None)
    monkeypatch.delenv("GIPHY_API_KEY", raising=False)
    chapters = [{"index": n, "title": f"Chapter {n}", "start": n * 2, "pages": [[0]],
                 "passages": [{"start": n * 2, "sentences": [BOOK_LINE if n != 1 else PAGE + ".", "More."]}]}
                for n in range(6)]
    for bid, extra in (("classic1", {"public": True}), ("upload1", {"owner": "fb_ann"})):
        store.backend.save_book({"id": bid, "title": f"Book {bid}", "author": "Jane", "total_positions": 12,
                                 "language": "en-IN", "chapters": chapters, **extra})
    for uid in HDR:
        profiles.patch(uid, {"handle": uid[3:], "display_name": uid[3:]})
        forum.reader_opened(uid, "classic1")
    return spoilers.work_id_for("Book classic1", "Jane")


def make(client, work, who="fb_ann", expect=200, picture=None, **fields):
    data = {"work_id": work, "chapter": 0, **fields}
    if picture:
        r = client.post("/forum/posts", data=data, files={"picture": ("a.jpg", picture, "image/jpeg")},
                        headers=HDR[who])
    else:
        r = client.post("/forum/posts", json=data, headers=HDR[who])
    assert r.status_code == expect, r.text
    return r.json()


def jpeg(size=(2000, 1000)) -> bytes:
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    Image.new("RGB", size, (200, 30, 30)).save(out, "JPEG", exif=exif)
    return out.getvalue()


def posts(client, work, who, **params):
    return client.get(f"/forum/works/{work}/posts", params=params, headers=HDR[who]).json()["posts"]


def test_labels_are_four_and_old_ones_read_as_discuss(client, work):
    assert client.get(f"/forum/works/{work}", headers=HDR["fb_ann"]).json()["flairs"] == [
        "discussion", "theory", "question", "review"]
    old = make(client, work, body="An old one.", flair="meme")
    assert old["flair"] == "discussion"
    db.change("forum_posts", old["id"], set={"flair": "fan_take"})
    assert [p["flair"] for p in posts(client, work, "fb_bob", flair="discussion")] == ["discussion"]
    make(client, work, expect=400, body="x", flair="rant")


def test_title_is_optional(client, work):
    p = make(client, work, body="one two three four five six seven eight nine ten eleven")
    assert p["untitled"] and p["title"] == "one two three four five six seven eight nine ten"
    assert not make(client, work, title="Mine", body="words").get("untitled")
    make(client, work, expect=400)


def test_line_is_its_own_field_and_capped_to_the_book(client, work):
    line = {"line": BOOK_LINE, "line_book_id": "classic1", "line_position": 4}
    p = make(client, work, body="Look at this", **line)
    assert p["body"] == "Look at this" and p["line"]["text"] == BOOK_LINE and p["chapter"] == 2
    assert (p["line"]["title"], p["line"]["author"], p["line"]["chapter"]) == ("Book classic1", "Jane", 2)
    make(client, work, expect=422, line="Not in the book at all.", line_book_id="classic1", line_position=4)
    reply = client.post(f"/forum/posts/{p['id']}/comments", json=line, headers=HDR["fb_ann"]).json()
    assert reply["line"]["text"] == BOOK_LINE and reply["body"] == ""
    for _ in range(3):
        make(client, work, **line)
    make(client, work, expect=429, **line)  # posts and replies share the five a day


def test_a_private_upload_is_never_attached(client, work):
    make(client, work, expect=403, book_id="upload1")
    assert make(client, work, book_id="classic1")["book"]["title"] == "Book classic1"
    card = make(client, work, book_gid=158)["book"]
    assert card == {"gutenberg_id": 158, "book_id": None, "title": "Emma", "author": "Jane Austen"}
    make(client, work, expect=404, book_gid=999999)


def test_picture_is_small_clean_and_needs_sign_in(client, work):
    from fastapi.testclient import TestClient

    from app.main import app

    p = make(client, work, body="Look", picture=jpeg(), alt="a red wall")
    pic = p["picture"]
    assert (pic["w"], pic["h"], pic["alt"]) == (1280, 640, "a red wall") and not p.get("checking")
    got = client.get(pic["url"], headers=HDR["fb_bob"])
    assert got.status_code == 200 and len(got.content) <= images.TARGET_BYTES
    assert got.content[8:12] == b"WEBP" and b"SecretCamera" not in got.content
    assert TestClient(app).get(pic["url"]).status_code == 401
    pid = pic["url"].rsplit("/", 1)[1]
    assert client.get(f"/social/avatars/{pid}").status_code == 404  # not through the open avatar address
    assert client.delete(f"/forum/posts/{p['id']}", headers=HDR["fb_ann"]).status_code == 200
    assert db.get_audio(pid) is None


def test_picture_rules(client, work, monkeypatch):
    two = [("picture", ("a.jpg", jpeg((10, 10)), "image/jpeg"))] * 2
    r = client.post("/forum/posts", data={"work_id": work, "chapter": 0}, files=two, headers=HDR["fb_ann"])
    assert r.status_code == 400
    make(client, work, expect=400, picture=b"not a picture")
    monkeypatch.setattr(sarvam, "parse_document", lambda *a, **k: f"# Page\n\n{PAGE}")
    make(client, work, expect=422, picture=jpeg())
    monkeypatch.setattr(sarvam, "parse_document", lambda *a, **k: "something nasty")
    make(client, work, expect=422, picture=jpeg((11, 11)))
    assert not db.find("post_pictures") and not posts(client, work, "fb_ann")
    for _ in range(images.A_DAY):
        db.put("picture_uploads", {"id": db.new_id(), "uid": "fb_ann", "at": __import__("time").time()})
    make(client, work, expect=429, picture=jpeg((12, 12)))


def _down(*a, **k):
    raise sarvam.SarvamError("away")


@pytest.mark.parametrize("seen,shown", [("a quiet street", True), ("something nasty", False)])
def test_unread_picture_waits_unseen_then_gets_a_second_look(client, work, monkeypatch, seen, shown):
    monkeypatch.setattr(sarvam, "parse_document", _down)
    p = make(client, work, body="Look", picture=jpeg())
    assert p["checking"] and posts(client, work, "fb_bob") == []
    assert client.get(p["picture"]["url"], headers=HDR["fb_bob"]).status_code == 403
    assert moderation.run_queue() == 1  # still away
    monkeypatch.setattr(sarvam, "parse_document", lambda *a, **k: seen)
    assert moderation.run_queue() == 0
    assert bool(posts(client, work, "fb_bob")) is shown
    mine = posts(client, work, "fb_ann")[0]
    assert not mine.get("checking") and bool(mine.get("refused")) is not shown


def test_a_waiting_reply_is_counted_only_once_shown(client, work, monkeypatch):
    p = make(client, work, body="A post")
    monkeypatch.setattr(sarvam, "parse_document", _down)
    c = client.post(f"/forum/posts/{p['id']}/comments", data={"body": "see"},
                    files={"picture": ("a.jpg", jpeg(), "image/jpeg")}, headers=HDR["fb_bob"]).json()
    assert c["checking"] and forum.get_item(p["id"])["comments"] == 0
    monkeypatch.setattr(sarvam, "parse_document", lambda *a, **k: "")
    moderation.run_queue()
    assert forum.get_item(p["id"])["comments"] == 1


def test_no_gifs_without_a_key(client, work):
    assert client.get("/social/gifs/on", headers=HDR["fb_ann"]).json() == {"on": False}
    assert client.get("/social/gifs", headers=HDR["fb_ann"]).json() == {"on": False, "gifs": []}
    make(client, work, expect=400, gif_id="abc")


def test_gifs_are_cached_and_the_address_is_built_here(client, work, monkeypatch):
    monkeypatch.setenv("GIPHY_API_KEY", "k")
    asked = []
    monkeypatch.setattr(gifs, "_fetch", lambda path, params: asked.append((path, params)) or [
        {"id": "abc", "images": {"original": {"width": "300", "height": "200", "url": "https://evil.example/x"}}},
        {"id": "../bad"}])
    for _ in range(2):
        found = client.get("/social/gifs", params={"q": "Happy"}, headers=HDR["fb_ann"]).json()["gifs"]
    assert len(asked) == 1 and asked[0][1]["rating"] == "g" and [g["id"] for g in found] == ["abc"]
    make(client, work, expect=400, gif_id="neverSearched")
    p = make(client, work, gif_id="abc")
    assert p["gif"]["url"] == "https://media.giphy.com/media/abc/giphy.webp" and (p["gif"]["w"], p["gif"]["h"]) == (300, 200)
    assert db.get("forum_posts", p["id"])["gif"] == {"id": "abc", "w": 300, "h": 200}


def test_nothing_attached_leaks_past_the_seal(client, work, monkeypatch):
    monkeypatch.setenv("GIPHY_API_KEY", "k")
    db.put("gifs", {"id": "abc", "w": 1, "h": 1})
    p = make(client, work, body="SECRET", picture=jpeg(), alt="SECRET alt", gif_id="abc", book_gid=158,
             line=BOOK_LINE, line_book_id="classic1", line_position=8, chapter=4)
    got = posts(client, work, "fb_bob")[0]
    assert got["sealed"] and not {"title", "body", "line", "picture", "gif", "book"} & got.keys()
    assert "SECRET" not in str(got) and BOOK_LINE not in str(got)
    assert client.get(p["picture"]["url"], headers=HDR["fb_bob"]).status_code == 403
    client.post("/social/unseal", json={"kind": "post", "id": p["id"]}, headers=HDR["fb_bob"])
    assert client.get(p["picture"]["url"], headers=HDR["fb_bob"]).status_code == 200
    for who in ("fb_bob", "fb_cat"):
        assert client.post("/social/report", json={"target_kind": "post", "target_id": p["id"], "reason": "x"},
                           headers=HDR[who]).status_code == 200
    assert client.get(p["picture"]["url"], headers=HDR["fb_bob"]).status_code == 403


def test_voice_on_a_reply_and_erase_takes_the_files(client, work, monkeypatch):
    monkeypatch.setattr(sarvam, "transcribe", lambda *a, **k: {"text": "spoken words", "language": "en-IN"})
    p = make(client, work, "fb_bob", body="A post")
    c = client.post(f"/forum/posts/{p['id']}/comments", data={"chapter": "0"},
                    files={"audio": ("n.webm", b"\x1aE\xdf\xa3....", "audio/webm"),
                           "picture": ("a.jpg", jpeg(), "image/jpeg")}, headers=HDR["fb_ann"]).json()
    assert c["body"] == "spoken words" and c["audio_url"]
    assert client.get(c["audio_url"], headers=HDR["fb_bob"]).status_code == 200
    forum.erase("fb_ann")
    assert client.get(c["audio_url"], headers=HDR["fb_bob"]).status_code == 404
    assert not db.find("post_pictures") and not db.find("post_audio")
