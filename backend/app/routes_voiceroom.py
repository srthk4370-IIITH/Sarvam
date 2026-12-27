"""Routes for reading in your own voice (RA1), the register dial (TR1) and your cloned voice (VC1)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app import read_myself, register, you, your_voice
from app.sarvam import client as sarvam

router = APIRouter()

MAX_AUDIO = 4 * 1024 * 1024  # per clip
MAX_CLIPS = 8  # about four minutes of reading


def _run(fn, *args):
    try:
        return fn(*args)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        if e.status == 422:
            raise HTTPException(422, "Sarvam couldn't use that recording. Try again somewhere quiet, one voice only.")
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


class PageRef(BaseModel):
    chapter: int
    page: int
    language: str | None = None


@router.get("/books/{book_id}/read-myself/text")
def read_text(book_id: str, chapter: int, page: int, language: str | None = None) -> dict:
    return _run(read_myself.passages, book_id, chapter, page, language)


@router.post("/books/{book_id}/read-myself")
def read_myself_route(book_id: str, audio: list[UploadFile] = File(...), chapter: int = Form(...),
                      page: int = Form(...), language: str | None = Form(None)) -> dict:
    if len(audio) > MAX_CLIPS:
        raise HTTPException(413, "That recording is too long. Read one page at a time.")
    clips = [(f.filename or "speech.wav", f.file.read()) for f in audio]
    if any(len(d) > MAX_AUDIO or not d for _, d in clips):
        raise HTTPException(413 if any(d for _, d in clips) else 400, "That recording is empty or too large.")
    return _run(read_myself.read_myself, book_id, chapter, page, language, clips)


class RegisterRequest(BaseModel):
    chapter: int
    page: int
    language: str
    mode: str = "modern-colloquial"
    roman: bool = False


@router.post("/books/{book_id}/register")
def register_route(book_id: str, req: RegisterRequest) -> dict:
    return _run(register.page_in_register, book_id, req.chapter, req.page, req.language, req.mode, req.roman)


@router.get("/voice")
def voice_status(uid: str = Depends(you.user_id)) -> dict:
    return _run(your_voice.status, uid)


@router.post("/voice")
def voice_create(audio: UploadFile = File(...), consent: bool = Form(False), language: str = Form("en-IN"),
                 uid: str = Depends(you.user_id)) -> dict:
    data = audio.file.read()
    if len(data) > 3 * MAX_AUDIO:
        raise HTTPException(413, "That recording is too long.")
    return _run(your_voice.create, uid, data, language, consent)


class UseVoice(BaseModel):
    on: bool


@router.post("/voice/use")
def voice_use(req: UseVoice, uid: str = Depends(you.user_id)) -> dict:
    return _run(your_voice.use, uid, req.on)


@router.delete("/voice")
def voice_delete(uid: str = Depends(you.user_id)) -> dict:
    return _run(your_voice.remove, uid)


@router.post("/books/{book_id}/voice/page")
def voice_page(book_id: str, req: PageRef, uid: str = Depends(you.user_id)) -> dict:
    shown = _run(read_myself.passages, book_id, req.chapter, req.page, req.language)
    return _run(your_voice.speak_page, uid, shown["passages"], shown["language"])
