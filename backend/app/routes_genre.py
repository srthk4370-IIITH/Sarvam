"""Genre pieces (PRD RD3, A6, I5, EP1, EP2). Every route lives under /books/{book_id}/genre/...

Spoiler wall: routes take the reader's `position` (or a chapter/page the reader is on).
Errors: 404 book/chapter/page/item, 400 bad input, 402 credits, 502 Sarvam.
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app import genre_pieces as gp
from app.routes_fiction import _run

router = APIRouter(prefix="/books/{book_id}/genre", tags=["genre"])

Pos = Field(ge=0)


# ---------- RD3 First impressions ----------


class Impression(BaseModel):
    character: str = Field(min_length=1, max_length=80)
    word: str = Field(min_length=1, max_length=30)
    position: int = Pos


@router.post("/impression")
def impression(book_id: str, req: Impression) -> dict:
    return _run(gp.save_impression, book_id, req.character, req.word, req.position)


@router.get("/impressions")
def impressions(book_id: str, position: int) -> dict:
    return _run(gp.impressions, book_id, position)


class Revisit(BaseModel):
    character: str = Field(min_length=1, max_length=80)
    still: bool
    new_word: str | None = Field(default=None, max_length=30)
    position: int = Pos


@router.post("/revisit")
def revisit(book_id: str, req: Revisit) -> dict:
    return _run(gp.revisit, book_id, req.character, req.still, req.new_word, req.position)


# ---------- A6 Shaky map ----------


@router.get("/shaky-map")
def shaky_map(book_id: str, position: int) -> dict:
    return _run(gp.shaky_map, book_id, position)


class Explain(BaseModel):
    concept: str = Field(min_length=1, max_length=80)
    text: str = Field(min_length=3, max_length=2000)
    position: int = Pos
    confidence: Literal["low", "medium", "high"] = "medium"
    language: str = "en-IN"


@router.post("/shaky-map/explain")
def shaky_explain(book_id: str, req: Explain) -> dict:
    return _run(gp.explain_concept, book_id, req.concept, req.text, req.position, req.confidence, req.language)


# ---------- I5 The other voice ----------


@router.get("/other-voice")
def other_voice(book_id: str, chapter: int, page: int = 0) -> dict:
    return _run(gp.other_voice, book_id, chapter, page)


class VoiceGuess(BaseModel):
    chapter: int = Pos
    page: int = Pos
    passage_start: int = Pos
    guess: Literal["author", "other"]


@router.post("/other-voice/answer")
def other_voice_answer(book_id: str, req: VoiceGuess) -> dict:
    return _run(gp.answer_other_voice, book_id, req.chapter, req.page, req.passage_start, req.guess)


@router.get("/other-voice/audio")
def other_voice_audio(book_id: str, chapter: int, page: int = 0, language: str | None = None, pace: float = 1.0) -> dict:
    return _run(gp.other_voice_audio, book_id, chapter, page, language, min(2.0, max(0.5, pace)))


# ---------- EP1 / EP2 ----------


@router.get("/tellers")
def tellers(book_id: str, chapter: int, page: int = 0) -> dict:
    return _run(gp.tellers, book_id, chapter, page)


class HeardIt(BaseModel):
    episode_hint: str = Field(min_length=2, max_length=200)
    position: int = Pos
    language: str = "en-IN"
    text: str | None = Field(default=None, max_length=4000)
    audio: str | None = Field(default=None, max_length=14_000_000)  # base64 recording


@router.post("/heard-it")
def heard_it(book_id: str, req: HeardIt) -> dict:
    return _run(gp.heard_it, book_id, req.episode_hint, req.position, req.language, req.text, req.audio)


@router.get("/heard-it")
def heard_list(book_id: str, position: int) -> list[dict]:
    return _run(gp.heard_list, book_id, position)


@router.get("/heard-it/compare")
def heard_compare(book_id: str, id: str, position: int) -> dict:
    return _run(gp.heard_compare, book_id, id, position)
