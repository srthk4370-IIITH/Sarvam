"""Spoiler-safe passage search (PRD 5.2 layer 1: filter before search).

Keyword scoring over passages at or before the reader's position. Embeddings
(embeddinggemma-2 via Token Factory) replace the scoring later; the filter stays.
"""

from __future__ import annotations

import math
import re
from collections import Counter

STOP = set("the a an and or of to in on at for is was were be been it its he she they his her their i you we that this with as by from not but had have has did do does what who why how when where which there then than so".split())


def _tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[\w']+", text.lower()) if t not in STOP and len(t) > 1]


def passages_upto(book: dict, position: int) -> list[dict]:
    out = []
    for ch in book["chapters"]:
        if ch["start"] > position:
            break
        for page_idx, page in enumerate(ch["pages"]):
            for pi in page:
                p = ch["passages"][pi]
                if p["start"] > position:
                    return out
                out.append({"position": p["start"], "chapter": ch["index"], "chapter_title": ch["title"],
                            "page": page_idx, "text": " ".join(p["sentences"])})
    return out


def _story_start(book: dict) -> int:
    """Prefaces and introductions often discuss the whole plot, so story books never retrieve from them."""
    if (book.get("genre") or {}).get("primary") not in (None, "fiction", "children", "poetry_plays"):
        return 0
    from app.brain import _first_story_chapter

    return book["chapters"][_first_story_chapter(book)]["start"]


def _clip(d: dict, book: dict, position: int) -> dict:
    """The passage as far as the reader has got: a passage can straddle the current position."""
    ch = book["chapters"][d["chapter"]]
    p = next(p for p in ch["passages"] if p["start"] == d["position"])
    sentences = p["sentences"][: position - p["start"] + 1]
    return {**d, "text": " ".join(sentences), "sentences": sentences}


def readable(book: dict, position: int) -> list[dict]:
    """What may be quoted or shown to a model: story passages, cut at the reader's position."""
    start = _story_start(book)
    return [_clip(d, book, position) for d in passages_upto(book, position) if d["position"] >= start]


_VECS: dict[str, dict[int, list[float]]] = {}  # book_id -> passage start -> embedding (in memory)


def _load_vecs(book_id: str) -> dict[int, list[float]]:
    import base64
    from array import array

    from app import store

    if book_id in _VECS:
        return _VECS[book_id]
    vecs: dict[int, list[float]] = {}
    for pos, b64 in (store.read_sidecar(book_id, "vec") or {}).items():
        a = array("f")
        a.frombytes(base64.b64decode(b64))
        vecs[int(pos)] = a.tolist()
    _VECS[book_id] = vecs
    return vecs


def _save_vecs(book_id: str) -> None:
    import base64
    from array import array

    from app import store

    vecs = _VECS.get(book_id, {})
    data = {str(pos): base64.b64encode(array("f", v).tobytes()).decode("ascii") for pos, v in list(vecs.items())}
    store.write_sidecar(book_id, "vec", data)


def _vectors(book: dict, docs: list[dict]) -> dict[int, list[float]]:
    """Embed passages the reader has reached (never ahead: spoiler wall layer 1). Persisted per book."""
    from app.sarvam import client as sarvam

    vecs = _load_vecs(book["id"])
    missing = [d for d in docs if d["position"] not in vecs]
    if missing:
        for d, v in zip(missing, sarvam.embed([d["text"] for d in missing])):
            vecs[d["position"]] = v
        _save_vecs(book["id"])
    return vecs


MAX_INLINE_EMBED = 96  # more than this is embedded in the background; the request ranks by keywords
_embedding: set[str] = set()


def _embed_later(book: dict, docs: list[dict]) -> None:
    import threading

    if book["id"] in _embedding:
        return
    _embedding.add(book["id"])

    def run() -> None:
        try:
            _vectors(book, docs)
        except Exception:
            pass  # keyword search still works
        finally:
            _embedding.discard(book["id"])

    threading.Thread(target=run, daemon=True).start()


def index_chapter(book: dict, chapter_index: int) -> None:
    """Embed one chapter's passages ahead of time (called by the Brain after each chapter). Stored, never served early:
    search still filters by the reader's position."""
    ch = book["chapters"][chapter_index]
    end = max(ch["end"] - 1, ch["start"])
    docs = [d for d in passages_upto(book, end) if d["chapter"] == chapter_index]
    if docs:
        _vectors(book, docs)


def search(book: dict, position: int, query: str, k: int = 5) -> list[dict]:
    """Hybrid search over passages at or before `position`: meaning (embeddinggemma-2) + keywords.

    Falls back to keywords alone if embeddings fail, so a Sarvam outage never breaks ask.
    """
    docs = [d for d in passages_upto(book, position) if d["position"] >= _story_start(book)]
    if not docs or not query.strip():
        return [_clip(d, book, position) for d in docs[-k:]]
    kw = _keyword_scores(docs, query)
    try:
        from app.sarvam import client as sarvam

        have = _load_vecs(book["id"])
        if sum(d["position"] not in have for d in docs) > MAX_INLINE_EMBED:
            _embed_later(book, docs)
            raise LookupError("index still building")
        vecs = _vectors(book, docs)
        q = sarvam.embed([query], query=True)[0]
        sem = [sum(a * b for a, b in zip(q, vecs[d["position"]])) for d in docs]
    except Exception:
        sem = None
    kmax = max(kw) or 1.0
    if sem is None:
        scored = [(kw[i] / kmax, d) for i, d in enumerate(docs) if kw[i]]
    else:
        lo, hi = min(sem), max(sem)
        span = (hi - lo) or 1.0
        scored = [(0.65 * (sem[i] - lo) / span + 0.35 * kw[i] / kmax, d) for i, d in enumerate(docs)]
    scored.sort(key=lambda x: -x[0])
    return [_clip(d, book, position) for _, d in scored[:k]]


def _keyword_scores(docs: list[dict], query: str) -> list[float]:
    q = _tokens(query)
    if not q:
        return [0.0] * len(docs)
    df: Counter = Counter()
    toks = []
    for d in docs:
        tk = set(_tokens(d["text"]))
        toks.append(tk)
        df.update(tk)
    n = len(docs)
    return [sum(math.log(1 + n / df[w]) for w in q if w in tk) for tk in toks]


def keyword_search(book: dict, position: int, query: str, k: int = 5) -> list[dict]:
    docs = readable(book, position)
    q = _tokens(query)
    if not docs or not q:
        return docs[-k:]
    df: Counter = Counter()
    toks = []
    for d in docs:
        t = set(_tokens(d["text"]))
        toks.append(t)
        df.update(t)
    n = len(docs)
    scored = []
    for d, t in zip(docs, toks):
        s = sum(math.log(1 + n / df[w]) for w in q if w in t)
        if s:
            scored.append((s, d))
    scored.sort(key=lambda x: -x[0])
    return [d for _, d in scored[:k]]


def locate(book: dict, position: int) -> dict:
    """Chapter and page for a position."""
    for ch in book["chapters"]:
        if ch["start"] <= position < max(ch["end"], ch["start"] + 1):
            for page_idx, page in enumerate(ch["pages"]):
                last = ch["passages"][page[-1]]
                if position < last["start"] + len(last["sentences"]):
                    return {"chapter": ch["index"], "page": page_idx}
            return {"chapter": ch["index"], "page": len(ch["pages"]) - 1}
    return {"chapter": 0, "page": 0}


def match_page(book: dict, page_text: str) -> dict | None:
    """Find where a photographed page is in the book: the passage window with the most shared words."""
    words = set(_tokens(page_text))
    if len(words) < 5:
        return None
    best, best_score = None, 0.0
    for ch in book["chapters"]:
        for page_idx, page in enumerate(ch["pages"]):
            text = " ".join(" ".join(ch["passages"][i]["sentences"]) for i in page)
            t = set(_tokens(text))
            if not t:
                continue
            score = len(words & t) / len(words)
            if score > best_score:
                last = ch["passages"][page[-1]]
                best_score = score
                best = {"chapter": ch["index"], "page": page_idx, "chapter_title": ch["title"],
                        "position": last["start"] + len(last["sentences"]) - 1, "confidence": round(score, 2)}
    return best if best_score >= 0.3 else None
