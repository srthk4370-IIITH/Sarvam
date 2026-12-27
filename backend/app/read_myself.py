"""RA1 Read aloud yourself: align what Saaras heard (with word times) to the words on the page."""

from __future__ import annotations

import io
import re
import unicodedata
import wave
from difflib import SequenceMatcher

from app import cast as cast_mod
from app import reading as rd
from app.sarvam import client as sarvam

ABBREVIATIONS = {"mr": "mister", "mrs": "missus", "dr": "doctor", "st": "saint"}
LONG_PAUSE = 0.9  # seconds of hesitation that marks the next word as tricky


def passages(book_id: str, chapter: int, page: int, language: str | None) -> dict:
    """The page as the reader should read it aloud: the book's own words, or a translation."""
    b = rd.book(book_id)
    source = b.get("language", "en-IN")
    language = language or source
    ch = rd.chapter(b, chapter)
    out = []
    for p in rd.page_passages(ch, page):
        text = rd.clean(rd.passage_text(p)).strip()
        if not text or text.startswith("[Illustration"):
            continue
        if language != source:
            text = sarvam.translate(cast_mod._speakable(text), language, source)
        out.append({"start": p["start"], "text": text})
    return {"language": language, "passages": out}


def _norm(word: str) -> str:
    kept = "".join(c for c in unicodedata.normalize("NFC", word).lower() if unicodedata.category(c)[0] in "LMN")
    return ABBREVIATIONS.get(kept, kept)


def _split(text: str) -> list[str]:
    """Display words; dashes separate words ("Bingley—and" is two spoken words)."""
    return [w for w in re.split(r"\s+|(?<=[—–])|(?<=--)", text) if _norm(w)]


def _similar(a: str, b: str) -> float:
    if a == b:
        return 1.0
    if min(len(a), len(b)) < 4:
        return 0.0
    return SequenceMatcher(None, a, b).ratio()


def align(page: list[str], heard: list[str]) -> list[int | None]:
    """For each page word, the index of the heard word that says it (or None).

    Needleman-Wunsch over words. Page words before the first and after the last spoken one cost nothing,
    so stopping halfway down the page is not counted as mistakes there."""
    n, m = len(page), len(heard)
    score = [[0.0] * (m + 1) for _ in range(n + 1)]
    back = [[""] * (m + 1) for _ in range(n + 1)]
    for j in range(1, m + 1):
        score[0][j], back[0][j] = -0.5 * j, "heard"
    for i in range(1, n + 1):
        back[i][0] = "page"
        for j in range(1, m + 1):
            s = _similar(page[i - 1], heard[j - 1])
            options = [
                (score[i - 1][j - 1] + (2 * s if s >= 0.7 else -0.8), "pair"),
                (score[i - 1][j] - (0 if j == m else 0.6), "page"),
                (score[i][j - 1] - 0.5, "heard"),
            ]
            score[i][j], back[i][j] = max(options, key=lambda o: o[0])
    out: list[int | None] = [None] * n
    i, j = n, m
    while i > 0 or j > 0:
        step = back[i][j]
        if step == "pair":
            if _similar(page[i - 1], heard[j - 1]) >= 0.7:
                out[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif step == "page":
            i -= 1
        else:
            j -= 1
    return out


def _wav_seconds(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data)) as w:
            return w.getnframes() / float(w.getframerate())
    except (wave.Error, EOFError):
        return 0.0


def score(page_passages: list[dict], heard: list[dict]) -> dict:
    words = [{"text": w, "passage_start": p["start"]} for p in page_passages for w in _split(p["text"])]
    spoken = [h for h in heard if _norm(h["text"])]
    found = align([_norm(w["text"]) for w in words], [_norm(h["text"]) for h in spoken])
    hits = [i for i, j in enumerate(found) if j is not None]
    first, last = (hits[0], hits[-1]) if hits else (0, -1)
    missed: list[str] = []
    tricky: list[str] = []
    prev_end = None
    for i, (w, j) in enumerate(zip(words, found)):
        h = spoken[j] if j is not None else None
        w.update(matched=h is not None, read=first <= i <= last,
                 start=h["start"] if h else None, end=h["end"] if h else None)
        bare = re.sub(r"^\W+|\W+$", "", w["text"])
        if h is None and w["read"]:
            missed.append(bare)
            if len(_norm(bare)) >= 6:
                tricky.append(bare)
        elif h and h["start"] is not None:
            after_stop = i > 0 and re.search(r"[.!?;:।,][\"'”’)]*$", words[i - 1]["text"])
            if prev_end is not None and h["start"] - prev_end > LONG_PAUSE and not after_stop:
                tricky.append(bare)
            prev_end = h["end"]
    timed = [h for h in spoken if h["start"] is not None and h["end"] is not None]
    seconds = timed[-1]["end"] - timed[0]["start"] if timed else 0
    span = last - first + 1
    return {
        "words": words,
        "accuracy": round(len(hits) / span, 3) if span > 0 else 0.0,
        "wpm": round(len(timed) * 60 / seconds) if seconds > 1 else 0,
        "missed": list(dict.fromkeys(missed))[:30],
        "tricky": list(dict.fromkeys(tricky))[:8],
    }


def read_myself(book_id: str, chapter: int, page: int, language: str | None, clips: list[tuple[str, bytes]]) -> dict:
    """`clips` are consecutive pieces of one recording, each under Saaras' 30 s limit."""
    shown = passages(book_id, chapter, page, language)
    heard: list[dict] = []
    offset = 0.0
    for name, data in clips:
        out = sarvam.transcribe_words(data, name, shown["language"])
        for w in out["words"]:
            heard.append({"text": w["text"],
                          "start": None if w["start"] is None else round(w["start"] + offset, 3),
                          "end": None if w["end"] is None else round(w["end"] + offset, 3)})
        offset += _wav_seconds(data)
    if not heard:
        raise ValueError("We couldn't hear any words. Check the microphone and try again.")
    return {"language": shown["language"], **score(shown["passages"], heard)}
