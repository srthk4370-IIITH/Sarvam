"""Shared helpers for the fiction building blocks (PRD 7.3).

- Sidecar state per book in data/books/<id>.fiction.json (never races with state.json or the book JSON).
- Spoiler-safe text access: nothing after the reader's position is read here.
- Locating a model's evidence quote inside the real text, so every item gets a real position.
- Voices: character voices come from cast.voices_for; club/storyteller voices from the cast pools.
"""

from __future__ import annotations

import json
import re
import threading
import uuid
from typing import Any, Callable

from app import store
from app.sarvam import client as sarvam
from app.sarvam import models

_locks: dict[str, threading.Lock] = {}
_glock = threading.Lock()


def lock_for(key: str) -> threading.Lock:
    with _glock:
        return _locks.setdefault(key, threading.Lock())


# ---------- Book access ----------

def book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    return b


def chapter(b: dict, index: int) -> dict:
    if not 0 <= index < len(b["chapters"]):
        raise LookupError("Chapter not found.")
    return b["chapters"][index]


def page_passages(b: dict, ch_index: int, page: int) -> list[dict]:
    ch = chapter(b, ch_index)
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    return [ch["passages"][i] for i in ch["pages"][page]]


def page_text(b: dict, ch_index: int, page: int) -> str:
    return "\n".join(" ".join(p["sentences"]) for p in page_passages(b, ch_index, page))


def page_end(b: dict, ch_index: int, page: int) -> int:
    last = page_passages(b, ch_index, page)[-1]
    return last["start"] + max(len(last["sentences"]) - 1, 0)


def chapter_of(b: dict, position: int) -> int:
    for ch in b["chapters"]:
        if ch["start"] <= position < max(ch["end"], ch["start"] + 1):
            return ch["index"]
    return len(b["chapters"]) - 1 if b["chapters"] and position >= b["chapters"][-1]["start"] else 0


def first_story_chapter(b: dict) -> int:
    from app.brain import _first_story_chapter
    return _first_story_chapter(b)


def sentences(ch: dict, upto: int | None = None) -> list[tuple[int, str]]:
    """(position, sentence) pairs of a chapter, optionally only up to a position (spoiler wall)."""
    out = []
    for p in ch["passages"]:
        for i, s in enumerate(p["sentences"]):
            pos = p["start"] + i
            if upto is not None and pos > upto:
                return out
            out.append((pos, s))
    return out


def chapter_text(ch: dict, upto: int | None = None, limit: int = 24000) -> str:
    """Chapter text by passage, cut at the reader's position when given."""
    parts = []
    for p in ch["passages"]:
        if upto is not None and p["start"] > upto:
            break
        sents = p["sentences"] if upto is None else p["sentences"][: max(0, upto - p["start"] + 1)]
        parts.append(" ".join(sents))
    return "\n\n".join(parts)[:limit]


def sentence_at(b: dict, position: int) -> str:
    ch = b["chapters"][chapter_of(b, position)]
    for pos, s in sentences(ch):
        if pos == position:
            return s
    return ""


# ---------- Finding quotes in the text ----------

def _norm(s: str) -> str:
    s = s.lower().replace("\u2019", "'").replace("\u2018", "'").replace("_", "")
    s = re.sub(r"[^\w' ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def locate(ch: dict, quote: str | None, names: list[str] | None = None, upto: int | None = None) -> int | None:
    """Position of the sentence that contains `quote` (exact, normalised, then best word overlap).

    Falls back to the first sentence naming all `names`; returns None if nothing matches, so
    callers can drop items they can't ground in the text.
    """
    sents = sentences(ch, upto)
    q = _norm(quote or "")
    if q and len(q) > 6:
        for pos, s in sents:
            if q in _norm(s):
                return pos
        # quote spanning two sentences
        for (p1, s1), (_, s2) in zip(sents, sents[1:]):
            if q in _norm(s1 + " " + s2):
                return p1
        qw = set(q.split())
        if len(qw) >= 4:
            best, best_score = None, 0.0
            for pos, s in sents:
                sw = set(_norm(s).split())
                score = len(qw & sw) / len(qw)
                if score > best_score:
                    best, best_score = pos, score
            if best is not None and best_score >= 0.7:
                return best
    if names:
        keys = [_norm(n) for n in names if n and len(n) > 2]
        if keys:
            for pos, s in sents:
                low = _norm(s)
                if all(k in low or k.split()[-1] in low for k in keys):
                    return pos
    return None


def verbatim(ch: dict, quote: str, upto: int | None = None) -> bool:
    """True when the quote really is in the (read) chapter text. Used to never show invented quotes."""
    q = _norm(quote or "")
    if len(q) < 4:
        return False
    return q in _norm(" ".join(s for _, s in sentences(ch, upto)))


# ---------- Sidecar state ----------

def _side_path(book_id: str):
    return store.DATA_DIR / f"{book_id}.fiction.json"


def side_load(book_id: str) -> dict:
    p = _side_path(book_id)
    if p.exists():
        try:
            return json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def side_update(book_id: str, fn: Callable[[dict], Any]) -> Any:
    if not book_id.isalnum():
        raise KeyError(book_id)
    with lock_for(f"side:{book_id}"):
        s = side_load(book_id)
        result = fn(s)
        _side_path(book_id).write_text(json.dumps(s, ensure_ascii=False), encoding="utf-8")
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]


# ---------- Brain access (spoiler-safe) ----------

def people_at(book_id: str, position: int, build: bool = True) -> list[dict]:
    """People met up to the reader's position. Builds the Brain up to that chapter first."""
    from app import brain
    b = book(book_id)
    if build:
        try:
            brain.build(book_id, chapter_of(b, position))
        except sarvam.CreditsExhausted:
            raise
        except sarvam.SarvamError:
            pass
    try:
        return brain.view(book_id, position)["people"]
    except KeyError:
        return []


def canonical(name: str, people: list[dict]) -> str | None:
    """Map a model-given name to a Brain name; None when it isn't a known person."""
    n = (name or "").strip()
    low = n.lower()
    if not n:
        return None
    for p in people:
        aliases = p.get("aliases") or []
        if isinstance(aliases, str):
            aliases = [aliases]
        if low == p["name"].lower() or low in [a.lower() for a in aliases]:
            return p["name"]
    matches = [p["name"] for p in people if low in p["name"].lower() or p["name"].lower() in low]
    if len(matches) == 1:
        return matches[0]
    last = low.split()[-1] if low.split() else low
    matches = [p["name"] for p in people if p["name"].lower().split()[-1] == last]
    return matches[0] if len(matches) == 1 else None


# ---------- Voices ----------

def character_voice(book_id: str, name: str, language: str, about: str = "") -> str:
    from app import cast
    return cast.voices_for(book_id, [name], language, {name: about}).get(name) or models.NARRATOR_VOICES[language]


def pool_voices(language: str, prefer: tuple[str, ...] = ("stories", "narration")) -> dict[str, list[str]]:
    from app import cast
    pools = cast.VOICE_POOLS.get(language, {})
    narrator = models.NARRATOR_VOICES.get(language)
    out = {}
    for kind, voices in pools.items():
        vs = [v for v in voices if v != narrator]
        vs.sort(key=lambda v: next((i for i, p in enumerate(prefer) if p in v), len(prefer)))
        out[kind] = vs
    return out


def tts(text: str, language: str, voice: str, pace: float = 1.0) -> list[str]:
    """Bulbul clips for text in one voice (cached on disk, same cache as the cast)."""
    from app import cast
    text = re.sub(r"\s+", " ", (text or "").replace("_", "")).strip()
    if not text:
        return []
    return [cast._tts(chunk, language, voice, pace) for chunk in sarvam.split_text(text, 1500)]


def safe_tts(text: str, language: str, voice: str, pace: float = 1.0) -> list[str]:
    try:
        return tts(text, language, voice, pace)
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        return []


def check_language(language: str) -> None:
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")


def leaks(read_excerpts: list[str], text: str, book_title: str, budget: int = 18000) -> bool:
    """Spoiler wall layer 4 (Prism): does generated text go beyond what the reader has read?

    `read_excerpts` should cover what the text talks about (e.g. the whole chapter); they share a
    character budget well inside Prism's context.
    """
    if not text:
        return False
    per = max(600, budget // max(len(read_excerpts), 1))
    yes, _ = sarvam.is_yes(
        {"book": book_title, "generated_text": text[:4000], "passages_read": [e[:per] for e in read_excerpts]},
        "Does the generated text state story events, outcomes or facts that are NOT in the passages read "
        "(for example what happens later in the book)? Opinions, feelings, questions and clearly marked guesses do not count.",
        threshold=0.75,
    )
    return yes


_QUOTE_RE = re.compile(r"[\"\u201c]([^\"\u201c\u201d]{4,300})[\"\u201d]")


def unquote_invented(b: dict, text: str, upto: int) -> str:
    """Never present invented quotes: a quoted span not found in the text read so far loses its quote marks."""
    if not text or ('"' not in text and "\u201c" not in text):
        return text
    read = _norm(" ".join(s for ch in b["chapters"] if ch["start"] <= upto for _, s in sentences(ch, upto)))

    def fix(m: re.Match) -> str:
        inner = m.group(1)
        return m.group(0) if _norm(inner) and _norm(inner) in read else inner
    return _QUOTE_RE.sub(fix, text)
