"""Without an account: three classics, ten questions, and nothing stored about the visitor."""

import pytest
from fastapi.testclient import TestClient

from app import access, companion, reader_model, routes_auth, store, user_state, you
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
    assert [b["id"] for b in web.get("/books", headers=h).json()] == ["pp0000000001"]


def test_demo_reader_cannot_reach_private_books_social_or_uploads(web):
    h = _demo(web)
    assert web.get("/books/mine00000001", headers=h).status_code == 404
    refused = [("post", "/books", {}), ("post", "/books/smart", {}), ("post", "/social/lines", {}),
               ("post", "/forum/posts", {}), ("patch", "/you/profile", {}), ("post", "/you/notes", {}),
               ("post", "/books/pp0000000001/meta", {}), ("post", "/books/pp0000000001/export", {}),
               ("post", "/books/pp0000000001/brain/wake", {}), ("post", "/voice", {}), ("delete", "/you", {}),
               ("post", "/works/x/reviews", {}), ("post", "/social/friends/request", {}), ("post", "/you/push/subscribe", {}),
               ("post", "/books/pp0000000001/pins", {}), ("post", "/books/pp0000000001/talk", {}),
               ("post", "/books/pp0000000001/voices", {}), ("post", "/books/pp0000000001/envelopes", {}),
               ("post", "/books/pp0000000001/words", {}), ("post", "/books/pp0000000001/anthology", {}),
               ("post", "/you/progress", {}), ("post", "/agent/turn", {}), ("post", "/social/favourites", {})]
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
                 "/you/recommend/ABC123", "/exports/x", "/digitise/x",
                 "/books/pp0000000001/brain?position=0", "/feed", "/you/streak", "/books/pp0000000001/relations?position=0"):
        r = web.get(path, headers=h)
        assert r.status_code == 403, (path, r.status_code)
    assert web.get("/you/profile", headers=h).status_code == 200  # blank: nothing is kept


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


def test_only_the_three_classics_open(web):
    assert access._demo_can_read({"title": "The Autobiography of Benjamin Franklin", "public": True})
    assert access._demo_can_read({"title": "Gitanjali (Song Offerings)", "public": True})
    assert not access._demo_can_read({"title": "Emma", "public": True})
    assert not access._demo_can_read({"title": "Pride and Prejudice", "owner": "fb_alice"})


def test_ten_questions_a_session(web, monkeypatch):
    monkeypatch.setattr(reader_model, "_demo_asked", {})
    monkeypatch.setattr(companion, "ask", lambda *a: {"kind": "answer", "text": "ok"})
    h, ask = _demo(web), {"question": "Who?", "position": 0}
    for _ in range(reader_model.DEMO_QUESTIONS):
        assert web.post("/books/pp0000000001/ask", headers=h, json=ask).status_code == 200
    r = web.post("/books/pp0000000001/ask", headers=h, json=ask)
    assert r.status_code == 429 and "Sign in" in r.json()["detail"]
    assert web.post("/books/pp0000000001/ask", headers=_demo(web), json=ask).status_code == 200


def _snapshot(root) -> dict:
    return {str(p): p.read_bytes() for p in root.rglob("*") if p.is_file()}


def test_every_allowed_demo_route_stores_nothing_about_the_visitor(web, tmp_path, monkeypatch):
    """Walk the allowlist with Sarvam down, then look for any trace of the visitor."""
    from app import main
    from app.sarvam import client as sarvam

    monkeypatch.setattr(you, "USERS_DIR", tmp_path / "users")
    monkeypatch.setattr(you, "SHARED_DIR", tmp_path / "shared")
    monkeypatch.setattr(companion, "ANSWERS_DIR", tmp_path / "answers")

    def down(*a, **k):
        raise sarvam.SarvamError("down")

    for name in ("chat", "chat_json", "translate", "speak", "speak_one", "transcribe", "embed"):
        if hasattr(sarvam, name):
            monkeypatch.setattr(sarvam, name, down)
    token = web.post("/auth/demo").json()
    h, uid = {"Authorization": f"Demo {token['token']}"}, token["user_id"]
    web = TestClient(main.app, raise_server_exceptions=False)
    book = "/books/pp0000000001"
    seen = 0
    for path in ("/health", "/languages", "/books", "/i18n/hi-IN", "/auth/media-token", "/you/me", "/you/profile", book,
                 *(f"{book}/{p}" for p in ("cover", "guide", "traits?chapter=0", "contents?position=0", "mood?chapter=0",
                   "pins?position=0", "envelopes?position=0", "codeswitch?chapter=0&page=0&level=100&language=hi-IN",
                   "old-words?chapter=0&page=0", "word?word=line&position=0", "background?chapter=0&position=0",
                   "cast?chapter=0", "soundscape?chapter=0", "scene-light?chapter=0", "page/annotations?chapter=0",
                   "ask/sources?q=Who&position=0", "chapters/0/pages/0"))):
        assert web.get(path, headers=h).status_code not in (401, 403), path
        seen += 1
    for path, body in (("/read-aloud", {"text": "A line.", "language": "hi-IN"}),
                       (f"{book}/ask", {"question": "Who is here?", "position": 0}),
                       (f"{book}/cast-audio", {"chapter": 0, "page": 0, "language": "en-IN"}),
                       (f"{book}/cast-audio/stream", {"chapter": 0, "page": 0, "language": "en-IN"}),
                       (f"{book}/page/prefetch?chapter=0", {})):
        assert web.post(path, headers=h, json=body).status_code not in (401, 403), path
        seen += 1
    assert seen > 25
    files = _snapshot(tmp_path)
    assert not [p for p, data in files.items() if uid in p or uid.encode() in data]
    assert not (tmp_path / "answers").exists()
    assert store.user_ids() == [] or uid not in store.user_ids()


def test_storage_drops_a_demo_readers_writes(web, monkeypatch):
    uid = "demo_0123456789abcdef"
    with user_state.as_user(uid):
        for kind in user_state.USER_KEYS:
            store.write_sidecar("pp0000000001", kind, {"pins": [1], "envelopes": [1], "rules": [1], "anthology": [1]})
        store.write_user(uid, {"user_id": uid})
        store.write_shared("inbox", "abc", {"items": []})
    assert store.sidecar_users("pp0000000001", "state") == [] and uid not in store.user_ids()
    assert not [n for _, n in store.backend.user_sidecars() if uid in n]
    assert store.read_shared("inbox", "abc") is None
