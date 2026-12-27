"""Children's books (PRD 7.3 K1-K4): expressive narration, picture-word meanings and fun questions,
"your turn, storyteller", read-along stars and sound-effect taps.

No scores anywhere (PRD 4.2 rule 9). Child profiles keep only what the child made (their predictions);
no behavioural tracking (PRD 4.3).
"""

from __future__ import annotations

import re
import time

from app import fiction_core as fc
from app.sarvam import client as sarvam

# ---------- K1: picture words, fun questions, expressive narration ----------

KIDS_SYSTEM = """You help a young child (5-9) enjoy one page of a story. Use ONLY this page.
Return JSON:
"words": [{"word": a word from the page a child may not know (copied exactly), "emoji": 1-2 emoji that picture what the WHOLE word means on this page (never its parts: "waistcoat-pocket" is a pocket, not a shirt and money); "" if no emoji truly fits,
           "meaning": simple meaning in 3-8 easy words}]  at most 5
"questions": [{"q": a short fun question, "kind": "wonder"|"feel"|"spot"}]  exactly 3: one "I wonder" question, one about feelings,
           one "can you spot/find" question about this page. Never ask what happens next (that's the storyteller's job).
Write "meaning" and "q" in the language with code LANG."""


def kids_page(book_id: str, ch: int, page: int, language: str = "en-IN") -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    text = fc.page_text(b, ch, page)
    data = sarvam.chat_json(KIDS_SYSTEM.replace("LANG", language), text[:6000], max_tokens=3000)
    low = text.lower()
    words = [{"word": w["word"], "emoji": str(w.get("emoji") or "")[:8], "meaning": str(w.get("meaning") or "")[:80]}
             for w in data.get("words") or [] if isinstance(w, dict) and w.get("word") and str(w["word"]).lower() in low]
    qs = [{"q": q["q"], "kind": q.get("kind") if q.get("kind") in ("wonder", "feel", "spot") else "wonder"}
          for q in data.get("questions") or [] if isinstance(q, dict) and q.get("q")]
    return {"chapter": ch, "page": page, "words": words, "questions": qs[:3]}


def storyteller_voice(language: str) -> str:
    pools = fc.pool_voices(language, ("kids", "stories", "narration"))
    for kind in ("child", "female", "male"):
        for v in pools.get(kind, []):
            if "kids" in v or "stories" in v:
                return v
    for kind in ("female", "male"):
        if pools.get(kind):
            return pools[kind][0]
    from app.sarvam import models
    return models.NARRATOR_VOICES[language]


def kids_narrate(book_id: str, ch: int, page: int, language: str = "en-IN", pace: float = 0.9) -> dict:
    """Expressive narration: the full cast where there's dialogue, with a storyteller voice for the narration."""
    fc.check_language(language)
    from app import cast
    b = fc.book(book_id)
    c = cast.cast(book_id, ch, page, language)
    teller = storyteller_voice(language)
    source = b.get("language", "en-IN")
    merged: list[dict] = []
    for s in c["segments"]:
        text = re.sub(r"\s+", " ", s["text"].replace("_", "")).strip()
        if s["skip"] or not re.search(r"\w", text):
            continue
        if merged and merged[-1]["speaker"] == s["speaker"]:
            merged[-1]["text"] += " " + text
        else:
            merged.append({"speaker": s["speaker"], "text": text})
    clips = []
    for m in merged:
        text = sarvam.translate(m["text"], language, source) if language != source else m["text"]
        voice = teller if m["speaker"] == cast.NARRATOR else c["voices"].get(m["speaker"], teller)
        for chunk in sarvam.split_text(text, 1500):
            clips.append({"speaker": m["speaker"], "voice": voice, "text": chunk, "audio": cast._tts(chunk, language, voice, pace)})
    return {"chapter": ch, "page": page, "language": language, "storyteller": teller, "clips": clips}


# ---------- K2: your turn, storyteller ----------

def storyteller_add(book_id: str, prediction: str, position: int, language: str = "en-IN") -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    prediction = prediction.strip()[:600]
    if not prediction:
        raise ValueError("Tell us what you think happens next!")
    data = sarvam.chat_json(
        "A young child just guessed aloud what happens next in a story. Reply warmly in 1-2 short sentences, like a kind storyteller: "
        "celebrate their idea and say we'll find out together. Never say whether it's right, never hint at what really happens. "
        f"Write in the language with code {language}. Reply JSON: {{\"reply\": str}}",
        f"The child's guess: {prediction}", max_tokens=800, cache=False)
    reply = str(data.get("reply") or "What an idea! Let's find out together.").strip()
    voice = storyteller_voice(language)
    rec = {"id": fc.new_id(), "prediction": prediction, "position": position, "chapter": fc.chapter_of(b, position),
           "created": time.time(), "revealed": None}
    fc.side_update(book_id, lambda s: s.setdefault("storyteller", []).append(rec))
    return {**rec, "reply": reply, "audios": fc.safe_tts(reply, language, voice)}


def storyteller_list(book_id: str, position: int) -> dict:
    """The sound shelf: the child's guesses. A guess can be revealed once a later chapter has been read."""
    b = fc.book(book_id)
    out = []
    for r in fc.side_load(book_id).get("storyteller", []):
        if r["position"] > position:
            continue
        nxt = r["chapter"] + 1
        ready = nxt < len(b["chapters"]) and position >= b["chapters"][nxt]["end"] - 1
        out.append({**r, "reveal_ready": ready and not r.get("revealed")})
    return {"shelf": out}


def storyteller_reveal(book_id: str, item_id: str, position: int, language: str = "en-IN") -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    rec = next((r for r in fc.side_load(book_id).get("storyteller", []) if r["id"] == item_id), None)
    if rec is None:
        raise LookupError("Guess not found.")
    nxt = rec["chapter"] + 1
    if nxt >= len(b["chapters"]) or position < b["chapters"][nxt]["end"] - 1:
        raise ValueError("Keep reading! The story hasn't got there yet.")
    text = fc.chapter_text(b["chapters"][nxt], upto=position, limit=8000)
    close, p = sarvam.is_yes(text, f"A child guessed this would happen next: \"{rec['prediction']}\". Does this chapter show something like that happening?",
                             threshold=0.5)
    data = sarvam.chat_json(
        "Tell a young child, in 2 short warm sentences, how their guess compares with what happened in the chapter. "
        "If it was close, cheer. If not, say their idea was fun and tell (briefly, from the chapter only) what happened instead. No scores. "
        f"Write in the language with code {language}. Reply JSON: {{\"reply\": str}}",
        f"Child's guess: {rec['prediction']}\nClose: {close}\nChapter:\n{text[:5000]}", max_tokens=1000)
    reply = str(data.get("reply") or "").strip()
    fc.side_update(book_id, lambda s: [r.__setitem__("revealed", {"close": close, "at": time.time()})
                                        for r in s.get("storyteller", []) if r["id"] == item_id])
    return {"id": item_id, "close": close, "reply": reply, "audios": fc.safe_tts(reply, language, storyteller_voice(language))}


# ---------- K3: read-along stars ----------

def _words(s: str) -> list[str]:
    return re.findall(r"[\w']+", s.lower().replace("\u2019", "'"))


def read_along(audio: bytes, filename: str, sentence: str, language: str = "en-IN") -> dict:
    """Saaras transcribes the child reading a sentence; each word lights up if it was read. No scores."""
    sentence = sentence.strip()[:600]
    if not sentence:
        raise ValueError("No sentence to read.")
    heard = sarvam.transcribe(audio, filename, language)
    said = _words(heard.get("text", ""))
    tokens = re.findall(r"\S+", sentence)
    out = []
    j = 0
    for tok in tokens:
        w = _words(tok)
        key = w[0] if w else ""
        hit = False
        if key:
            # in-order match with a small look-ahead, so one skipped word doesn't dim the rest
            for k in range(j, min(j + 4, len(said))):
                if said[k] == key or (len(key) > 3 and (said[k].startswith(key[:4]) or key.startswith(said[k][:4]))):
                    hit, j = True, k + 1
                    break
        out.append({"word": tok, "lit": hit})
    lit = sum(w["lit"] for w in out)
    stars = 3 if lit == len(out) else 2 if lit >= len(out) * 0.6 else 1  # always at least one star: effort counts
    return {"heard": heard.get("text", ""), "words": out, "stars": stars,
            "cheer": "You read the whole sentence!" if stars == 3 else "Lovely reading! Want to try again?"}


# ---------- K4: sound-effect taps ----------

SOUNDS = ["cow", "dog", "cat", "bird", "horse", "duck", "rooster", "sheep", "owl", "frog", "lion", "bee",
          "bell", "door", "knock", "rain", "thunder", "wind", "water", "clock", "train", "car", "footsteps",
          "laugh", "clap", "drum", "whistle", "fire", "sea", "pop"]


def sfx(book_id: str, ch: int, page: int) -> dict:
    b = fc.book(book_id)
    text = fc.page_text(b, ch, page)
    data = sarvam.chat_json(
        "Find words on this story page that make a sound a child could tap to hear. Map each to one sound from this list only: "
        + ", ".join(SOUNDS) + ". Copy the word exactly as on the page. Reply JSON: {\"taps\": [{\"word\": str, \"sound\": str}]} at most 6.",
        text[:6000], max_tokens=1500)
    low = text.lower()
    taps, seen = [], set()
    for t in data.get("taps") or []:
        if isinstance(t, dict) and t.get("sound") in SOUNDS and t.get("word") and str(t["word"]).lower() in low and t["word"].lower() not in seen:
            seen.add(t["word"].lower())
            taps.append({"word": t["word"], "sound": t["sound"]})
    return {"chapter": ch, "page": page, "taps": taps, "library": SOUNDS}
