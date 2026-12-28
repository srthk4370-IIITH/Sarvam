"""Fiction building blocks (PRD 7.3). Every route lives under /books/{book_id}/fiction/...

Spoiler wall: routes take the reader's `position` (or a chapter/page the reader is on) and never
return anything after it. Errors: 404 book/chapter/page, 400 bad input, 402 credits, 502 Sarvam.
"""

from __future__ import annotations

from typing import Literal

import logging

from fastapi.concurrency import run_in_threadpool
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app import fiction_classics as classics
from app import fiction_core as fc
from app import fiction_kids as kids
from app import fiction_moments as mom
from app import fiction_world as world
from app.sarvam import client as sarvam

router = APIRouter(prefix="/books/{book_id}/fiction", tags=["fiction"])


async def _off(fn, *args, **kwargs):
    """For async routes: run the blocking work (Sarvam calls, ingest, file writes) off the event loop,
    so one slow upload or recording doesn't stall every other reader on the single worker."""
    return await run_in_threadpool(_run, fn, *args, **kwargs)


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:  # IndexError included
        raise HTTPException(404, str(e) or "Not found.")
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


Pos = Field(ge=0)

# ---------- F3 / F4 / F6 / F7: immersion and scene ----------


@router.get("/soundscape")
def soundscape(book_id: str, chapter: int, page: int = 0) -> dict:
    """F3: ambient layers (rain, crowd, bells, wind, fire, sea, night) with intensity 0..1; the browser synthesises them."""
    return _run(mom.soundscape, book_id, chapter, page)


@router.get("/scene-light")
def scene_light(book_id: str, chapter: int, page: int = 0) -> dict:
    """F4: background tint {mood, color, accent, strength, gradient} from the Prism mood."""
    return _run(mom.scene_light, book_id, chapter, page)


class CliffReq(BaseModel):
    position: int = Pos


@router.post("/cliff")
def cliff_save(book_id: str, req: CliffReq) -> dict:
    """F6: audio stopped here; returns {stopped_at, resume_at, chapter, page, lead_in}."""
    return _run(mom.cliff_save, book_id, req.position)


@router.get("/cliff")
def cliff_get(book_id: str) -> dict:
    return _run(mom.cliff_get, book_id)


@router.get("/scene-people")
def scene_people(book_id: str, chapter: int, page: int = 0) -> dict:
    """F7 (button only): {present: [{name, doing, about}], also_mentioned: [name]}."""
    return _run(mom.scene_people, book_id, chapter, page)


# ---------- F8 / F9: name your chapter, threads ----------


class ChapterName(BaseModel):
    chapter: int = Pos
    title: str = Field(max_length=80)
    position: int = Pos


@router.put("/chapter-name")
def chapter_name(book_id: str, req: ChapterName) -> dict:
    """F8: the reader names a chapter they've reached (empty title clears it)."""
    return _run(mom.name_chapter, book_id, req.chapter, req.title, req.position)


@router.get("/contents")
def contents(book_id: str, position: int) -> dict:
    """F8: contents page with the reader's titles."""
    return _run(mom.contents, book_id, position)


@router.get("/threads")
def threads(book_id: str, position: int) -> dict:
    """F9: open threads board: Brain questions + your pins + your envelopes, with yours marks."""
    return _run(mom.threads_board, book_id, position)


# ---------- F10 / RD1 / RD2: relationship web + weather ----------


@router.get("/relations")
def relations(book_id: str, position: int) -> dict:
    """F10/RD1/RD2: nodes and links with history [{pos, chapter, kind, label, weather}] for the time slider."""
    return _run(world.relations, book_id, position)


class ForecastReq(BaseModel):
    a: str
    b: str
    forecast: Literal["sun", "cloud", "storm"]
    confidence: float = Field(default=0.5, ge=0, le=1)
    position: int = Pos
    chapters_ahead: int = Field(default=2, ge=1, le=10)


@router.post("/relations/forecast")
def forecast(book_id: str, req: ForecastReq) -> dict:
    """RD2: seal a weather forecast for a link (opens after the target chapter)."""
    return _run(world.forecast, book_id, req.a, req.b, req.forecast, req.confidence, req.position, req.chapters_ahead)


@router.get("/relations/forecasts")
def forecasts(book_id: str, position: int) -> list[dict]:
    return _run(world.forecasts, book_id, position)


# ---------- F11 / T4 / T5 / T6: voices ----------


class ClubReq(BaseModel):
    chapter: int = Pos
    position: int = Pos
    language: str = "en-IN"
    reader_says: str | None = Field(default=None, max_length=600)


@router.post("/book-club")
def book_club(book_id: str, req: ClubReq) -> dict:
    """F11: fan / critic / theorist discuss the part just finished. Turns carry base64 WAV audios."""
    return _run(mom.book_club, book_id, req.chapter, req.position, req.language, req.reader_says)


class HotSeatReq(BaseModel):
    characters: list[str] = Field(min_length=2, max_length=2)
    question: str = Field(min_length=1, max_length=500)
    position: int = Pos
    language: str = "en-IN"


@router.post("/hot-seat")
def hot_seat(book_id: str, req: HotSeatReq) -> dict:
    """T4: two characters answer the same question; the second disagrees where it would."""
    return _run(mom.hot_seat, book_id, req.characters, req.question, req.position, req.language)


@router.get("/reveal-reactions")
def reveal_reactions(book_id: str, position: int, language: str = "en-IN") -> dict:
    """T5: characters react to the reader's opened predictions about them."""
    return _run(mom.reveal_reactions, book_id, position, language)


@router.get("/farewells")
def farewells(book_id: str, position: int) -> dict:
    """T6: farewell cards for characters you talked to who have left the story."""
    return _run(mom.farewells, book_id, position)


# ---------- FS1 / FS2 / FS3: worlds ----------


@router.get("/codex")
def codex(book_id: str, position: int) -> dict:
    """FS1: glossary + lore codex; entries locked until the book explains them."""
    return _run(world.codex, book_id, position)


@router.get("/map")
def world_map(book_id: str, position: int) -> dict:
    """FS2: places, edges (near/route), factions and journeys."""
    return _run(world.world_map, book_id, position)


class RuleReq(BaseModel):
    text: str = Field(min_length=2, max_length=300)
    position: int = Pos


@router.get("/rules")
def rules(book_id: str, position: int) -> list[dict]:
    return _run(mom.rules_list, book_id, position)


@router.post("/rules")
def rule_add(book_id: str, req: RuleReq) -> dict:
    """FS3: a rule of the world, in the reader's words."""
    return _run(mom.rule_add, book_id, req.text, req.position)


@router.delete("/rules/{rule_id}")
def rule_delete(book_id: str, rule_id: str) -> dict:
    return _run(mom.rule_delete, book_id, rule_id)


@router.get("/rules/check")
def rules_check(book_id: str, chapter: int, page: int = 0) -> dict:
    """FS3: Prism checks this page against your rules ("did that break a rule you wrote?")."""
    return _run(mom.rules_check, book_id, chapter, page)


# ---------- M1 / M2 / M4: mystery ----------


class ClueReq(BaseModel):
    text: str = Field(min_length=1, max_length=400)
    position: int = Pos
    quote: str | None = Field(default=None, max_length=400)
    suspect: str | None = None


@router.get("/clues")
def clues(book_id: str, position: int) -> list[dict]:
    return _run(mom.clues_list, book_id, position)


@router.post("/clues")
def clue_add(book_id: str, req: ClueReq) -> dict:
    """M1: pin a clue (your note, optionally the quoted words and a suspect)."""
    return _run(mom.clue_add, book_id, req.text, req.position, req.quote, req.suspect)


@router.delete("/clues/{clue_id}")
def clue_delete(book_id: str, clue_id: str) -> dict:
    return _run(mom.clue_delete, book_id, clue_id)


@router.get("/suspects")
def suspects(book_id: str, position: int) -> dict:
    """M2: everyone met so far with your current suspicion (0..1) and its history."""
    return _run(mom.suspects, book_id, position)


class SuspicionReq(BaseModel):
    name: str
    suspicion: float = Field(ge=0, le=1)
    position: int = Pos
    note: str | None = Field(default=None, max_length=200)


@router.put("/suspects")
def set_suspicion(book_id: str, req: SuspicionReq) -> dict:
    return _run(mom.set_suspicion, book_id, req.name, req.suspicion, req.position, req.note)


@router.get("/suspects/replay")
def suspicion_replay(book_id: str, position: int) -> dict:
    """M2: suspicion replay at the reveal, with the culprit Prism reads from the opened envelope."""
    return _run(mom.suspicion_replay, book_id, position)


class FairReq(BaseModel):
    position: int = Pos
    envelope_id: str | None = None
    question: str | None = Field(default=None, max_length=500)


@router.post("/fair-play")
def fair_play(book_id: str, req: FairReq) -> dict:
    """M4: which earlier passages pointed to the answer, and how many you pinned."""
    return _run(mom.fair_play, book_id, req.position, req.envelope_id, req.question)


# ---------- C1-C6: classics ----------


@router.get("/old-words")
def old_words(book_id: str, chapter: int, page: int = 0) -> dict:
    """C1: old words on this page, to underline inline."""
    return _run(classics.old_words_on_page, book_id, chapter, page)


@router.get("/word")
def word(book_id: str, word: str, position: int, language: str = "en-IN") -> dict:
    """C1: tap any word: meaning in this sentence (labelled dictionary, outside the book), translated if asked."""
    return _run(classics.word_meaning, book_id, word, position, language)


@router.get("/background")
def background(book_id: str, chapter: int, position: int) -> dict:
    """C2: historical background for this chapter's customs (labelled outside the book)."""
    return _run(classics.background, book_id, chapter, position)


@router.get("/then-and-now")
def then_and_now(book_id: str, chapter: int, position: int) -> dict:
    """C3: money and measures in this chapter, in today's terms (approximate, outside the book)."""
    return _run(classics.then_and_now, book_id, chapter, position)


class ConvertReq(BaseModel):
    phrase: str = Field(min_length=1, max_length=120)
    position: int = Pos


@router.post("/convert")
def convert(book_id: str, req: ConvertReq) -> dict:
    return _run(classics.convert, book_id, req.phrase, req.position)


@router.get("/author-card")
def author_card(book_id: str, language: str = "en-IN") -> dict:
    """C4: the author's world (outside the book), no plot."""
    return _run(classics.author_card, book_id, language)


@router.get("/then-vs-city")
def then_vs_city(book_id: str, chapter: int, position: int, city: str | None = None) -> dict:
    """C5: this book's customs mapped to life in your city (outside the book)."""
    return _run(classics.then_vs_city, book_id, chapter, position, city)


class WordAdd(BaseModel):
    word: str = Field(min_length=1, max_length=40)
    meaning: str = Field(min_length=1, max_length=200)
    sentence: str = Field(default="", max_length=600)
    position: int = Pos


@router.get("/words")
def words(book_id: str, due_only: bool = False) -> dict:
    """C6: the word bank (spaced deck)."""
    return _run(classics.words_list, book_id, due_only)


@router.post("/words")
def words_add(book_id: str, req: WordAdd) -> dict:
    return _run(classics.words_add, book_id, req.word, req.meaning, req.sentence, req.position)


class WordReview(BaseModel):
    remembered: bool


@router.post("/words/{item_id}/review")
def words_review(book_id: str, item_id: str, req: WordReview) -> dict:
    return _run(classics.words_review, book_id, item_id, req.remembered)


@router.delete("/words/{item_id}")
def words_delete(book_id: str, item_id: str) -> dict:
    return _run(classics.words_delete, book_id, item_id)


@router.get("/memory")
def memory(book_id: str) -> list[dict]:
    """Memory items for Today (G2): [{id, kind, book_id, front, back, context, source_position, level, due, created}]."""
    _run(fc.book, book_id)
    return classics.memory_items(book_id)


# ---------- K1-K4: children's ----------


@router.get("/kids/page")
def kids_page(book_id: str, chapter: int, page: int = 0, language: str = "en-IN") -> dict:
    """K1: picture-word meanings (emoji) and three fun questions."""
    return _run(kids.kids_page, book_id, chapter, page, language)


class NarrateReq(BaseModel):
    chapter: int = Pos
    page: int = Pos
    language: str = "en-IN"
    pace: float = Field(default=0.9, ge=0.5, le=1.5)


@router.post("/kids/narrate")
def kids_narrate(book_id: str, req: NarrateReq) -> dict:
    """K1: expressive narration (storyteller voice + character voices). Clips like /cast-audio."""
    return _run(kids.kids_narrate, book_id, req.chapter, req.page, req.language, req.pace)


class StoryReq(BaseModel):
    prediction: str = Field(min_length=1, max_length=600)
    position: int = Pos
    language: str = "en-IN"


@router.post("/kids/storyteller")
def storyteller_add(book_id: str, req: StoryReq) -> dict:
    """K2: the child's guess (typed or from /stt) goes on the sound shelf; a warm reply, no grading."""
    return _run(kids.storyteller_add, book_id, req.prediction, req.position, req.language)


@router.get("/kids/storyteller")
def storyteller_list(book_id: str, position: int) -> dict:
    return _run(kids.storyteller_list, book_id, position)


class RevealReq(BaseModel):
    position: int = Pos
    language: str = "en-IN"


@router.post("/kids/storyteller/{item_id}/reveal")
def storyteller_reveal(book_id: str, item_id: str, req: RevealReq) -> dict:
    return _run(kids.storyteller_reveal, book_id, item_id, req.position, req.language)


@router.post("/kids/read-along")
async def read_along(book_id: str, audio: UploadFile = File(...), sentence: str = Form(...), language: str = Form("en-IN")) -> dict:
    """K3: words light up as the child reads them (Saaras). Stars, never a score."""
    await _off(fc.book, book_id)
    data = await audio.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Recording too long.")
    return await _off(kids.read_along, data, audio.filename or "reading.webm", sentence, language)


@router.get("/kids/sfx")
def kids_sfx(book_id: str, chapter: int, page: int = 0) -> dict:
    """K4: words on the page that make a sound (from a fixed library the browser synthesises)."""
    return _run(kids.sfx, book_id, chapter, page)
