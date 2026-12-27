"""Routes for the reader model (PRD 6.4 "Dynamic by default")."""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app import offers, reader_model
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)
router = APIRouter()


class ReaderEvent(BaseModel):
    type: str  # unknown types are dropped in add_events, not rejected (one bad event lost the whole batch)
    at_position: int = Field(default=0, ge=0)
    data: dict = Field(default_factory=dict)


class ReaderEvents(BaseModel):
    events: list[ReaderEvent] = Field(max_length=100)


@router.post("/books/{book_id}/reader/events")
def events(book_id: str, req: ReaderEvents) -> dict:
    return {"stored": reader_model.add_events(book_id, [e.model_dump() for e in req.events])}


@router.get("/books/{book_id}/reader/profile")
def profile(book_id: str) -> dict:
    return reader_model.profile(book_id, summarise=True)


@router.get("/books/{book_id}/reader/next-moment")
def next_moment(book_id: str, position: int, peek: bool = False, language: str = "en-IN",
                event: str | None = None, chapter: int | None = None) -> dict:
    try:
        return reader_model.next_moment(book_id, position, peek, language, event, chapter)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/books/{book_id}/reader/hot-seat")
def hot_seat(book_id: str, position: int) -> dict:
    return reader_model.hot_seat_pick(book_id, position)


@router.get("/books/{book_id}/offer")
def offer(book_id: str, chapter: int, page: int, position: int) -> dict:
    """At most one tool that the page calls for right now (PRD 7.15 TO1), or {"offer": null}."""
    try:
        return offers.next_offer(book_id, chapter, page, position)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out.")
    except sarvam.SarvamError as e:
        log.warning("offer failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")
