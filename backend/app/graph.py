"""The Brain as a graph in Neo4j (PRD 9.3), used when NEO4J_URI and NEO4J_PASSWORD are set.

(:Person)-[:RELATES {kind, start_pos, end_pos}]->(:Person), (:Person)-[:IN]->(:Event)-[:AT]->(:Place),
all with book_id. The store stays the source of truth: the graph is a projection of it, rebuilt
idempotently (MERGE, then drop what the last run didn't touch). Every read filters by position.

People, places and events come from the Brain; relations come from the fiction "world" sidecar.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import threading
import time
import uuid

from app import store

log = logging.getLogger(__name__)

_driver = None
_driver_lock = threading.Lock()
_retry_at = 0.0  # after a failed read, skip the graph for a while so requests don't keep waiting


def enabled() -> bool:
    return bool(os.getenv("NEO4J_URI") and os.getenv("NEO4J_PASSWORD"))


def driver():
    global _driver
    with _driver_lock:
        if _driver is None:
            from neo4j import GraphDatabase

            _driver = GraphDatabase.driver(
                os.environ["NEO4J_URI"], auth=(os.getenv("NEO4J_USER") or "neo4j", os.environ["NEO4J_PASSWORD"]),
                connection_timeout=5, connection_acquisition_timeout=10, max_transaction_retry_time=5,
            )
    return _driver


# ---------- Building the projection (pure) ----------

def _id(*parts) -> str:
    return hashlib.sha1("\x1f".join(str(p) for p in parts).encode("utf-8")).hexdigest()[:16]


def _mentions(text: str, names: list[str]) -> bool:
    return any(len(n) > 2 and re.search(rf"(?<!\w){re.escape(n)}(?!\w)", text, re.I) for n in names)


def rows(book: dict, fiction: dict | None) -> dict[str, list[dict]]:
    """Everything to write for one book: people, places, events, relations, in_event, at_place."""
    from app import fiction_core as fc

    brain = book.get("brain") or {}
    brain_people = list((brain.get("people") or {}).values())
    people = {p["name"]: {"name": p["name"], "aliases": list(p.get("aliases") or []), "first_pos": p["first_pos"],
                          "first_chapter": p["first_chapter"]} for p in brain_people}
    places = [{"name": p["name"], "description": p.get("description", ""), "first_pos": p["first_pos"],
               "first_chapter": p["first_chapter"]} for p in (brain.get("places") or {}).values()]

    events, in_event, at_place = [], [], []
    for e in brain.get("events") or []:
        eid = _id(e["chapter"], e["summary"])
        events.append({"eid": eid, "summary": e["summary"], "pos": e["pos"], "chapter": e["chapter"]})
        for p in people.values():
            if p["first_pos"] <= e["pos"] and _mentions(e["summary"], [p["name"], *p["aliases"]]):
                in_event.append({"name": p["name"], "eid": eid, "pos": e["pos"]})
        for p in places:
            if p["first_pos"] <= e["pos"] and _mentions(e["summary"], [p["name"]]):
                at_place.append({"name": p["name"], "eid": eid, "pos": e["pos"]})

    # Same order as fiction_world.items(): by chapter, then stably by position.
    raw = [{**r, "chapter": int(c)} for c, rec in sorted((fiction or {}).get("world", {}).items(), key=lambda x: int(x[0]))
           for r in rec.get("relations", [])]
    raw.sort(key=lambda r: r["pos"])
    relations, seen, last = [], {}, {}
    for seq, r in enumerate(raw):
        a = fc.canonical(r["a"], brain_people) or r["a"]
        b = fc.canonical(r["b"], brain_people) or r["b"]
        for name in (a, b):
            p = people.setdefault(name, {"name": name, "aliases": [], "first_pos": r["pos"], "first_chapter": r["chapter"]})
            p["first_pos"] = min(p["first_pos"], r["pos"])
        key = _id(r["a"], r["b"], r["pos"], r["chapter"], r["kind"], r["label"])
        seen[key] = seen.get(key, 0) + 1
        row = {"rid": f"{key}-{seen[key]}", "seq": seq, "from": a, "to": b, "a": r["a"], "b": r["b"], "kind": r["kind"],
               "label": r["label"], "weather": r["weather"], "chapter": r["chapter"], "start_pos": r["pos"], "end_pos": None}
        pair = tuple(sorted((a, b)))
        if pair in last:  # a bond's earlier state ends where the next one starts
            last[pair]["end_pos"] = row["start_pos"]
        last[pair] = row
        relations.append(row)
    return {"people": list(people.values()), "places": places, "events": events, "relations": relations,
            "in_event": in_event, "at_place": at_place}


# ---------- Cypher ----------

INDEXES = [
    "CREATE INDEX person_key IF NOT EXISTS FOR (n:Person) ON (n.book_id, n.name)",
    "CREATE INDEX place_key IF NOT EXISTS FOR (n:Place) ON (n.book_id, n.name)",
    "CREATE INDEX event_key IF NOT EXISTS FOR (n:Event) ON (n.book_id, n.eid)",
    "CREATE INDEX relates_key IF NOT EXISTS FOR ()-[r:RELATES]-() ON (r.book_id, r.rid)",
    "CREATE INDEX relates_pos IF NOT EXISTS FOR ()-[r:RELATES]-() ON (r.book_id, r.start_pos)",
    "CREATE INDEX in_key IF NOT EXISTS FOR ()-[r:IN]-() ON (r.book_id)",
    "CREATE INDEX at_key IF NOT EXISTS FOR ()-[r:AT]-() ON (r.book_id)",
]

WRITES = {  # in this order: nodes before the relationships that match them
    "people": "UNWIND $rows AS row MERGE (n:Person {book_id: $book_id, name: row.name}) "
              "SET n.aliases = row.aliases, n.first_pos = row.first_pos, n.first_chapter = row.first_chapter, n.run = $run",
    "places": "UNWIND $rows AS row MERGE (n:Place {book_id: $book_id, name: row.name}) "
              "SET n.description = row.description, n.first_pos = row.first_pos, n.first_chapter = row.first_chapter, n.run = $run",
    "events": "UNWIND $rows AS row MERGE (n:Event {book_id: $book_id, eid: row.eid}) "
              "SET n.summary = row.summary, n.pos = row.pos, n.chapter = row.chapter, n.run = $run",
    "relations": "UNWIND $rows AS row "
                 "MATCH (a:Person {book_id: $book_id, name: row.from}) MATCH (b:Person {book_id: $book_id, name: row.to}) "
                 "MERGE (a)-[r:RELATES {book_id: $book_id, rid: row.rid}]->(b) "
                 "SET r.a = row.a, r.b = row.b, r.kind = row.kind, r.label = row.label, r.weather = row.weather, "
                 "r.chapter = row.chapter, r.seq = row.seq, r.start_pos = row.start_pos, r.end_pos = row.end_pos, r.run = $run",
    "in_event": "UNWIND $rows AS row "
                "MATCH (p:Person {book_id: $book_id, name: row.name}) MATCH (e:Event {book_id: $book_id, eid: row.eid}) "
                "MERGE (p)-[r:IN]->(e) SET r.book_id = $book_id, r.start_pos = row.pos, r.run = $run",
    "at_place": "UNWIND $rows AS row "
                "MATCH (e:Event {book_id: $book_id, eid: row.eid}) MATCH (p:Place {book_id: $book_id, name: row.name}) "
                "MERGE (e)-[r:AT]->(p) SET r.book_id = $book_id, r.start_pos = row.pos, r.run = $run",
}

PRUNE = [
    "MATCH ()-[r {book_id: $book_id}]->() WHERE r.run <> $run DELETE r",
    "MATCH (n:Person|Place|Event {book_id: $book_id}) WHERE n.run <> $run DETACH DELETE n",
]

READ_RELATIONS = (
    "MATCH (:Person {book_id: $book_id})-[r:RELATES {book_id: $book_id}]->(:Person) "
    "WHERE r.start_pos <= $position "
    "RETURN r.a AS a, r.b AS b, r.kind AS kind, r.label AS label, r.weather AS weather, "
    "r.chapter AS chapter, r.start_pos AS pos ORDER BY r.seq"
)


def statements(book_id: str, data: dict[str, list[dict]], run: str) -> list[tuple[str, dict]]:
    out = [(query, {"book_id": book_id, "run": run, "rows": data[name]}) for name, query in WRITES.items() if data[name]]
    return out + [(query, {"book_id": book_id, "run": run}) for query in PRUNE]


# ---------- Projecting ----------

_indexed = False


def project(book: dict, fiction: dict | None) -> dict[str, int]:
    """Write one book's graph in a single transaction. Returns how many rows of each kind."""
    global _indexed
    data = rows(book, fiction)
    todo = statements(book["id"], data, uuid.uuid4().hex)

    def write(tx) -> None:
        for query, params in todo:
            tx.run(query, **params).consume()

    with driver().session() as session:
        if not _indexed:
            for query in INDEXES:
                session.run(query).consume()
            _indexed = True
        session.execute_write(write)
    return {name: len(items) for name, items in data.items()}


_pending: set[str] = set()
_pending_lock = threading.Lock()
_worker: threading.Thread | None = None


def project_async(book_id: str) -> None:
    """Refresh this book's graph in the background. Never blocks or raises; does nothing without Neo4j."""
    global _worker
    if not enabled():
        return
    with _pending_lock:
        _pending.add(book_id)
        if _worker is None:
            _worker = threading.Thread(target=_drain, name="graph-projection", daemon=True)
            _worker.start()


def _drain() -> None:
    """One worker, so two projections of a book never run at once; repeat requests coalesce."""
    global _worker
    while True:
        with _pending_lock:
            if not _pending:
                _worker = None
                return
            book_id = _pending.pop()
        try:
            book = store.get_book(book_id)
            if book is not None:
                project(book, store.read_sidecar(book_id, "fiction"))
        except Exception:
            log.warning("Neo4j projection of %s failed", book_id, exc_info=True)


# ---------- Reading ----------

def relation_rows(book_id: str, position: int) -> list[dict] | None:
    """Relation snapshots up to `position`, oldest first, or None if the graph can't be read."""
    global _retry_at
    if not enabled() or time.monotonic() < _retry_at:
        return None
    try:
        with driver().session() as session:
            return session.execute_read(
                lambda tx: [dict(r) for r in tx.run(READ_RELATIONS, book_id=book_id, position=position)])
    except Exception:
        log.warning("Neo4j read failed; using the store", exc_info=True)
        _retry_at = time.monotonic() + 60
        return None


def relations_upto(book_id: str, position: int, expect: int | None = None) -> dict | None:
    """The frontend's `Relations` shape read from Neo4j.

    None (caller falls back to the store) if Neo4j is off or down, or if it holds a different number of
    rows than `expect`, meaning the projection is behind.
    """
    from app import fiction_world

    found = relation_rows(book_id, position)
    if found is None or (expect is not None and len(found) != expect):
        return None
    return fiction_world.web(book_id, position, found)
