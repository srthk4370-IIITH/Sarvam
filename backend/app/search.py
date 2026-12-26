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


def search(book: dict, position: int, query: str, k: int = 5) -> list[dict]:
    docs = passages_upto(book, position)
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
