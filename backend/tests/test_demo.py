"""Judge demo: a reader without an account can read and ask, and nothing else."""

import pytest
from fastapi.testclient import TestClient

from app import routes_auth, store, you
from app.main import app


@pytest.fixture
def web(tmp_path, monkeypatch):
    books = tmp_path / "books"
    books.mkdir()
    monkeypatch.setattr(store, "DATA_DIR", books)
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(routes_auth, "_demo_hits", {})
    passage = {"start": 0, "text": "A line.", "sentences": ["A line."]}
    store.save_book({"id": "pp0000000001", "title": "Pride and Prejudice", "author": "Jane Austen", "total_positions": 1,
                     "chapters": [{"index": 0, "title": "1", "start": 0, "end": 1, "passages": [passage], "pages": [[0]]}]})
    store.save_book({"id": "mine00000001", "title": "Diary", "owner": "fb_alice", "total_positions": 1,
                     "chapters": [{"index": 0, "title": "1", "start": 0, "end": 1, "passages": [passage], "pages": [[0]]}]})
    return TestClient(app)


def _demo(web) -> dict:
    r = web.post("/auth/demo")
    assert r.status_code == 200
    return {"Authorization": f"Demo {r.json()['token']}"}


def test_demo_reader_can_read_a_classic(web):
    h = _demo(web)
    assert web.get("/books/pp0000000001", headers=h).status_code == 200
    assert web.get("/books/pp0000000001/chapters/0/pages/0", headers=h).status_code == 200
    assert web.post("/books/pp0000000001/pins", headers=h, json={"question": "Why?", "position": 0}).status_code == 200


def test_demo_reader_cannot_reach_private_books_social_or_uploads(web):
    h = _demo(web)
    assert web.get("/books/mine00000001", headers=h).status_code == 404
    refused = [("post", "/books", {}), ("post", "/books/smart", {}), ("post", "/social/lines", {}),
               ("post", "/forum/posts", {}), ("patch", "/you/profile", {}), ("post", "/you/notes", {}),
               ("post", "/books/pp0000000001/meta", {}), ("post", "/books/pp0000000001/export", {}),
               ("post", "/books/pp0000000001/brain/wake", {}), ("post", "/voice", {}), ("delete", "/you", {}),
               ("post", "/works/x/reviews", {}), ("post", "/social/friends/request", {}), ("post", "/you/push/subscribe", {})]
    for method, path, body in refused:
        r = web.request(method.upper(), path, headers=h, json=body)
        assert r.status_code == 403 and "account" in r.json()["detail"], (path, r.status_code)


def test_forged_or_media_tokens_are_not_demo_tokens(web):
    assert web.get("/books/pp0000000001", headers={"Authorization": "Demo demo_abc.9999999999.bad"}).status_code == 401
    media = you.media_token("demo_0123456789abcdef")["token"]  # right namespace check: a media token can't pose as one
    assert web.get("/books/pp0000000001", headers={"Authorization": f"Demo {media}"}).status_code == 401


def test_demo_tokens_are_rate_limited_per_address(web):
    for _ in range(routes_auth.DEMO_PER_IP_HOURLY):
        assert web.post("/auth/demo").status_code == 200
    assert web.post("/auth/demo").status_code == 429


def test_demo_can_be_switched_off(web, monkeypatch):
    monkeypatch.setenv("JUDGE_DEMO", "0")
    assert web.post("/auth/demo").status_code == 404
