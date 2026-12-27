"""The hooks (PRD 2.9-2.11, 2.20) and scene mood (F2).

- Sealed envelopes: the reader predicts at a chapter break; the envelope opens when the Brain
  marks that question resolved at or before the reader's position (pretesting + hypercorrection).
- Hmm pins: reader-owned questions; answered when a later chapter resolves them.
- Echo hooks: at a chapter end, recall an earlier moment that matters in the next chapter.
- Previously in: recap of what has been read, or "tell me first" with gaps filled.
- Mood: Prism picks the scene mood for ambient music.
"""

from __future__ import annotations

import time

from app import brain as brain_mod
from app import reader_model, search, state, store, user_state
from app.sarvam import client as sarvam

MOODS = {
    "calm": "peaceful, everyday, gentle or reflective",
    "tense": "suspense, conflict, danger, argument or anxiety",
    "sad": "grief, loss, regret or loneliness",
    "joyful": "happiness, humour, celebration, romance going well",
    "mysterious": "secrets, the unknown, eerie or puzzling",
}


def _book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    return b


def _chapter_text(ch: dict, limit: int = 12000) -> str:
    return "\n".join(" ".join(p["sentences"]) for p in ch["passages"])[:limit]


# ---------- Sealed envelopes ----------

def suggest_prediction(book_id: str, chapter: int) -> dict:
    """A prediction prompt for this chapter break, drawn from the Brain's open questions."""
    brain_mod.build(book_id, chapter)
    book = _book(book_id)
    pos = book["chapters"][chapter]["end"]
    v = brain_mod.view(book_id, pos)
    taken = {e["question"] for e in state.load(book_id)["envelopes"]}
    open_q = [t for t in v["threads"] if not t["resolved"] and t["question"] not in taken]
    if not open_q:
        return {"question": None}
    recent = [t["question"] for t in open_q[-8:]]
    i, why = reader_model.best_match(book_id, pos, recent)  # what this reader wonders about, else the newest
    return {"question": recent[i] if i is not None else recent[-1], "why": why}


def create_envelope(book_id: str, question: str, guess: str, confidence: float, position: int) -> dict:
    env = {"id": state.new_id(), "question": question, "guess": guess, "confidence": max(0.0, min(1.0, confidence)),
           "position": position, "status": "sealed", "at": time.time()}
    state.update(book_id, lambda s: s["envelopes"].append(env))
    reader_model.record(book_id, "seal", position, question=question, text=guess)
    return env


def _resolved_at(book: dict, question: str) -> int | None:
    for t in book.get("brain", {}).get("threads", []):
        if t["question"].strip().lower() == question.strip().lower():
            return t.get("resolved_pos")
    return None


def list_envelopes(book_id: str, position: int) -> list[dict]:
    book = _book(book_id)
    brain_mod.build(book_id, search.locate(book, position)["chapter"])
    book = _book(book_id)
    envs = state.load(book_id)["envelopes"]
    changed = False
    for e in envs:
        if e["status"] == "sealed":
            r = _resolved_at(book, e["question"])
            if r is not None and r <= position:
                e.update(_open(book, e, r))
                changed = True
    if changed:
        state.update(book_id, lambda s: s.__setitem__("envelopes", envs))
    return [e for e in envs if e["position"] <= position]


def _open(book: dict, env: dict, resolved_pos: int) -> dict:
    """Crack the seal: what happened, and how close was the guess (Prism score)."""
    loc = search.locate(book, resolved_pos)
    ch = book["chapters"][loc["chapter"]]
    data = sarvam.chat_json(
        "You check a reader's prediction against a book chapter. Use only the chapter text. Reply JSON: {\"outcome\": str (1-2 sentences: what actually happened, answering the question)}",
        f"Question: {env['question']}\nChapter:\n{_chapter_text(ch)}",
    )
    outcome = data.get("outcome", "")
    score = sarvam.decide(
        {"question": env["question"], "prediction": env["guess"], "what_happened": outcome},
        {"q": {"type": "score", "instructions": "How close was the prediction to what happened?",
               "criteria": ["completely wrong", "mostly wrong", "partly right", "mostly right", "exactly right"]}},
    )["q"]
    level = float(score.get("score", 0))  # Prism scores run 0..(criteria - 1): here 0..4
    return {"status": "opened", "outcome": outcome, "closeness": round(level / 4, 2),
            "correct": level >= 2.5, "opened_at": resolved_pos}


# ---------- Hmm pins ----------

def create_pin(book_id: str, question: str, position: int) -> dict:
    pin = {"id": state.new_id(), "question": question, "position": position, "answered": False, "answer_position": None, "at": time.time()}
    state.update(book_id, lambda s: s["pins"].append(pin))
    reader_model.record(book_id, "pin", position, text=question)
    return pin


def list_pins(book_id: str, position: int) -> list[dict]:
    book = _book(book_id)
    brain_mod.build(book_id, search.locate(book, position)["chapter"])
    pins = state.load(book_id)["pins"]
    out = []
    for p in pins:
        view = dict(p)
        if p.get("answer_position") is not None and p["answer_position"] <= position:
            view["answered"] = True
        else:
            view["answered"] = False
            view["answer_position"] = None  # never reveal where the answer is
        out.append(view)
    return out


def resolve_pins(book_id: str, chapter_index: int, chapter_end: int, chapter_text: str) -> None:
    """Called by the Brain after each chapter: does this chapter answer any open pin? (Prism)"""
    for uid in store.sidecar_users(book_id, "state"):  # everyone's pins: this often runs in the background
        with user_state.as_user(uid):
            _resolve_pins(book_id, chapter_end, chapter_text)


def _resolve_pins(book_id: str, chapter_end: int, chapter_text: str) -> None:
    pins = state.load(book_id)["pins"]
    open_pins = [p for p in pins if p.get("answer_position") is None]
    if not open_pins:
        return
    answers = sarvam.decide(
        chapter_text[:20000],
        {p["id"]: {"type": "noul", "instructions": f"Does this chapter clearly answer the question: {p['question']}"} for p in open_pins},
    )

    def apply(s: dict) -> None:
        for p in s["pins"]:
            a = answers.get(p["id"])
            if a and float(a.get("noul", 0)) >= 0.7 and p.get("answer_position") is None:
                p["answer_position"] = chapter_end
    state.update(book_id, apply)


# ---------- Echo hooks ----------

def echo(book_id: str, chapter: int) -> dict:
    """At the end of `chapter`, pick an earlier moment that matters in the next chapter."""
    book = _book(book_id)
    brain_mod.build(book_id, chapter)
    cached = state.load(book_id)["echoes"].get(str(chapter))
    if cached:
        return cached
    book = _book(book_id)
    if chapter + 1 >= len(book["chapters"]):
        return {"prompt": None, "about_chapter": None}
    earlier = [e for e in book.get("brain", {}).get("events", []) if e["chapter"] < chapter]
    if not earlier:
        return {"prompt": None, "about_chapter": None}
    listing = "\n".join(f"{i}. (chapter {e['chapter']}) {e['summary']}" for i, e in enumerate(earlier[-25:]))
    data = sarvam.chat_json(
        "You write one memory prompt for a reader at the end of a chapter. From the EARLIER EVENTS list, pick the one that "
        "matters most in the NEXT CHAPTER. Write a warm question asking the reader to recall that earlier event, e.g. "
        "'Something from chapter 2 is about to matter. Do you remember what happened at the ball?'. "
        "NEVER reveal anything from the next chapter. Reply JSON: {\"index\": int, \"prompt\": str}"
        + reader_model.focus_hint(book_id, book["chapters"][chapter]["end"] - 1),
        f"EARLIER EVENTS:\n{listing}\n\nNEXT CHAPTER (secret, never reveal):\n{_chapter_text(book['chapters'][chapter + 1], 8000)}",
    )
    idx = data.get("index")
    pool = earlier[-25:]
    if not isinstance(idx, int) or not 0 <= idx < len(pool):
        return {"prompt": None, "about_chapter": None}
    result = {"prompt": data.get("prompt"), "about_chapter": pool[idx]["chapter"], "event": pool[idx]["summary"]}
    state.update(book_id, lambda s: s["echoes"].__setitem__(str(chapter), result))
    return {k: result[k] for k in ("prompt", "about_chapter")}


def echo_answer(book_id: str, chapter: int, answer: str) -> dict:
    e = state.load(book_id)["echoes"].get(str(chapter))
    if not e:
        return {"feedback": "Thanks! Keep reading."}
    score = sarvam.decide(
        {"event": e["event"], "reader_recall": answer},
        {"q": {"type": "score", "instructions": "How well does the reader's recall match the event?",
               "criteria": ["not at all", "a little", "partly", "mostly", "fully"]}},
    )["q"]
    level = float(score.get("score", 0))
    if level >= 3:
        fb = f"Spot on. Keep that in mind: {e['event']}"
    elif level >= 1.5:
        fb = f"Close. Here's the bit that matters: {e['event']}"
    else:
        fb = f"Here's what happened: {e['event']} Watch for it."
    state.update(book_id, lambda s: s["echoes"][str(chapter)].__setitem__("reader_answer", answer))
    reader_model.record(book_id, "ponder_answer", _book(book_id)["chapters"][chapter]["end"] - 1, text=answer, source="echo")
    return {"feedback": fb}


# ---------- Previously in ----------

def recap(book_id: str, position: int, language: str = "en-IN") -> dict:
    book = _book(book_id)
    brain_mod.build(book_id, search.locate(book, position)["chapter"])
    v = brain_mod.view(book_id, position)
    events = [e["summary"] for e in v["events"]][-20:]
    if not events:
        return {"recap": "You're just getting started.", "audios": []}
    data = sarvam.chat_json(
        f"Write a 'Previously in {book['title']}' recap of 4-6 sentences, like a TV series recap, from these events only. "
        f"Warm, vivid, no new facts. End on the most recent unresolved moment. Write it in the language with code {language}. Reply JSON: {{\"recap\": str}}"
        + reader_model.focus_hint(book_id, position),
        "\n".join(events),
    )
    text = data.get("recap", "")
    try:
        audios = sarvam.speak(text, language) if text else []
    except sarvam.SarvamError:
        audios = []
    return {"recap": text, "audios": audios}


def recap_check(book_id: str, said: str, position: int) -> dict:
    v = brain_mod.view(book_id, position)
    events = [e["summary"] for e in v["events"]][-12:]
    data = sarvam.chat_json(
        "A returning reader says what they remember. Compare with the events list. Reply JSON: "
        "{\"remembered\": [str], \"missed\": [str] (important events they did not mention, max 3, short), \"message\": str "
        "(warm, 1-2 sentences, e.g. 'You've got the ball. One thing slipped: the letter.')}",
        f"Events so far:\n" + "\n".join(events) + f"\n\nReader remembers: {said}",
        cache=False,
    )
    return {"missed": data.get("missed", []), "message": data.get("message", "")}


# ---------- Mood ----------

def mood(book_id: str, chapter: int, page: int) -> dict:
    book = _book(book_id)
    ch = book["chapters"][chapter]
    if not 0 <= page < len(ch["pages"]):
        return {"mood": "calm"}
    text = " ".join(" ".join(ch["passages"][i]["sentences"]) for i in ch["pages"][page])[:6000]
    choice, ans = sarvam.choose(text, "What is the dominant emotional mood of this passage, for background music?", MOODS)
    return {"mood": choice if choice in MOODS else "calm", "probabilities": ans.get("probabilities", {})}
