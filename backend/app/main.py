"""FastAPI entry point: ingest books, serve reader pages, read aloud in any language."""

import os

from fastapi.concurrency import run_in_threadpool
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app import access, caching, catalogue, you
from app import store
from app.errors import FRIENDLY, friendly_502
from app.sarvam import client as sarvam
from app.sarvam import models

app = FastAPI(title="Reading companion API", dependencies=[Depends(access.guard_books)])

app.add_middleware(caching.Gzip)  # inside CORS and sign-in, so it sees each route's whole reply
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Next-Cursor"],
    max_age=86400,  # one preflight a day, not one per request
)


@app.get("/health")
def health() -> dict:
    from app import graph, store as _store

    backend = _store.backend
    return {
        "ok": True,
        "sarvam_key_set": bool(os.getenv("SARVAM_API_KEY")),
        "documents": "mongodb" if type(backend).__name__ == "MongoBackend" else "json",
        "graph": "neo4j" if graph.enabled() else "off",
    }


@app.get("/languages")
def languages(response: Response) -> list[dict]:
    response.headers["Cache-Control"] = caching.PUBLIC
    return [{"code": code, "name": name} for code, name in models.LANGUAGE_NAMES.items()]


class ReadAloudRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    language: str = "en-IN"
    source_language: str = "en-IN"
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


class ReadAloudResponse(BaseModel):
    text: str
    language: str
    voice: str
    audios: list[str]  # base64 WAV clips, play in order


@app.post("/read-aloud", response_model=ReadAloudResponse)
def read_aloud(req: ReadAloudRequest) -> ReadAloudResponse:
    if req.language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {req.language} is not supported yet.")
    try:
        text = sarvam.translate(req.text, req.language, req.source_language)
        audios = sarvam.speak(text, req.language, req.pace)
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        raise friendly_502(e)
    return ReadAloudResponse(
        text=text, language=req.language, voice=models.NARRATOR_VOICES[req.language], audios=audios
    )


MAX_UPLOAD_BYTES = 100 * 1024 * 1024


@app.post("/books")
async def upload_book(file: UploadFile = File(...), language: str = Form("en-IN"), uid: str = Depends(you.user_id)) -> dict:
    """PRD 1.1: upload a PDF, EPUB or TXT onto your shelf; returns the book summary (already=True for a copy)."""
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File is larger than 100 MB.")
    return await run_in_threadpool(catalogue.upload, uid, file.filename or "book.txt", data, language)


@app.get("/books")
def books(request: Request, shelf: str | None = None, limit: int | None = Query(None, ge=1, le=500),
          cursor: str | None = None, uid: str = Depends(you.user_id)) -> Response:
    """The shelf, newest first. `limit` returns a slice; X-Next-Cursor is the `cursor` for the next one."""
    rows = catalogue.shelf_books(uid, shelf)
    if cursor:
        rows = rows[next((i + 1 for i, b in enumerate(rows) if b["id"] == cursor), len(rows)):]
    headers = {}
    if limit and len(rows) > limit:
        rows = rows[:limit]
        headers["X-Next-Cursor"] = rows[-1]["id"]
    return caching.tagged(request, rows, "private, no-cache", headers)


@app.get("/books/{book_id}")
def book_contents(book_id: str, request: Request) -> Response:
    """Table of contents with page counts per chapter."""
    b = store.get_contents(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    for key in store.ACCESS_KEYS:
        b.pop(key, None)
    return caching.tagged(request, b, caching.BOOK)


def _page(head: dict, ch: dict, chapter: int, page: int) -> dict:
    passages = [ch["passages"][i] for i in ch["pages"][page]]
    return {
        "book_id": head["id"],
        "chapter": chapter,
        "chapter_title": ch["title"],
        "page": page,
        "pages_in_chapter": len(ch["pages"]),
        "chapters": head["chapters"],
        "passages": passages,
        "start": passages[0]["start"],
        "language": head.get("language") or "en-IN",
    }


@app.get("/books/{book_id}/chapters/{chapter}/pages/{page}")
def book_page(book_id: str, chapter: int, page: int, request: Request) -> Response:
    """One reader page: its passages, sentences and positions (PRD 2.4, paginated)."""
    head = store.get_meta(book_id)
    if head is None:
        raise HTTPException(404, "Book not found.")
    ch = store.get_chapter(book_id, chapter)
    if ch is None:
        raise HTTPException(404, "Chapter not found.")
    if not 0 <= page < len(ch["pages"]):
        raise HTTPException(404, "Page not found.")
    from app import brain as brain_mod
    brain_mod.ensure_ahead(book_id, chapter)  # keep the Brain a couple of chapters ahead of the reader
    return caching.tagged(request, _page(head, ch, chapter, page), caching.BOOK)


@app.get("/books/{book_id}/pages")
def book_pages(book_id: str, request: Request, from_chapter: int = Query(0, ge=0), from_page: int = Query(0, ge=0),
               count: int = Query(3, ge=1, le=8)) -> Response:
    """Up to 8 pages in order, across chapters, for fetching ahead: it is not reading, so nothing is built."""
    head = store.get_meta(book_id)
    if head is None:
        raise HTTPException(404, "Book not found.")
    out: list[dict] = []
    chapter, page = from_chapter, from_page
    while len(out) < count and chapter < head["chapters"]:
        ch = store.get_chapter(book_id, chapter)
        if ch is None:
            break
        out += [_page(head, ch, chapter, n) for n in range(page, min(len(ch["pages"]), page + count - len(out)))]
        chapter, page = chapter + 1, 0
    return caching.tagged(request, {"pages": out}, caching.BOOK)


@app.post("/books/{book_id}/brain/build")
def build_brain(book_id: str, upto_chapter: int = 0) -> dict:
    """Build the Book Brain up to a chapter (PRD 5.1). Already-built chapters are skipped."""
    from app import brain

    try:
        b = brain.build(book_id, upto_chapter)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out.")
    except sarvam.SarvamError as e:
        raise friendly_502(e)
    return {"built_chapters": sorted(b["chapters_done"])}


@app.get("/books/{book_id}/brain/status")
def brain_status(book_id: str) -> dict:
    """PRD 1.8 waking Brain: background build progress and counts found so far."""
    from app import brain as brain_mod
    return brain_mod.status(book_id)


@app.get("/books/{book_id}/brain")
def get_brain(book_id: str, position: int) -> dict:
    """The Brain as of the reader's position: nothing later is returned (spoiler wall)."""
    from app import brain

    try:
        view = brain.view(book_id, position)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    _thread_sources(book_id, position, view)
    return view


def _thread_sources(book_id: str, position: int, view: dict) -> None:
    """Ground each open thread in the book: the sentences (at or before the reader's position) that
    raised it, found by shared distinctive words. Exact text only; nothing is generated."""
    from app import search
    from app.feed import ABBREVIATION

    book = store.get_book(book_id)
    if not book:
        return
    by_ch = {c["index"]: c for c in book.get("chapters", [])}
    names = set()
    for p in view.get("people", []):
        names |= set(search._tokens(p.get("name", "")))
    for t in view.get("threads", []):
        ch = by_ch.get(t.get("chapter"))
        if not ch:
            continue
        terms = {w for w in search._tokens(t["question"]) if len(w) > 3}
        if not terms:
            continue
        found = []
        for psg in ch.get("passages", []):
            if psg["start"] > position:
                break
            at = psg["start"]
            previous = ""
            for sent in psg.get("sentences", []):
                half = bool(ABBREVIATION.search(sent.strip()) or ABBREVIATION.search(previous.strip()))
                previous = sent
                toks = set(search._tokens(sent))
                hit = terms & toks
                score = len(hit) + len(hit - names)  # non-name words count double
                if not half and len(hit) >= 2 and len(sent.strip()) >= 40:
                    found.append((score, at, sent.strip()))
                at += len(sent) + 1
        found.sort(key=lambda x: -x[0])
        t["sources"] = [{"position": at, "text": (s if len(s) <= 260 else s[:257].rsplit(" ", 1)[0] + "…")} for _, at, s in sorted(found[:3], key=lambda x: x[1])]


# ---------- Companion, hooks and voice (PRD 2.9-2.12, T1-T3, F2) ----------

import logging

from fastapi import Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


@app.exception_handler(RequestValidationError)
async def _invalid(_: Request, exc: RequestValidationError):
    logging.info("Invalid request: %s", exc.errors())
    return JSONResponse(status_code=422, content={"detail": "That didn't look right. Check what you entered and try again."})


@app.exception_handler(KeyError)
async def _not_found(_: Request, exc: KeyError):
    return JSONResponse(status_code=404, content={"detail": "Book not found."})


@app.exception_handler(sarvam.CreditsExhausted)
async def _credits(_: Request, exc: Exception):
    return JSONResponse(status_code=402, content={"detail": "Sarvam credits have run out."})


@app.exception_handler(sarvam.OverBudget)
async def _over_budget(_: Request, exc: Exception):
    return JSONResponse(status_code=429, content={"detail": str(exc)})


@app.exception_handler(sarvam.SarvamError)
async def _sarvam_error(_: Request, exc: Exception):
    logging.error("Sarvam call failed: %s", exc)
    return JSONResponse(status_code=502, content={"detail": FRIENDLY})


@app.exception_handler(StarletteHTTPException)
async def _http_error(request: Request, exc: StarletteHTTPException):
    """Routers that put the model's error text in a 502 are cleaned up here."""
    if exc.status_code == 502 and "having trouble" in str(exc.detail):
        logging.error("Sarvam call failed: %s", exc.detail)
        exc = StarletteHTTPException(502, FRIENDLY)
    return await http_exception_handler(request, exc)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    help_level: str = "companion"
    language: str = "en-IN"


@app.get("/books/{book_id}/ask/sources")
def ask_sources(book_id: str, q: str, position: int) -> dict:
    """Sources first: what Ask will read from, shown while it writes the answer."""
    from app import companion
    return companion.sources_first(book_id, q[:500], position)


@app.post("/books/{book_id}/ask")
def ask(book_id: str, req: AskRequest) -> dict:
    from app import companion
    return companion.ask(book_id, req.question, req.position, req.help_level, req.language)


class TalkRequest(BaseModel):
    character: str
    message: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    history: list[dict] = []
    language: str = "en-IN"


@app.post("/books/{book_id}/talk")
def talk(book_id: str, req: TalkRequest) -> dict:
    from app import companion
    return companion.talk(book_id, req.character, req.message, req.position, req.history, req.language)


class EnvelopeRequest(BaseModel):
    question: str
    guess: str = Field(min_length=1, max_length=1000)
    confidence: float = 0.5
    position: int = Field(ge=0)


@app.get("/books/{book_id}/envelopes/suggest")
def envelope_suggest(book_id: str, chapter: int) -> dict:
    from app import moments
    return moments.suggest_prediction(book_id, chapter)


@app.get("/books/{book_id}/envelopes")
def envelopes(book_id: str, position: int) -> list[dict]:
    from app import moments
    return moments.list_envelopes(book_id, position)


@app.post("/books/{book_id}/envelopes")
def envelope_create(book_id: str, req: EnvelopeRequest) -> dict:
    from app import moments
    return moments.create_envelope(book_id, req.question, req.guess, req.confidence, req.position)


class PinRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)


@app.get("/books/{book_id}/pins")
def pins(book_id: str, position: int) -> list[dict]:
    from app import moments
    return moments.list_pins(book_id, position)


@app.post("/books/{book_id}/pins")
def pin_create(book_id: str, req: PinRequest) -> dict:
    from app import moments
    return moments.create_pin(book_id, req.question, req.position)


@app.get("/books/{book_id}/echo")
def echo(book_id: str, chapter: int) -> dict:
    from app import moments
    return moments.echo(book_id, chapter)


class EchoAnswer(BaseModel):
    chapter: int
    answer: str = Field(min_length=1, max_length=2000)
    position: int = 0


@app.post("/books/{book_id}/echo/answer")
def echo_answer(book_id: str, req: EchoAnswer) -> dict:
    from app import moments
    return moments.echo_answer(book_id, req.chapter, req.answer)


@app.get("/books/{book_id}/recap")
def recap(book_id: str, position: int, language: str = "en-IN") -> dict:
    from app import moments
    return moments.recap(book_id, position, language)


class RecapCheck(BaseModel):
    said: str = Field(min_length=1, max_length=3000)
    position: int = Field(ge=0)


@app.post("/books/{book_id}/recap/check")
def recap_check(book_id: str, req: RecapCheck) -> dict:
    from app import moments
    return moments.recap_check(book_id, req.said, req.position)


@app.get("/books/{book_id}/mood")
def mood(book_id: str, chapter: int, page: int = 0) -> dict:
    from app import moments
    return moments.mood(book_id, chapter, page)


@app.post("/stt")
async def stt(audio: UploadFile = File(...), language: str = Form("unknown")) -> dict:
    """Hold-to-talk: Saaras speech-to-text (codemix)."""
    data = await audio.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Recording too long.")
    return await run_in_threadpool(sarvam.transcribe, data, audio.filename or "speech.webm", language)


@app.post("/books/{book_id}/position-from-photo")
async def position_from_photo(book_id: str, photo: UploadFile = File(...)) -> dict:
    """Companion mode (PRD 1.4): snap the paper page you're on; Sarvam Vision reads it and we find it in the book."""
    from app import search

    b = await run_in_threadpool(store.get_book, book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    data = await photo.read()
    if len(data) > 25 * 1024 * 1024:
        raise HTTPException(413, "Photo is too large.")
    text = await run_in_threadpool(sarvam.parse_document, data, photo.filename or "page.jpg", b.get("language", "en-IN"))
    match = await run_in_threadpool(search.match_page, b, text)
    if match is None:
        raise HTTPException(422, "Couldn't find this page in the book. Try a clearer photo of the full page.")
    return match


from app import reader_model

app.middleware("http")(reader_model.identify_reader)


# ---------- Feature routers built in parallel (each lives in app/routes_<name>.py) ----------
import importlib
import logging

for _name in ("routes_cast", "routes_traits", "routes_export", "routes_today",
              "routes_reading", "routes_fiction", "routes_nonfiction", "routes_study", "routes_you", "routes_page", "routes_reader", "routes_genre",
              "routes_agent", "routes_voiceroom", "routes_score", "routes_feed", "routes_talk", "routes_catalogue", "routes_reviews", "routes_memory", "routes_moments", "routes_guide", "routes_auth", "social.routes", "social.links", "social.avatars", "social.images", "social.gifs"):
    try:
        app.include_router(importlib.import_module(f"app.{_name}").router)
    except ModuleNotFoundError as _e:
        if _e.name != f"app.{_name}":
            logging.exception("Router %s failed to import", _name)


from app.forum.routes import router as forum_router  # book forums (backend/SOCIAL_API.md)

app.include_router(forum_router)


@app.on_event("startup")
def _ensure_indexes() -> None:
    from app import indexes

    indexes.start()
