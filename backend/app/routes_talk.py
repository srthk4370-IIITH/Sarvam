"""Routes for character memory, teach-back (CR1) and the character call (V2). Logic in app/talk_memory.py."""

from __future__ import annotations

import json

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app import talk_memory
from app.routes_reading import MAX_AUDIO, _read, _run

router = APIRouter()


@router.get("/books/{book_id}/talk/memory")
def talk_memory_list(book_id: str, character: str, position: int | None = None) -> dict:
    return _run(talk_memory.list_memory, book_id, character, position)


class TeachbackRequest(BaseModel):
    character: str = Field(min_length=1, max_length=80)
    position: int = Field(ge=0)
    language: str = "en-IN"


class TeachbackAnswer(TeachbackRequest):
    question: str = Field(min_length=1, max_length=1000)
    answer: str = Field(min_length=1, max_length=2000)


@router.post("/books/{book_id}/talk/teachback")
def teachback(book_id: str, req: TeachbackRequest) -> dict:
    return _run(talk_memory.teachback, book_id, req.character, req.position, req.language)


@router.post("/books/{book_id}/talk/teachback/answer")
def teachback_answer(book_id: str, req: TeachbackAnswer) -> dict:
    return _run(talk_memory.teachback_answer, book_id, req.character, req.question, req.answer, req.position, req.language)


@router.post("/books/{book_id}/call")
async def call(book_id: str, audio: UploadFile = File(...), character: str = Form(...), position: int = Form(..., ge=0),
               language: str = Form("en-IN"), history: str = Form("[]")) -> dict:
    try:
        turns = json.loads(history or "[]")
        turns = [t for t in turns if isinstance(t, dict)]
    except (ValueError, TypeError):
        raise HTTPException(400, "history must be a JSON list of {role, content}.")
    data = await _read(audio, MAX_AUDIO, "Recording")
    return await run_in_threadpool(_run, talk_memory.call, book_id, data, audio.filename or "speech.webm",
                                   character, position, language, turns)
