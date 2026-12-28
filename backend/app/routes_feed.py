"""Route for the For-you feed (FY1). Logic in app/feed.py."""

from __future__ import annotations

import base64

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app import access, brain, catalogue, feed, feed_social, fiction_core, search, store, you
from app.routes_reading import _run

router = APIRouter()


@router.get("/feed")
def get_feed(limit: int = Query(20, ge=1, le=100), positions: str | None = None,
             uid: str = Depends(you.user_id)) -> dict:
    try:
        at = feed.parse_positions(positions)
    except (ValueError, TypeError):
        raise HTTPException(400, 'positions must be JSON like {"<book_id>": 120}.')
    return _run(feed.feed, uid, limit, at)


@router.get("/feed/reels")
def get_reels(cursor: str | None = Query(None, max_length=60), language: str | None = None, uid: str = Depends(you.user_id)) -> dict:
    return _run(feed_social.reels, uid, cursor, language)


class Seen(BaseModel):
    ids: list[str] = Field(max_length=50)


@router.post("/feed/reels/seen")
def seen_reels(body: Seen, uid: str = Depends(you.user_id)) -> dict:
    feed_social.mark_seen(uid, body.ids)
    return {"ok": True}


@router.post("/feed/reels/later/{book_id}")
def later(book_id: str, uid: str = Depends(you.user_id)) -> dict:
    """Onto the shelf, for the books that have no catalogue number to add them by."""
    book = store.get_book(book_id)
    if book is None or you.is_demo(uid) or not access.can_read(book, uid):
        raise HTTPException(404, "Book not found.")
    catalogue.remember_added(uid, book_id)
    return {"ok": True}


@router.get("/feed/reels/audio/{book_id}/{position}")
def get_reel_audio(book_id: str, position: int, language: str | None = None, uid: str = Depends(you.user_id)) -> Response:
    """WAV of one line reel, made on first request. Only for lines the viewer has reached."""
    audio = _run(feed_social.reel_audio, uid, book_id, position, language)
    return Response(base64.b64decode(audio), media_type="audio/wav", headers={"Cache-Control": "private, max-age=86400"})


def _count(book_id: str, position: int) -> dict:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    brain.ensure_ahead(book_id, search.locate(book, position)["chapter"], ahead=0)
    reading = brain.ensure_partial(book_id, position)
    view = brain.view(book_id, position)
    # bonds from relationship snapshots already read: counting never calls the model
    world = fiction_core.side_load(book_id).get("world", {})
    bonds = {tuple(sorted((r["a"], r["b"]))) for rec in world.values() for r in rec.get("relations", [])
             if r.get("pos") is not None and r["pos"] <= position and r["a"] != r["b"]}
    return {"people": len(view["people"]), "places": len(view["places"]),
            "threads": len({t["question"] for t in view["threads"] if not t["resolved"]}),
            "bonds": len(bonds), "working": reading or brain.status(book_id)["working"]}


@router.get("/books/{book_id}/brain/count")
def brain_count(book_id: str, position: int = Query(0, ge=0)) -> dict:
    """What the reader has so far; the same view() the Brain page draws."""
    return _run(_count, book_id, position)
