"""The reading guide (app.guide): what to read in a book and why, and which book to open."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StrictBool

from app import guide, you

router = APIRouter(tags=["guide"])
User = Depends(you.user_id)

P = "/books/{book_id}/guide"


class Need(BaseModel):
    need: str = Field(min_length=1, max_length=300)
    language: str = Field("en-IN", pattern=r"^[a-z]{2,3}-IN$")


class Done(BaseModel):
    chapter: int


class Reveal(BaseModel):
    chapter: int
    confirm: StrictBool = False


def _run(fn, *args):
    try:
        return fn(*args)
    except IndexError:
        raise HTTPException(404, "Chapter not found.")
    except PermissionError as e:
        raise HTTPException(403, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get(P)
def show(book_id: str, uid: str = User) -> dict:
    return _run(guide.view, book_id, you.is_demo(uid))


@router.post(P + "/prepare")
def prepare(book_id: str, uid: str = User) -> dict:
    return {"running": False if you.is_demo(uid) else _run(guide.prepare, book_id)}


@router.post(P + "/path")
def make_path(book_id: str, body: Need, uid: str = User) -> dict:
    return _run(guide.path, book_id, uid, body.need, body.language, you.is_demo(uid))


@router.put(P + "/path")
def done(book_id: str, body: Done, uid: str = User) -> dict:
    return {"path": None if you.is_demo(uid) else _run(guide.mark_done, book_id, body.chapter)}


@router.delete(P + "/path")
def leave(book_id: str, uid: str = User) -> dict:
    if not you.is_demo(uid):
        _run(guide.clear_path, book_id)
    return {"path": None}


@router.post(P + "/reveal")
def reveal(book_id: str, body: Reveal, uid: str = User) -> dict:
    if body.confirm is not True:
        raise HTTPException(409, "This says what happens. Confirm to see it.")
    return _run(guide.reveal, book_id, body.chapter, you.is_demo(uid))


@router.post("/guide/find")
def find(body: Need, uid: str = User) -> dict:
    return _run(guide.find, uid, body.need, body.language)
