"""Shared helpers for the general reading tools (PRD 7.1, 7.2, 7.9).

The tools themselves live in reading_ingest.py, reading_session.py, reading_voice.py and
reading_follow.py; routes are in routes_reading.py.

Per-book reader state for these tools is kept in its own sidecar,
backend/data/books/<id>.reading.json, so it never races with the Brain (book JSON) or the
hooks state (<id>.state.json).
"""

from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from typing import Any, Callable

from app import search, store

_lock = threading.Lock()
LIBRARY_PATH = store.DATA_DIR.parent / "reading_library.json"  # outside books/ so list_books never reads it
MEDIA_DIR = store.DATA_DIR.parent / "reading_media"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)

WPM = 200  # average silent reading speed used for time estimates


# ---------- Sidecar state ----------

def _path(book_id: str) -> Path:
    return store.DATA_DIR / f"{book_id}.reading.json"


def load(book_id: str) -> dict:
    p = _path(book_id)
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def update(book_id: str, fn: Callable[[dict], Any]) -> Any:
    with _lock:
        s = load(book_id)
        result = fn(s)
        _path(book_id).write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
        return result


def library_load() -> dict:
    if LIBRARY_PATH.exists():
        try:
            return json.loads(LIBRARY_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    return {"hashes": {}, "fingerprints": {}}


def library_update(fn: Callable[[dict], Any]) -> Any:
    with _lock:
        s = library_load()
        result = fn(s)
        LIBRARY_PATH.write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
        return result


def media_dir(book_id: str) -> Path:
    if not book_id.isalnum():
        raise KeyError(book_id)
    d = MEDIA_DIR / book_id
    d.mkdir(parents=True, exist_ok=True)
    return d


# ---------- Book access ----------

def book(book_id: str) -> dict:
    b = store.get_book(book_id) if book_id.isalnum() else None
    if b is None:
        raise KeyError(book_id)
    return b


def chapter(b: dict, index: int) -> dict:
    if not 0 <= index < len(b["chapters"]):
        raise LookupError("Chapter not found.")
    return b["chapters"][index]


def page_passages(ch: dict, page: int) -> list[dict]:
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    return [ch["passages"][i] for i in ch["pages"][page]]


def passage_text(p: dict) -> str:
    return " ".join(p["sentences"])


def page_text(ch: dict, page: int) -> str:
    return "\n".join(passage_text(p) for p in page_passages(ch, page))


def page_range(ch: dict, page: int) -> tuple[int, int]:
    ps = page_passages(ch, page)
    last = ps[-1]
    return ps[0]["start"], last["start"] + len(last["sentences"]) - 1


def locate(b: dict, position: int) -> dict:
    return search.locate(b, max(0, min(position, b["total_positions"] - 1)))


def sentence_at(b: dict, position: int) -> str | None:
    """The exact sentence at a position (used to quote, never to invent)."""
    for ch in b["chapters"]:
        if ch["start"] <= position < ch["end"]:
            for p in ch["passages"]:
                if p["start"] <= position < p["start"] + len(p["sentences"]):
                    return clean(p["sentences"][position - p["start"]])
    return None


def quote_at(b: dict, position: int, min_chars: int = 80, max_chars: int = 320) -> str | None:
    """Exact text from `position` onward, whole sentences, at least `min_chars` long (so 'Mr.' never stands alone)."""
    for ch in b["chapters"]:
        if ch["start"] <= position < ch["end"]:
            for p in ch["passages"]:
                if p["start"] <= position < p["start"] + len(p["sentences"]):
                    out = ""
                    for s in p["sentences"][position - p["start"]:]:
                        if out and len(out) + len(s) > max_chars:
                            break
                        out = f"{out} {s}".strip()
                        if len(out) >= min_chars:
                            break
                    return clean(out)
    return None


def clean(text: str) -> str:
    """Drop replacement characters left by badly encoded source files (the words themselves are untouched)."""
    return re.sub(r"[\ufffd\udc80-\udcff]", "", text)


def words(text: str) -> int:
    return len(re.findall(r"\S+", text))


def minutes_for(text_or_words: str | int) -> float:
    n = text_or_words if isinstance(text_or_words, int) else words(text_or_words)
    return n / WPM


def story_start_chapter(b: dict) -> int:
    from app.brain import _first_story_chapter

    return _first_story_chapter(b)


def brain_built_upto(b: dict, position: int) -> bool:
    """True when the Brain covers the chapter holding `position`."""
    done = set((b.get("brain") or {}).get("chapters_done", []))
    ch = locate(b, position)["chapter"]
    return ch in done or ch < story_start_chapter(b)


# ---------- Language by script (PRD 1.6) ----------

SCRIPTS: list[tuple[str, int, int]] = [
    ("deva", 0x0900, 0x097F), ("beng", 0x0980, 0x09FF), ("guru", 0x0A00, 0x0A7F), ("gujr", 0x0A80, 0x0AFF),
    ("orya", 0x0B00, 0x0B7F), ("taml", 0x0B80, 0x0BFF), ("telu", 0x0C00, 0x0C7F), ("knda", 0x0C80, 0x0CFF),
    ("mlym", 0x0D00, 0x0D7F), ("arab", 0x0600, 0x06FF),
]
SCRIPT_LANG = {"beng": "bn-IN", "guru": "pa-IN", "gujr": "gu-IN", "orya": "od-IN", "taml": "ta-IN",
               "telu": "te-IN", "knda": "kn-IN", "mlym": "ml-IN", "arab": "ur-IN", "latn": "en-IN"}


def script_of(text: str) -> tuple[str, float]:
    """Dominant script of a text and its share of letters."""
    counts: dict[str, int] = {}
    total = 0
    for chr_ in text:
        o = ord(chr_)
        if chr_.isalpha():
            total += 1
            if o < 0x0250:
                counts["latn"] = counts.get("latn", 0) + 1
                continue
            for name, lo, hi in SCRIPTS:
                if lo <= o <= hi:
                    counts[name] = counts.get(name, 0) + 1
                    break
    if not total or not counts:
        return "none", 0.0
    best = max(counts, key=counts.get)
    return best, counts[best] / total


def language_matches(text: str, language: str) -> bool:
    """Does the text look like it is written in `language`? (Script check; Devanagari covers hi/mr.)"""
    script, share = script_of(text)
    if script == "none":
        return True
    if language in ("hi-IN", "mr-IN", "ne-IN", "kok-IN", "sa-IN", "mai-IN", "doi-IN"):
        return script == "deva" and share > 0.4
    want = {v: k for k, v in SCRIPT_LANG.items()}.get(language)
    if want is None:
        return True
    return script == want and share > (0.4 if want != "latn" else 0.7)


ROMAN_RE = re.compile(r"^[ivxlcdm]+$", re.IGNORECASE)


def nice_title(title: str) -> str:
    """'CHAPTER VI.' → 'Chapter VI' (keeps roman numerals)."""
    t = title.strip().rstrip(".]").strip()
    if t.isupper() or t.islower():
        t = " ".join(w.upper() if ROMAN_RE.match(w) else w.capitalize() for w in t.split())
    return t
