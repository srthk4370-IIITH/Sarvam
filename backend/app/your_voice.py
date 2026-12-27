"""VC1 Your voice: a cloned narrator, one per user, only with explicit consent.

The user record keeps the Sarvam voice_id, when consent was given and the "use as narrator" switch.
The recording itself is not stored here.
"""

from __future__ import annotations

import io
import time
import wave

from app import reader_model, you
from app.sarvam import client as sarvam
from app.sarvam import models

CONSENT_TEXT = "This is my own voice, and I consent to Sarvam creating a copy of it to read to me."
MIN_SECONDS = 8


def _voice(uid: str) -> dict | None:
    return you.load_user(uid).get("voice")


def status(uid: str) -> dict:
    user = you.load_user(uid)
    v = user.get("voice")
    return {"exists": bool(v), "use_as_narrator": bool(v and v["use_as_narrator"]),
            "consented_at": v["consented_at"] if v else None, "consent_text": CONSENT_TEXT,
            "allowed": not you.is_minor(user["profile"])}


def create(uid: str, audio: bytes, language: str, consent: bool) -> dict:
    if not consent:
        raise PermissionError("Tick the consent box first. We never copy a voice without it.")
    if you.is_minor(you.load_user(uid)["profile"]):
        raise PermissionError("Voice copies are only for readers aged 18 and over.")
    try:
        with wave.open(io.BytesIO(audio)) as w:
            seconds = w.getnframes() / float(w.getframerate())
    except (wave.Error, EOFError):
        raise ValueError("Send the recording as a WAV file.")
    if seconds < MIN_SECONDS:
        raise ValueError("That was too short. Read for about 30 seconds.")
    old = _voice(uid)
    voice_id = sarvam.create_voice(audio, f"reader-{uid}"[:100], language)
    record = {"id": voice_id, "consented_at": time.time(), "consent_text": CONSENT_TEXT, "use_as_narrator": False}
    you.update_user(uid, lambda u: u.__setitem__("voice", record))
    if old:
        sarvam.delete_voice(old["id"])
    return status(uid)


def use(uid: str, on: bool) -> dict:
    if not _voice(uid):
        raise LookupError("Record your voice first.")
    you.update_user(uid, lambda u: u["voice"].__setitem__("use_as_narrator", on))
    return status(uid)


def remove(uid: str) -> dict:
    v = _voice(uid)
    if v:
        sarvam.delete_voice(v["id"])  # if Sarvam fails we keep the id, so it can be retried
        you.update_user(uid, lambda u: u.pop("voice", None))
    return status(uid)


def narrator_voice() -> str | None:
    """The requesting user's own voice, when they switched it on (used by reading_voice.narrator_for)."""
    v = _voice(reader_model._uid.get() or "local")
    return v["id"] if v and v.get("use_as_narrator") else None


def speak_page(uid: str, passages: list[dict], language: str) -> dict:
    v = _voice(uid)
    if not v:
        raise LookupError("Record your voice first.")
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    text = " ".join(p["text"] for p in passages)
    return {"audios": [sarvam.clone_speak(chunk, language, v["id"]) for chunk in sarvam.split_text(text, 900)]}
