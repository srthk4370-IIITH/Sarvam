"""Composed score (SC1): a small musical plan per page from sarvam-105b; the frontend synthesizes it (WebAudio).

One cached call per page, made from the text up to the reader's position only (spoiler wall). Each character's
leitmotif is composed once per book and reused. Every value is validated; if the call fails the reader gets a
deterministic score built from the page's mood.

Cache: the "score" sidecar {"v", "motifs": {name: {notes, rhythm}}, "pages": {"ch:page": {upto, score, characters}}}.
"""

from __future__ import annotations

import hashlib
import logging
import re
from collections import Counter

from app import fiction_core as fc
from app import page_engine, store
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

VERSION = 2
KEYS = ("C", "C#", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B")
MODES = ("major", "minor", "dorian", "aeolian")
INSTRUMENTS = ("piano", "strings", "harp", "celesta")
ROMAN = re.compile(r"^[b#]?(?:III|II|IV|VII|VI|V|I|iii|ii|iv|vii|vi|v|i)(?:°|o|\+)?(?:maj7|7)?$")
MAX_MOTIFS = 4

# mood -> (key, mode, tempo, progression, instrument, base intensity)
BY_MOOD = {
    "calm": ("F", "major", 76, ["I", "vi", "IV", "V"], "piano", 0.3),
    "joyful": ("D", "major", 108, ["I", "V", "vi", "IV"], "piano", 0.55),
    "tense": ("D", "minor", 100, ["i", "VI", "III", "VII"], "strings", 0.7),
    "sad": ("A", "aeolian", 66, ["i", "iv", "VI", "v"], "strings", 0.35),
    "mysterious": ("E", "dorian", 72, ["i", "IV", "i", "VII"], "celesta", 0.4),
    "romantic": ("Eb", "major", 72, ["I", "iii", "IV", "V"], "harp", 0.45),
    "eerie": ("B", "minor", 62, ["i", "VI", "i", "v"], "celesta", 0.4),
    "grand": ("C", "major", 84, ["I", "IV", "V", "I"], "strings", 0.75),
}

SYSTEM = f"""You score one page of a book with background music. Use ONLY the page text given. Never use outside
knowledge of the book and never let the music reflect anything that happens later.
Return ONE JSON object:
"key": one of {", ".join(KEYS)}
"mode": one of {", ".join(MODES)}
"tempo": integer 60 to 120
"intensity": list of {{"passage_start": int, "level": number 0 to 1}}, one per passage, using the [numbers] given
"progression": 4 to 8 roman numerals, e.g. ["i","VI","III","VII"]
"instrument": one of {", ".join(INSTRUMENTS)}
"leitmotifs": for each name under "Compose motifs for" (none if that list is empty):
  {{"character": name exactly as given, "notes": 4 to 8 scale degrees as integers 1 to 8, "rhythm": beats per note, same length}}
  Give each character a shape of their own: mix beats of 0.5, 1, 1.5 and 2 (never all the same).
"silence_at": passage numbers where a tense or painful line should land in silence (usually none, at most 2)
"swell_at": passage numbers where the feeling rises (at most 2)"""


def _load(book_id: str) -> dict:
    data = store.read_sidecar(book_id, "score") or {}
    return data if data.get("v") == VERSION else {"v": VERSION, "motifs": {}, "pages": {}}


def _num(v, lo: float, hi: float, default: float) -> float:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return default
    return min(hi, max(lo, x)) if x == x else default


def _motif(raw: dict) -> dict | None:
    notes, rhythm = raw.get("notes"), raw.get("rhythm")
    if not isinstance(notes, list) or not isinstance(rhythm, list):
        return None
    notes = [int(_num(n, 1, 8, 1)) for n in notes[:8]]
    if len(notes) < 3:
        return None
    rhythm = [_num(b, 0.25, 4, 1) for b in rhythm[: len(notes)]]
    return {"notes": notes, "rhythm": rhythm + [1.0] * (len(notes) - len(rhythm))}


def _fallback_motif(name: str) -> dict:
    h = hashlib.sha256(name.encode("utf-8")).digest()
    return {"notes": [1 + h[0] % 3 * 2, 1 + h[1] % 8, 1 + h[2] % 8, 1 + h[3] % 5],
            "rhythm": [(0.5, 1.0, 1.0, 2.0)[b % 4] for b in h[4:8]]}


def _shaped(name: str, motif: dict) -> dict:
    """The model often writes every note one beat long: give such a motif its character's own (stable) rhythm."""
    if len(set(motif["rhythm"])) > 1:
        return motif
    h = hashlib.sha256(name.encode("utf-8")).digest()
    return {**motif, "rhythm": [(0.5, 1.0, 1.5, 2.0)[h[i] % 4] for i in range(len(motif["notes"]))]}


def _levels(passages: list[dict], base: float) -> dict[int, float]:
    out = {}
    for p in passages:
        text = " ".join(p["sentences"])
        out[p["start"]] = round(_num(base + 0.08 * min(3, text.count("!")) + (0.05 if "?" in text else 0), 0, 1, base), 2)
    return out


def _clean(raw: dict, passages: list[dict], mood: str) -> dict:
    """The model's score with every field validated; anything missing or odd comes from the mood."""
    key, mode, tempo, progression, instrument, base = BY_MOOD[mood]
    starts = [p["start"] for p in passages]
    levels = _levels(passages, base)
    for x in raw.get("intensity") if isinstance(raw.get("intensity"), list) else []:
        if isinstance(x, dict) and x.get("passage_start") in levels:
            levels[x["passage_start"]] = round(_num(x.get("level"), 0, 1, levels[x["passage_start"]]), 2)
    chords = raw.get("progression") if isinstance(raw.get("progression"), list) else []
    chords = [c.strip() for c in chords if isinstance(c, str) and ROMAN.match(c.strip())][:8]

    def marks(name: str, taken: list[int]) -> list[int]:
        got = raw.get(name) if isinstance(raw.get(name), list) else []
        return sorted({x for x in got if isinstance(x, int) and x in starts and x not in taken})[:3]

    silence = marks("silence_at", [])
    return {
        "key": raw.get("key") if raw.get("key") in KEYS else key,
        "mode": raw.get("mode") if raw.get("mode") in MODES else mode,
        "tempo": int(_num(raw.get("tempo"), 60, 120, tempo)),
        "intensity": [{"passage_start": s, "level": levels[s]} for s in starts],
        "progression": chords if len(chords) >= 4 else list(progression),
        "instrument": raw.get("instrument") if raw.get("instrument") in INSTRUMENTS else instrument,
        "silence_at": silence,
        "swell_at": marks("swell_at", silence),
    }


def _characters(book: dict, chapter: int, page: int, upto: int, clipped: list[dict]) -> list[str]:
    """Main people on the page as far as read: those the page annotation puts in the scene, then by mentions."""
    people = [e for e in page_engine._known_entities(book, upto) if e["kind"] == "person"]
    spans = page_engine._spans(clipped, people)
    mentions = Counter({e["name"]: len(spans[e["id"]]) for e in people if e["id"] in spans})
    ann = page_engine._load(book["id"]).get("pages", {}).get(f"{chapter}:{page}") or {}
    whole = upto >= fc.page_end(book, chapter, page)  # the annotation saw the whole page
    known = {e["name"] for e in people}
    present = [p["name"] for p in sorted(ann.get("present") or [], key=lambda p: not p.get("speaking"))
               if p["name"] in known and (whole or p["name"] in mentions)]
    return list(dict.fromkeys([*present, *(n for n, _ in mentions.most_common())]))[:MAX_MOTIFS]


def score(book_id: str, chapter: int, page: int = 0, position: int | None = None) -> dict:
    book = store.get_book(book_id) if book_id.isalnum() else None
    if book is None:
        raise KeyError(book_id)
    passages = fc.page_passages(book, chapter, page)  # LookupError for a bad chapter/page
    end = fc.page_end(book, chapter, page)
    upto = end if position is None else min(position, end)
    clipped = page_engine._clipped(passages, upto)
    mood = page_engine.cached_mood(book_id, chapter, page)
    # the page's mood was read from the whole page, so it only applies once the whole page is read
    mood = mood if mood in BY_MOOD and upto >= end else "calm"
    if not clipped:
        return {**_clean({}, [], mood), "leitmotifs": []}

    key = f"{chapter}:{page}"
    with fc.lock_for(f"score:{book_id}:{key}"):
        data = _load(book_id)
        hit = data["pages"].get(key)
        # a score made from less text is safe to reuse; it is redone once, when the whole page has been read
        if hit and hit["upto"] <= upto and (upto < end or hit["upto"] == end):
            out, names = dict(hit["score"]), hit["characters"]
            known = {i["passage_start"] for i in out["intensity"]}
            extra = _levels([p for p in clipped if p["start"] not in known], BY_MOOD[mood][5])
            out["intensity"] = out["intensity"] + [{"passage_start": s, "level": v} for s, v in extra.items()]
        else:
            names = _characters(book, chapter, page, upto, clipped)
            new = [n for n in names if n not in data["motifs"]]
            text = "\n".join(f"[{p['start']}] {' '.join(p['sentences'])}" for p in clipped)[:8000]
            try:
                raw = sarvam.chat_json(SYSTEM, f"Scene mood: {mood}\nCompose motifs for: {', '.join(new) or '(nobody)'}\n\n"
                                               f"Page:\n{text}", max_tokens=4000)
            except sarvam.CreditsExhausted:
                raise
            except Exception:  # the music must not break the page
                log.warning("score failed, using the mood fallback", exc_info=True)
                raw = None
            out = _clean(raw or {}, clipped, mood)
            if raw:
                composed = {}
                for m in raw.get("leitmotifs") if isinstance(raw.get("leitmotifs"), list) else []:
                    if isinstance(m, dict) and m.get("character") in new and _motif(m):
                        composed[m["character"]] = _motif(m)
                with fc.lock_for(f"score-file:{book_id}"):
                    data = _load(book_id)
                    for n, m in composed.items():
                        data["motifs"].setdefault(n, m)
                    if upto >= data["pages"].get(key, {}).get("upto", upto):  # never swap a fuller score for a thinner one
                        data["pages"][key] = {"upto": upto, "score": out, "characters": names}
                    store.write_sidecar(book_id, "score", data)
    motifs = _load(book_id)["motifs"]
    return {**out, "leitmotifs": [{"character": n, **_shaped(n, motifs.get(n) or _fallback_motif(n))} for n in names]}
