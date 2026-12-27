"""Living page: one annotations call per reader page (PRD 6.4)."""

from fastapi import APIRouter, HTTPException, Query

from app import page_engine

router = APIRouter()


@router.get("/books/{book_id}/page/annotations")
def page_annotations(book_id: str, chapter: int, page: int = 0, position: int | None = Query(default=None, ge=0)) -> dict:
    try:
        return page_engine.annotations(book_id, chapter, page, position)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
