"""Full cast voices (PRD F1 / 2.6): each character speaks in a distinct Bulbul voice, the narrator reads the rest.

Pipeline for one reader page:
1. Split every passage into quoted speech and narration locally, so the original text is kept exactly.
2. Ask sarvam-105b who says each quote, using only the page text (plus a few passages before it for
   context) and the people the reader has met so far (Book Brain, spoiler wall layer 1).
3. Give each character a stable voice per language, picked by gender/age that 105B guesses from the
   Brain description. The map is persisted in data/books/<id>.cast.json.
4. Cut the page into clips (one per sentence of dialogue, short groups of narration) that carry the
   passage and sentence numbers, optionally translate each, then one Bulbul call per clip. Clips can be
   streamed in order while later ones are still being made.

Unsure attribution always falls back to the narrator (PRD 15, risks).
"""

from __future__ import annotations

import contextvars
import logging
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Iterator

from app import store
from app.sarvam import client as sarvam
from app.sarvam import models

log = logging.getLogger(__name__)

NARRATOR = "narrator"
CONTEXT_PASSAGES = 3  # passages before the page, sent as context only
GROUP_SENTENCES, GROUP_CHARS = 2, 300  # most narration read as one clip
TTS_WORKERS = 3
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


# A play's speech prefix: "DUNCAN. What bloody man is that?" / "FIRST WITCH. When shall we three meet again?"
PLAY_SPEAKER = re.compile(r"^((?:[A-Z][A-Z'\-]+)(?: [A-Z][A-Z'\-]+){0,3})\.\s+(\S.*)$", re.S)
NOT_SPEAKERS = {"ACT", "SCENE", "ENTER", "EXIT", "EXEUNT", "CHAPTER", "PART", "BOOK", "THE END", "FINIS"}


def _play_speaker(text: str) -> tuple[str, str] | None:
    """("Duncan", speech) when a passage opens with an all-caps speaker name, as plays print it."""
    m = PLAY_SPEAKER.match(text)
    if not m or m.group(1).split()[0] in NOT_SPEAKERS or len(m.group(1)) > 32:
        return None
    return m.group(1).title(), m.group(2)


def _page_segments(ch: dict, page: int) -> list[dict]:
    """Raw segments of a page in reading order: {passage, text, quote, skip, speaker?}.

    In a play the speech prefix names the speaker outright, so the speech is a quote with its speaker set and
    the prefix itself is silent.
    """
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
        play = _play_speaker(text)
        if play:
            name, speech = play
            segments.append({"passage": pi, "text": text[: len(text) - len(speech)], "quote": False, "skip": True})
            segments.append({"passage": pi, "text": speech, "quote": True, "skip": False, "speaker": name})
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
    named = {i: s["speaker"] for i, s in enumerate(segments) if s.get("speaker")}
    quotes = [i for i, s in enumerate(segments) if s["quote"] and not s["skip"] and i not in named]
    people = _people(book_id, chapter, position) if (quotes or named) else []

    speakers: dict[int, str] = {i: _canonical(n, people) for i, n in named.items()}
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
    unchecked = [n for n in names if not data["traits"].get(n, {}).get("checked")]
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
    if unchecked:
        text = _book_text(book_id)
        for n in unchecked:
            t = data["traits"][n]
            gender = _text_gender(n, text)
            if gender and gender != t["gender"]:
                t["gender"] = gender
                for vmap in data["voices"].values():  # recast: the old voice came from the wrong pool
                    vmap.pop(n, None)
            t["checked"] = True
        _save(book_id, data)
    return data["traits"]


MALE_TITLES = r"(?:mr|sir|lord|master|uncle|father|king|prince|brother|colonel|captain)"
FEMALE_TITLES = r"(?:mrs|miss|ms|lady|madame|madam|aunt|mother|queen|princess|sister|smt)"


def _guess_gender(name: str) -> str:
    return "female" if re.match(FEMALE_TITLES + r"\b", name.lower()) else "male"


def _book_text(book_id: str) -> str:
    book = store.get_book(book_id) or {}
    return "\n".join(" ".join(p["sentences"]) for c in book.get("chapters", []) for p in c["passages"])


def _text_gender(name: str, text: str) -> str | None:
    """What the book itself says about a character's gender, or None when it isn't clear.

    A title in the name settles it; then a title the text keeps putting before the name; then the first
    pronoun after the name in the same sentence, only when one side clearly dominates.
    """
    low = name.lower().strip()
    if re.match(MALE_TITLES + r"\b", low):
        return "male"
    if re.match(FEMALE_TITLES + r"\b", low):
        return "female"
    words = name.strip().split()
    # "Jane Bennet" is mostly just "Jane" in the text: fall back to the first name
    for form in [name.strip()] + (words[:1] if len(words) > 1 else []):
        gender = _evidence(re.escape(form), text)
        if gender:
            return gender
    return None


def _evidence(esc: str, text: str) -> str | None:
    male = len(re.findall(rf"\b(?i:{MALE_TITLES})\.?\s+{esc}\b", text))
    female = len(re.findall(rf"\b(?i:{FEMALE_TITLES})\.?\s+{esc}\b", text))
    if max(male, female) >= 3 and max(male, female) >= 4 * min(male, female):
        return "male" if male > female else "female"
    male = female = 0
    for m in re.finditer(rf"\b{esc}\b", text):
        after = re.split(r"[\n\u201c\u201d\"!?]|(?<!Mr)(?<!Mrs)\.", text[m.end(): m.end() + 120])[0]
        hit = re.search(r"\b(he|him|his|himself|she|her|hers|herself)\b", after, re.IGNORECASE)
        if hit:  # only the first pronoun: later ones more often mean somebody else
            if hit.group(1).lower() in ("he", "him", "his", "himself"):
                male += 1
            else:
                female += 1
    if male + female >= 8 and max(male, female) >= 2.5 * min(male, female):
        return "male" if male > female else "female"
    return None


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
        mine = _overrides(data, language)
        return {n: mine.get(n) or vmap[n] for n in names}


def _reader() -> str:
    from app import reader_model

    return reader_model._uid.get() or "local"


def _overrides(data: dict, language: str) -> dict[str, str]:
    """This reader's own voice swaps for the book in one language: {character: voice}."""
    return data.get("overrides", {}).get(_reader(), {}).get(language, {})


def pool_for(language: str) -> dict[str, list[str]]:
    pools = VOICE_POOLS.get(language, {})
    narrator = models.NARRATOR_VOICES.get(language)
    return {k: [v for v in pools.get(k, []) if v != narrator] for k in ("male", "female", "child")}


def narrator_voice(book_id: str, chapter: int, page: int, language: str) -> str:
    """The narrator for a page. Depends only on voices the book already uses, so it is known before attribution."""
    from app import page_engine, reading_voice

    data = _load(book_id)
    taken = set(data["voices"].get(language, {}).values()) | set(_overrides(data, language).values())
    return reading_voice.narrator_for(book_id, language, page_engine.cached_mood(book_id, chapter, page), taken=taken)


def voice_list(book_id: str, language: str | None = None, position: int | None = None) -> dict:
    """Everyone cast so far (with `position`, only those the reader has met) and the voices to swap to."""
    book = store.get_book(book_id)
    if book is None or not book_id.isalnum():
        raise KeyError(book_id)
    language = language or book.get("language", "en-IN")
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    names = list(dict.fromkeys(n for vmap in _load(book_id)["voices"].values() for n in vmap))
    if position is not None:
        from app import brain

        met = {p["name"] for p in brain.view(book_id, position)["people"]}
        names = [n for n in names if n in met]
    voices = voices_for(book_id, names, language)
    data = _load(book_id)
    characters = [{"name": n, "voice": v, "gender": data["traits"].get(n, {}).get("gender"),
                   "age": data["traits"].get(n, {}).get("age"), "swapped": n in _overrides(data, language),
                   "sample_url": f"/voices/sample?voice={v}&language={language}"} for n, v in voices.items()]
    return {"language": language, "narrator": narrator_voice(book_id, 0, 0, language),
            "characters": characters, "pool": pool_for(language)}


def set_voice(book_id: str, language: str, character: str, voice: str | None) -> dict:
    """Swap one character's voice for this reader (voice None: back to the cast's own pick).

    Nothing to clear: audio is cached by text and voice, so only this character's lines are made again.
    """
    if store.get_book(book_id) is None or not book_id.isalnum():
        raise KeyError(book_id)
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    if voice is not None and voice not in {v for pool in pool_for(language).values() for v in pool}:
        raise ValueError("That voice isn't available for this language.")
    lock = _locks.setdefault(book_id, threading.Lock())
    with lock:
        data = _load(book_id)
        if not any(character in vmap for vmap in data["voices"].values()):
            raise LookupError("That character hasn't been cast yet.")
        mine = data.setdefault("overrides", {}).setdefault(_reader(), {}).setdefault(language, {})
        if voice is None:
            mine.pop(character, None)
        else:
            mine[character] = voice
        _save(book_id, data)
    return voice_list(book_id, language)


SAMPLE_LINES = {
    "en-IN": "I have been waiting to tell you this story.",
    "hi-IN": "मैं आपको यह कहानी सुनाने का इंतज़ार कर रहा था।",
    "ta-IN": "இந்தக் கதையை உங்களுக்குச் சொல்லக் காத்திருந்தேன்.",
    "te-IN": "ఈ కథ మీకు చెప్పాలని ఎదురుచూస్తున్నాను.",
    "kn-IN": "ಈ ಕಥೆಯನ್ನು ನಿಮಗೆ ಹೇಳಲು ಕಾಯುತ್ತಿದ್ದೆ.",
    "mr-IN": "ही गोष्ट तुम्हाला सांगायची मी वाट पाहत होतो.",
    "pa-IN": "ਮੈਂ ਤੁਹਾਨੂੰ ਇਹ ਕਹਾਣੀ ਸੁਣਾਉਣ ਦੀ ਉਡੀਕ ਕਰ ਰਿਹਾ ਸੀ।",
    "bn-IN": "এই গল্পটা তোমাকে বলার জন্য অপেক্ষা করছিলাম।",
    "gu-IN": "આ વાર્તા તમને કહેવા માટે હું રાહ જોતો હતો.",
}


def sample(voice: str, language: str) -> str:
    """A short base64 WAV in this voice (cached)."""
    known = {v for pool in VOICE_POOLS.get(language, {}).values() for v in pool} | {models.NARRATOR_VOICES.get(language)}
    if language not in SAMPLE_LINES or voice not in known:
        raise ValueError("That voice isn't available for this language.")
    return sarvam.speak_one(SAMPLE_LINES[language], language, voice)


def cast(book_id: str, chapter: int, page: int, language: str | None = None) -> dict:
    """Attribution for a page plus the voices its speakers get (book language by default)."""
    att = attribute(book_id, chapter, page)
    language = language or att["language"]
    names = [s["speaker"] for s in att["segments"] if s["speaker"] != NARRATOR]
    book, ch = _book_and_chapter(book_id, chapter, page)
    about = {p["name"]: p.get("about", "") for p in _people_cached(book_id, ch, page)}
    voices = voices_for(book_id, names, language, about)
    voices = {NARRATOR: narrator_voice(book_id, chapter, page, language), **voices}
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


def sentences_end_short(text: str) -> bool:
    """True when a clip ends on "Mr." and the like, so the name belongs to it."""
    return bool(re.search(r"\b(?:Mr|Mrs|Ms|Dr|St|Rev|Col|Capt|Lt|Sgt|Prof|Mt|Messrs)\.$", text))


def _units(ch: dict, segments: list[dict]) -> list[dict]:
    """Cut a page into clips: {passage_start, sentences: [i, j], text, segs, quote}.

    Dialogue: one clip per sentence. Narration: up to GROUP_SENTENCES sentences / GROUP_CHARS characters of
    one passage. Depends only on the page text, so the clips before attribution match the ones after it.
    """
    units: list[dict] = []
    carry = ""  # stray punctuation waiting for a clip
    passage, joined, bounds, offset = None, "", [], 0
    for seg_i, s in enumerate(segments):
        if s["passage"] != passage:
            passage, offset = s["passage"], 0
            sentences = ch["passages"][passage]["sentences"]
            joined = " ".join(sentences).strip()
            bounds, at = [], 0
            for sent in sentences:
                bounds.append((at, at + len(sent)))
                at += len(sent) + 1
        lo = max(joined.find(s["text"], offset), offset)
        hi = lo + len(s["text"])
        offset = hi
        if s["skip"]:
            continue
        start = ch["passages"][passage]["start"]
        for n, (a, b) in enumerate(bounds):
            text = _speakable(joined[max(a, lo): min(b, hi)]) if max(a, lo) < min(b, hi) else ""
            if not text:
                continue
            last = units[-1] if units else None
            if (last and last["passage_start"] == start and last["sentences"][1] == n - 1
                    and sentences_end_short(last["text"])):
                last["text"] += " " + text
                last["sentences"][1] = n
                if seg_i not in last["segs"]:
                    last["segs"].append(seg_i)
                last["quote"] = last["quote"] or s["quote"]
                continue
            if not re.search(r"\w", text):
                if last and last["passage_start"] == start:
                    last["text"] += text
                else:
                    carry += text
                continue
            if (last and not s["quote"] and not last["quote"] and last["passage_start"] == start
                    and n - last["sentences"][0] < GROUP_SENTENCES and len(last["text"]) + len(text) < GROUP_CHARS):
                last["text"] += " " + text
                last["sentences"][1] = n
                last["segs"].append(seg_i)
                continue
            for chunk in sarvam.split_text(carry + text, 1500):
                units.append({"passage_start": start, "sentences": [n, n], "text": chunk, "segs": [seg_i], "quote": s["quote"]})
            carry = ""
    return units


TAG_VERBS = r"(?:said|replied|cried|returned|asked|answered)"


def _tagged(segments: list[dict], unit: dict, known: list[str], people: list[dict]) -> str | None:
    """A quote followed at once by "said <someone already cast>": safe enough to voice before attribution."""
    i = unit["segs"][0]
    if i + 1 < len(segments):
        nxt = segments[i + 1]
        if nxt["passage"] == segments[i]["passage"] and not nxt["quote"]:
            for n in dict.fromkeys([*known, *(x for p in people for x in [p["name"], *(p.get("aliases") or [])])]):
                if re.match(rf"\W{{0,3}}{TAG_VERBS}\s+{re.escape(n)}(?!\w|\s+[A-Z])", nxt["text"].strip()):
                    name = _canonical(n, people)  # "Elizabeth" may be cast as "Elizabeth Bennet"
                    return name if name in known else None
    return None


def _join_wavs(clips: list[str]) -> str:
    """Join base64 WAVs (a translation that outgrew one request)."""
    import base64
    import io
    import wave

    out = io.BytesIO()
    with wave.open(out, "wb") as joined:
        for i, clip in enumerate(clips):
            with wave.open(io.BytesIO(base64.b64decode(clip))) as w:
                if i == 0:
                    joined.setparams(w.getparams())
                joined.writeframes(w.readframes(w.getnframes()))
    return base64.b64encode(out.getvalue()).decode("ascii")


class _Reading:
    """What both audio endpoints need for one page. Built on the request thread, so the reader is known."""

    def __init__(self, book_id: str, chapter: int, page: int, language: str | None, pace: float):
        from app import page_engine

        book, self.ch = _book_and_chapter(book_id, chapter, page)
        self.book_id, self.chapter, self.page, self.pace = book_id, chapter, page, pace
        self.source = book.get("language", "en-IN")
        self.language = language or self.source
        if self.language not in models.NARRATOR_VOICES:
            raise ValueError(f"Language {self.language} is not supported yet.")
        self.segments = _page_segments(self.ch, page)
        self.units = _units(self.ch, self.segments)
        self.mood = page_engine.cached_mood(book_id, chapter, page)
        self.delivery = page_engine.narration_for(self.mood) if self.mood else None
        self.narrator = narrator_voice(book_id, chapter, page, self.language)
        self.context = contextvars.copy_context()

    def speakers(self, cast_: dict) -> list[str]:
        """The speaker of each clip, from the page's attribution."""
        found = cast_["segments"]
        if len(found) != len(self.segments):  # the page was attributed from a different split: narrate it
            return [NARRATOR] * len(self.units)
        return [found[u["segs"][0]]["speaker"] for u in self.units]

    def clip(self, index: int, speaker: str, voice: str) -> dict:
        u = self.units[index]
        text = sarvam.translate(u["text"], self.language, self.source) if self.language != self.source else u["text"]
        # the narrator follows the scene's mood; characters keep their own voice
        d = self.delivery if speaker == NARRATOR else None
        audio = [_tts(chunk, self.language, voice, self.pace, d) for chunk in sarvam.split_text(text, 1500)]
        return {"index": index, "speaker": speaker, "voice": voice, "text": text,
                "audio": audio[0] if len(audio) == 1 else _join_wavs(audio),
                "passage_start": u["passage_start"], "sentence": u["sentences"][0], "sentences": u["sentences"]}


def cast_audio(book_id: str, chapter: int, page: int, language: str | None = None, pace: float = 1.0) -> dict:
    """Ordered clips {speaker, voice, text, audio, passage_start, sentences} for a page, read by the full cast."""
    r = _Reading(book_id, chapter, page, language, pace)
    c = cast(book_id, chapter, page, r.language)
    voices = {**c["voices"], NARRATOR: r.narrator}
    speakers = r.speakers(c)

    def build(i: int) -> dict:
        return r.context.copy().run(r.clip, i, speakers[i], voices.get(speakers[i], r.narrator))

    with ThreadPoolExecutor(max_workers=TTS_WORKERS) as pool:
        clips = list(pool.map(build, range(len(r.units))))
    return {"chapter": chapter, "page": page, "language": r.language, "voices": voices, "clips": clips,
            "mood": r.mood, "delivery": r.delivery}


def cast_audio_stream(book_id: str, chapter: int, page: int, language: str | None = None,
                      pace: float = 1.0) -> Iterator[dict]:
    """The same clips one at a time, in order, ending with {"done"} or {"error", "status"}.

    Bad requests raise here, before anything is streamed. On a page not yet attributed, the opening narration
    (and an opening quote plainly tagged with a cast member) is read while sarvam-105b works out the rest.
    """
    return _stream(_Reading(book_id, chapter, page, language, pace))


def _stream(r: _Reading) -> Iterator[dict]:
    pool = ThreadPoolExecutor(max_workers=TTS_WORKERS)
    solver = ThreadPoolExecutor(max_workers=1)

    def submit(i: int, speaker: str, voice: str):
        return pool.submit(r.context.copy().run, r.clip, i, speaker, voice)

    try:
        data = _load(r.book_id)
        attributed = solver.submit(r.context.copy().run, cast, r.book_id, r.chapter, r.page, r.language)
        early = []
        if f"{r.chapter}:{r.page}" not in data["pages"]:
            known = {**data["voices"].get(r.language, {}), **r.context.copy().run(_overrides, data, r.language)}
            people = _people_cached(r.book_id, r.ch, r.page)
            for i, u in enumerate(r.units):
                preset = r.segments[u["segs"][0]].get("speaker")
                if not u["quote"]:
                    early.append(submit(i, NARRATOR, r.narrator))
                elif preset and (name := _canonical(preset, people)) in known:
                    early.append(submit(i, name, known[name]))
                elif name := _tagged(r.segments, u, list(known), people):
                    early.append(submit(i, name, known[name]))
                else:
                    break
        for f in early:
            yield f.result()
        c = attributed.result()
        voices = {**c["voices"], NARRATOR: r.narrator}
        speakers = r.speakers(c)
        rest = [submit(i, speakers[i], voices.get(speakers[i], r.narrator)) for i in range(len(early), len(r.units))]
        for f in rest:
            yield f.result()
        yield {"done": True, "total": len(r.units)}
    except sarvam.CreditsExhausted:
        yield {"error": "Sarvam credits have run out. Top up the account to continue.", "status": 402}
    except sarvam.SarvamError:
        log.exception("cast audio stream: Sarvam failed")
        yield {"error": "Couldn't prepare this. Try again in a moment.", "status": 502}
    except Exception:
        log.exception("cast audio stream failed")
        yield {"error": "Couldn't prepare this. Try again in a moment.", "status": 502}
    finally:  # also runs when the listener goes away
        pool.shutdown(wait=False, cancel_futures=True)
        solver.shutdown(wait=False)
