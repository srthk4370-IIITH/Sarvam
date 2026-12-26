"""Full cast voices (PRD F1 / 2.6): who says what on a page, and the page read by a cast of Bulbul voices."""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import cast as cast_mod
from app.sarvam import client as sarvam
from app.sarvam import models

router = APIRouter()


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
    except sarvam.SarvamError as e:
        raise HTTPException(502, f"Sarvam is having trouble right now: {e}")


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
    """Ordered clips [{speaker, voice, text, audio (base64 WAV)}]; play them in order."""
    if req.language is not None and req.language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {req.language} is not supported yet.")
    return _run(cast_mod.cast_audio, book_id, req.chapter, req.page, req.language, req.pace)
