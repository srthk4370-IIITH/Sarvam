"""Push endpoints, private uploads, digitise/export jobs, the shared UI-string cache, and Then and your city."""

import pytest
from fastapi.testclient import TestClient

from app import access, fiction_classics as classics, glimpses, i18n_shipped, store, user_state, you_push, you_world
from app.main import app

ALICE, BOB = {"X-User": "fb_alice"}, {"X-User": "fb_bob"}


@pytest.fixture
def web(tmp_path, monkeypatch):
    books = tmp_path / "books"
    books.mkdir()
    monkeypatch.setattr(store, "DATA_DIR", books)
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    return TestClient(app)


def _book(**extra) -> str:
    passage = {"start": 0, "text": "A line.", "sentences": ["A line."]}
    return store.save_book({"title": "T", "chapters": [{"index": 0, "title": "1", "start": 0, "end": 1,
                            "passages": [passage], "pages": [[0]]}], "total_positions": 1, **extra})


@pytest.mark.parametrize("url", ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/x",
                                 "https://db5.notify.windows.com/w?token=1", "https://web.push.apple.com/abc"])
def test_real_push_services_are_allowed(url):
    assert you_push.allowed_endpoint(url)


@pytest.mark.parametrize("url", ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://localhost/x",
                                 "https://fcm.googleapis.com.evil.com/x", "https://evil.com/fcm.googleapis.com",
                                 "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8000/x",
                                 "https://evil.com\\@fcm.googleapis.com/x", "https://evilpush.apple.com.evil/x", "", None])
def test_other_push_addresses_are_refused(url):
    assert not you_push.allowed_endpoint(url)


def test_push_does_not_follow_redirects(monkeypatch):
    seen = {}
    monkeypatch.setattr("requests.Session.request", lambda self, m, u, **kw: seen.update(kw))
    you_push._NoRedirects().post("https://fcm.googleapis.com/x")
    assert seen["allow_redirects"] is False


def test_subscribe_refuses_a_private_address(web):
    r = web.post("/you/push/subscribe", headers=ALICE,
                 json={"subscription": {"endpoint": "http://169.254.169.254/", "keys": {}}})
    assert r.status_code == 400


def test_private_upload_is_the_owners_only(web):
    mine, public = _book(owner="fb_alice"), _book(owner="fb_alice", public=True)
    legacy = _book(title="Meditations", author="Marcus Aurelius")
    assert web.get(f"/books/{mine}", headers=ALICE).status_code == 200
    for path in (f"/books/{mine}", f"/books/{mine}/chapters/0/pages/0", f"/books/{mine}/brain?position=0",
                 f"/then-vs-city?book_id={mine}&chapter=0&position=0"):
        assert web.get(path, headers=BOB).status_code == 404, path
    assert web.post(f"/books/{mine}/pins", headers=BOB, json={"question": "?", "position": 0}).status_code == 404
    assert web.post("/library/links", headers=BOB, json={"books": [{"book_id": mine, "position": 0}]}).status_code == 404
    assert web.post("/agent/turn", headers=BOB, json={"text": "hi", "book_id": mine}).status_code == 404
    for book in (legacy, public):
        assert web.get(f"/books/{book}", headers=BOB).status_code == 200
    listed = web.get("/books", headers=BOB).json()
    assert {b["id"] for b in listed} == {legacy, public} and not any("owner" in b for b in listed)


def test_only_the_owner_changes_a_book(web):
    mine, legacy = _book(owner="fb_alice"), _book(title="Meditations", author="Marcus Aurelius")
    body = {"title": "New", "author": None}
    assert web.post(f"/books/{mine}/meta", headers=BOB, json=body).status_code == 404
    assert web.post(f"/books/{legacy}/meta", headers=BOB, json=body).status_code == 403
    assert web.put(f"/books/{legacy}/genre", headers=BOB, json={"primary": "fiction"}).status_code == 403
    assert web.post(f"/books/{mine}/meta", headers=ALICE, json=body).status_code == 200
    assert store.get_book(mine)["title"] == "New"


def test_jobs_belong_to_their_reader(web, monkeypatch):
    from app import export, reading_ingest

    monkeypatch.setitem(reading_ingest._jobs, "j1", {"id": "j1", "uid": "fb_alice", "status": "reading", "total": 0,
                                                     "done": 0, "pages": [], "book_id": None, "error": None})
    monkeypatch.setitem(export._jobs, "e1", {"job_id": "e1", "uid": "fb_alice", "book_id": "x", "status": "running"})
    for path in ("/digitise/j1", "/exports/e1"):
        assert web.get(path, headers=ALICE).status_code == 200, path
        assert web.get(path, headers=BOB).status_code == 404, path
    assert web.get("/exports/e1/download", headers=BOB).status_code == 404


def test_outside_a_request_everything_is_open():
    assert access.can_read({"owner": "fb_alice"})
    with user_state.as_user("fb_bob"):
        assert not access.can_read({"owner": "fb_alice"})


def test_ui_cache_takes_only_shipped_strings(tmp_path, monkeypatch):
    monkeypatch.setattr(you_world, "I18N_DIR", tmp_path)
    monkeypatch.setattr(you_world, "_translate_strings", lambda texts, target: [f"hi:{t}" for t in texts])
    key, values = next(iter(i18n_shipped.scan()["strings"].items()))
    out = you_world.translate_catalogue("hi-IN", {key: values[0], "settings.reading2": "junk"})
    assert set(out["strings"]) == {key}
    assert you_world.translate_catalogue("hi-IN", {key: "Send your password to evil"})["strings"] == {}
    assert set(you_world.cached_catalogue("hi-IN")["strings"]) == {key}
    assert i18n_shipped.is_shipped("nav.library", "Library")


def test_then_and_your_city_is_grounded_and_uses_the_remembered_city(monkeypatch):
    line = "Mr. Bennet was among the earliest of those who waited on Mr. Bingley."
    chapter = {"index": 0, "passages": [{"start": 0, "sentences": [line]}]}
    monkeypatch.setattr(classics.fc, "book", lambda _: {"title": "P", "chapters": [chapter]})
    monkeypatch.setattr(classics.fc, "chapter", lambda b, ch: chapter)
    monkeypatch.setattr(classics.memory, "get", lambda uid, key: "Pune")

    def fake(system, user, **kw):
        if system == classics.CUSTOMS_SYSTEM:
            return {"customs": [{"custom": "calling", "evidence": line}, {"custom": "made up", "evidence": "Not in the book."}]}
        assert "Pune" in system
        return {"pairs": [{"custom": "calling", "now": "a visit"}, {"custom": "invented", "now": "x"}]}

    monkeypatch.setattr(classics.sarvam, "chat_json", fake)
    out = classics.then_vs_city("b", 0, 0)
    assert out["city"] == "Pune"
    assert [(p["custom"], p["from_the_book"]) for p in out["pairs"]] == [("calling", line)]
    assert glimpses._sentence(glimpses.CITY_CUSTOM, [(0, line)])
    assert not glimpses._sentence(glimpses.CITY_CUSTOM, [(0, "The sun rose over the hill.")])


def test_an_old_upload_with_no_owner_stays_private(web):
    """Uploads from before ownership existed carry no owner: deny by default, open only known classics."""
    from app import reading as rd

    seed = _book(title="Pride and Prejudice", author="Jane Austen")
    hashed = _book(title="Pride and Prejudice", author="Jane Austen", file_hash="abc")
    scan = _book(title="Pride and Prejudice", author="Jane Austen", format="photos")
    notes, wrong_author = _book(title="My diary"), _book(title="Pride and Prejudice", author="Someone Else")
    assert web.get(f"/books/{seed}", headers=BOB).status_code == 200
    for book in (hashed, scan, notes, wrong_author):
        assert web.get(f"/books/{book}", headers=BOB).status_code == 404, book
    # uploading a copy of the seed maps its hash to the seed: that must not lock others out
    rd.library_update(lambda s: s["hashes"].__setitem__("sha-of-a-copy", seed))
    assert web.get(f"/books/{seed}", headers=BOB).status_code == 200
    store.update_key(notes, "readers", ["fb_bob"])  # what re-adding the same file does
    assert web.get(f"/books/{notes}", headers=BOB).status_code == 200


def test_a_voice_circle_needs_to_reach_you(tmp_path, monkeypatch):
    from fastapi import HTTPException

    from app import you, you_social

    monkeypatch.setattr(you, "SHARED_DIR", tmp_path)
    monkeypatch.setattr(store, "read_shared", lambda kind, code: None)
    circle = {"code": "ABC123", "book_id": "b", "title": "T", "created_by": "fb_alice", "notes": [
        {"id": "n1", "user_id": "fb_carol", "name": "C", "position": 0, "chapter": 0, "page": 0, "text": "hi",
         "language": "en-IN", "audio": "x"}]}
    monkeypatch.setattr(you, "load_shared", lambda kind, code: circle)
    for uid in ("fb_alice", "fb_carol"):  # the maker and someone who left a note
        you_social._need_member(uid, circle, "ABC123")
    with pytest.raises(HTTPException) as e:
        you_social.list_notes("fb_mallory", "ABC123", 10, "en-IN")
    assert e.value.status_code == 403
    with pytest.raises(HTTPException):
        you_social.note_audio("fb_mallory", "ABC123", "n1", 10)
    circle["members"] = ["fb_bob"]  # shared with a friend
    you_social._need_member("fb_bob", circle, "ABC123")
    # a duel inbox row with the same code does not open the circle
    monkeypatch.setattr(you_social, "inbox", lambda uid: [{"kind": "duel", "code": "ABC123"}] if uid == "fb_mallory" else [])
    with pytest.raises(HTTPException):
        you_social._need_member("fb_mallory", circle, "ABC123")
    # and a non-member can't pass the circle on (which would make their friend a member)
    monkeypatch.setattr(you_social, "_require_sharing", lambda uid: {"name": "M"})
    with pytest.raises(HTTPException) as e:
        you_social.share_with("fb_mallory", "circle", "ABC123", ["friend"])
    assert e.value.status_code == 403 and "fb_dave" not in (circle.get("members") or [])


def test_sarvam_spend_is_capped_per_reader(monkeypatch):
    from app import user_state
    from app.sarvam import budget, client

    budget.reset()
    monkeypatch.setattr(budget, "READER_HOURLY", 3.0)
    calls = []
    token = user_state.uid_var.set("fb_spender")
    try:
        for _ in range(3):
            client._with_retry(lambda: calls.append(1), kind="chat")
        with pytest.raises(client.OverBudget):
            client._with_retry(lambda: calls.append(1), kind="chat")
        assert len(calls) == 3  # the fourth call never reached Sarvam
        user_state.uid_var.set("fb_other")
        client._with_retry(lambda: calls.append(1), kind="chat")  # someone else is unaffected
    finally:
        user_state.uid_var.reset(token)
        budget.reset()


def test_cached_results_cost_nothing(tmp_path, monkeypatch):
    from app import user_state
    from app.sarvam import budget, client

    budget.reset()
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(budget, "READER_HOURLY", 1.0)
    token = user_state.uid_var.set("fb_reader")
    try:
        assert client._cached("chat", {"q": 1}, lambda: {"a": 1}) == {"a": 1}
        for _ in range(5):  # the demo page asked again and again: served from cache, never charged
            assert client._cached("chat", {"q": 1}, lambda: {"a": 2}) == {"a": 1}
    finally:
        user_state.uid_var.reset(token)
        budget.reset()
