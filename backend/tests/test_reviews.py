"""FY4: book page and review rules (no network; the Sarvam calls are mocked)."""

import pytest
from fastapi.testclient import TestClient

from app import catalogue, reviews, store, you
from app.main import app
from app.sarvam import client as sarvam
from app.social import moderation, store_social as db

ROW = {"gutenberg_id": 1342, "title": "Pride and Prejudice", "author": "Jane Austen", "category": "fiction",
       "subgenre": "romance_drama", "subjects": [], "downloads": 1, "description": "A summary.",
       "description_source": "gutenberg", "language": "en", "cover": None}
WORK = "pride-and-prejudice__jane-austen"
FINE = "Loved the wit, though the first half drags a bit."


@pytest.fixture
def api(tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(you, "USERS_DIR", tmp_path / "users")
    (tmp_path / "users").mkdir()
    monkeypatch.setattr(catalogue, "_cache", (0.0, []))
    monkeypatch.setattr(moderation, "_hits", {})
    monkeypatch.setattr(moderation, "_verdicts", {})
    store.write_catalogue([ROW])

    def fake(system, user, **kw):
        if system == reviews._CHECK:
            bad = "marry" in user.split("Review:")[1]
            return {"spoiler": bad, "kind": "relationship" if bad else "none", "reason": "Leave out who marries." if bad else ""}
        return {}

    monkeypatch.setattr(sarvam, "chat_json", fake)
    monkeypatch.setattr(moderation, "judge", lambda text: "idiot" not in text)
    for uid, handle in (("reader-aaaa", "ann"), ("reader-bbbb", "bob")):
        db.put("profiles", {"id": uid, "handle": handle, "public": {}})
    client = TestClient(app)
    client.ann = {"X-User": "reader-aaaa"}
    client.bob = {"X-User": "reader-bbbb"}
    return client


def post(api, who, text=FINE, rating=4, work=WORK):
    return api.post(f"/works/{work}/reviews", json={"rating": rating, "text": text}, headers=who)


def test_one_review_per_reader_and_an_edit_replaces_it(api):
    assert post(api, api.ann).status_code == 200
    assert post(api, api.ann, "On reflection it is a wonderful book.", 5).json()["edited_at"]
    assert post(api, api.bob, rating=2).status_code == 200
    out = api.get(f"/works/{WORK}/reviews", headers=api.ann).json()
    assert out["count"] == 2 and out["average"] == 3.5
    assert out["mine"]["rating"] == 5 and [r["mine"] for r in out["reviews"]] == [False, True]
    assert api.get("/book-page/1342", headers=api.ann).json()["reviews"] == {"count": 2, "average": 3.5}


@pytest.mark.parametrize("rating,text", [(0, FINE), (6, FINE), (3, "too short"), (3, "   " + "a" * 5 + " " * 30),
                                         (3, "a" * 2001)])
def test_bounds(api, rating, text):
    assert post(api, api.ann, text, rating).status_code == 422
    assert api.get(f"/works/{WORK}/reviews", headers=api.ann).json()["count"] == 0


def test_spoiler_is_refused_with_a_reason(api):
    r = post(api, api.ann, "They marry at the very end of the story.")
    assert r.status_code == 422
    assert r.json()["detail"] == {"reason": "Leave out who marries.", "spoiler": True}
    assert not db.find("reviews")


def test_a_refused_edit_keeps_the_old_review(api):
    post(api, api.ann)
    assert post(api, api.ann, "They marry at the very end of the story.").status_code == 422
    assert db.find("reviews")[0]["text"] == FINE


def test_harm_is_refused(api):
    r = post(api, api.ann, "Anyone who likes this is an idiot, truly.")
    assert r.status_code == 422 and r.json()["detail"] == moderation.REFUSED
    assert not db.find("reviews")


def test_unchecked_reviews_are_not_posted(api, monkeypatch):
    monkeypatch.setattr(sarvam, "chat_json", lambda *a, **k: {})
    assert post(api, api.ann).status_code == 502

    def down(*a, **k):
        raise sarvam.SarvamError("down")

    monkeypatch.setattr(sarvam, "chat_json", down)
    monkeypatch.setattr(moderation, "_verdicts", {})
    assert post(api, api.ann).status_code == 502
    assert not db.find("reviews")


def test_needs_a_handle_and_a_known_book(api):
    r = post(api, {"X-User": "reader-cccc"})
    assert r.status_code == 409 and r.json()["detail"] == "Pick a handle first."
    assert post(api, api.ann, work="no-such__book").status_code == 404


def test_rate_limit(api, monkeypatch):
    monkeypatch.setitem(moderation.LIMITS, "review", 1)
    assert post(api, api.ann).status_code == 200
    assert post(api, api.ann).status_code == 429


def test_helpful_delete_and_erase(api):
    mine = post(api, api.ann).json()["id"]
    theirs = post(api, api.bob).json()["id"]
    assert api.post(f"/reviews/{mine}/helpful", headers=api.ann).status_code == 400
    assert api.post(f"/reviews/{mine}/helpful", headers=api.bob).json() == {"helpful": 1, "my_helpful": True}
    first = api.get(f"/works/{WORK}/reviews?sort=helpful", headers=api.ann).json()["reviews"][0]
    assert first["id"] == mine
    assert api.post(f"/reviews/{mine}/helpful", headers=api.bob).json()["helpful"] == 0
    api.post(f"/reviews/{theirs}/helpful", headers=api.ann)
    reviews.erase("reader-aaaa")
    left = db.find("reviews")
    assert [d["id"] for d in left] == [theirs] and left[0]["helpful"] == []
    assert api.delete(f"/works/{WORK}/reviews", headers=api.bob).json() == {"ok": True}
    assert api.delete(f"/works/{WORK}/reviews", headers=api.bob).status_code == 404


def test_book_page_for_shelf_only_and_non_latin_titles(api):
    store.save_book({"id": "abc", "title": "गोदान", "author": "प्रेमचंद", "owner": "reader-aaaa", "total_positions": 1,
                     "chapters": [{"index": 0, "title": "1", "start": 0, "end": 1, "passages": [], "pages": []}]})
    page = api.get("/book-page/shelf/abc", headers=api.ann).json()
    assert page["gutenberg_id"] is None and page["book_id"] == "abc" and page["description"] == ""
    assert page["work_id"].endswith("__abc")
    assert post(api, api.ann, work=page["work_id"]).status_code == 200
    assert api.get("/book-page/shelf/zzz", headers=api.ann).status_code == 404
    assert api.get("/book-page/5", headers=api.ann).status_code == 404
