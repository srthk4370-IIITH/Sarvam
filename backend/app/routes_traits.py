"""Routes for Genre blend (PRD 1.11) and traits + building blocks (PRD 5.3)."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app import access, traits
from app.sarvam import client as sarvam

router = APIRouter()


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except IndexError:
        raise HTTPException(404, "Chapter not found.")
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out.")
    except sarvam.SarvamError as e:
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


@router.get("/books/{book_id}/genre")
def get_genre(book_id: str, refresh: bool = False) -> dict:
    return _run(traits.genre_blend, book_id, refresh=refresh)


class GenreEdit(BaseModel):
    primary: str
    secondary: str | None = None
    subgenre: str | None = None
    classic: bool | None = None


@router.put("/books/{book_id}/genre", dependencies=[Depends(access.owner_only)])
def edit_genre(book_id: str, req: GenreEdit) -> dict:
    return _run(traits.set_genre, book_id, req.primary, req.secondary, req.subgenre, req.classic)


@router.get("/books/{book_id}/traits")
def get_traits(book_id: str, chapter: int) -> dict:
    return _run(traits.active_blocks, book_id, chapter)


@router.get("/traits/registry")
def registry() -> dict:
    return {"categories": traits.CATEGORIES, "subgenres": traits.SUBGENRES,
            "traits": traits.TRAITS, "features": traits.FEATURES, "max_active": traits.MAX_ACTIVE}
