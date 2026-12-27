"""The moment queue for one page (PRD 6.0)."""

import logging

from fastapi import APIRouter, HTTPException, Query

from app import glimpses as engine
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)
router = APIRouter()


@router.get("/books/{book_id}/moments")
def page_moments(book_id: str, chapter: int, page: int = 0, position: int = Query(ge=0),
                 glimpses: bool = True, questions: bool = True, never: str = "") -> dict:
    try:
        return engine.for_page(book_id, chapter, page, position, glimpses=glimpses, questions=questions,
                               never=tuple(k for k in never.split(",") if k))
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out.")
    except sarvam.SarvamError as e:
        log.warning("moments failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")
