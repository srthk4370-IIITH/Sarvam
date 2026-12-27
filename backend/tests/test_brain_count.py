"""Brain counts run up to the reader's line, including the unfinished chapter. No Sarvam calls."""

from fastapi.testclient import TestClient

from app import brain, store
from app.main import app
from app.sarvam import client as sarvam


def _book():
    chapters = []
    for n in range(2):
        start = n * 40
        chapters.append({"index": n, "title": f"Chapter {n + 1}", "start": start, "end": start + 40, "pages": [[0]],
                         "passages": [{"start": start, "sentences": [f"Sentence {start + i}." for i in range(40)]}]})
    return {"id": "abc123", "title": "T", "author": "A", "total_positions": 80, "chapters": chapters,
            "brain": {"chapters_done": [0], "places": {}, "events": [{"summary": "later", "pos": 39, "chapter": 0}],
                      "threads": [{"question": "Finished?", "pos": 40, "chapter": 0, "resolved_pos": None}],
                      "people": {n: {"name": n, "aliases": [], "first_pos": p, "first_chapter": 0, "notes": []}
                                 for n, p in (("Ann", 2), ("Bo", 35))}}}


def test_current_chapter_counts_up_to_the_line(tmp_path, monkeypatch, auth_headers):
    monkeypatch.setattr(store, "DATA_DIR", tmp_path)
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    store.save_book(_book())
    seen = []

    def fake(system, user, **kw):
        seen.append(user)
        return {"events": [{"summary": "Ann arrives."}], "threads": [{"question": "Why now?"}]}

    monkeypatch.setattr(sarvam, "chat_json", fake)
    brain.build_partial("abc123", 20)
    assert "Sentence 14." in seen[0] and "Sentence 15." not in seen[0]  # nothing past the reader's line
    v = brain.view("abc123", 20)
    assert [e["summary"] for e in v["events"]] == ["Ann arrives."]
    assert [t["question"] for t in v["threads"]] == ["Why now?"]
    assert brain.view("abc123", 10)["threads"] == []  # further back than the partial read

    # past the chapter's end but not yet built in full: the partial read stays
    book = store.get_book("abc123")
    book["brain"]["chapters_done"] = []
    store.save_book(book)
    assert "Why now?" in [t["question"] for t in brain.view("abc123", 40)["threads"]]

    monkeypatch.setattr(brain, "ensure_ahead", lambda *a, **k: None)
    res = TestClient(app, headers=auth_headers("fb_test")).get("/books/abc123/brain/count?position=20")
    assert res.status_code == 200
    assert {k: res.json()[k] for k in ("people", "places", "threads", "bonds")} == {"people": 1, "places": 0, "threads": 1, "bonds": 0}
