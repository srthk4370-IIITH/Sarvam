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


def test_demo_reader_cannot_read_people_or_shared_codes(web):
    h = _demo(web)
    for path in ("/social/users", "/social/users/ann", "/social/me", "/social/friends", "/social/chats",
                 "/forum/works/x", "/you/circles/ABC123/notes?position=0", "/you/duels/ABC123", "/you/inbox",
                 "/you/recommend/ABC123", "/exports/x", "/digitise/x"):
        r = web.get(path, headers=h)
        assert r.status_code == 403, (path, r.status_code)
    assert web.get("/you/profile", headers=h).status_code == 200  # their own


def test_forged_forwarded_for_does_not_reset_the_limit(web):
    for i in range(routes_auth.DEMO_PER_IP_HOURLY):
        assert web.post("/auth/demo", headers={"X-Forwarded-For": f"10.0.0.{i}, 203.0.113.9"}).status_code == 200
    assert web.post("/auth/demo", headers={"X-Forwarded-For": "10.9.9.9, 203.0.113.9"}).status_code == 429


def test_demo_feed_shows_no_other_people(web, monkeypatch):
    from app import feed_social

    monkeypatch.setattr(feed_social, "_discover", lambda uid, public_only=False: [{"kind": "discover_book", "public_only": public_only}])
    monkeypatch.setattr(feed_social, "_forum_posts", lambda view: (_ for _ in ()).throw(AssertionError("forum read for a demo reader")))
    assert feed_social.items("demo_0123456789abcdef") == [{"kind": "discover_book", "public_only": True}]


@pytest.mark.parametrize("hops,expected", [
    ("10.0.0.1, 203.0.113.9", "203.0.113.9"), ("203.0.113.9:5678", "203.0.113.9"),
    ("[2001:db8::1]:443", "2001:db8::/64"), ("2001:db8::abcd", "2001:db8::/64"), ("not-an-ip", None),
])
def test_demo_limit_keys_on_a_real_address(hops, expected):
    from starlette.requests import Request

    req = Request({"type": "http", "headers": [(b"x-forwarded-for", hops.encode())], "client": ("198.51.100.7", 1)})
    assert routes_auth._client_ip(req) == (expected or "198.51.100.7")


def test_a_degraded_answer_is_not_kept_for_others(tmp_path, monkeypatch):
    from app import companion

    monkeypatch.setattr(companion, "ANSWERS_DIR", tmp_path)
    book = {"id": "b1", "title": "T", "total_positions": 1, "chapters": []}
    monkeypatch.setattr(companion.store, "get_book", lambda _id: book)
    monkeypatch.setattr(companion.reader_model, "ask_context", lambda *a: "")
    monkeypatch.setattr(companion.reader_model, "record", lambda *a, **k: None)
    monkeypatch.setattr(companion, "_ask", lambda *a: {"kind": "pointer", "text": "a quote", "sources": [], "noted": None, "_degraded": True})
    companion.ask("b1", "Who?", 0)
    assert not list(tmp_path.iterdir())
    monkeypatch.setattr(companion, "_ask", lambda *a: {"kind": "answer", "text": "fine", "sources": [], "noted": None, "_degraded": False})
    companion.ask("b1", "Who?", 0)
    assert len(list(tmp_path.iterdir())) == 1


@pytest.mark.parametrize("q,lang", [
    ("मिसेज़ बेनेट क्यों उत्साहित हैं?", "hi-IN"), ("ఎలిజబెత్ ఎవరు?", "te-IN"), ("Who is Mrs. Long?", None),
    ("Mr. Darcy का स्वभाव?", "hi-IN"), ("Is Bingley ठीक?", None), ("", None),
])
def test_a_question_is_answered_in_its_own_script(q, lang):
    from app import companion

    assert companion.asked_in(q) == lang
