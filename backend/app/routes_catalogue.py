"""Catalogue, recommendations and reader suggestions (PRD 7.15, FY3)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app import catalogue, you

router = APIRouter()
User = Depends(you.user_id)


@router.get("/catalogue/recommend")
def recommend(limit: int = Query(12, ge=1, le=40), uid: str = User) -> dict:
    return catalogue.recommend(uid, limit)


@router.get("/catalogue/search")
def search(q: str = Query("", max_length=100), category: str | None = None,
           language: str | None = None, cursor: str | None = None,
           limit: int = Query(24, ge=1, le=60)) -> dict:
    return catalogue.search(q, category, limit, language, cursor)


@router.post("/catalogue/{gutenberg_id}/add")
def add(gutenberg_id: int, keep: bool = True, uid: str = User) -> dict:
    """keep=false fetches the book without putting it on this reader's shelf (Hear it before you start)."""
    return catalogue.add_to_shelf(gutenberg_id, uid if keep else None)


@router.get("/social/suggest-readers")
def suggest_readers(uid: str = User) -> dict:
    return {"users": catalogue.suggest_readers(uid)}
