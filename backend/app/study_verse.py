"""Poetry and plays (PRD 7.8): P1 line meanings, expressive recital, voice per role, read one role
yourself; P2 many readings of a line; P3 the line that hit you (anthology + Today's morning line).

Roles come from the play text itself: Gutenberg-style scripts put the speaker in capitals as the
first sentence of each speech ("FIRST WITCH."). Voices reuse cast.py (stable voice per role,
shared Bulbul cache). Recital is the narrator voice at a slower pace.
"""

from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor

from app import store
from app import study as S
from app.sarvam import client as sarvam
from app.sarvam import models

ROLE_RE = re.compile(r"^([A-Z][A-Z\u2019'\-]+(?: [A-Z][A-Z\u2019'\-]+){0,3})\.$")
RECITAL_PACE = 0.85
NARRATOR = "narrator"


def _line_context(b: dict, position: int) -> tuple[dict, str, str | None]:
    s = S.sentence_at(b, position)
    if s is None:
        raise LookupError("Line not found.")
    passage = s["passage"]
    role = None
    if passage and ROLE_RE.match(passage[0].strip()):
        role = passage[0].strip().rstrip(".").title()
    upto = position - s["passage_start"]
    before = S.sentences(b, s["passage_start"] - 1, start=max(0, s["passage_start"] - 8)) if s["passage_start"] > 0 else []
    context = " ".join(x["text"] for x in before)
    speech = " ".join(passage[: upto + 1])
    return s, (context + "\n" + speech).strip(), role


# ---------- P1: line meanings ----------

LINE_SYSTEM = """You help a reader understand one line of poetry or drama, using ONLY the line and the text before it.
Never mention what happens later in the work (even if you know this famous work): no foreshadowing, no outcomes.
Return JSON: {"meaning": str (plain-words meaning, 1-3 sentences), "tone": str (2-4 words),
"devices": [{"name": str (e.g. metaphor, apostrophe, alliteration), "where": str (the words)}] (0-3),
"words": [{"word": str, "meaning": str}] (old or hard words in the line, 0-4)}"""


def line_meaning(book_id: str, position: int, reader_position: int, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    if position > reader_position:
        raise S.NotReached("You haven't reached this line yet.")
    s, context, role = _line_context(b, position)
    user = f"Work: {b['title']}\n" + (f"Speaker: {role}\n" if role else "") + f"Text before (context): {context[-2500:]}\n\nThe line: {s['text']}"
    data = S.llm(LINE_SYSTEM + S.lang_rule(language), user, max_tokens=2000)
    meaning = data.get("meaning", "")
    if meaning and not S.spoiler_safe(b, meaning, S.sentences(b, position, start=max(0, position - 30))):
        data = S.llm(LINE_SYSTEM + "\nSTRICT: describe only this line's words and the text before it." + S.lang_rule(language), user + "\n(only this line)", max_tokens=2000)
    return {"position": position, "line": s["text"], "role": role, "meaning": data.get("meaning", ""), "tone": data.get("tone", ""),
            "devices": data.get("devices") or [], "words": data.get("words") or []}


# ---------- P2: many readings of a line ----------

READINGS_SYSTEM = """Offer several genuinely different readings of one line of poetry or drama, as a teacher would: each through a lens
(e.g. literal, spiritual, psychological, political, ironic, the speaker's motive). Each must be defensible from the words and the text before;
quote the words it hangs on. Never use what happens later in the work. Do not rank them: the reader chooses.
Return JSON: {"readings": [{"lens": str (1-3 words), "reading": str (1-2 sentences), "hangs_on": str (exact words from the line or text before)}] (3-4)}"""


def readings(book_id: str, position: int, reader_position: int, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    if position > reader_position:
        raise S.NotReached("You haven't reached this line yet.")
    s, context, role = _line_context(b, position)
    sents = S.sentences(b, position, start=max(0, position - 12))
    data = S.llm(READINGS_SYSTEM + S.lang_rule(language),
                 f"Work: {b['title']}\n" + (f"Speaker: {role}\n" if role else "") + f"Text before: {context[-2500:]}\n\nThe line: {s['text']}", max_tokens=2500)
    out = []
    for r in data.get("readings") or []:
        if isinstance(r, dict) and r.get("reading"):
            out.append({"lens": r.get("lens", ""), "reading": r["reading"], "source": S.ground(r.get("hangs_on"), sents)})
    if out and not S.spoiler_safe(b, " ".join(r["reading"] for r in out), sents):
        out = [r for r in out if S.spoiler_safe(b, r["reading"], sents)]
    mine = S.load(book_id).get("readings", {}).get(str(position))
    return {"position": position, "line": s["text"], "role": role, "readings": out, "mine": mine,
            "label": "Interpretations, not facts: pick one, or write your own"}


def pick_reading(book_id: str, position: int, lens: str | None, reading: str | None, own: str | None) -> dict:
    if not (reading or own):
        raise ValueError("Pick a reading or write your own.")
    entry = {"lens": lens, "reading": (own or reading or "").strip()[:800], "own": bool(own), "at": S.now()}
    S.update(book_id, lambda s: s.setdefault("readings", {}).__setitem__(str(position), entry))
    return {"position": position, "mine": entry}


# ---------- P1: expressive recital ----------

def recite(book_id: str, reader_position: int, position: int | None = None, chapter: int | None = None,
           language: str | None = None, pace: float = RECITAL_PACE) -> dict:
    """Read a passage (or a whole short poem/chapter) slowly and expressively with Bulbul."""
    b = S.book(book_id)
    src = b.get("language", "en-IN")
    language = language or src
    if chapter is not None:
        ch = S.chapter(b, chapter)
        if ch["start"] > reader_position:
            raise S.NotReached("You haven't reached this yet.")
        sents = S.sentences(b, min(reader_position, ch["end"] - 1), chapter)
        text = "\n".join(" ".join(x["text"] for x in sents if p["start"] <= x["pos"] < p["start"] + len(p["sentences"])) for p in ch["passages"]).strip()
    else:
        pos = reader_position if position is None else position
        if pos > reader_position:
            raise S.NotReached("You haven't reached this yet.")
        s = S.sentence_at(b, pos)
        if s is None:
            raise LookupError("Line not found.")
        text = " ".join(s["passage"][: reader_position - s["passage_start"] + 1])
    text = text[:2400]
    if not text:
        raise LookupError("Nothing to read here yet.")
    spoken = sarvam.translate(text, language, src) if language != src else text
    return {"text": text, "spoken_text": spoken, "language": language, "pace": pace,
            "voice": models.NARRATOR_VOICES.get(language), "audios": S.tts(spoken, language, pace=pace)}


# ---------- P1: voice per role, read one role yourself ----------

def _scene_lines(ch: dict, pages: list[int] | None = None) -> list[dict]:
    lines = []
    idxs = [i for p in (pages if pages is not None else range(len(ch["pages"]))) for i in ch["pages"][p]]
    for i in idxs:
        p = ch["passages"][i]
        first = p["sentences"][0].strip()
        m = ROLE_RE.match(first)
        if m and len(p["sentences"]) > 1:
            lines.append({"position": p["start"] + 1, "role": m.group(1).title(), "text": " ".join(p["sentences"][1:])})
        elif m:
            continue  # a bare name line; its speech follows in the next passage in some editions
        else:
            lines.append({"position": p["start"], "role": None, "text": " ".join(p["sentences"]), "stage": True})
    return lines


def roles(book_id: str, chapter: int, reader_position: int, language: str | None = None) -> dict:
    from app import cast

    b = S.book(book_id)
    ch = S.chapter(b, chapter)
    if ch["start"] > reader_position:
        raise S.NotReached("You haven't reached this scene yet.")
    lines = _scene_lines(ch)
    counts: dict[str, int] = {}
    for l in lines:
        if l.get("role"):
            counts[l["role"]] = counts.get(l["role"], 0) + 1
    language = language or b.get("language", "en-IN")
    names = sorted(counts, key=lambda n: -counts[n])
    voices = cast.voices_for(book_id, names, language, {}) if names else {}
    return {"chapter": chapter, "title": ch["title"], "is_play": bool(names), "language": language,
            "roles": [{"name": n, "lines": counts[n], "voice": voices.get(n)} for n in names],
            "narrator": models.NARRATOR_VOICES.get(language)}


def play(book_id: str, chapter: int, page: int, reader_position: int, language: str | None = None,
         pace: float = 1.0, my_role: str | None = None, stage_directions: bool = True) -> dict:
    """A page of a play voiced by role. The reader's own role comes back without audio: they read it aloud."""
    from app import cast

    b = S.book(book_id)
    ch = S.chapter(b, chapter)
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    if ch["passages"][ch["pages"][page][0]]["start"] > reader_position:
        raise S.NotReached("You haven't reached this page yet.")
    src = b.get("language", "en-IN")
    language = language or src
    lines = _scene_lines(ch, [page])
    names = list(dict.fromkeys(l["role"] for l in lines if l.get("role")))
    voices = cast.voices_for(book_id, names, language, {}) if names else {}
    narrator = models.NARRATOR_VOICES.get(language)
    mine = (my_role or "").strip().lower()

    def build(l: dict) -> dict:
        is_mine = bool(l.get("role")) and l["role"].lower() == mine
        out = {**l, "mine": is_mine, "voice": None, "audios": []}
        if l.get("stage") and not stage_directions:
            return out
        text = sarvam.translate(l["text"], language, src) if language != src else l["text"]
        out["spoken_text"] = text
        if not is_mine and re.search(r"\w", text):
            voice = voices.get(l.get("role") or "", narrator) if l.get("role") else narrator
            out["voice"] = voice
            out["audios"] = S.tts(text, language, voice, pace=pace * (0.95 if l.get("stage") else 1.0))
        return out

    with ThreadPoolExecutor(max_workers=4) as pool:
        built = list(pool.map(build, lines))
    return {"chapter": chapter, "page": page, "pages_in_chapter": len(ch["pages"]), "language": language,
            "my_role": my_role, "voices": {NARRATOR: narrator, **voices}, "lines": built}


# ---------- P3: the line that hit you ----------

def save_line(book_id: str, position: int, reader_position: int, note: str | None = None, text: str | None = None) -> dict:
    b = S.book(book_id)
    if position > reader_position:
        raise S.NotReached("You haven't reached this line yet.")
    s = S.sentence_at(b, position)
    if s is None:
        raise LookupError("Line not found.")
    line = s["text"]
    if text and text.strip():
        g = S.ground(text, S.sentences(b, reader_position, start=max(0, position - 3)))
        if g is None:
            raise ValueError("That text isn't on the pages you've read.")
        line = text.strip()
    role = None
    if s["passage"] and ROLE_RE.match(s["passage"][0].strip()) and position != s["passage_start"]:
        role = s["passage"][0].strip().rstrip(".").title()
    entry = {"id": S.new_id(), "position": position, "chapter": s["chapter"], "chapter_title": b["chapters"][s["chapter"]]["title"],
             "line": line, "role": role, "note": (note or "").strip()[:500], "saved_at": S.now(), "shown": []}

    def fn(st):
        lines = st.setdefault("anthology", [])
        if any(l["line"] == line for l in lines):
            return next(l for l in lines if l["line"] == line)
        lines.append(entry)
        return entry
    return S.update(book_id, fn)


def anthology(book_id: str) -> dict:
    b = S.book(book_id)
    lines = sorted(S.load(book_id).get("anthology", []), key=lambda l: -l["saved_at"])
    return {"book_id": book_id, "title": b["title"], "lines": lines}


def delete_line(book_id: str, line_id: str) -> dict:
    def fn(st):
        before = len(st.get("anthology", []))
        st["anthology"] = [l for l in st.get("anthology", []) if l["id"] != line_id]
        return before != len(st["anthology"])
    if not S.update(book_id, fn):
        raise LookupError("Line not found.")
    return {"deleted": True}


def morning_line(book_ids: list[str] | None = None, language: str = "en-IN", voice: bool = False) -> dict:
    """Today's "morning line": one saved line, least recently shown first, never the same line two days running."""
    paths = [store.DATA_DIR / f"{bid}.study.json" for bid in book_ids if bid.isalnum()] if book_ids else list(store.DATA_DIR.glob("*.study.json"))
    pool = []
    for p in paths:
        if not p.exists():
            continue
        bid = p.name.split(".")[0]
        for l in json.loads(p.read_text(encoding="utf-8")).get("anthology", []):
            pool.append((bid, l))
    if not pool:
        return {"kind": "morning_line", "available": False, "reason": "Save a line that hits you, and it comes back here some morning."}
    today = S.now() // S.DAY
    fresh = [x for x in pool if not x[1]["shown"] or x[1]["shown"][-1] // S.DAY < today]
    candidates = fresh or pool
    oldest = min(candidates, key=lambda x: (len(x[1]["shown"]), x[1]["shown"][-1] if x[1]["shown"] else 0))
    shown_today = [x for x in pool if x[1]["shown"] and x[1]["shown"][-1] // S.DAY == today]
    bid, line = shown_today[0] if shown_today else oldest  # stable for the whole day
    if not shown_today:
        def fn(st):
            for l in st.get("anthology", []):
                if l["id"] == line["id"]:
                    l["shown"].append(S.now())
        S.update(bid, fn)
    b = store.get_book(bid) or {"title": "", "language": "en-IN"}
    out = {"kind": "morning_line", "available": True, "book_id": bid, "book_title": b["title"], "chapter": line["chapter"],
           "chapter_title": line["chapter_title"], "position": line["position"], "line": line["line"], "role": line.get("role"),
           "note": line.get("note"), "saved_at": line["saved_at"], "times_shown": len(line["shown"]) + (0 if shown_today else 1),
           "audios": []}
    if voice:
        src = b.get("language", "en-IN")
        try:
            text = sarvam.translate(line["line"], language, src) if language != src else line["line"]
            out["audios"] = S.tts(text, language, pace=RECITAL_PACE)
        except (sarvam.SarvamError, ValueError):
            pass
    return out
