"""The reading guide, with a fake model."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import guide, store, you
from app.main import app
from app.sarvam import client as sarvam

READER = {"X-User": "fb_guide"}


def _chapter(i: int, title: str) -> dict:
    lines = [f"Chapter {i} sentence {n} about saving money slowly." for n in range(10)]
    return {"index": i, "title": title, "start": i * 10, "end": i * 10 + 10,
            "passages": [{"start": i * 10 + n, "sentences": [s], "text": s} for n, s in enumerate(lines)],
            "pages": [list(range(10))]}


def _book(primary: str, book_id: str = "guidebook1") -> dict:
    return {"id": book_id, "title": "Money", "author": "A", "public": True, "language": "en-IN", "format": "txt",
            "genre": {"primary": primary}, "total_positions": 30,
            "chapters": [_chapter(0, "Chapter I"), _chapter(1, "Chapter II"), _chapter(2, "The Murder of Tom")]}


@pytest.fixture
def web(tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    guide._failed.clear()
    guide._job_error.clear()
    calls: list[tuple[str, str]] = []

    def model(system, user, max_tokens=12000, cache=True):
        calls.append((system, user))
        if system == guide.GUARDED_SYSTEM:
            return {"mood": "tense", "pace": "quick"}
        if system.startswith(guide.GUARDED_PATH_SYSTEM):
            return {"covered": False, "chapters": [{"chapter": 2, "verdict": "read", "why": "Tom dies"}]}
        if system.startswith(guide.PATH_SYSTEM):
            return {"covered": True, "chapters": [{"chapter": 2, "verdict": "read", "why": "It is about saving."},
                                                  {"chapter": 9, "verdict": "read"}],
                    "bridges": [{"chapter": 0, "line": "Start by counting."}]}
        if system == guide.REVEAL_SYSTEM:
            return {"happens": "Money is saved."}
        n = 0 if "Chapter number: 0" in user else 1 if "Chapter number: 1" in user else 2
        return {"gives": f"Gives {n}.", "topics": ["saving"], "needs": [0, 5] if n == 2 else [], "kind": "core",
                "quote": 3 if n != 1 else 99}

    monkeypatch.setattr(sarvam, "chat_json", model)
    monkeypatch.setattr(sarvam, "is_yes", lambda state, _q, threshold=0.5: (True, 0.9)
                        if state["about"] == "Gives 2." and "sav" in state["reader_need"] else (False, 0.02))
    store.save_book(_book("self_help"))
    store.save_book(_book("fiction", "guidebook2"))
    return TestClient(app, headers=READER), calls


def _ready(c, book_id="guidebook1", need="how do I save"):
    r = c.post(f"/books/{book_id}/guide/path", json={"need": need}).json()
    if not r["ready"]:
        guide._jobs[book_id].join(10)
        r = c.post(f"/books/{book_id}/guide/path", json={"need": need}).json()
    return r


def test_entries_path_and_progress(web):
    c, calls = web
    first = c.get("/books/guidebook1/guide").json()
    assert [x["ready"] for x in first["chapters"]] == [False] * 3 and first["chapters"][0]["minutes"] == 1
    assert not calls  # looking costs nothing
    r = _ready(c)
    assert [i["chapter"] for i in r["items"]] == [2] and r["items"][0]["bridge"] == "Start by counting."
    assert r["total_minutes"] == 1
    view = c.get("/books/guidebook1/guide").json()
    assert view["chapters"][0]["quote"] == {"position": 2, "text": "Chapter 0 sentence 2 about saving money slowly."}
    assert view["chapters"][1]["quote"] is None and view["chapters"][2]["needs"] == [0]
    assert view["suggested"] == ["saving"] and view["path"]["need"] == "how do I save"
    n = len(calls)
    assert _ready(c, need="How do I save?")["items"] and len(calls) == n  # same need, cached
    assert c.put("/books/guidebook1/guide/path", json={"chapter": 2}).json()["path"]["done"] == [2]
    other = c.get("/books/guidebook1/guide", headers={"X-User": "fb_other"}).json()
    assert other["path"] is None and other["chapters"][0]["gives"] == "Gives 0."
    c.delete("/books/guidebook1/guide/path")
    assert c.get("/books/guidebook1/guide").json()["path"] is None


def test_fiction_is_guarded_and_reveal_needs_confirming(web):
    c, calls = web
    r = _ready(c, "guidebook2", "something tense")
    assert r["items"] == [{**r["items"][0], "why": "Tense, quick", "title": "Chapter 3", "bridge": None}]
    view = c.get("/books/guidebook2/guide")
    assert view.json()["guarded"] and "Murder" not in view.text and "Tom" not in view.text + str(r)
    for key in ("gives", "topics", "quote"):
        assert key not in view.json()["chapters"][0]
    url = "/books/guidebook2/guide/reveal"
    assert c.post(url, json={"chapter": 2}).status_code == 409
    assert c.post(url, json={"chapter": 2, "confirm": True}).json()["happens"] == "Money is saved."
    assert c.post(url, json={"chapter": 2}).status_code == 409  # never remembered
    assert "fb_guide" not in str(you.load_user("fb_guide").get("books"))


def test_a_failed_chapter_does_not_block_the_rest(web, monkeypatch):
    c, _ = web
    real = sarvam.chat_json

    def flaky(system, user, max_tokens=12000, cache=True):
        if "Chapter number: 1" in user:
            raise ValueError("boom")
        return real(system, user, max_tokens)

    monkeypatch.setattr(sarvam, "chat_json", flaky)
    assert _ready(c)["ready"]
    view = c.get("/books/guidebook1/guide").json()
    assert [x["ready"] for x in view["chapters"]] == [True, False, True]


def test_demo_reads_saved_work_only(web, monkeypatch):
    c, calls = web
    monkeypatch.setattr("app.access._demo_can_read", lambda book: True)  # stands in for one of the three books
    monkeypatch.setenv("DEMO_TRY", "1")
    monkeypatch.setattr(you, "demo_enabled", lambda: True)
    demo = {"Authorization": f"Demo {you.demo_token()['token']}", "X-User": ""}
    client = TestClient(app, headers=demo)
    assert client.get("/books/guidebook1/guide").json()["suggested"] == []
    assert client.post("/books/guidebook1/guide/path", json={"need": "saving"}).status_code == 403
    assert not calls
    assert guide.warm("guidebook1") == 1
    n = len(calls)
    assert client.get("/books/guidebook1/guide").json()["suggested"] == ["saving"]
    assert client.post("/books/guidebook1/guide/path", json={"need": "saving"}).json()["items"]
    assert client.post("/books/guidebook1/guide/reveal", json={"chapter": 2, "confirm": True}).status_code == 403
    assert len(calls) == n
    assert not store.sidecar_users("guidebook1", "guide")


def test_find(web, monkeypatch):
    c, _ = web
    from app import catalogue

    store.write_catalogue([{"gutenberg_id": 5, "title": "On Saving", "author": "B", "category": "self_help",
                            "subjects": ["Saving"], "language": "en", "downloads": 1, "description": ""}])
    catalogue.entries(refresh=True)
    catalogue.remember_added("fb_guide", "guidebook1")
    monkeypatch.setattr(sarvam, "chat_json", lambda *a, **k: {"shelf": [{"id": "s1", "why": "It helps."}, {"id": "s9"}],
                                                              "catalogue": [{"id": "c5", "why": "Also."}]})
    r = c.post("/guide/find", json={"need": "saving"}).json()
    assert r["shelf"][0]["book_id"] == "guidebook1" and r["catalogue"][0]["gutenberg_id"] == 5
    catalogue.entries(refresh=True)


def test_a_book_without_a_kind_is_placed_first(web, monkeypatch):
    from app import traits

    b = store.get_book("guidebook1")
    b.pop("genre", None)
    store.save_book(b)
    monkeypatch.setattr(traits, "genre_blend", lambda bid, refresh=False: store.update_key(bid, "genre", {"primary": "self_help"}))
    assert not guide.guarded(guide.placed("guidebook1"))
    b.pop("genre", None)
    store.save_book(b)
    monkeypatch.setattr(traits, "genre_blend", lambda bid, refresh=False: 1 / 0)
    assert guide.guarded(guide.placed("guidebook1"))  # undecided: guarded, never a spoiler


def test_an_unreadable_chapter_is_asked_again_in_other_words(web, monkeypatch):
    asked = []

    def reply(system, user, **_):
        asked.append(system)
        return {"gives": "It helps.", "topics": ["a"], "kind": "core"} if "every field" in system else {}

    monkeypatch.setattr(guide, "llm_json", reply)
    guide.build("guidebook1")
    assert len(asked) == 2 * len(guide.chapters(guide.get_book("guidebook1")))
    assert not guide.missing(guide.get_book("guidebook1"))


def test_a_need_the_book_does_not_cover_is_said_plainly(web):
    c, _ = web
    r = _ready(c, need="baking bread")
    assert r["ready"] and not r["covered"] and r["items"] == []
