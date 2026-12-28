"""Voice and language tools (PRD 7.2, 7.9): narrator audition (2.2), sentence-timed narration (2.5),
code-switch dial (2.8), discuss in another language (2.13), book journal with Sarvam Dictate (2.19)
and voice commands (D1).
"""

from __future__ import annotations

import base64
import io
import re
import time
import wave

from app.sarvam.client import NOT_AFTER_SHORTENED
from app import brain as brain_mod
from app import cast as cast_mod
from app import page_engine
from app import reading as rd
from app import state
from app.sarvam import client as sarvam
from app.sarvam import models

DICTATE = getattr(models, "DICTATE", "dictate-v1")  # TODO: move to models.py (owned by the Sarvam module)


def _sarvam_error_ok(fn, *a, **k):
    try:
        return fn(*a, **k)
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        return None


# ---------- 2.2 Narrator audition ----------

def _audition_voices(language: str) -> list[dict]:
    narrator = models.NARRATOR_VOICES.get(language)
    if narrator is None:
        raise ValueError(f"Language {language} is not supported yet.")
    pool = cast_mod.VOICE_POOLS.get(language, {})
    picks = [{"voice": narrator, "label": "Classic narrator"}]
    female = next((v for v in pool.get("female", []) if v != narrator), None)
    male = next((v for v in pool.get("male", []) if v != narrator), None)
    if female:
        picks.append({"voice": female, "label": "Warm storyteller"})
    if male:
        picks.append({"voice": male, "label": "Deep storyteller"})
    for v in pool.get("female", []) + pool.get("male", []):  # top up to 3 when a pool is small
        if len(picks) >= 3:
            break
        if v not in {p["voice"] for p in picks}:
            picks.append({"voice": v, "label": "Another voice"})
    return picks[:3]


def _sample_text(b: dict, limit: int = 260) -> str:
    first = rd.story_start_chapter(b)
    out = ""
    for p in b["chapters"][first]["passages"]:
        for s in p["sentences"]:
            if s.startswith("[Illustration") or len(s) < 20:
                continue
            if len(out) + len(s) > limit and out:
                return out.strip()
            out += " " + s
    return out.strip()[:limit]


def audition(book_id: str, language: str | None = None) -> dict:
    """Three voices reading the book's opening lines; the reader picks one (stored per book and language)."""
    b = rd.book(book_id)
    language = language or b.get("language", "en-IN")
    text = cast_mod._speakable(_sample_text(b))
    if language != b.get("language", "en-IN"):
        text = sarvam.translate(text, language, b.get("language", "en-IN"))
    voices = []
    for v in _audition_voices(language):
        voices.append({**v, "audio": cast_mod._tts(text, language, v["voice"], 1.0)})
    genre = (b.get("genre") or {}).get("primary")
    chosen = rd.load(book_id).get("narrator", {}).get(language)
    return {"language": language, "text": text, "voices": voices, "chosen": chosen,
            "single_pov": genre not in ("fiction", "children", "poetry_plays"),
            "note": None if genre not in ("fiction", "children", "poetry_plays") else
            "This book uses the full cast for characters; your pick reads the narration."}


def choose_narrator(book_id: str, language: str, voice: str) -> dict:
    rd.book(book_id)
    allowed = {v["voice"] for v in _audition_voices(language)} | set(sum(cast_mod.VOICE_POOLS.get(language, {}).values(), []))
    if voice not in allowed:
        raise ValueError("That voice isn't available for this language.")
    rd.update(book_id, lambda s: s.setdefault("narrator", {}).__setitem__(language, voice))
    return {"language": language, "voice": voice}


def narrator_for(book_id: str, language: str, mood: str | None = None, taken: set[str] | tuple = ()) -> str:
    """The reader's pick; else a storytelling voice for the genre and mood that no character is using; else the default."""
    from app import your_voice

    mine = your_voice.narrator_voice()  # VC1: the requesting reader's own voice, only if they switched it on
    if mine:
        return mine
    chosen = rd.load(book_id).get("narrator", {}).get(language)
    if chosen:
        return chosen
    suited = cast_mod.genre_voices(rd.book(book_id), language, mood)
    return next((v for v in suited if v not in taken), models.NARRATOR_VOICES[language])


# ---------- 2.5 Sentence-timed narration ----------

SENT_SPLIT = re.compile(NOT_AFTER_SHORTENED + r"(?<=[.!?।॥])\s+")


def _wav_seconds(b64: str) -> float | None:
    try:
        raw = base64.b64decode(b64)
        with wave.open(io.BytesIO(raw)) as w:
            return w.getnframes() / float(w.getframerate())
    except Exception:
        return None


def _timed(sentences: list[str], seconds: float | None) -> list[tuple[float, float]]:
    """Spread the clip's duration over its sentences by length (plus a small pause per sentence)."""
    weights = [len(s) + 12 for s in sentences]
    total = sum(weights) or 1
    dur = seconds if seconds else total / 15.0
    out, t = [], 0.0
    for w in weights:
        d = dur * w / total
        out.append((round(t, 2), round(t + d, 2)))
        t += d
    return out


CLIP_CHARS = 1400


def narrate(book_id: str, chapter: int, page: int, language: str | None = None, pace: float = 1.0,
            mood: str | None = None, style: dict | None = None) -> dict:
    """Read a page aloud with the chosen narrator; each clip lists its sentences with start/end seconds
    and the book position, so the reader can highlight the sentence being spoken and tap to jump.

    Sentences are packed into clips of up to ~1400 characters (few Bulbul calls per page). In another
    language each passage is translated whole and its translated sentences are mapped back to the
    original positions proportionally (marked approximate).

    Delivery follows the scene: `mood` (else the page's annotated mood) picks pace, pitch, loudness and
    expressiveness; `style` overrides single params. The reader's own `pace` multiplies the mood's."""
    b = rd.book(book_id)
    mood = mood or page_engine.cached_mood(book_id, chapter, page)
    delivery = {**page_engine.narration_for(mood), **(style or {})}
    spoken_pace = round(max(0.5, min(2.0, pace * delivery["pace"])), 2)
    src_lang = b.get("language", "en-IN")
    language = language or src_lang
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    voice = narrator_for(book_id, language, mood)
    ch = rd.chapter(b, chapter)
    units: list[tuple[int, str]] = []  # (position, sentence as spoken in `language`)
    approximate = language != src_lang
    for p in rd.page_passages(ch, page):
        text = rd.passage_text(p)
        if text.startswith("[Illustration") or not text.strip():
            continue
        if not approximate:
            units.extend((p["start"] + i, rd.clean(s)) for i, s in enumerate(p["sentences"]))
        else:
            translated = sarvam.translate(cast_mod._speakable(rd.clean(text)), language, src_lang)
            tr = [s for s in SENT_SPLIT.split(translated) if s.strip()] or [translated]
            n = len(p["sentences"])
            units.extend((p["start"] + min(n - 1, i * n // len(tr)), s) for i, s in enumerate(tr))
    groups: list[list[tuple[int, str]]] = [[]]
    for u in units:
        if groups[-1] and sum(len(x[1]) for x in groups[-1]) + len(u[1]) > CLIP_CHARS:
            groups.append([])
        groups[-1].append(u)
    clips = []
    for g in groups:
        if not g:
            continue
        spoken = [cast_mod._speakable(s) for _, s in g]
        audio = sarvam.speak_one(" ".join(spoken)[:2400], language, voice, spoken_pace, delivery["pitch"],
                                 delivery["loudness"], delivery["temperature"])
        secs = _wav_seconds(audio)
        clips.append({"audio": audio, "seconds": secs, "approximate": approximate, "sentences": [
            {"position": pos, "text": s, "start_s": a, "end_s": z} for (pos, s), (a, z) in zip(g, _timed(spoken, secs))]})
    return {"chapter": chapter, "page": page, "language": language, "voice": voice, "pace": pace, "mood": mood, "style": delivery["style"], "clips": clips}



# ---------- 2.8 Code-switch dial ----------

LEVELS = {20: "dialogue", 60: "most paragraphs", 100: "everything"}


def codeswitch(book_id: str, chapter: int, page: int, level: int, language: str) -> dict:
    """20 = only dialogue in the weaker language; 60 = three of every five paragraphs; 100 = the whole page."""
    if level not in LEVELS:
        raise ValueError("level must be 20, 60 or 100")
    b = rd.book(book_id)
    src_lang = b.get("language", "en-IN")
    if language == src_lang:
        raise ValueError("Pick a language different from the book's own.")
    ch = rd.chapter(b, chapter)
    out = []
    translated_chars = total_chars = 0
    carry = False
    rd.page_passages(ch, page)  # validates the page
    for idx in ch["pages"][page]:
        p = ch["passages"][idx]
        text = rd.passage_text(p)
        total_chars += len(text)
        if text.startswith("[Illustration"):
            out.append({"start": p["start"], "segments": [{"text": text, "translated": False}]})
            continue
        if level == 100 or (level == 60 and idx % 5 in (0, 1, 3)):
            t = sarvam.translate(text, language, src_lang)
            translated_chars += len(text)
            out.append({"start": p["start"], "segments": [{"text": t, "translated": True, "original": text}]})
            continue
        if level == 20:
            spans, carry = cast_mod._split_quotes(text, carry)
            segs = []
            for s in spans:
                if s["quote"] and len(s["text"].strip("“”\" ")) > 1:
                    segs.append({"text": sarvam.translate(s["text"], language, src_lang), "translated": True, "original": s["text"]})
                    translated_chars += len(s["text"])
                else:
                    segs.append({"text": s["text"], "translated": False})
            out.append({"start": p["start"], "segments": segs})
            continue
        out.append({"start": p["start"], "segments": [{"text": text, "translated": False}]})
    return {"chapter": chapter, "page": page, "level": level, "describes": LEVELS[level], "language": language,
            "source_language": src_lang, "translated_share": round(translated_chars / max(total_chars, 1), 2),
            "passages": out}


# ---------- 2.13 Discuss in another language ----------

def _ensure_language(text: str, language: str) -> tuple[str, bool]:
    """If 105B answered in the wrong language, translate the answer (Sarvam Translate)."""
    if not text or rd.language_matches(text, language):
        return text, False
    script, _ = rd.script_of(text)
    source = "hi-IN" if script == "deva" else rd.SCRIPT_LANG.get(script, "en-IN")
    if source == language:
        return text, False
    out = _sarvam_error_ok(sarvam.translate, text, language, source)
    return (out, True) if out else (text, False)


def ask_in(book_id: str, question: str, position: int, help_level: str = "companion", language: str = "en-IN") -> dict:
    from app import companion
    from app.reading_follow import resolve_nicknames

    q, used = resolve_nicknames(book_id, question, position)
    out = companion.ask(book_id, q, position, help_level, language)
    out["text"], fixed = _ensure_language(out.get("text", ""), language)
    out.update(language=language, translated_after=fixed, nicknames_used=used)
    return out


def talk_in(book_id: str, character: str, message: str, position: int, history: list[dict], language: str,
            speak: bool = True) -> dict:
    from app import companion
    from app.reading_follow import resolve_character, resolve_nicknames

    real = resolve_character(book_id, character)
    msg, used = resolve_nicknames(book_id, message, position)
    out = companion.talk(book_id, real, msg, position, history, language, speak=speak)
    reply, fixed = _ensure_language(out.get("reply", ""), language)
    if fixed:
        out["reply"] = reply
        out["audios"] = _sarvam_error_ok(sarvam.speak, reply, language) or [] if speak and language in models.NARRATOR_VOICES else []
    out.update(character=real, language=language, translated_after=fixed, nicknames_used=used)
    return out


def _detected(stt: dict, fallback: str) -> str:
    lang = stt.get("language") or ""
    return lang if lang in models.NARRATOR_VOICES else fallback


def voice_ask(book_id: str, audio: bytes, filename: str, position: int, help_level: str = "companion",
              reply_language: str | None = None, speak: bool = True) -> dict:
    """Speak a question in any language: Saaras detects it, the answer comes back in that language (text + voice)."""
    stt = sarvam.transcribe(audio, filename, "unknown")
    text = (stt.get("text") or "").strip()
    if not text:
        raise ValueError("Didn't catch that. Hold the button and speak a little longer.")
    lang = reply_language or _detected(stt, "en-IN")
    out = ask_in(book_id, text, position, help_level, lang)
    out["heard"] = {"text": text, "language": stt.get("language")}
    out["audios"] = (_sarvam_error_ok(sarvam.speak, out["text"][:2400], lang) or []) if speak and lang in models.NARRATOR_VOICES else []
    return out


# ---------- 2.19 Book journal (Sarvam Dictate) ----------

def _dictate(audio: bytes, filename: str, language: str, reference: str, title: str) -> dict:
    from sarvamai.types.dictate_context import DictateContext

    def call() -> dict:
        r = sarvam._get_client().dictate.transcribe(
            file=(filename, audio), model=DICTATE, language_code=language or "auto",
            context=DictateContext(text=f"A reader's spoken journal note about the book {title}.", reference=reference[:50000] or None),
        )
        return {"text": r.text, "transcript": r.transcript, "language": r.language_code, "degraded": r.degraded}

    return sarvam._with_retry(call)


def add_journal(book_id: str, position: int, audio: bytes | None = None, filename: str = "note.webm",
                text: str | None = None, language: str = "auto") -> dict:
    b = rd.book(book_id)
    loc = rd.locate(b, position)
    entry = {"id": state.new_id(), "position": position, "chapter": loc["chapter"],
             "chapter_title": b["chapters"][loc["chapter"]]["title"], "at": time.time(), "has_audio": False}
    if audio:
        v = brain_mod.view(book_id, position) if b.get("brain") else {"people": [], "places": []}
        reference = "\n".join([p["name"] for p in v["people"]] + [p["name"] for p in v["places"]] + [b["title"], b.get("author") or ""])
        try:
            d = _dictate(audio, filename, language, reference, b["title"])
            entry.update(text=d["text"], transcript=d["transcript"], language=d["language"], engine="dictate-v1",
                         degraded=d.get("degraded"))
        except sarvam.CreditsExhausted:
            raise
        except Exception as e:  # Dictate unavailable: fall back to Saaras
            stt = sarvam.transcribe(audio, filename, "unknown" if language == "auto" else language)
            entry.update(text=stt["text"], transcript=stt["text"], language=stt.get("language"), engine="saaras:v4",
                         fallback_reason=str(e)[:200])
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "webm"
        (rd.media_dir(book_id) / f"journal-{entry['id']}.{ext if ext.isalnum() else 'webm'}").write_bytes(audio)
        entry["has_audio"], entry["audio_ext"] = True, ext if ext.isalnum() else "webm"
    elif text and text.strip():
        entry.update(text=text.strip(), transcript=text.strip(), language=None if language == "auto" else language, engine="typed")
    else:
        raise ValueError("Record a note or type one.")
    if not (entry.get("text") or "").strip():
        raise ValueError("Didn't catch any words. Try again a little closer to the mic.")
    rd.update(book_id, lambda s: s.setdefault("journal", []).append(entry))
    return entry


def journal(book_id: str, position: int | None = None) -> dict:
    rd.book(book_id)
    s = rd.load(book_id)
    entries = s.get("journal", [])
    if position is not None:
        entries = [e for e in entries if e["position"] <= position]
    return {"entries": entries, "summary": s.get("journal_summary")}


def journal_audio_path(book_id: str, entry_id: str):
    for e in rd.load(book_id).get("journal", []):
        if e["id"] == entry_id and e.get("has_audio"):
            p = rd.media_dir(book_id) / f"journal-{entry_id}.{e.get('audio_ext', 'webm')}"
            return p if p.exists() else None
    return None


def journal_summary(book_id: str, language: str | None = None) -> dict:
    """A personal summary in the reader's own words, built only from their notes."""
    b = rd.book(book_id)
    entries = rd.load(book_id).get("journal", [])
    if not entries:
        raise ValueError("No journal notes yet. Record one at the end of a chapter.")
    langs = [e.get("language") for e in entries if e.get("language")]
    language = language or (max(set(langs), key=langs.count) if langs else "en-IN")
    notes = "\n".join(f"[{e['chapter_title']}] {e['text']}" for e in entries)
    data = sarvam.chat_json(
        f"Turn a reader's own journal notes about \"{b['title']}\" into their personal summary, in first person, in THEIR words: "
        "keep their phrases and opinions, order them by chapter, join them into flowing short paragraphs. Do not add plot facts, "
        "names or quotes that are not in the notes. Do not judge. If notes are in different languages, write the whole summary "
        "in the target language, translating their words faithfully. "
        f"Write in the language with code {language}. Reply JSON: {{\"summary\": str}}",
        notes[:12000], max_tokens=4000)
    summary = {"text": data.get("summary", ""), "language": language, "notes": len(entries), "at": time.time()}
    rd.update(book_id, lambda s: s.__setitem__("journal_summary", summary))
    return summary


# ---------- D1 Voice commands ----------

LANG_ALIASES = {
    "english": "en-IN", "hindi": "hi-IN", "tamil": "ta-IN", "telugu": "te-IN", "kannada": "kn-IN", "marathi": "mr-IN",
    "punjabi": "pa-IN", "bengali": "bn-IN", "bangla": "bn-IN", "gujarati": "gu-IN",
    "हिंदी": "hi-IN", "हिन्दी": "hi-IN", "தமிழ்": "ta-IN", "తెలుగు": "te-IN", "ಕನ್ನಡ": "kn-IN", "मराठी": "mr-IN",
    "ਪੰਜਾਬੀ": "pa-IN", "বাংলা": "bn-IN", "ગુજરાતી": "gu-IN", "अंग्रेज़ी": "en-IN", "अंग्रेजी": "en-IN",
}
INTENTS = ["who_is", "next_page", "prev_page", "rewind_to", "translate", "read_aloud", "pause", "faster", "slower",
           "pin", "ask", "open_brain", "recap"]

COMMAND_SYSTEM = """You turn a reader's spoken command in a reading app into one intent. The reader may speak English, Hindi,
Hinglish or any Indian language. Intents:
who_is (args.name: person asked about, or null for "who is this"), next_page, prev_page,
rewind_to (args.query: the moment to go back to, e.g. "when she found the letter"), translate (args.language: language name in English),
read_aloud, pause, faster, slower, pin (args.question: the question to keep), open_brain (the Story map, also called brain or book brain), recap (a "what happened so far" request),
ask (any other question about the book; args.question).
Reply JSON: {"intent": str, "args": {...}}"""


def _lang_code(name: str | None) -> str | None:
    if not name:
        return None
    n = name.strip().lower()
    if n in models.NARRATOR_VOICES:
        return n
    return LANG_ALIASES.get(n) or next((v for k, v in LANG_ALIASES.items() if k in n), None)


def _fast_intent(text: str) -> dict | None:
    t = text.lower().strip(" .!?।")
    m = re.match(r"^(?:go back|take me back|rewind)(?: to)?(?: (?:when|where|the part where|the bit where))\s+(.+)$", t)
    if m:
        return {"intent": "rewind_to", "args": {"query": m.group(1)}}
    if re.fullmatch(r"(next( page)?|turn( the)? page|aage|agla( page| panna)?|अगला( पेज| पन्ना)?|आगे)", t):
        return {"intent": "next_page", "args": {}}
    if re.fullmatch(r"(go back|back|previous( page)?|last page|peeche|pichla( page| panna)?|पिछला( पेज| पन्ना)?|पीछे)", t):
        return {"intent": "prev_page", "args": {}}
    if re.fullmatch(r"(pause|stop|ruko|bas|रुको|बस)", t):
        return {"intent": "pause", "args": {}}
    if re.fullmatch(r"(play|read( it)?( aloud| to me)?|resume|padho|suno|पढ़ो|सुनाओ)", t):
        return {"intent": "read_aloud", "args": {}}
    if re.fullmatch(r"(faster|speed up|tez|तेज़?)", t):
        return {"intent": "faster", "args": {}}
    if re.fullmatch(r"(slower|slow down|dheere|धीरे)", t):
        return {"intent": "slower", "args": {}}
    if re.fullmatch(r"(who is (this|he|she|that)|who'?s (this|that)|ye kaun hai|yeh kaun hai|कौन है( ये| यह)?|ये कौन है)", t):
        return {"intent": "who_is", "args": {"name": None}}
    m = re.match(r"^translate(?: (?:this|it|the page))?(?: (?:to|into|in))?\s*(\S+)?$", t)
    if m:
        return {"intent": "translate", "args": {"language": m.group(1)}}
    return None


def _who_on_page(book_id: str, b: dict, position: int, name: str | None) -> dict:
    from app.reading_follow import resolve_character

    v = brain_mod.view(book_id, position)
    people = v["people"]
    if name:
        real = resolve_character(book_id, name).lower()
        hit = next((p for p in people if p["name"].lower() == real or real in p["name"].lower()
                    or any(real == str(a).lower() for a in (p["aliases"] if isinstance(p["aliases"], list) else [p["aliases"]]))), None)
        if not hit:
            return {"people": [], "say": f"You haven't met {name} yet."}
        return {"people": [{"name": hit["name"], "about": hit["about"]}], "say": f"{hit['name']}: {hit['about']}"}
    loc = rd.locate(b, position)
    page_txt = rd.page_text(b["chapters"][loc["chapter"]], loc["page"]).lower()
    present = []
    for p in people:
        keys = [p["name"]] + (p["aliases"] if isinstance(p["aliases"], list) else [p["aliases"]])
        keys += [w for w in p["name"].replace("Mr. ", "").replace("Mrs. ", "").replace("Miss ", "").split() if len(w) > 3][-1:]
        idx = [page_txt.find(str(k).lower()) for k in keys if k and len(str(k)) > 2]
        idx = [i for i in idx if i >= 0]
        if idx:
            present.append((min(idx), p))
    present.sort(key=lambda x: x[0])
    cards = [{"name": p["name"], "about": p["about"]} for _, p in present[:4]]
    if not cards:
        return {"people": [], "say": "No one you've met is named on this page."}
    return {"people": cards, "say": "; ".join(f"{c['name']}: {c['about']}" for c in cards[:2])}


def command(book_id: str, text: str, position: int, chapter: int | None = None, page: int | None = None) -> dict:
    """D1: 'who is this', 'go back', 'translate to Tamil', 'next page'... → one intent (+ result when the server can act)."""
    b = rd.book(book_id)
    text = text.strip()
    if not text:
        raise ValueError("Say a command, like “who is this?” or “next page”.")
    parsed = _fast_intent(text)
    source = "rule"
    if parsed is None:
        data = sarvam.chat_json(COMMAND_SYSTEM, text, max_tokens=600)
        intent = data.get("intent") if data.get("intent") in INTENTS else "ask"
        parsed = {"intent": intent, "args": data.get("args") if isinstance(data.get("args"), dict) else {}}
        source = "sarvam-105b"
    intent, args = parsed["intent"], parsed["args"]
    out: dict = {"intent": intent, "args": args, "heard": text, "parsed_by": source}
    if intent == "who_is":
        out["result"] = _who_on_page(book_id, b, position, args.get("name"))
        out["say"] = out["result"]["say"]
    elif intent == "translate":
        code = _lang_code(args.get("language"))
        out["args"]["language_code"] = code
        out["say"] = None if code else "Which language? Say “translate to Tamil”, for example."
    elif intent == "rewind_to" and args.get("query"):
        from app.reading_follow import rewind
        out["result"] = rewind(book_id, args["query"], position)
        out["say"] = out["result"].get("message")
    elif intent in ("ask", "pin") and not args.get("question"):
        out["args"]["question"] = text
    return out


def voice_command(book_id: str, audio: bytes, filename: str, position: int, chapter: int | None = None,
                  page: int | None = None) -> dict:
    stt = sarvam.transcribe(audio, filename, "unknown")
    return {**command(book_id, stt.get("text") or "", position, chapter, page), "language": stt.get("language")}
