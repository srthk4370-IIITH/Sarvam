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


def can_read(book: dict, uid: str | None = None) -> bool:
    """`book` is a stored book. Outside a signed-in request (scripts, jobs) everything is open."""
    uid = uid or user_state.uid_var.get()
    return uid is None or not book.get("owner") or bool(book.get("public")) or book["owner"] == uid \
        or uid in (book.get("readers") or ())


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
        book = store.get_book(book_id) if book_id.isalnum() else None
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
    book = store.get_book(book_id)
    if book is None or not can_read(book):
        raise HTTPException(404, NOT_FOUND)
    if book.get("public") or book.get("owner") != user_state.current():
        raise HTTPException(403, "Only the reader who added this book can change it.")
