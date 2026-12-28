"""Which parts of a book's sidecars belong to one reader, and who is reading.

A sidecar is kept per book. Caches made from the book text stay there, shared by everyone. Everything a
reader made or did (the keys in USER_KEYS, and the whole "reader" sidecar) lives in a second document,
"<kind>~<user id>", next to it. app.store does the split and merge, so features just read and write
their sidecar and only ever see their own reader's data.

The current user comes from the request (app.reader_model.identify_reader). Outside a request, or when a
request names nobody, it is "local". A new thread must copy the context (contextvars.copy_context) or
use `as_user`.
"""

from __future__ import annotations

import contextlib
import contextvars

SEP = "~"  # not allowed in user ids, book ids or kind names

ALL = None  # the whole sidecar is the reader's
USER_KEYS: dict[str, frozenset[str] | None] = {
    "reader": ALL,
    "offers": ALL,
    "state": frozenset({"envelopes", "pins", "echoes", "chats", "talk_memory", "teachback", "teachback_asked",
                        "memory", "episode", "letters", "why", "word_bank", "words"}),
    "reading": frozenset({"sessions", "goal", "wrapups", "wrapup_keys", "chapter_names", "moments_seen", "why",
                          "spoilers_unlocked", "cards", "fold_settings", "last_position", "journal",
                          "journal_summary", "narrator"}),
    "fiction": frozenset({"cliff", "chapter_names", "rules", "clues", "suspicion", "forecasts", "storyteller",
                          "memory_items", "reactions"}),
    "guide": frozenset({"path"}),
    "genre": frozenset({"impressions", "shaky", "voice_answers", "heard"}),
    "nonfiction": frozenset({"choices", "interviews", "letters", "checklist", "reflections", "plans",
                             "last_nudge", "rulebook", "edition"}),
    "page": frozenset({"clue_pages", "pin_pages", "word_pages"}),
    "study": frozenset({"cards", "confusions", "step_guesses", "exam", "mindshift", "steelman", "anthology",
                        "readings"}),
}

# The user named on this request (see app.you.identify); None when the request names nobody.
uid_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("reader_uid", default=None)


def current() -> str:
    return uid_var.get() or "local"


# A reader trying the room without an account. The server keeps nothing about them.
DEMO_PREFIX = "demo_"


def is_demo(uid: str | None = None) -> bool:
    """`uid`, or whoever is asking now."""
    uid = uid or uid_var.get()
    return bool(uid) and uid.startswith(DEMO_PREFIX)


@contextlib.contextmanager
def as_user(uid: str):
    token = uid_var.set(uid)
    try:
        yield
    finally:
        uid_var.reset(token)


def name(kind: str, uid: str | None = None) -> str:
    """Stored name of one reader's part of a sidecar."""
    return f"{kind}{SEP}{uid or current()}"


def read(backend, book_id: str, kind: str):
    """The sidecar as the current reader sees it: the shared part plus their own, or None."""
    if kind not in USER_KEYS:
        return backend.read_sidecar(book_id, kind)
    keys = USER_KEYS[kind]
    mine = backend.read_sidecar(book_id, name(kind))
    if keys is ALL:
        return mine
    shared = backend.read_sidecar(book_id, kind)
    if shared is None and mine is None:
        return None
    return {**{k: v for k, v in (shared or {}).items() if k not in keys}, **(mine or {})}


def write(backend, book_id: str, kind: str, data, indent: int | None = None) -> None:
    if kind not in USER_KEYS:
        backend.write_sidecar(book_id, kind, data, indent)
        return
    keys = USER_KEYS[kind]
    mine = data if keys is ALL else {k: v for k, v in data.items() if k in keys}
    # a demo reader's own part is never written; shared caches made from the book still are
    if not is_demo() and mine != (backend.read_sidecar(book_id, name(kind)) or {}):
        backend.write_sidecar(book_id, name(kind), mine, indent)
    if keys is ALL:
        return
    old = backend.read_sidecar(book_id, kind)
    shared = {k: v for k, v in data.items() if k not in keys}
    # Data from before the split stays where it is (nobody sees it) until the wipe script backs it up.
    shared.update({k: v for k, v in (old or {}).items() if k in keys})
    if shared != (old or {}):
        backend.write_sidecar(book_id, kind, shared, indent)
