"""Route for the For-you feed (FY1). Logic in app/feed.py."""

from __future__ import annotations

import base64

from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app import feed, feed_social, you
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
def get_reels(cursor: int = Query(0, ge=0), language: str | None = None, uid: str = Depends(you.user_id)) -> dict:
    return _run(feed_social.reels, uid, cursor, language)


@router.get("/feed/reels/audio/{book_id}/{position}")
def get_reel_audio(book_id: str, position: int, language: str | None = None, uid: str = Depends(you.user_id)) -> Response:
    """WAV of one line reel, made on first request. Only for lines the viewer has reached."""
    audio = _run(feed_social.reel_audio, uid, book_id, position, language)
    return Response(base64.b64decode(audio), media_type="audio/wav", headers={"Cache-Control": "private, max-age=86400"})
