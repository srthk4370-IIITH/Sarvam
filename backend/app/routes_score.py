"""Composed score (SC1): the musical plan of one reader page."""

from fastapi import APIRouter, HTTPException, Query

from app import score as score_mod
from app import you_social

router = APIRouter()
router.include_router(you_social.router)  # share with friends, inbox


@router.get("/books/{book_id}/score")
def get_score(book_id: str, chapter: int, page: int = 0, position: int | None = Query(default=None, ge=0)) -> dict:
    try:
        return score_mod.score(book_id, chapter, page, position)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
