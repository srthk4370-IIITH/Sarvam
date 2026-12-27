"""Living page: one annotations call per reader page (PRD 6.4)."""

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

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


@router.post("/books/{book_id}/page/prefetch", status_code=202)
def page_prefetch(book_id: str, chapter: int, background: BackgroundTasks, page: int = 0,
                  position: int | None = Query(default=None, ge=0)) -> dict:
    """Warm a page's annotations before the reader turns to it."""
    background.add_task(page_engine.prefetch, book_id, chapter, page, position)
    return {"warming": {"chapter": chapter, "page": page}}
