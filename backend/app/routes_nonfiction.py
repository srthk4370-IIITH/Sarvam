"""Routes for biography (PRD 7.4, B1-B7) and self-help (PRD 7.5, S1-S4).

All under /books/{book_id}/nf/... Every read takes the reader's `position` and never returns
anything beyond it (spoiler wall). Errors: 404 book/item, 400 bad input, 409 not allowed at this
position, 402 credits, 502 Sarvam trouble.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from app import nonfiction_bio as bio
from app import nonfiction_selfhelp as sh
from app import their_world as tw
from app.sarvam import client as sarvam

router = APIRouter(tags=["nonfiction"])


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except IndexError:
        raise HTTPException(404, "Chapter not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except PermissionError as e:
        raise HTTPException(409, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out.")
    except sarvam.SarvamError as e:
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


P = "/books/{book_id}/nf"

# ---------- Their world (TW1) ----------

@router.get("/books/{book_id}/their-world")
def their_world(book_id: str, chapter: int, page: int, position: int) -> dict:
    return _run(tw.their_world, book_id, chapter, page, position)


# ---------- Biography ----------

@router.get(P + "/timeline")
def timeline(book_id: str, position: int) -> dict:
    return _run(bio.timeline, book_id, position)


@router.get(P + "/era")
def era(book_id: str, chapter: int, position: int) -> dict:
    return _run(bio.era, book_id, chapter, position)


@router.get(P + "/decisions")
def decisions(book_id: str, position: int) -> dict:
    return _run(bio.decisions, book_id, position)


class Choose(BaseModel):
    choice: int = Field(ge=0)
    position: int = Field(ge=0)
    reason: str = Field(default="", max_length=500)


@router.post(P + "/decisions/{decision_id}/choose")
def choose(book_id: str, decision_id: str, req: Choose) -> dict:
    return _run(bio.choose, book_id, decision_id, req.choice, req.position, req.reason)


class Interview(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    history: list[dict] = []
    language: str = "en-IN"
    voice: bool = False


@router.post(P + "/interview")
def interview(book_id: str, req: Interview) -> dict:
    return _run(bio.interview, book_id, req.message, req.position, req.history, req.language, req.voice)


class Letter(BaseModel):
    text: str = Field(min_length=1, max_length=3000)
    position: int = Field(ge=0)
    decision_id: str | None = None


@router.get(P + "/letters")
def letters(book_id: str, position: int) -> list[dict]:
    return _run(bio.letters, book_id, position)


@router.post(P + "/letters")
def write_letter(book_id: str, req: Letter) -> dict:
    return _run(bio.write_letter, book_id, req.text, req.position, req.decision_id)


class Reply(BaseModel):
    position: int = Field(ge=0)
    language: str = "en-IN"


@router.post(P + "/letters/{letter_id}/reply")
def reply_letter(book_id: str, letter_id: str, req: Reply) -> dict:
    return _run(bio.reply_letter, book_id, letter_id, req.position, req.language)


@router.get(P + "/places")
def places(book_id: str, position: int) -> dict:
    return _run(bio.places, book_id, position)


# ---------- Self-help ----------

@router.get(P + "/takeaways")
def takeaways(book_id: str, position: int, chapter: int | None = None) -> dict:
    return _run(sh.takeaways, book_id, position, chapter)


class Tick(BaseModel):
    done: bool


@router.put(P + "/checklist/{item_id}")
def tick(book_id: str, item_id: str, req: Tick) -> dict:
    return _run(sh.tick, book_id, item_id, req.done)


class Reflect(BaseModel):
    chapter: int = Field(ge=0)
    question: str = Field(min_length=1, max_length=500)
    answer: str = Field(max_length=2000)


@router.post(P + "/reflections")
def reflect(book_id: str, req: Reflect) -> dict:
    return _run(sh.reflect, book_id, req.chapter, req.question, req.answer)


class Compute(BaseModel):
    values: dict[str, float] = {}
    position: int = Field(ge=0)


@router.post(P + "/worked/{example_id}")
def compute(book_id: str, example_id: str, req: Compute) -> dict:
    return _run(sh.compute_example, book_id, example_id, req.values, req.position)


@router.get(P + "/research")
def research(book_id: str, position: int, chapter: int | None = None) -> dict:
    return _run(sh.research, book_id, position, chapter)


@router.get(P + "/experiments")
def experiments(book_id: str, position: int, chapter: int | None = None) -> dict:
    return _run(sh.experiments, book_id, position, chapter)


class Plan(BaseModel):
    experiment_id: str | None = None
    title: str = Field(default="", max_length=120)
    when: str = Field(min_length=1, max_length=300)
    then: str = Field(min_length=1, max_length=300)
    position: int = Field(ge=0)


@router.post(P + "/plans")
def make_plan(book_id: str, req: Plan) -> dict:
    return _run(sh.make_plan, book_id, req.experiment_id, req.when, req.then, req.position, req.title)


class Checkin(BaseModel):
    status: str
    note: str = Field(default="", max_length=500)


@router.post(P + "/plans/{plan_id}/checkin")
def checkin(book_id: str, plan_id: str, req: Checkin) -> dict:
    return _run(sh.checkin, book_id, plan_id, req.status, req.note)


class Active(BaseModel):
    active: bool


@router.put(P + "/plans/{plan_id}")
def plan_active(book_id: str, plan_id: str, req: Active) -> dict:
    return _run(sh.set_plan_active, book_id, plan_id, req.active)


@router.get(P + "/nudge")
def nudge(book_id: str, peek: bool = False, language: str = "en-IN") -> dict:
    return _run(sh.nudge, book_id, peek, language)


@router.get(P + "/rulebook")
def rulebook(book_id: str, position: int, chapter: int | None = None) -> dict:
    return _run(sh.rulebook, book_id, position, chapter)


class Verdict(BaseModel):
    verdict: str
    my_words: str = Field(default="", max_length=300)


@router.put(P + "/rulebook/{rule_id}")
def set_verdict(book_id: str, rule_id: str, req: Verdict) -> dict:
    return _run(sh.set_verdict, book_id, rule_id, req.verdict, req.my_words)


class OwnRule(BaseModel):
    my_words: str = Field(min_length=1, max_length=300)
    position: int = Field(ge=0)


@router.post(P + "/rulebook")
def add_rule(book_id: str, req: OwnRule) -> dict:
    return _run(sh.add_own_rule, book_id, req.my_words, req.position)


class EditionReq(BaseModel):
    position: int = Field(ge=0)
    reader_name: str = Field(default="", max_length=60)


@router.post(P + "/edition")
def make_edition(book_id: str, req: EditionReq) -> dict:
    return _run(sh.edition, book_id, req.position, req.reader_name)


@router.get(P + "/edition")
def get_edition(book_id: str) -> dict:
    ed = _run(sh.get_edition, book_id)
    if ed is None:
        raise HTTPException(404, "No edition yet. Make one from your rulebook.")
    return ed


@router.get(P + "/edition.txt", response_class=PlainTextResponse)
def edition_txt(book_id: str) -> str:
    ed = _run(sh.get_edition, book_id)
    if ed is None:
        raise HTTPException(404, "No edition yet. Make one from your rulebook.")
    return PlainTextResponse(ed["text"], headers={"Content-Disposition": 'attachment; filename="my-edition.txt"'})
