"""Full cast voices (PRD F1 / 2.6): who says what on a page, and the page read by a cast of Bulbul voices."""

import base64
import json
import logging

from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app import cast as cast_mod
from app.sarvam import client as sarvam
from app.sarvam import models

router = APIRouter()
log = logging.getLogger(__name__)


def _run(fn, *args):
    try:
        return fn(*args)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError:
        log.exception("cast failed")
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


@router.get("/books/{book_id}/cast")
def get_cast(book_id: str, chapter: int, page: int = 0, language: str | None = None) -> dict:
    """Segments of the page ({passage, text, speaker, skip}) and voices ({name: voice}, incl. "narrator")."""
    if language is not None and language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {language} is not supported yet.")
    return _run(cast_mod.cast, book_id, chapter, page, language)


class CastAudioRequest(BaseModel):
    chapter: int = Field(ge=0)
    page: int = Field(default=0, ge=0)
    language: str | None = None  # default: the book's language
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


@router.post("/books/{book_id}/cast-audio")
def cast_audio(book_id: str, req: CastAudioRequest) -> dict:
    """Ordered clips [{index, speaker, voice, text, audio (base64 WAV), passage_start, sentence, sentences}]."""
    if req.language is not None and req.language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {req.language} is not supported yet.")
    return _run(cast_mod.cast_audio, book_id, req.chapter, req.page, req.language, req.pace)


@router.post("/books/{book_id}/cast-audio/stream")
def cast_audio_stream(book_id: str, req: CastAudioRequest) -> StreamingResponse:
    """The same clips as NDJSON, one line as soon as each is ready, then {"done": true, "total": N}
    or {"error": "...", "status": 402|502}."""
    if req.language is not None and req.language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {req.language} is not supported yet.")
    lines = _run(cast_mod.cast_audio_stream, book_id, req.chapter, req.page, req.language, req.pace)
    return StreamingResponse((json.dumps(x, ensure_ascii=False) + "\n" for x in lines),
                             media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("/books/{book_id}/voices")
def voices(book_id: str, language: str | None = None, position: int | None = None) -> dict:
    """{language, narrator, characters: [{name, voice, gender, age, swapped, sample_url}], pool}."""
    return _run(cast_mod.voice_list, book_id, language, position)


class VoiceSwap(BaseModel):
    language: str
    character: str
    voice: str | None = None  # None: back to the cast's own pick


@router.post("/books/{book_id}/voices")
def set_voice(book_id: str, req: VoiceSwap) -> dict:
    return _run(cast_mod.set_voice, book_id, req.language, req.character, req.voice)


@router.get("/voices/sample")
def voice_sample(voice: str, language: str) -> Response:
    """A short WAV of one voice, for the swap screen."""
    audio = _run(cast_mod.sample, voice, language)
    return Response(base64.b64decode(audio), media_type="audio/wav", headers={"Cache-Control": "max-age=86400"})
