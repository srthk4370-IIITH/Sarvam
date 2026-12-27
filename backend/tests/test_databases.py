"""Store backends (mongomock) and the Neo4j projection (fake driver). No servers, no Sarvam calls."""

import json

import mongomock
import pytest

from app import graph, store, user_state
from app.store_mongo import MongoBackend


def book(book_id="abc123", title="T"):
    return {"id": book_id, "title": title, "author": None, "format": "txt", "total_positions": 2,
            "chapters": [{"index": 0, "title": "One", "start": 0, "end": 2, "passages": [], "pages": []}]}


@pytest.fixture(params=["json", "mongo"])
def backend(request, tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    b = store.JsonBackend() if request.param == "json" else MongoBackend(mongomock.MongoClient().db)
    monkeypatch.setattr(store, "backend", b)
    return b


def test_books(backend):
    assert store.get_book("abc123") is None and store.list_books() == []
    assert store.save_book(book()) == "abc123"
    assert len(store.save_book({k: v for k, v in book().items() if k != "id"})) == 12
    assert store.get_book("abc123") == book()
    assert store.get_book("no.such") is None
    brain = {"people": {"mr. bennet": {"name": "Mr. Bennet"}}, "chapters_done": [0]}  # dotted keys
    store.update_key("abc123", "brain", brain)
    store.update_key("missing", "brain", brain)
    assert store.get_book("abc123")["brain"] == brain and store.get_book("missing") is None
    assert store.summary(book()) in store.list_books() and len(store.list_books()) == 2
    assert sorted(b["id"] for b in store.iter_books()) == [b["id"] for b in store.iter_books()]


def test_sidecars(backend):
    assert store.read_sidecar("abc123", "cast") is None
    store.write_sidecar("abc123", "cast", {"pages": {1: ("a",)}, "mr. x": 1}, indent=1)
    assert store.read_sidecar("abc123", "cast") == {"pages": {"1": ["a"]}, "mr. x": 1}
    store.write_sidecar("abc123", "reader", {"events": []})
    store.write_sidecar("def456", "reader", {"events": [1]})
    assert store.sidecar_ids("reader") == ["abc123", "def456"]
    store.delete_sidecars("reader")
    assert store.sidecar_ids("reader") == [] and store.read_sidecar("abc123", "cast")


def test_vectors(backend):
    assert store.read_sidecar("abc123", "vec") is None
    store.write_sidecar("abc123", "vec", {"0": "AAAA", "5": "BBBB"})
    store.write_sidecar("abc123", "vec", {"0": "CCCC", "9": "DDDD"})
    assert store.read_sidecar("abc123", "vec") == {"0": "CCCC", "9": "DDDD"}
    assert store.sidecar_ids("vec") == ["abc123"]


def test_users_shared_library(backend):
    assert store.read_user("u1") is None and store.user_ids() == [] and not store.delete_user("u1")
    store.write_user("u1", {"books": {}})
    assert store.read_user("u1") == {"books": {}} and store.user_ids() == ["u1"]
    assert store.delete_user("u1") and store.read_user("u1") is None
    assert store.read_shared("cards", "ABCD") is None
    store.write_shared("cards", "ABCD", {"n": 1})
    assert store.read_shared("cards", "ABCD") == {"n": 1}
    assert store.read_library() is None
    store.write_library({"hashes": {"h": "abc123"}})
    assert store.read_library() == {"hashes": {"h": "abc123"}}


def test_migration_is_idempotent(tmp_path, monkeypatch):
    from scripts.migrate_json_to_mongo import copy

    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    source, target = store.JsonBackend(), MongoBackend(mongomock.MongoClient().db)
    source.save_book(book())
    source.write_sidecar("abc123", "vec", {"0": "AAAA"})
    source.write_user("u1", {"a": 1})
    source.write_shared("cards", "ABCD", {"n": 1})
    source.write_library({"hashes": {}})
    assert copy(source, None, dry_run=True)["copied"] == 5 and target.get_book("abc123") is None
    assert copy(source, target) == {"copied": 5, "skipped": 0, "failed": 0}
    assert copy(source, target) == {"copied": 0, "skipped": 5, "failed": 0}
    assert copy(source, target, overwrite=True)["copied"] == 5
    assert target.get_book("abc123") == book() and target.read_sidecar("abc123", "vec") == {"0": "AAAA"}


# ---------- Neo4j ----------

def graph_book():
    b = book()
    b["brain"] = {
        "people": {"elizabeth bennet": {"name": "Elizabeth Bennet", "aliases": ["Lizzy"], "first_pos": 0, "first_chapter": 0}},
        "places": {"longbourn": {"name": "Longbourn", "first_pos": 0, "first_chapter": 0}},
        "events": [{"summary": "Lizzy walks to Longbourn.", "pos": 1, "chapter": 0}],
    }
    rel = {"a": "Lizzy", "b": "Jane", "kind": "family", "label": "sisters", "weather": "sun"}
    fiction = {"world": {"0": {"relations": [{**rel, "pos": 1}, {**rel, "pos": 0, "label": "close"}]}}}
    return b, fiction


def test_rows():
    data = graph.rows(*graph_book())
    assert {p["name"] for p in data["people"]} == {"Elizabeth Bennet", "Jane"}
    first, second = data["relations"]
    assert (first["start_pos"], first["end_pos"], second["start_pos"], second["end_pos"]) == (0, 1, 1, None)
    assert (first["from"], first["a"]) == ("Elizabeth Bennet", "Lizzy")
    assert len(data["in_event"]) == 1 and len(data["at_place"]) == 1
    assert graph.rows(*graph_book()) == data  # stable ids, so MERGE is idempotent


class FakeDriver:
    def __init__(self, records=()):
        self.log, self.records = [], list(records)

    def session(self):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def run(self, query, **params):
        self.log.append((query, params))
        return Result(self.records)

    def execute_write(self, fn):
        return fn(self)

    execute_read = execute_write


class Result(list):
    def consume(self):
        pass


@pytest.fixture
def neo(monkeypatch):
    monkeypatch.setenv("NEO4J_URI", "neo4j+s://fake")
    monkeypatch.setenv("NEO4J_PASSWORD", "fake")
    monkeypatch.setattr(graph, "_retry_at", 0.0)
    fake = FakeDriver()
    monkeypatch.setattr(graph, "_driver", fake)
    return fake


def test_project(neo):
    graph.project(*graph_book())
    queries = [q for q, _ in neo.log if not q.startswith("CREATE INDEX")]
    assert all("MERGE" in q for q in queries[:-2]) and all("DELETE" in q for q in queries[-2:])
    assert not any(q.lstrip().startswith("CREATE (") for q in queries)
    assert all(p["book_id"] == "abc123" for q, p in neo.log if not q.startswith("CREATE INDEX"))


def test_project_async_never_raises(neo, monkeypatch):
    def broken(*_):
        raise RuntimeError("down")

    monkeypatch.setattr(store, "get_book", broken)
    graph.project_async("abc123")
    if graph._worker:
        graph._worker.join(5)
    assert graph._worker is None


def test_off_without_env(monkeypatch):
    monkeypatch.delenv("NEO4J_URI", raising=False)
    graph.project_async("abc123")
    assert graph._worker is None and graph.relations_upto("abc123", 5) is None


def test_relations_match_the_store_path(neo, backend):
    from app import fiction_world

    b, fiction = graph_book()
    store.save_book(b)
    store.write_sidecar("abc123", "fiction", fiction)
    stored = [{**{k: r[k] for k in ("a", "b", "kind", "label", "weather", "chapter")}, "pos": r["start_pos"]}
              for r in graph.rows(b, fiction)["relations"]]
    expected = fiction_world.web("abc123", 1, json.loads(json.dumps(stored)))
    neo.records = stored
    assert graph.relations_upto("abc123", 1, expect=2) == expected and expected["links"]
    assert graph.relations_upto("abc123", 1, expect=3) is None  # projection behind


def test_reader_state_is_per_user(backend):
    with user_state.as_user("guest-a"):
        store.write_sidecar("abc123", "state", {"pins": ["mine"], "posts": {"p": 1}})
    with user_state.as_user("guest-b"):
        assert store.read_sidecar("abc123", "state") == {"posts": {"p": 1}}
        store.write_sidecar("abc123", "state", {"pins": ["theirs"], "posts": {"p": 1}})
    with user_state.as_user("guest-a"):
        assert store.read_sidecar("abc123", "state")["pins"] == ["mine"]
    assert sorted(store.sidecar_users("abc123", "state")) == ["guest-a", "guest-b"]
    store.delete_user_sidecars("guest-a")
    assert store.sidecar_users("abc123", "state") == ["guest-b"]
