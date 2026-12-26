"""Shared parts for the biography (PRD 7.4) and self-help (PRD 7.5) features.

- Sidecar store: backend/data/books/<id>.nonfiction.json (its own file and lock, so it never
  races with the book JSON, the Brain or reader state).
- Grounding: every quote the model returns is looked up in the chapter text. If it can't be
  found, the item loses its quote (or is dropped where a quote is required). What we show is
  always the book's own sentence at the found position, never the model's paraphrase.
- Spoiler wall: chapters are extracted lazily, never beyond the reader's chapter (plus one
  look-ahead chapter for decision points, whose outcomes stay hidden until reached), and every
  item carries a position so endpoints can filter by the reader's position.
"""

from __future__ import annotations

import bisect
import json
import re
import threading
import uuid

from app import store
from app.store import DATA_DIR

_locks: dict[str, threading.Lock] = {}
_extract_locks: dict[str, threading.Lock] = {}

OUTSIDE_LABEL = "Outside the book: general background from the model's knowledge, not from this text."
MAX_CHUNK_CHARS = 22000


# ---------- Sidecar store ----------

def _path(book_id: str):
    return DATA_DIR / f"{book_id}.nonfiction.json"


def _lock(book_id: str) -> threading.Lock:
    return _locks.setdefault(book_id, threading.Lock())


def load(book_id: str) -> dict:
    p = _path(book_id)
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return {}


def update(book_id: str, fn):
    """Read-modify-write the sidecar under a lock. `fn(data)` mutates data and may return a value."""
    with _lock(book_id):
        data = load(book_id)
        result = fn(data)
        _path(book_id).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return result


def new_id() -> str:
    return uuid.uuid4().hex[:10]


def get_book(book_id: str) -> dict:
    if not book_id.isalnum():
        raise KeyError(book_id)
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    return b


# ---------- Book geometry ----------

def chapter_of(book: dict, position: int) -> int:
    for ch in book["chapters"]:
        if ch["start"] <= position < max(ch["end"], ch["start"] + 1):
            return ch["index"]
    return len(book["chapters"]) - 1 if position >= book["total_positions"] else 0


def first_story_chapter(book: dict) -> int:
    from app.brain import _first_story_chapter

    return _first_story_chapter(book)


def page_bounds(book: dict) -> list[tuple[int, int]]:
    """(first_pos, last_pos) of every reader page in reading order."""
    out = []
    for ch in book["chapters"]:
        for page in ch["pages"]:
            first = ch["passages"][page[0]]
            last = ch["passages"][page[-1]]
            out.append((first["start"], last["start"] + len(last["sentences"]) - 1))
    return out


def offer_from(book: dict, setup_pos: int, outcome_pos: int) -> int:
    """Earliest reader position at which a decision can be offered without showing its outcome.

    The reader's position is the last sentence of the page they are on, so anything on the
    outcome's page is already visible. We offer from the setup, or at the latest from the last
    sentence of the page before the outcome's page (the breath before the turn).
    """
    bounds = page_bounds(book)
    firsts = [b[0] for b in bounds]
    i = bisect.bisect_right(firsts, outcome_pos) - 1
    before = bounds[i - 1][1] if i > 0 else -1
    return min(setup_pos, before) if before >= 0 else setup_pos


def last_page_start(book: dict) -> int:
    bounds = page_bounds(book)
    return bounds[-1][0] if bounds else 0


# ---------- Grounding ----------

_TRANS = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "—": " ", "–": " ", "_": " "})


def _norm(s: str) -> str:
    s = s.translate(_TRANS).lower()
    s = re.sub(r"\[\d+\]", " ", s)  # footnote markers
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


class ChapterIndex:
    """Normalised chapter text with a map from character offsets back to sentence positions."""

    def __init__(self, ch: dict):
        self.ch = ch
        self.sentences: list[tuple[int, str]] = []
        for p in ch["passages"]:
            for i, s in enumerate(p["sentences"]):
                self.sentences.append((p["start"] + i, s))
        parts, offsets, cursor = [], [], 0
        for _, s in self.sentences:
            n = _norm(s)
            offsets.append(cursor)
            parts.append(n)
            cursor += len(n) + 1
        self.text = " ".join(parts)
        self.offsets = offsets

    def _pos_at(self, offset: int) -> int:
        i = max(bisect.bisect_right(self.offsets, offset) - 1, 0)
        return self.sentences[i][0]

    def sentence(self, pos: int) -> str:
        for p, s in self.sentences:
            if p == pos:
                return s
        return ""

    def find(self, quote: str | None) -> int | None:
        """Position of the sentence where the quote starts, or None if it isn't in the text."""
        q = _norm(quote or "")
        words = q.split()
        if len(words) < 3:
            return None
        k = self.text.find(q)
        if k >= 0:
            return self._pos_at(k)
        # Tolerate small edits: accept if a run of 7 consecutive words is found verbatim.
        n = 7 if len(words) >= 7 else len(words)
        for start in range(0, len(words) - n + 1):
            k = self.text.find(" ".join(words[start : start + n]))
            if k >= 0:
                return self._pos_at(k)
        return None

    def evidence(self, quote: str | None, limit: int = 280) -> dict | None:
        """{position, text} with the book's own sentence(s) for a model quote, or None."""
        pos = self.find(quote)
        if pos is None:
            return None
        text = self.sentence(pos)
        if len(text) < 80:  # short sentence: add the next one for context
            text = f"{text} {self.sentence(pos + 1)}".strip()
        if len(text) > limit:
            text = text[: limit - 1].rsplit(" ", 1)[0] + "…"
        return {"position": pos, "text": text}


def chapter_chunks(ch: dict) -> list[str]:
    """The chapter's text in chunks short enough for one 105B call each."""
    chunks, cur = [], ""
    for p in ch["passages"]:
        t = " ".join(p["sentences"])
        if cur and len(cur) + len(t) > MAX_CHUNK_CHARS:
            chunks.append(cur)
            cur = ""
        cur = f"{cur}\n\n{t}" if cur else t
    if cur:
        chunks.append(cur)
    return chunks


def items(data: dict, key: str) -> list[dict]:
    return [x for x in (data.get(key) or []) if isinstance(x, dict)]


def extract_chapters(book_id: str, kind: str, upto_chapter: int, extract_one, only: int | None = None) -> dict:
    """Run `extract_one(book, ch) -> dict` for each story chapter up to `upto_chapter`, once.

    Results live in the sidecar under `extract_<kind>` keyed by chapter index.
    """
    book = get_book(book_id)
    key = f"extract_{kind}"
    lock = _extract_locks.setdefault(f"{book_id}:{kind}", threading.Lock())
    with lock:
        done = load(book_id).get(key, {})
        first = first_story_chapter(book)
        last = min(upto_chapter, len(book["chapters"]) - 1)
        todo = book["chapters"][first : last + 1] if only is None else [book["chapters"][only]] if first <= only <= last else []
        for ch in todo:
            if str(ch["index"]) in done or not ch["passages"]:
                continue
            result = extract_one(book, ch)

            def save(d, idx=str(ch["index"]), result=result):
                d.setdefault(key, {})[idx] = result

            update(book_id, save)
            done[str(ch["index"])] = result
    return done


def strip_citations(text: str) -> str:
    """S2 guard: remove anything that looks like a citation the model may have invented."""
    text = re.sub(r"https?://\S+", "", text or "")
    text = re.sub(r"\([^()]*\b(1[89]|20)\d{2}[a-z]?\)", "", text)  # (Smith, 2009)
    text = re.sub(r"\b[A-Z][a-z]+ et al\.?,?( \(?\d{4}\)?)?", "researchers", text)
    text = re.sub(r"\bdoi:\S+", "", text, flags=re.I)
    return re.sub(r"\s{2,}", " ", text).strip()


# ---------- Robust JSON calls ----------

def _repair_json(content: str) -> dict:
    """Parse JSON that may be cut off: keep every complete value, close the open brackets."""
    s = content[content.find("{"):] if "{" in content else ""
    stack, in_str, esc, last_ok = [], False, False, -1
    closers_at_ok: list[str] = []
    for i, ch in enumerate(s):
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch in "{[":
            stack.append("}" if ch == "{" else "]")
        elif ch in "}]":
            if not stack:
                break
            stack.pop()
            last_ok, closers_at_ok = i, list(stack)
            if not stack:
                break
    if last_ok < 0:
        return {}
    text = s[: last_ok + 1] + "".join(reversed(closers_at_ok))
    try:
        out = json.loads(text)
        return out if isinstance(out, dict) else {}
    except json.JSONDecodeError:
        return {}


def llm_json(system: str, user: str, max_tokens: int = 12000) -> dict:
    """sarvam.chat_json (cached), falling back to one uncached call with JSON repair when the
    model's output is cut off or malformed. Callers persist results in the sidecar."""
    from app.sarvam import client as sarvam

    try:
        return sarvam.chat_json(system, user, max_tokens=max_tokens)
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError as e:
        if "malformed" not in str(e):
            raise
    msg = sarvam.chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                      max_tokens=max_tokens, json_mode=True, temperature=0.2)
    data = sarvam.parse_json(msg.content) or _repair_json(msg.content or "")
    if not data:
        raise sarvam.SarvamError("sarvam-105b returned unreadable JSON for this chapter. Try again.")
    return data
