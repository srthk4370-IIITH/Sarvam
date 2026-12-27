"""Characters remember you (CR1), teach-back, and the turn-based character call (V2).

Memories live in the state sidecar under "talk_memory": {character: [{id, at, position, said, summary}]}.
Only memories made at or before the reader's current position are ever shown or given to a model.
"""

from __future__ import annotations

import contextvars
import logging
import threading
import time

from app import brain as brain_mod
from app import companion, define, memory, reader_model, search, state, store
from app.sarvam import client as sarvam
from app.sarvam import models

log = logging.getLogger(__name__)

KEEP = 50  # per character
IN_PROMPT = 5


def memories(book_id: str, character: str, position: int | None = None) -> list[dict]:
    """Oldest first. `character` is the canonical name."""
    items = state.load(book_id).get("talk_memory", {}).get(character.lower(), [])
    return [m for m in items if position is None or m["position"] <= position]


def remember(book_id: str, character: str, position: int, said: str) -> None:
    """Keep a one-line note of what the reader said. Stored at once; sarvam-105b tidies it in the background."""
    if not reader_model.tracking_allowed():  # PRD 4.3: nothing behavioural for under-18s
        return
    key = character.lower()
    short = " ".join(said.split())
    if memory.about_self(short) and memory.sensitive_words(short):  # never keep sensitive things about them
        return
    entry = {"id": state.new_id(), "at": time.time(), "position": position, "said": short[:500],
             "summary": f'said: "{short[:160]}"'}

    def add(s: dict) -> None:
        items = s.setdefault("talk_memory", {}).setdefault(key, [])
        items.append(entry)
        del items[:-KEEP]

    state.update(book_id, add)

    def tidy() -> None:
        try:
            line = str(sarvam.chat_json(
                "A reader said something to a book character. Write ONE short line recording what the reader asked or said, "
                "starting with a past-tense verb and addressing the character as 'you', e.g. 'asked why you refused to dance'. "
                "Use only the reader's words: add no facts. Write in English. Reply JSON: {\"summary\": str}",
                f"Character: {character}\nReader: {short[:500]}", max_tokens=2000).get("summary") or "").strip()
        except sarvam.SarvamError:
            log.warning("memory summary failed", exc_info=True)
            return
        if not line:
            return

        def put(s: dict) -> None:
            for m in s.get("talk_memory", {}).get(key, []):
                if m["id"] == entry["id"]:
                    m["summary"] = line[:200]

        state.update(book_id, put)

    threading.Thread(target=contextvars.copy_context().run, args=(tidy,), daemon=True).start()


def _person(book_id: str, character: str, position: int) -> tuple[dict, dict]:
    from app.reading_follow import resolve_character

    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    person = companion.known_person(book_id, resolve_character(book_id, character), position)
    if person is None:
        raise LookupError("You haven't met this character yet.")
    return book, person


def list_memory(book_id: str, character: str, position: int | None = None) -> dict:
    from app.reading_follow import resolve_character

    if store.get_book(book_id) is None:
        raise KeyError(book_id)
    name = resolve_character(book_id, character)
    if position is not None:
        person = companion.known_person(book_id, name, position)
        name = person["name"] if person else name
    return {"character": name,
            "memories": [{k: m[k] for k in ("id", "at", "position", "summary")}
                         for m in reversed(memories(book_id, name, position))]}


def _speak(book_id: str, person: dict, text: str, language: str) -> tuple[list[str], str | None]:
    """Bulbul in the character's cast voice. The text still stands if the voice fails."""
    if not text or language not in models.NARRATOR_VOICES:
        return [], None
    from app import cast

    name = person["name"]
    voice = cast.voices_for(book_id, [name], language, {name: person.get("about", "")}).get(name)
    try:
        return sarvam.speak(text, language, speaker=voice), voice
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        log.warning("character voice failed", exc_info=True)
        return [], voice


def _passage(d: dict) -> dict:
    return {"position": d["position"], "chapter": d["chapter"], "page": d["page"], "text": d["text"][:600]}


def _candidates(book: dict, position: int, person: dict, topics: list[str]) -> list[dict]:
    """Read passages to ask about: ones matching what was discussed, then recent ones naming the character."""
    found: dict[int, dict] = {}
    docs = {d["position"]: d for d in search.readable(book, position)}
    for t in topics[-3:]:
        for h in search.search(book, position, f"{person['name']} {t}", k=3):
            if h["position"] in docs:
                found[h["position"]] = docs[h["position"]]
    parts = [w for w in [person["name"], *person.get("aliases", [])] if w]
    named = [d for d in docs.values() if any(n in d["text"] for n in parts)]
    for d in named[-4:]:
        found.setdefault(d["position"], d)
    return list(found.values())[:10] or list(docs.values())[-4:]


def teachback(book_id: str, character: str, position: int, language: str = "en-IN") -> dict:
    language = sarvam.reply_language(language)
    book, person = _person(book_id, character, position)
    name = person["name"]
    talked = [m["said"] for m in memories(book_id, name, position)][-IN_PROMPT:]
    pool = [d for d in _candidates(book, position, person, talked) if len(d["text"]) >= 120]
    if not pool:
        raise LookupError("Read a little further first.")
    listing = "\n\n".join(f"[{i}] {d['text'][:700]}" for i, d in enumerate(pool))
    asked = state.load(book_id).get("teachback_asked", {}).get(name.lower(), [])[-5:]
    question, source = "", None
    for _ in range(3):
        data = sarvam.chat_json(
            f'You ARE {name} from "{book["title"]}". Ask the reader ONE short question, in your own voice, to see whether '
            "they remember or understood something in ONE of the passages (what the reader has read). If the reader "
            "discussed something with you, you may ask about a related detail and mention that they asked, but NEVER hand "
            "their own question back to them. The answer must be stated in that one passage. Do not give the answer away, "
            "do not use outside knowledge, do not hint at later events, and do not repeat an earlier question. Never say "
            "'the passage' or 'the text': ask as someone who was there or heard of it. "
            f"Write in the language with code {language}. Reply JSON: {{\"index\": int (the passage holding the answer), "
            "\"question\": str}",
            f"Reader discussed: {'; '.join(talked) or 'nothing yet'}\nEarlier questions: {'; '.join(asked) or 'none'}\n\n{listing}",
            cache=False,
        )
        question = str(data.get("question") or "").strip()
        i = data.get("index")
        if not question or not isinstance(i, int) or not 0 <= i < len(pool) or define.future_names(book, position, question):
            continue
        answerable, _p = sarvam.is_yes({"passage": pool[i]["text"][:2500], "question": question},
                                       "Is the answer to the question clearly stated in the passage?", threshold=0.6)
        if answerable:
            source = pool[i]
            break
    if source is None:
        raise sarvam.SarvamError("Couldn't think of a question. Try again.")

    def keep(s: dict) -> None:
        s.setdefault("teachback", {})[name.lower()] = {"question": question, "source": source["position"]}
        items = s.setdefault("teachback_asked", {}).setdefault(name.lower(), [])
        items.append(question)
        del items[:-10]

    state.update(book_id, keep)
    audios, voice = _speak(book_id, person, question, language)
    return {"character": name, "question": question, "audios": audios, "voice": voice, "language": language}


def teachback_answer(book_id: str, character: str, question: str, answer: str, position: int,
                     language: str = "en-IN") -> dict:
    language = sarvam.reply_language(language)
    book, person = _person(book_id, character, position)
    name = person["name"]
    docs = {d["position"]: d for d in search.readable(book, position)}
    pending = state.load(book_id).get("teachback", {}).get(name.lower()) or {}
    source = docs.get(pending.get("source")) if pending.get("question") == question.strip() else None
    if source is None:  # reader rewound, or a question we didn't keep
        hits = search.search(book, position, question, k=1)
        source = docs.get(hits[0]["position"]) if hits else None
    if source is None:
        raise LookupError("Couldn't find that in what you've read.")
    after = [d for p, d in sorted(docs.items()) if p > source["position"]][:2]  # the answer often runs on
    context = "\n".join(d["text"] for d in [source, *after])[:3500]
    score = sarvam.decide(
        {"passage": context, "question": question, "reader_answer": answer},
        {"q": {"type": "score", "instructions": "Judged only against the passage, how right is the reader's answer to the question?",
               "criteria": ["wrong", "mostly wrong", "partly right", "mostly right", "fully right"]}},
    )["q"]
    correct = float(score.get("score", 0)) >= 2.5
    data = sarvam.chat_json(
        f'You ARE {name} from "{book["title"]}". You asked the reader a question and their answer was judged '
        f"{'RIGHT' if correct else 'NOT QUITE RIGHT'}. Reply in character in 1-2 sentences: "
        f"{'confirm it warmly' if correct else 'kindly set them straight'}, using only the passage. Never say 'the passage' or 'the text'. Never mention later "
        f"events. You are speaking TO the reader ('you' means the reader, 'I' means yourself). Write in the language with code {language}. Reply JSON: {{\"reply\": str}}",
        f"Passage: {context}\nQuestion: {question}\nReader's answer: {answer}",
    )
    reply = str(data.get("reply") or "").strip()
    if not reply or define.future_names(book, position, reply, f"{question} {answer}"):
        reply = "Yes, that is it." if correct else "Not quite. Look at this part once more."
    remember(book_id, name, position, f"I answered your question '{question[:120]}' with: {answer[:200]}")
    audios, voice = _speak(book_id, person, reply, language)
    return {"character": name, "correct": correct, "reply": reply, "audios": audios, "voice": voice,
            "source": _passage(source), "language": language}


def call(book_id: str, audio: bytes, filename: str, character: str, position: int, language: str,
         history: list[dict]) -> dict:
    """One turn of a call: Saaras hears, the character answers with its memories, Bulbul speaks in its cast voice."""
    from app import reading_voice

    if store.get_book(book_id) is None:
        raise KeyError(book_id)
    stt = sarvam.transcribe(audio, filename, language or "unknown")
    heard = (stt.get("text") or "").strip()
    if not heard:
        raise ValueError("Didn't catch that. Hold the button and speak a little longer.")
    if language not in models.NARRATOR_VOICES:
        language = stt.get("language") if stt.get("language") in models.NARRATOR_VOICES else "en-IN"
    language = sarvam.reply_language(language)
    out = reading_voice.talk_in(book_id, character, heard[:1000], position, history, language, speak=False)
    person = companion.known_person(book_id, out["character"], position)
    name = person["name"] if person else out["character"]
    audios, voice = _speak(book_id, person or {"name": name}, out["reply"], language)
    return {"heard": heard, "reply": out["reply"], "audios": audios, "refused_spoiler": out["refused_spoiler"],
            "character": name, "voice": voice, "language": language,
            "noted": out.get("noted", [])}
