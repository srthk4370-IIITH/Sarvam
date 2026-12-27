"""Voice notes: read the upload, transcribe with Saaras v4, store the bytes."""

from __future__ import annotations

import io
import logging
import wave

from fastapi import HTTPException, UploadFile

from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

MAX_BYTES = 6 * 1024 * 1024
MAX_SECONDS = 120
CHUNK_SECONDS = 29  # Saaras REST takes 30 s per request


async def read(upload: UploadFile) -> tuple[bytes, str, str]:
    """(bytes, mime, filename). The type comes from the bytes, not from what the client claims."""
    data = await upload.read(MAX_BYTES + 1)
    if not data:
        raise HTTPException(400, "The voice note is empty.")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Voice notes can be two minutes at most.")
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return data, "audio/wav", "note.wav"
    if data[:4] == b"\x1aE\xdf\xa3":
        return data, "audio/webm", "note.webm"
    if data[:4] == b"OggS":
        return data, "audio/ogg", "note.ogg"
    if data[4:8] == b"ftyp":
        return data, "audio/mp4", "note.m4a"
    if data[:3] == b"ID3" or data[:2] == b"\xff\xfb":
        return data, "audio/mpeg", "note.mp3"
    raise HTTPException(400, "That isn't an audio recording we can read.")


def _wav_chunks(data: bytes) -> list[bytes]:
    try:
        with wave.open(io.BytesIO(data)) as w:
            params, step = w.getparams(), w.getframerate() * CHUNK_SECONDS
            if w.getnframes() / w.getframerate() > MAX_SECONDS:
                raise HTTPException(413, "Voice notes can be two minutes at most.")
            out = []
            while frames := w.readframes(step):
                buf = io.BytesIO()
                with wave.open(buf, "wb") as part:
                    part.setparams(params)
                    part.writeframes(frames)
                out.append(buf.getvalue())
            return out
    except (wave.Error, EOFError, ZeroDivisionError):
        return [data]  # not plain PCM: let Saaras try the whole file


def transcribe(data: bytes, mime: str, filename: str, required: bool) -> dict:
    """{text, language}. `required` (public audio, which must be screened) turns a failure into an error."""
    try:
        parts = [sarvam.transcribe(c, filename) for c in (_wav_chunks(data) if mime == "audio/wav" else [data])]
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        if required:
            raise HTTPException(502, "We couldn't listen to that recording just now. Please try again.")
        log.exception("Voice note kept without a transcript")
        return {"text": "", "language": None}
    text = " ".join(p["text"] for p in parts if p["text"]).strip()
    if required and not text:
        raise HTTPException(422, "We couldn't hear any words in that recording.")
    return {"text": text, "language": parts[0]["language"] if parts else None}
