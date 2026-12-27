"""Full cast voices (PRD F1 / 2.6): each character speaks in a distinct Bulbul voice, the narrator reads the rest.

Pipeline for one reader page:
1. Split every passage into quoted speech and narration locally, so the original text is kept exactly.
2. Ask sarvam-105b who says each quote, using only the page text (plus a few passages before it for
   context) and the people the reader has met so far (Book Brain, spoiler wall layer 1).
3. Give each character a stable voice per language, picked by gender/age that 105B guesses from the
   Brain description. The map is persisted in data/books/<id>.cast.json.
4. Optionally translate each segment (segmentation kept), then one Bulbul call per contiguous segment.

Unsure attribution always falls back to the narrator (PRD 15, risks).
"""

from __future__ import annotations

import re
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from app import store
from app.sarvam import client as sarvam
from app.sarvam import models

NARRATOR = "narrator"
CONTEXT_PASSAGES = 3  # passages before the page, sent as context only
LOOKAHEAD_PASSAGES = 2  # the next lines after the page, only so the last quote's reply can settle who said it;
                        # never shown to the reader and never labelled

# Character voice pools per language: bulbul:v4-flash persona voices, from the speaker list the API itself returns
# (26 Dec 2026). The SDK's Literal list is out of date: plain names like "kavitha" are rejected by v4-flash.
# The narrator voice comes from models.NARRATOR_VOICES and is never given to a character.
VOICE_POOLS: dict[str, dict[str, list[str]]] = {
    "en-IN": {
        "male": ["varun_en_suspense", "rustom_en_suspense", "sarang_en_narration", "girish_en_documentary",
                 "dev_en_conversational", "kalpit_en_edtech", "deven_en_conversation"],
        "female": ["simran_en_narration", "ritu_en_latenight", "aditi_en_stories", "chandrika_en_stories",
                   "ishita_en_stories", "neha_en_latenight", "sanchita_en_companion"],
        "child": ["nupur_en_kids"],
    },
    "hi-IN": {
        "male": ["shubh_hi_stories_dramatic", "ratan_hi_documentary", "ashok_hi_character", "advait_hi_character",
                 "anand_hi_documentary", "mahesh_hi_documentary", "mukul_hi_suspense"],
        "female": ["sanchita_hi_romantic", "tanya_hi_narration", "shilpa_hi_narration", "roopa_hi_narration",
                   "ritu_hi_conversation", "shreya_hi_conversational"],
        "child": ["chhavi_hi_kids", "kunal_hi_kids"],
    },
    "ta-IN": {
        "male": ["vijay_ta_narration", "senthil_ta_documentary", "aravind_ta_suspense", "arun_ta_customer", "ilango_ta_customer"],
        "female": ["meenakshi_ta_narration", "nila_ta_customer", "thenmozhi_ta_customer"],
    },
    "te-IN": {
        "male": ["raviteja_te_narration", "venkat_te_narration", "chiranjeevi_te_stories", "charan_te_companion"],
        "female": ["lavanya_te_narration", "mounika_te_narration", "harika_te_stories_dramatic", "kavitha_te_narration"],
    },
    "kn-IN": {
        "male": ["prajwal_kn_narration", "chetan_kn_conversation", "darshan_kn_customer"],
        "female": ["hamsa_kn_narration", "suchitra_kn_narration", "sahana_kn_customer"],
    },
    "mr-IN": {
        "male": ["soham_mr_narration", "mukul_mr_stories", "nilesh_mr_conversation"],
        "female": ["mrunal_mr_narration", "rupali_mr_stories", "ritu_mr_narration", "ishita_mr_conversational"],
    },
    "pa-IN": {
        "male": ["anand_pa_conversation", "jaspal_pa_banking", "anand_pa_customer"],
        "female": [],  # no female Punjabi voice besides the narrator yet: falls back to the other pool
    },
    "bn-IN": {
        "male": ["arnab_bn_conversation"],
        "female": ["roopa_bn_conversational"],
    },
    "gu-IN": {
        "male": ["bhavik_gu_conversation"],
        "female": ["pooja_gu_customer"],
    },
}

_locks: dict[str, threading.Lock] = {}


# ---------- Persistence ----------

def _load(book_id: str) -> dict:
    data = store.read_sidecar(book_id, "cast")
    if data is not None:
        return data
    return {"traits": {}, "voices": {}, "pages": {}}


def _save(book_id: str, data: dict) -> None:
    store.write_sidecar(book_id, "cast", data, indent=1)


# ---------- Page text and quote splitting ----------

def _book_and_chapter(book_id: str, chapter: int, page: int) -> tuple[dict, dict]:
    book = store.get_book(book_id)
    if book is None or not book_id.isalnum():
        raise KeyError(book_id)
    if not 0 <= chapter < len(book["chapters"]):
        raise LookupError("Chapter not found.")
    ch = book["chapters"][chapter]
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    return book, ch


def _split_quotes(text: str, carry_open: bool = False) -> tuple[list[dict], bool]:
    """Split text into narration and quoted spans; quote marks stay with the quote.

    Handles curly quotes and straight double quotes. A quote left open at the end of a passage
    (multi-paragraph speech) carries over: the next passage starts inside the quote.
    """
    spans: list[dict] = []
    buf = ""
    inside = carry_open
    for chr_ in text:
        opening = chr_ == "\u201c" or (chr_ == '"' and not inside)
        closing = chr_ == "\u201d" or (chr_ == '"' and inside)
        if opening and not inside:
            if buf:
                spans.append({"text": buf, "quote": False})
            buf, inside = chr_, True
        elif closing and inside:
            buf += chr_
            spans.append({"text": buf, "quote": True})
            buf, inside = "", False
        else:
            buf += chr_
    if buf:
        spans.append({"text": buf, "quote": inside})
    return spans, inside


def _page_segments(ch: dict, page: int) -> list[dict]:
    """Raw segments of a page in reading order: {passage, text, quote, skip}."""
    segments: list[dict] = []
    in_illustration = False
    carry = False
    for pi in ch["pages"][page]:
        text = " ".join(ch["passages"][pi]["sentences"]).strip()
        # Illustration captions from scanned editions are not part of the story: keep them, but silent.
        if text.startswith("[Illustration") or in_illustration:
            in_illustration = not text.rstrip().endswith("]")
            segments.append({"passage": pi, "text": text, "quote": False, "skip": True})
            continue
        spans, carry = _split_quotes(text, carry)
        for s in spans:
            segments.append({"passage": pi, "text": s["text"], "quote": s["quote"], "skip": False})
    return segments


def _page_end_position(ch: dict, page: int) -> int:
    last = ch["passages"][ch["pages"][page][-1]]
    return last["start"] + max(len(last["sentences"]) - 1, 0)


# ---------- Attribution (sarvam-105b) ----------

ATTRIBUTE_SYSTEM = """You label who speaks each quotation on one page of a novel, for an audiobook with a cast of voices.
Use ONLY the page text given and the list of people the reader has met. Never use outside knowledge of the book.
Each quotation is marked like [Q3]"...". The context passages before and after the page are for reference only: do not label them.
Work out the speaker from speech tags ("said his lady", "returned she", "cried his wife"), turn-taking in
dialogue, and who is addressed. In a run of quotes with no speech tags, two speakers alternate turn by turn:
each new paragraph of untagged speech is usually the other person replying (a question is usually followed by
the other person's answer). Use the person's name exactly as in the list when they are in it.
If a quote is not speech (a title, a sign, a phrase being cited) or you are not reasonably sure who says it, use "narrator".
Return JSON: {"speakers": {"Q1": "<name or narrator>", ...}, "confidence": {"Q1": "high" | "low", ...}}"""


def _people(book_id: str, chapter: int, position: int) -> list[dict]:
    """People met so far (spoiler-safe). Builds the Brain for this chapter if it isn't built yet."""
    from app import brain

    book = store.get_book(book_id) or {}
    done = (book.get("brain") or {}).get("chapters_done", [])
    if chapter not in done:
        try:
            brain.build(book_id, chapter)
        except sarvam.CreditsExhausted:
            raise
        except Exception:
            pass  # the cast still works from speech tags alone
    try:
        return brain.view(book_id, position)["people"]
    except KeyError:
        return []


def _canonical(name: str, people: list[dict]) -> str:
    """Map the model's speaker name to a Brain name (case and alias insensitive)."""
    n = (name or "").strip()
    low = n.lower()
    if not n or low in (NARRATOR, "unknown", "none", "unsure"):
        return NARRATOR
    for p in people:
        if low == p["name"].lower() or low in [a.lower() for a in p.get("aliases") or []]:
            return p["name"]
    # "Bennet" -> "Mr. Bennet" only when the match is unique
    matches = [p["name"] for p in people if low in p["name"].lower() or p["name"].lower() in low]
    return matches[0] if len(matches) == 1 else n


def attribute(book_id: str, chapter: int, page: int) -> dict:
    """Segments of one page, each {passage, text, speaker, skip}, plus the people used. Cached per page."""
    book, ch = _book_and_chapter(book_id, chapter, page)
    key = f"{chapter}:{page}"
    lock = _locks.setdefault(book_id, threading.Lock())
    with lock:
        cached = _load(book_id)["pages"].get(key)
    if cached:
        return cached

    segments = _page_segments(ch, page)
    position = _page_end_position(ch, page)
    quotes = [i for i, s in enumerate(segments) if s["quote"] and not s["skip"]]
    people = _people(book_id, chapter, position) if quotes else []

    speakers: dict[int, str] = {}
    if quotes:
        qid = {seg_i: f"Q{n + 1}" for n, seg_i in enumerate(quotes)}
        first = ch["pages"][page][0]
        last = ch["pages"][page][-1]
        context = [" ".join(ch["passages"][i]["sentences"]) for i in range(max(0, first - CONTEXT_PASSAGES), first)]
        after = [" ".join(ch["passages"][i]["sentences"]) for i in range(last + 1, min(len(ch["passages"]), last + 1 + LOOKAHEAD_PASSAGES))]
        lines: list[str] = []
        current_passage = None
        line = ""
        for i, s in enumerate(segments):
            if s["passage"] != current_passage:
                if line:
                    lines.append(line)
                line, current_passage = "", s["passage"]
            line += (f"[{qid[i]}]" + s["text"]) if i in qid else s["text"]
        if line:
            lines.append(line)
        people_txt = "\n".join(f"- {p['name']}" + (f" (also: {', '.join(p['aliases'])})" if p.get("aliases") else "")
                               + (f": {p['about']}" if p.get("about") else "") for p in people) or "(none yet)"
        user = (f"People met so far:\n{people_txt}\n\nContext before the page:\n" + ("\n\n".join(context) or "(start of chapter)")
                + "\n\nPage (label every [Qn]):\n" + "\n\n".join(lines)
                + "\n\nContext after the page:\n" + ("\n\n".join(after) or "(end of chapter)"))
        data = sarvam.chat_json(ATTRIBUTE_SYSTEM, user, max_tokens=6000)
        got = data.get("speakers") or {}
        conf = data.get("confidence") or {}
        for seg_i, q in qid.items():
            name = got.get(q) if isinstance(got.get(q), str) else NARRATOR
            if str(conf.get(q, "high")).lower() == "low":
                name = NARRATOR  # narrator fallback for unsure lines
            speakers[seg_i] = _canonical(name, people)

    out_segments = [
        {"passage": s["passage"], "text": s["text"], "speaker": speakers.get(i, NARRATOR), "skip": s["skip"]}
        for i, s in enumerate(segments)
    ]
    result = {"chapter": chapter, "page": page, "language": book.get("language", "en-IN"), "segments": out_segments}
    with lock:
        data = _load(book_id)
        data["pages"][key] = result
        _save(book_id, data)
    return result


# ---------- Voices ----------

TRAITS_SYSTEM = """You help cast an audiobook. For each character, guess gender and age group from the name
and the short description (which comes from the book). Return JSON:
{"characters": {"<name exactly as given>": {"gender": "male" | "female", "age": "child" | "young" | "adult" | "old"}}}"""


def _traits(book_id: str, names: list[str], about: dict[str, str]) -> dict[str, dict]:
    """Gender/age per character, one 105B call for all characters not seen before, persisted."""
    data = _load(book_id)
    new = [n for n in names if n not in data["traits"]]
    if new:
        user = "\n".join(f"- {n}: {about.get(n) or '(no description yet)'}" for n in new)
        try:
            got = sarvam.chat_json(TRAITS_SYSTEM, user, max_tokens=3000).get("characters") or {}
        except sarvam.CreditsExhausted:
            raise
        except sarvam.SarvamError:
            got = {}
        # the model sometimes answers with a list of {name, gender, age} or a bare string; accept the list, ignore the rest
        if isinstance(got, list):
            got = {str(x.get("name", "")): x for x in got if isinstance(x, dict)}
        if not isinstance(got, dict):
            got = {}
        lower = {k.lower(): v for k, v in got.items() if isinstance(v, dict)}
        for n in new:
            t = lower.get(n.lower()) or {}
            gender = t.get("gender") if t.get("gender") in ("male", "female") else _guess_gender(n)
            age = t.get("age") if t.get("age") in ("child", "young", "adult", "old") else "adult"
            data["traits"][n] = {"gender": gender, "age": age}
        _save(book_id, data)
    return data["traits"]


def _guess_gender(name: str) -> str:
    low = name.lower()
    if re.match(r"(mrs|miss|ms|lady|madam|aunt|mother|queen|princess|sister|smt)\b", low):
        return "female"
    return "male"


def genre_voices(book: dict, language: str, mood: str | None = None) -> tuple[str, ...]:
    """Storytelling narrators that suit this book's genre and the page's mood (empty: keep the default)."""
    genre = book.get("genre") or {}
    primary, sub = genre.get("primary"), genre.get("subgenre")
    if primary == "children":
        kind = "children"
    elif primary == "life_history":
        kind = "biography"
    elif primary in ("self_help", "academic", "ideas"):
        kind = "study"
    elif primary == "fiction":
        if sub == "mystery_thriller" or mood in ("eerie", "mysterious"):
            kind = "suspense"
        else:
            kind = {"romance_drama": "romance", "fantasy_scifi": "epic", "adventure": "epic"}.get(sub)
    else:
        kind = None
    return models.GENRE_NARRATORS.get(language, {}).get(kind, ())


def voices_for(book_id: str, names: list[str], language: str, about: dict[str, str] | None = None) -> dict[str, str]:
    """Stable character -> voice map for a language. New characters get the least-used voice of their kind."""
    names = [n for n in dict.fromkeys(names) if n and n != NARRATOR]
    narrator = models.NARRATOR_VOICES.get(language)
    if narrator is None:
        raise ValueError(f"Language {language} is not supported yet.")
    lock = _locks.setdefault(book_id, threading.Lock())
    with lock:
        traits = _traits(book_id, names, about or {})
        data = _load(book_id)
        vmap: dict[str, str] = data["voices"].setdefault(language, {})
        reserved = genre_voices(store.get_book(book_id) or {}, language)[:1]  # kept for the narrator
        pools = VOICE_POOLS.get(language, {})
        for n in names:
            if n in vmap:
                continue
            t = traits.get(n, {"gender": _guess_gender(n), "age": "adult"})
            kind = "child" if t.get("age") == "child" and pools.get("child") else t.get("gender", "male")
            other = "female" if kind == "male" else "male"
            pool = [v for v in pools.get(kind) or pools.get(other) or [] if v not in (narrator, *reserved)]
            if not pool:
                vmap[n] = narrator
                continue
            used = list(vmap.values())
            vmap[n] = min(pool, key=lambda v: (used.count(v), pool.index(v)))
        _save(book_id, data)
        return {n: vmap[n] for n in names}


def cast(book_id: str, chapter: int, page: int, language: str | None = None) -> dict:
    """Attribution for a page plus the voices its speakers get (book language by default)."""
    att = attribute(book_id, chapter, page)
    language = language or att["language"]
    names = [s["speaker"] for s in att["segments"] if s["speaker"] != NARRATOR]
    book, ch = _book_and_chapter(book_id, chapter, page)
    about = {p["name"]: p.get("about", "") for p in _people_cached(book_id, ch, page)}
    voices = voices_for(book_id, names, language, about)
    from app import page_engine, reading_voice

    narrator = reading_voice.narrator_for(book_id, language, page_engine.cached_mood(book_id, chapter, page),
                                          taken=set(voices.values()))
    voices = {NARRATOR: narrator, **voices}
    return {"chapter": chapter, "page": page, "language": language, "segments": att["segments"], "voices": voices}


def _people_cached(book_id: str, ch: dict, page: int) -> list[dict]:
    from app import brain
    try:
        return brain.view(book_id, _page_end_position(ch, page))["people"]
    except KeyError:
        return []


# ---------- Audio ----------

def _speakable(text: str) -> str:
    text = text.replace("_", "")  # italics markers from Gutenberg texts
    return re.sub(r"\s+", " ", text).strip()


def _tts(text: str, language: str, speaker: str, pace: float, delivery: dict | None = None) -> str:
    """One clip. With a delivery (the page's mood: pitch, loudness, temperature) the narrator reads the
    scene, not just the words (PRD 6.4 narrator expressiveness). Shares sarvam.speak_one's cache."""
    d = delivery or {}
    return sarvam.speak_one(text, language, speaker, round(pace * d.get("pace", 1.0), 2), d.get("pitch"), d.get("loudness"), d.get("temperature"))


def cast_audio(book_id: str, chapter: int, page: int, language: str | None = None, pace: float = 1.0) -> dict:
    """Ordered clips {speaker, voice, text, audio} for a page, read by the full cast."""
    c = cast(book_id, chapter, page, language)
    language = c["language"]
    source = store.get_book(book_id).get("language", "en-IN")

    # Merge consecutive segments of the same speaker (narration across passages, a split quote, ...).
    merged: list[dict] = []
    for s in c["segments"]:
        if s["skip"]:
            continue
        text = _speakable(s["text"])
        if not text:
            continue
        if not re.search(r"\w", text):  # stray punctuation between quotes
            if merged:
                merged[-1]["text"] += text
            continue
        if merged and merged[-1]["speaker"] == s["speaker"]:
            merged[-1]["text"] += " " + text
        else:
            merged.append({"speaker": s["speaker"], "text": text})

    from app import page_engine

    mood = page_engine.cached_mood(book_id, chapter, page)
    delivery = page_engine.narration_for(mood) if mood else None

    def build(m: dict) -> list[dict]:
        text = sarvam.translate(m["text"], language, source) if language != source else m["text"]
        voice = c["voices"].get(m["speaker"], c["voices"][NARRATOR])
        chunks = sarvam.split_text(text, 1500)
        # the narrator follows the scene's mood; characters keep their own voice
        d = delivery if m["speaker"] == NARRATOR else None
        return [{"speaker": m["speaker"], "voice": voice, "text": ch_, "audio": _tts(ch_, language, voice, pace, d)} for ch_ in chunks]

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(build, merged))
    clips = [clip for group in results for clip in group]
    return {"chapter": chapter, "page": page, "language": language, "voices": c["voices"], "clips": clips,
            "mood": mood, "delivery": delivery}
