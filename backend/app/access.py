"""Who may read or change a book.

A book a reader uploaded carries `owner` (their user id), plus `readers`: others who uploaded the very
same file, so share the one stored copy. Catalogue books (`public`) and books saved
before ownership existed (no `owner`) are readable by everyone. Changing a book's own details is for
its owner only. Everything a reader writes about a book is already per reader (app.user_state).
"""

from __future__ import annotations

import json

from fastapi import HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from app import store, user_state

NOT_FOUND = "Book not found."  # someone else's upload looks exactly like a missing book


def _known_classic(book: dict) -> bool:
    """A public-domain book we list ourselves (title and author both match the catalogue).

    Only ever asked about books with no owner: those are seed classics or uploads from before
    ownership existed. Every upload since carries an owner, so a title can't be used to open one.
    """
    from app import catalogue

    if book.get("file_hash") or book.get("format") == "photos":  # came from someone's file or camera
        return False
    title = book.get("title") or ""
    known = catalogue.KNOWN_AUTHORS.get(catalogue.title_key(title))
    if known and not book.get("author"):  # seed classics saved before authors were stored
        return True
    key = catalogue.work_key(title, book.get("author"))
    if not key.split("|")[0] or not key.split("|")[1]:
        return False
    if known and catalogue.work_key(title, known) == key:
        return True
    try:
        return any(catalogue.work_key(r.get("title") or "", r.get("author")) == key for r in catalogue.entries())
    except Exception:  # the catalogue store being down must not open private books
        return False


# the three books open without an account, matched by title so ids can differ between servers
DEMO_TITLES = ("pride and prejudice", "autobiography of benjamin franklin", "franklin autobiography", "gitanjali")


def _demo_can_read(book: dict) -> bool:
    title = (book.get("title") or "").strip().lower().removeprefix("the ")
    return title.startswith(DEMO_TITLES) and (bool(book.get("public")) or (not book.get("owner") and _known_classic(book)))


def can_read(book: dict, uid: str | None = None) -> bool:
    """`book` is a stored book. Outside a signed-in request (scripts, jobs) everything is open.

    Deny by default: a book with no owner is open only when it is marked public or is positively a
    seed classic. Anything else ownerless is an old upload and stays private; its uploader gets it
    back by adding the same file again (the shelf check shares the stored copy with them).
    """
    uid = uid or user_state.uid_var.get()
    if user_state.is_demo(uid):
        return _demo_can_read(book)
    if uid is None or bool(book.get("public")) or uid in (book.get("readers") or ()):
        return True
    if book.get("owner"):
        return book["owner"] == uid
    return _known_classic(book)


def share(book_id: str) -> None:
    """The current reader has just sent this book's exact file: let them read the stored copy."""
    uid, book = user_state.uid_var.get(), store.get_book(book_id)
    if uid and book and not can_read(book, uid):
        store.update_key(book_id, "readers", [*(book.get("readers") or []), uid])


def _book_ids(value) -> list[str]:
    """Every `book_id` / `book_ids` anywhere in a JSON value."""
    found: list[str] = []
    stack = [value]
    while stack:
        v = stack.pop()
        if isinstance(v, dict):
            for k, x in v.items():
                if k == "book_id" and isinstance(x, str):
                    found.append(x)
                elif k == "book_ids" and isinstance(x, list):
                    found += [i for i in x if isinstance(i, str)]
                else:
                    stack.append(x)
        elif isinstance(v, list):
            stack += v
    return found


async def _requested_ids(request: Request) -> set[str]:
    ids = set(request.query_params.getlist("book_id"))
    if "book_id" in request.path_params:
        ids.add(str(request.path_params["book_id"]))
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        kind = request.headers.get("content-type", "").lower()
        if "multipart/" in kind or "urlencoded" in kind:
            for key, value in (await request.form()).multi_items():
                if not isinstance(value, str):
                    continue
                if key == "book_id":
                    ids.add(value)
                elif value.startswith("{"):  # JSON carried in a form field (the agent's context)
                    try:
                        ids.update(_book_ids(json.loads(value)))
                    except (ValueError, RecursionError):
                        pass
        else:
            try:
                ids.update(_book_ids(json.loads(await request.body() or b"null")))
            except (ValueError, RecursionError):
                pass
    return ids


def _check(ids: set[str]) -> None:
    for book_id in ids:
        book = store.get_meta(book_id) if book_id.isalnum() else None
        if book is not None and not can_read(book):
            raise HTTPException(404, NOT_FOUND)


async def guard_books(request: Request = None) -> None:  # None on websocket routes, which name no book
    """App-wide dependency: every book id a request names must be one this reader may read."""
    if request is None or user_state.uid_var.get() is None:
        return
    ids = await _requested_ids(request)
    if ids:
        await run_in_threadpool(_check, ids)


def owner_only(book_id: str) -> None:
    """Route dependency for changes to the book itself."""
    book = store.get_meta(book_id)
    if book is None or not can_read(book):
        raise HTTPException(404, NOT_FOUND)
    if book.get("public") or book.get("owner") != user_state.current():
        raise HTTPException(403, "Only the reader who added this book can change it.")
