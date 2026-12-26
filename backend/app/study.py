"""Shared plumbing for the study blocks (PRD 7.6 academic, 7.7 ideas, 7.8 poetry and plays).

Everything here enforces the spoiler wall (PRD 5.2, layer 1): text handed to a model comes
only from sentences at or before the reader's position. Quotes the model returns are checked
against that text (`ground`) and dropped if they are not really there, so the UI never shows
an invented quote. Reader-made things (confusion pins, mind-shift ratings, anthology lines,
exam plans, flashcard schedules) live in a sidecar file data/books/<id>.study.json, so they
never race with the Brain or the companion state.

Feature modules: study_academic.py (A1-A5), study_ideas.py (I1-I4), study_verse.py (P1-P3).
"""

from __future__ import annotations

import json
import re
import threading
import time
import uuid

from app import search, store
from app.sarvam import client as sarvam

DAY = 86400
_lock = threading.Lock()


class NotReached(Exception):
    """The reader asked about a chapter they haven't reached (spoiler wall)."""


# ---------- Book access ----------

def book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    return b


def chapter(b: dict, index: int) -> dict:
    if not 0 <= index < len(b["chapters"]):
        raise IndexError(index)
    return b["chapters"][index]


def chapter_at(b: dict, position: int) -> int:
    return search.locate(b, position)["chapter"]


def sentences(b: dict, upto: int, chapter_index: int | None = None, start: int = 0) -> list[dict]:
    """Sentences [{pos, chapter, text}] with start <= pos <= upto, optionally in one chapter."""
    out = []
    chs = b["chapters"] if chapter_index is None else [chapter(b, chapter_index)]
    for ch in chs:
        if ch["start"] > upto:
            break
        if ch["end"] <= start:
            continue
        for p in ch["passages"]:
            for i, s in enumerate(p["sentences"]):
                pos = p["start"] + i
                if pos > upto:
                    return out
                if pos >= start:
                    out.append({"pos": pos, "chapter": ch["index"], "text": s})
    return out


def sentence_at(b: dict, position: int) -> dict | None:
    for ch in b["chapters"]:
        if ch["start"] <= position < ch["end"]:
            for p in ch["passages"]:
                n = len(p["sentences"])
                if p["start"] <= position < p["start"] + n:
                    return {"pos": position, "chapter": ch["index"], "text": p["sentences"][position - p["start"]],
                            "passage_start": p["start"], "passage": p["sentences"]}
    return None


def chapter_text_upto(b: dict, chapter_index: int, position: int, limit: int = 22000) -> tuple[str, list[dict]]:
    """Text of one chapter as far as the reader has read it. Raises NotReached for later chapters."""
    ch = chapter(b, chapter_index)
    if ch["start"] > position:
        raise NotReached("You haven't reached this chapter yet.")
    sents = sentences(b, position, chapter_index)
    text = ""
    used = []
    for s in sents:
        if len(text) + len(s["text"]) > limit:
            break
        text += s["text"] + " "
        used.append(s)
    return text.strip(), used


def author_search(b: dict, position: int, query: str, k: int = 4) -> list[dict]:
    """search.search, minus front matter (introductions by editors or translators are not the author's words)."""
    from app.brain import _first_story_chapter

    first = _first_story_chapter(b)
    hits = search.search(b, position, query, k=k + 6)
    return [h for h in hits if h["chapter"] >= first][:k]


def passage_window(b: dict, position: int, before: int = 6, after: int = 0) -> list[dict]:
    """Sentences around a position, never past the reader's position + `after`."""
    return sentences(b, position + after, start=max(0, position - before))


# ---------- Grounding ----------

def _norm(t: str) -> str:
    t = t.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"').replace("_", "")
    return re.sub(r"[^\w']+", " ", t.lower()).strip()


def ground(quote: str | None, sents: list[dict]) -> dict | None:
    """Find a model-supplied quote in the given sentences. Returns {text, position} or None.

    Exact (normalised) substring first; otherwise the sentence sharing at least 80% of the quote's words.
    The returned text is the book's own sentence, so the UI never shows paraphrase as quote.
    """
    q = _norm(quote or "")
    if len(q) < 8:
        return None
    joined = ""
    spans = []
    for s in sents:
        n = _norm(s["text"])
        spans.append((len(joined), len(joined) + len(n), s))
        joined += n + " "
    idx = joined.find(q)
    if idx >= 0:
        hit = [s for a, b_, s in spans if b_ > idx and a < idx + len(q)]
        if hit:
            text = " ".join(h["text"] for h in hit[:3])
            return {"text": text if len(text) < 600 else (quote or "")[:600], "position": hit[0]["pos"]}
    words = set(q.split())
    best, score = None, 0.0
    for s in sents:
        w = set(_norm(s["text"]).split())
        if not w:
            continue
        sc = len(words & w) / len(words)
        if sc > score:
            best, score = s, sc
    if best and score >= 0.8:
        return {"text": best["text"], "position": best["pos"]}
    return None


def ground_items(items: list, sents: list[dict], key: str = "quote") -> list[dict]:
    """Attach verified source quotes to model items; unverifiable quotes are removed, never shown."""
    out = []
    for it in items or []:
        if not isinstance(it, dict):
            continue
        g = ground(it.get(key), sents)
        it = dict(it)
        it.pop(key, None)
        it["source"] = g
        it["grounded"] = g is not None
        out.append(it)
    return out


def spoiler_safe(b: dict, text: str, sents: list[dict]) -> bool:
    """Prism layer 4: True when the text does NOT reveal anything beyond the passages read."""
    if not text.strip():
        return True
    excerpts = [s["text"] for s in sents[-25:]]
    leaked, _ = sarvam.is_yes(
        {"book": b["title"], "text_to_check": text[:3000], "latest_passages_read": " ".join(excerpts)[:4000]},
        "Does the text to check reveal or strongly hint at later events, outcomes or facts from this book that are NOT in the passages read (for example, what happens next in a famous story)?",
        threshold=0.7,
    )
    return not leaked


def lang_rule(language: str) -> str:
    return "" if language in ("en-IN", "en") else f"\nWrite every human-readable string in the language with code {language}."


FILL_RULE = "\nFill every field with real content for this task. Never output placeholder values such as \"...\" or type names like \"str\"."


def _has_placeholder(x) -> bool:
    if isinstance(x, str):
        t = x.strip()
        return t in ("...", "…", "str", "string") or (t.startswith("<") and t.endswith(">") and " " in t)
    if isinstance(x, dict):
        return any(_has_placeholder(v) for v in x.values())
    if isinstance(x, list):
        return any(_has_placeholder(v) for v in x)
    return False


def llm(system: str, user: str, max_tokens: int = 6000, cache: bool = True, require: str | None = None) -> dict:
    """sarvam-105b JSON call (cached). sarvam-105b sometimes echoes the schema ("...") back or skips the main
    list: retry once, stricter. `require` names a key that must hold a non-empty value."""
    data = sarvam.chat_json(system + FILL_RULE, user, max_tokens=max_tokens, cache=cache)
    if _has_placeholder(data) or (require and not data.get(require)):
        data = sarvam.chat_json(system + FILL_RULE + "\nYour previous answer contained placeholders. Write the actual content.",
                                user, max_tokens=max_tokens, cache=cache)
    return data


def numbered(sents: list[dict], limit: int = 22000) -> str:
    out, size = [], 0
    for s in sents:
        line = f"[{s['pos']}] {s['text']}"
        size += len(line)
        if size > limit:
            break
        out.append(line)
    return "\n".join(out)


# ---------- Sidecar storage ----------

def _path(book_id: str):
    return store.DATA_DIR / f"{book_id}.study.json"


def load(book_id: str) -> dict:
    p = _path(book_id)
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return {}


def update(book_id: str, fn):
    """Read-modify-write the study sidecar under a lock; returns fn's result."""
    with _lock:
        s = load(book_id)
        result = fn(s)
        _path(book_id).write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]


def now() -> float:
    return time.time()


# ---------- Voice ----------

def tts(text: str, language: str, voice: str | None = None, pace: float = 1.0) -> list[str]:
    """Bulbul clips for a text in one voice (shares the disk cache with cast.py)."""
    from app import cast
    from app.sarvam import models

    voice = voice or models.NARRATOR_VOICES.get(language)
    if not voice:
        raise ValueError(f"Language {language} is not supported yet.")
    return [cast._tts(chunk, language, voice, pace) for chunk in sarvam.split_text(cast._speakable(text), 1500)]
