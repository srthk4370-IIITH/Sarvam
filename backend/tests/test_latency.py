"""Summaries stay in step with books, the cache changes in place, and cached replies never cross accounts."""

import threading

import mongomock
import pytest

from app import store
from app.store_mongo import MongoBackend


def _book(book_id="b1", **extra):
    chapters = [{"index": c, "title": f"Chapter {c + 1}", "start": c * 10, "end": c * 10 + 9,
                 "pages": [[0], [1], [2]],
                 "passages": [{"start": c * 10 + i, "sentences": [f"Chapter {c} line {i}. " + "word " * 100]} for i in range(3)]}
                for c in range(2)]
    return {"id": book_id, "title": "Quiet River", "author": "A. Writer", "language": "en-IN", "format": "txt",
            "total_positions": 20, "chapters": chapters, **extra}


@pytest.fixture
def mongo(monkeypatch):
    backend = MongoBackend(mongomock.MongoClient().db)
    monkeypatch.setattr(store, "backend", backend)
    from app import brain
    monkeypatch.setattr(brain, "ensure_ahead", lambda *a, **k: None)
    return backend


def test_summaries_stay_in_step(mongo):
    store.save_book(_book(owner="fb_a"))
    assert store.list_books()[0]["chapters"] == 2
    store.update_key("b1", "title", "Loud River")
    store.update_key("b1", "readers", ["fb_b"])
    store.update_key("b1", "chapters", _book()["chapters"][:1])
    for backend in (mongo, MongoBackend(mongo.db)):  # warm, and fresh from the database
        row = backend.list_summaries()[0]
        assert (row["title"], row["readers"], row["chapters"]) == ("Loud River", ["fb_b"], 1)
    assert store.get_contents("b1")["toc"][0]["pages"] == 3 and len(store.get_contents("b1")["toc"]) == 1
    store.delete_book("b1")
    assert store.list_books() == [] and store.get_book("b1") is None and mongo.db.book_summaries.count_documents({}) == 0


def test_old_books_get_summaries_and_outside_writes_are_seen(mongo):
    mongo.db.books.insert_one({"_id": "old", **_book("old"), "_updated": 1.0})
    assert [b["id"] for b in store.list_books()] == ["old"]
    assert mongo.db.book_summaries.count_documents({}) == 1
    mongo.db.books.update_one({"_id": "old"}, {"$set": {"title": "Changed", "_updated": 2.0}})
    assert MongoBackend(mongo.db).list_summaries()[0]["title"] == "Changed"


def test_cache_changes_in_place_with_two_threads(mongo, monkeypatch):
    store.save_book(_book())
    monkeypatch.setattr(mongo.db.books, "find_one", lambda *a, **k: pytest.fail("the cached book was thrown away"))
    errors = []

    def write(key):
        try:
            for n in range(50):
                store.update_key("b1", key, n)
                assert store.get_book("b1")[key] == n
        except Exception as e:  # noqa: BLE001
            errors.append(e)

    threads = [threading.Thread(target=write, args=(k,)) for k in ("one", "two")]
    [t.start() for t in threads]
    [t.join() for t in threads]
    book = store.get_book("b1")
    assert not errors and (book["one"], book["two"]) == (49, 49) and len(book["chapters"]) == 2


def test_a_slow_read_cannot_put_back_old_data(mongo):
    store.save_book(_book())
    fresh = MongoBackend(mongo.db)
    stamp = fresh._cache.stamp(("books", "b1"))
    fresh.update_key("b1", "title", "New")
    fresh._cache.fill(("books", "b1"), b"old", stamp)
    assert fresh.get_book("b1")["title"] == "New"


def test_cache_is_bounded(monkeypatch):
    monkeypatch.setenv("CACHE_MB", "0.01")
    backend = MongoBackend(mongomock.MongoClient().db)
    for n in range(10):
        backend.write_user(f"u{n}", {"x": "y" * 3000})
    assert backend._cache.size <= backend._cache.limit and backend.read_user("u0") == {"x": "y" * 3000}


def test_no_304_or_page_across_accounts(mongo, client, auth_headers):
    store.save_book(_book(owner="fb_a"))
    for url in ("/books/b1", "/books/b1/chapters/0/pages/0", "/books/b1/pages?count=2"):
        mine = client.get(url, headers=auth_headers("fb_a"))
        assert mine.status_code == 200 and "private" in mine.headers["cache-control"]
        assert "Authorization" in mine.headers["vary"]
        tag = {"If-None-Match": mine.headers["etag"]}
        assert client.get(url, headers={**auth_headers("fb_a"), **tag}).status_code == 304
        assert client.get(url, headers={**auth_headers("fb_b"), **tag}).status_code == 404
    assert client.get("/books", headers=auth_headers("fb_b")).json() == []


def test_batch_pages_cross_chapters_like_single_pages(mongo, client, auth_headers, monkeypatch):
    from app import brain

    started = []
    monkeypatch.setattr(brain, "ensure_ahead", lambda *a, **k: started.append(a))
    store.save_book(_book(owner="fb_a"))
    h = auth_headers("fb_a")
    pages = client.get("/books/b1/pages?from_chapter=0&from_page=2&count=3", headers=h).json()["pages"]
    assert [(p["chapter"], p["page"]) for p in pages] == [(0, 2), (1, 0), (1, 1)]
    assert not started  # fetching ahead is not reading
    assert pages[1] == client.get("/books/b1/chapters/1/pages/0", headers=h).json() and started
    assert client.get("/books/b1/pages?count=9", headers=h).status_code == 422
    assert len(client.get("/books/b1/pages?from_chapter=1&from_page=2&count=8", headers=h).json()["pages"]) == 1


def test_shelf_slices(mongo, client, auth_headers):
    for n in range(3):
        store.save_book(_book(f"c{n}", owner="fb_a", title=f"Book {n}"))
    h = auth_headers("fb_a")
    first = client.get("/books?limit=2", headers=h)
    rest = client.get(f"/books?limit=2&cursor={first.headers['x-next-cursor']}", headers=h)
    assert [b["id"] for b in first.json() + rest.json()] == [b["id"] for b in client.get("/books", headers=h).json()]
    assert "owner" not in first.json()[0]


def test_gzip_only_for_whole_json(mongo, client, auth_headers):
    store.save_book(_book(owner="fb_a"))
    got = client.get("/books/b1/pages?count=8", headers=auth_headers("fb_a"))
    assert got.headers["content-encoding"] == "gzip" and len(got.json()["pages"]) == 6
    from fastapi import FastAPI
    from fastapi.responses import StreamingResponse
    from fastapi.testclient import TestClient

    from app import caching

    app = FastAPI()
    app.add_middleware(caching.Gzip)
    app.get("/s")(lambda: StreamingResponse(iter(["x" * 2000, "y" * 2000]), media_type="application/x-ndjson"))
    assert "content-encoding" not in TestClient(app).get("/s").headers
