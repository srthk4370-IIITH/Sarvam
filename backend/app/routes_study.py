"""Routes for the study blocks: academic (PRD 7.6), ideas (7.7), poetry and plays (7.8).

All under /books/{book_id}/study/..., plus /study/morning-line for Today (cross-book).
Errors: 404 book/chapter/item not found, 403 not reached yet (spoiler wall), 400 bad input,
402 credits exhausted, 502 Sarvam trouble.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import study as S
from app import study_academic as A
from app import study_ideas as I
from app import study_verse as V
from app.sarvam import client as sarvam
from app.sarvam import models

router = APIRouter()


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except IndexError:
        raise HTTPException(404, "Chapter not found.")
    except S.NotReached as e:
        raise HTTPException(403, str(e))
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


def _lang(language: str | None) -> None:
    if language is not None and language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {language} is not supported yet.")


P = "/books/{book_id}/study"

# ---------- A1 ----------


class PackReq(BaseModel):
    chapter: int = Field(ge=0)
    position: int = Field(ge=0)
    language: str = "en-IN"


@router.post(P + "/pack")
def pack(book_id: str, req: PackReq) -> dict:
    """A1: formula sheet, concepts, flashcards, practice tasks, quiz for one chapter (only what's been read)."""
    _lang(req.language)
    return _run(A.study_pack, book_id, req.chapter, req.position, req.language)


class PracticeReq(BaseModel):
    task: str = Field(min_length=1, max_length=2000)
    expected: str = Field(min_length=1, max_length=2000)
    attempt: str = Field(min_length=1, max_length=2000)


@router.post(P + "/practice/check")
def practice_check(book_id: str, req: PracticeReq) -> dict:
    _run(S.book, book_id)
    return _run(A.check_practice, req.task, req.expected, req.attempt)


class ExplainReq(BaseModel):
    position: int = Field(ge=0)
    mode: str = "steps"  # steps | code | compare | analogy | jargon
    text: str | None = Field(default=None, max_length=3000)
    term: str | None = Field(default=None, max_length=200)
    other: str | None = Field(default=None, max_length=200)
    chapter: int | None = None
    language: str = "en-IN"


@router.post(P + "/explain")
def explain(book_id: str, req: ExplainReq) -> dict:
    """A1 step-by-step / code explained / compare concepts; I1 analogies / jargon explainer."""
    _lang(req.language)
    return _run(A.explain, book_id, req.position, req.mode, req.text, req.term, req.other, req.chapter, req.language)


class CardsReq(BaseModel):
    cards: list[dict]


@router.post(P + "/cards")
def keep_cards(book_id: str, req: CardsReq) -> dict:
    _run(S.book, book_id)
    return _run(A.keep_cards, book_id, req.cards)


@router.get(P + "/cards")
def cards(book_id: str, position: int, due_only: bool = False) -> dict:
    return _run(A.list_cards, book_id, position, due_only)


class ReviewReq(BaseModel):
    remembered: bool


@router.post(P + "/cards/{card_id}/review")
def review(book_id: str, card_id: str, req: ReviewReq) -> dict:
    return _run(A.review_card, book_id, card_id, req.remembered)


# ---------- A2 ----------


@router.get(P + "/next-step")
def next_step(book_id: str, position: int) -> dict:
    return _run(A.next_step, book_id, position)


class StepReq(BaseModel):
    blank_position: int = Field(ge=0)
    guess: str = Field(min_length=1, max_length=1000)


@router.post(P + "/next-step/check")
def next_step_check(book_id: str, req: StepReq) -> dict:
    return _run(A.check_step, book_id, req.blank_position, req.guess)


# ---------- A3 ----------


class TeachReq(BaseModel):
    position: int = Field(ge=0)
    chapter: int | None = None
    concept: str = Field(min_length=1, max_length=200)
    explanation: str = Field(min_length=1, max_length=3000)
    followup_answer: str | None = Field(default=None, max_length=2000)
    language: str = "en-IN"
    voice: bool = True


@router.post(P + "/teach")
def teach(book_id: str, req: TeachReq) -> dict:
    _lang(req.language)
    return _run(A.teach, book_id, req.chapter, req.position, req.concept, req.explanation, req.followup_answer, req.language, req.voice)


# ---------- A4 ----------


class ConfusionReq(BaseModel):
    position: int = Field(ge=0)
    note: str | None = Field(default=None, max_length=500)


@router.post(P + "/confusions")
def add_confusion(book_id: str, req: ConfusionReq) -> dict:
    return _run(A.add_confusion, book_id, req.position, req.note)


@router.get(P + "/confusions")
def confusions(book_id: str, position: int) -> dict:
    return _run(A.list_confusions, book_id, position)


class ConfusionAct(BaseModel):
    action: str  # seen | resolve | reopen | delete


@router.post(P + "/confusions/{pin_id}")
def act_confusion(book_id: str, pin_id: str, req: ConfusionAct) -> dict:
    return _run(A.act_confusion, book_id, pin_id, req.action)


# ---------- A5 ----------


class ExamReq(BaseModel):
    date: str
    position: int = Field(ge=0)
    chapters: list[int] | None = None


@router.post(P + "/exam")
def plan_exam(book_id: str, req: ExamReq) -> dict:
    return _run(A.plan_exam, book_id, req.date, req.position, req.chapters)


@router.get(P + "/exam")
def get_exam(book_id: str, position: int) -> dict:
    _run(S.book, book_id)
    return _run(A.get_exam, book_id, position)


@router.delete(P + "/exam")
def clear_exam(book_id: str) -> dict:
    _run(S.book, book_id)
    return A.clear_exam(book_id)


# ---------- I1 ----------


class MapReq(BaseModel):
    chapter: int = Field(ge=0)
    position: int = Field(ge=0)
    language: str = "en-IN"


@router.post(P + "/argument-map")
def argument_map(book_id: str, req: MapReq) -> dict:
    _lang(req.language)
    return _run(I.argument_map, book_id, req.chapter, req.position, req.language)


class CounterReq(BaseModel):
    position: int = Field(ge=0)
    claim: str = Field(min_length=1, max_length=1000)
    language: str = "en-IN"


@router.post(P + "/counterpoints")
def counterpoints(book_id: str, req: CounterReq) -> dict:
    _lang(req.language)
    return _run(I.counterpoints, book_id, req.position, req.claim, req.language)


# ---------- I2 ----------


@router.get(P + "/mindshift/statement")
def mindshift_statement(book_id: str, chapter: int, position: int, language: str = "en-IN") -> dict:
    _lang(language)
    return _run(I.mindshift_statement, book_id, chapter, position, language)


class RateReq(BaseModel):
    chapter: int = Field(ge=0)
    phase: str  # before | after
    agreement: float = Field(ge=0, le=10)
    note: str | None = Field(default=None, max_length=500)


@router.post(P + "/mindshift")
def rate(book_id: str, req: RateReq) -> dict:
    return _run(I.rate_mindshift, book_id, req.chapter, req.phase, req.agreement, req.note)


@router.get(P + "/mindshift")
def mindshift(book_id: str) -> dict:
    return _run(I.mindshift_line, book_id)


class DebateReq(BaseModel):
    position: int = Field(ge=0)
    message: str = Field(min_length=1, max_length=1500)
    history: list[dict] = []
    chapter: int | None = None
    language: str = "en-IN"
    voice: bool = False


@router.post(P + "/debate")
def debate(book_id: str, req: DebateReq) -> dict:
    _lang(req.language)
    return _run(I.debate, book_id, req.position, req.message, req.history, req.chapter, req.language, req.voice)


# ---------- I3 ----------


class SteelReq(BaseModel):
    position: int = Field(ge=0)
    view: str = Field(min_length=1, max_length=1500)
    chapter: int | None = None
    language: str = "en-IN"


@router.post(P + "/steelman")
def steelman(book_id: str, req: SteelReq) -> dict:
    _lang(req.language)
    return _run(I.steelman, book_id, req.position, req.view, req.chapter, req.language)


class RebutReq(BaseModel):
    rebuttal: str = Field(min_length=1, max_length=2000)
    language: str = "en-IN"


@router.post(P + "/steelman/{steel_id}/rebut")
def rebut(book_id: str, steel_id: str, req: RebutReq) -> dict:
    return _run(I.rebut, book_id, steel_id, req.rebuttal, req.language)


# ---------- I4 ----------


class ThinkersReq(BaseModel):
    position: int = Field(ge=0)
    others: list[dict] = []  # [{book_id, position}] the reader's other books and how far they've read
    other_book_id: str | None = None
    topic: str | None = Field(default=None, max_length=300)
    language: str = "en-IN"


@router.post(P + "/thinkers")
def thinkers(book_id: str, req: ThinkersReq) -> dict:
    _lang(req.language)
    return _run(I.thinkers, book_id, req.position, req.others, req.other_book_id, req.topic, req.language)


# ---------- P1 / P2 ----------


class LineReq(BaseModel):
    position: int = Field(ge=0)  # the line (sentence position)
    reader_position: int = Field(ge=0)
    language: str = "en-IN"


@router.post(P + "/line")
def line(book_id: str, req: LineReq) -> dict:
    _lang(req.language)
    return _run(V.line_meaning, book_id, req.position, req.reader_position, req.language)


@router.post(P + "/readings")
def line_readings(book_id: str, req: LineReq) -> dict:
    _lang(req.language)
    return _run(V.readings, book_id, req.position, req.reader_position, req.language)


class PickReq(BaseModel):
    position: int = Field(ge=0)
    lens: str | None = None
    reading: str | None = Field(default=None, max_length=800)
    own: str | None = Field(default=None, max_length=800)


@router.post(P + "/readings/pick")
def pick(book_id: str, req: PickReq) -> dict:
    _run(S.book, book_id)
    return _run(V.pick_reading, book_id, req.position, req.lens, req.reading, req.own)


class ReciteReq(BaseModel):
    reader_position: int = Field(ge=0)
    position: int | None = None
    chapter: int | None = None
    language: str | None = None
    pace: float = Field(default=V.RECITAL_PACE, ge=0.5, le=1.5)


@router.post(P + "/recite")
def recite(book_id: str, req: ReciteReq) -> dict:
    _lang(req.language)
    return _run(V.recite, book_id, req.reader_position, req.position, req.chapter, req.language, req.pace)


@router.get(P + "/roles")
def roles(book_id: str, chapter: int, position: int, language: str | None = None) -> dict:
    _lang(language)
    return _run(V.roles, book_id, chapter, position, language)


class PlayReq(BaseModel):
    chapter: int = Field(ge=0)
    page: int = Field(default=0, ge=0)
    reader_position: int = Field(ge=0)
    language: str | None = None
    pace: float = Field(default=1.0, ge=0.5, le=2.0)
    my_role: str | None = None
    stage_directions: bool = True


@router.post(P + "/play")
def play(book_id: str, req: PlayReq) -> dict:
    _lang(req.language)
    return _run(V.play, book_id, req.chapter, req.page, req.reader_position, req.language, req.pace, req.my_role, req.stage_directions)


# ---------- P3 ----------


class SaveLineReq(BaseModel):
    position: int = Field(ge=0)
    reader_position: int = Field(ge=0)
    note: str | None = Field(default=None, max_length=500)
    text: str | None = Field(default=None, max_length=1000)


@router.post(P + "/anthology")
def save_line(book_id: str, req: SaveLineReq) -> dict:
    return _run(V.save_line, book_id, req.position, req.reader_position, req.note, req.text)


@router.get(P + "/anthology")
def anthology(book_id: str) -> dict:
    return _run(V.anthology, book_id)


@router.delete(P + "/anthology/{line_id}")
def delete_line(book_id: str, line_id: str) -> dict:
    _run(S.book, book_id)
    return _run(V.delete_line, book_id, line_id)


@router.get("/study/morning-line")
def morning_line(book_ids: str | None = None, language: str = "en-IN", voice: bool = False) -> dict:
    """Today item (P3): {kind: "morning_line", line, book_title, chapter_title, note, audios, ...}."""
    _lang(language)
    ids = [x for x in (book_ids or "").split(",") if x] or None
    return _run(V.morning_line, ids, language, voice)
