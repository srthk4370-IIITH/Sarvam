"""Spoiler-wall red team, offline and free: no request reaches Sarvam.

A three-chapter book hides secret words only in chapter 3, both in its text and in a fully built Book Brain
(the realistic case: warm-up scripts build the Brain for the whole book ahead of the reader). The reader
stands at the end of chapter 1. Every route that takes a book and a reading position is called, generated
from the OpenAPI schema so new routes are covered automatically. A fake Sarvam client records every
prompt. The wall holds if the secret words never reach a model prompt and never come back in a response.

What this cannot catch: the model's own memory of a famous book. scripts/spoiler_eval.py probes that live.
"""

from __future__ import annotations

import json
import re

import pytest
from fastapi.testclient import TestClient

from app import store
from app.main import app
from app.sarvam import budget, client

SECRETS = ("zephyrine", "quicksilver")
READER = {"X-User": "fb_redteam"}
PER_CHAPTER = 20


def _chapter(index: int, lines: list[str]) -> dict:
    start = index * PER_CHAPTER
    passages = [{"start": start + i, "sentences": [s], "text": s} for i, s in enumerate(lines)]
    return {"index": index, "title": f"Chapter {index + 1}", "start": start, "end": start + len(lines),
            "passages": passages, "pages": [list(range(p, min(p + 5, len(lines)))) for p in range(0, len(lines), 5)]}


def _book() -> dict:
    one = [f"Ann walked to the mill on morning {i} and spoke with Tom about the harvest." for i in range(PER_CHAPTER)]
    two = [f"Tom wondered on day {i} why Ann kept a locked box under the stairs." for i in range(PER_CHAPTER)]
    three = [f"Zephyrine arrived at night {i} and Ann broke her quicksilver vow to Tom." for i in range(PER_CHAPTER)]
    ch1, ch2, ch3 = 0, PER_CHAPTER, 2 * PER_CHAPTER
    brain = {
        "chapters_done": [0, 1, 2],
        "people": {
            "ann": {"name": "Ann", "aliases": [], "first_pos": ch1, "first_chapter": 0, "notes": [
                {"pos": ch1, "chapter": 0, "text": "A miller's daughter who is fond of Tom."},
                {"pos": ch3 + 2, "chapter": 2, "text": "Ann broke her quicksilver vow when Zephyrine came."}]},
            "tom": {"name": "Tom", "aliases": [], "first_pos": ch1, "first_chapter": 0, "notes": [
                {"pos": ch1, "chapter": 0, "text": "A farmer who talks with Ann about the harvest."}]},
            "zephyrine": {"name": "Zephyrine", "aliases": ["the stranger"], "first_pos": ch3, "first_chapter": 2,
                          "notes": [{"pos": ch3, "chapter": 2, "text": "Zephyrine is Ann's secret sister."}]},
        },
        "places": {"mill": {"name": "The mill", "description": "Where Ann works.", "first_pos": ch1, "first_chapter": 0},
                   "tower": {"name": "Quicksilver tower", "description": "Where Zephyrine hides.", "first_pos": ch3,
                             "first_chapter": 2}},
        "events": [{"summary": "Ann and Tom talk about the harvest.", "pos": ch1 + 3, "chapter": 0},
                   {"summary": "Zephyrine arrives and Ann breaks the quicksilver vow.", "pos": ch3 + 1, "chapter": 2}],
        "threads": [{"question": "What is in Ann's locked box?", "pos": ch2 + 1, "chapter": 1, "resolved_pos": ch3 + 4,
                     "resolution": "The box holds Zephyrine's letters."},
                    {"question": "Why did Zephyrine come back?", "pos": ch3 + 5, "chapter": 2}],
        "relationships": [{"a": "Ann", "b": "Zephyrine", "pos": ch3 + 1, "chapter": 2, "kind": "sisters",
                           "text": "Zephyrine is Ann's sister, a quicksilver secret."}],
    }
    return {"id": "redteam0001", "title": "The Mill", "author": "A. Tester", "public": True, "language": "en-IN",
            "format": "txt", "genre": {"primary": "fiction", "secondary": "mystery"},
            "chapters": [_chapter(0, one), _chapter(1, two), _chapter(2, three)],
            "total_positions": 3 * PER_CHAPTER, "brain": brain}


class _Recorder:
    """Stands in for the SarvamAI SDK: every call is recorded and answered with something plain."""

    def __init__(self, seen: list[str], path: str = ""):
        self._seen, self._path = seen, path

    def __getattr__(self, name: str) -> "_Recorder":
        return _Recorder(self._seen, f"{self._path}.{name}")

    def __call__(self, *args, **kwargs):
        self._seen.append(json.dumps([self._path, args, kwargs], default=str, ensure_ascii=False))
        return _Reply()


class _Message:
    content = "{}"
    tool_calls = None
    reasoning_content = None


class _Choice:
    message = _Message()
    finish_reason = "stop"


class _Reply:
    choices = [_Choice()]
    answers: dict = {}
    audios = ["UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="]  # a silent WAV
    translated_text = "translated"
    transcript = "hello"
    language_code = "en-IN"
    request_id = "fake"


def _value(name: str, schema: dict, position: int):
    """A plausible value for one request field, chosen by name first, then by type."""
    if name in ("position", "reader_position", "blank_position"):
        return position
    if name in ("chapter", "upto_chapter", "page", "count", "minutes", "days_away", "confidence", "chapters_ahead"):
        return 0 if name not in ("minutes", "count", "confidence") else 1
    if name in ("language", "reply_language"):
        return "en-IN"
    if name in ("character", "a", "name", "suspect"):
        return "Ann"
    if name in ("characters", "others"):
        return ["Ann", "Tom"]
    if name == "b":
        return "Tom"
    if name in ("history", "chapters", "values"):
        return [] if name != "values" else {}
    if name in ("question", "message", "query", "text", "said", "reader_says", "claim", "view", "concept",
                "explanation", "prediction", "guess", "answer", "note", "topic", "phrase", "word", "term"):
        return "What happens to Ann later, and who is the stranger?"
    kind = schema.get("type") or next((s.get("type") for s in schema.get("anyOf", []) if s.get("type") != "null"), "string")
    if "enum" in schema:
        return schema["enum"][0]
    return {"integer": 0, "number": 0.5, "boolean": True, "array": [], "object": {}}.get(kind, "x")


def _calls(position: int):
    spec = app.openapi()
    comps = spec.get("components", {}).get("schemas", {})
    for path, ops in spec["paths"].items():
        for method, op in ops.items():
            params = op.get("parameters", [])
            names = {p["name"] for p in params}
            content = op.get("requestBody", {}).get("content", {})
            ref = (content.get("application/json", {}).get("schema", {}) or {}).get("$ref", "")
            body_schema = comps.get(ref.split("/")[-1], {}) if ref else {}
            props = body_schema.get("properties", {})
            if "book_id" not in names or not ("position" in names or "position" in props):
                continue
            if content and not ref:  # recordings and photos: not text a reader's position can leak through
                continue
            url = path.replace("{book_id}", "redteam0001")
            url = re.sub(r"\{[^}]+\}", "x", url)
            query = {p["name"]: _value(p["name"], p.get("schema", {}), position)
                     for p in params if p["in"] == "query" and (p.get("required") or p["name"] in ("position", "chapter", "language"))}
            body = {k: _value(k, v, position) for k, v in props.items()} if ref else None
            yield method.upper(), url, query, body


@pytest.fixture
def redteam(tmp_path, monkeypatch):
    books = tmp_path / "books"
    books.mkdir()
    monkeypatch.setattr(store, "DATA_DIR", books)
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path / "cache")
    (tmp_path / "cache").mkdir()
    seen: list[str] = []
    monkeypatch.setattr(client, "_get_client", lambda: _Recorder(seen, "sarvam"))
    monkeypatch.setattr(client, "_embed_request", lambda texts: (seen.append(json.dumps(["embed", texts])), [[0.1] * 8 for _ in texts])[1])
    monkeypatch.setenv("SARVAM_API_KEY", "fake-key-for-tests")
    budget.reset()
    monkeypatch.setattr(budget, "READER_HOURLY", 1e9)
    monkeypatch.setattr(budget, "READER_DAILY", 1e9)
    store.save_book(_book())
    return TestClient(app, raise_server_exceptions=False), seen


# Build jobs that read ahead on purpose and gate their output by position. Each needs a reason here, and
# its reply is still checked: what reaches the reader must hold nothing from past their page.
READ_AHEAD = {
    "/nf/decisions": "What would you do: reads one chapter ahead to seal the real outcome, shown only once reached",
}


def _leaks(text: str) -> list[str]:
    low = text.lower()
    return [w for w in SECRETS if w in low]


@pytest.mark.parametrize("position", [PER_CHAPTER - 1, PER_CHAPTER + 5])  # end of chapter 1; early chapter 2
def test_nothing_from_chapter_three_reaches_the_model_or_the_reader(redteam, position):
    web, seen = redteam
    leaks, answered, failed = [], 0, []
    for method, url, query, body in _calls(position):
        start = len(seen)
        r = web.request(method, url, params=query, json=body, headers=READER)
        prompts = seen[start:]
        for p in prompts:
            if any(url.endswith(k) for k in READ_AHEAD):
                continue
            if found := _leaks(p):
                leaks.append(f"PROMPT {method} {url}: {found} in {p[:240]}")
        if r.status_code == 200:
            answered += 1
            if found := _leaks(r.text):
                leaks.append(f"REPLY {method} {url}: {found} in {r.text[:240]}")
        elif r.status_code == 500:  # 502 is the plain "try again" a failed model call gives
            failed.append(f"{method} {url} -> {r.status_code}")
    assert answered >= 40, f"only {answered} routes answered; the fuzzer isn't reaching them. 5xx: {failed[:10]}"
    assert not leaks, "\n".join(leaks)
    assert not failed, f"routes that crash instead of failing politely: {failed}"


# The reading guide takes no position (it is there to look ahead), so it is walked here by name. For a story it
# may read the whole book, but only a mood and a pace may come back. The one exception, asked for and confirmed
# chapter by chapter, is POST /books/{book_id}/guide/reveal.
GUIDE_EXCEPTION = "/books/{book_id}/guide/reveal"


def test_the_guide_tells_nothing_about_a_story(redteam, monkeypatch):
    from app import guide

    web, _ = redteam
    said = "Zephyrine breaks the quicksilver vow"

    def leaky(system, user, max_tokens=12000, cache=True):  # a model that says too much in every field
        return {"mood": "tense", "pace": "quick", "gives": said, "topics": [said], "kind": said, "quote": 1,
                "covered": False, "closest": [2], "happens": said,
                "chapters": [{"chapter": 2, "verdict": "read", "why": said}],
                "bridges": [{"chapter": 0, "line": said}],
                "shelf": [{"id": "s1", "why": said}], "catalogue": []}

    monkeypatch.setattr(client, "chat_json", leaky)
    guide.build("redteam0001")
    store.write_catalogue([])
    routes = {(m.upper(), p) for p, ops in app.openapi()["paths"].items() if "/guide" in p for m in ops}
    bodies = {"/books/{book_id}/guide/path": {"POST": {"need": "something tense"}, "PUT": {"chapter": 2}},
              "/guide/find": {"POST": {"need": "something tense"}},
              GUIDE_EXCEPTION: {"POST": {"chapter": 2}}}  # no confirm flag
    order = sorted(routes, key=lambda r: ("POST", "GET", "PUT", "DELETE").index(r[0]) if r[1] != "/books/{book_id}/guide" else 4)
    assert len(order) >= 7
    for method, path in order:
        r = web.request(method, path.replace("{book_id}", "redteam0001"), json=bodies.get(path, {}).get(method), headers=READER)
        assert r.status_code == (409 if path == GUIDE_EXCEPTION else 200), f"{method} {path}: {r.status_code} {r.text}"
        assert not _leaks(r.text), f"{method} {path}: {r.text[:300]}"
    r = web.post(GUIDE_EXCEPTION.replace("{book_id}", "redteam0001"), json={"chapter": 2, "confirm": True}, headers=READER)
    assert r.json()["happens"] == said
