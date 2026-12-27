"""Route for the For-you feed (FY1). Logic in app/feed.py."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from app import feed, you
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
