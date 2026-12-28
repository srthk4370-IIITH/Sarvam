"""Routes for the general reading tools (PRD 7.1, 7.2, 7.9). Logic lives in app/reading_*.py."""

from __future__ import annotations

import logging

from fastapi.concurrency import run_in_threadpool
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app import access
from app import reading_follow as follow
from app import reading_ingest as ing
from app import reading_session as sess
from app import reading_voice as voice
from app.sarvam import client as sarvam

router = APIRouter()

MAX_PHOTO = 25 * 1024 * 1024
MAX_AUDIO = 10 * 1024 * 1024
MAX_DIGITISE = 500 * 1024 * 1024  # all files of one digitise request together


async def _off(fn, *args, **kwargs):
    """For async routes: run the blocking work (Sarvam calls, ingest, file writes) off the event loop,
    so one slow upload or recording doesn't stall every other reader on the single worker."""
    return await run_in_threadpool(_run, fn, *args, **kwargs)


def _run(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except KeyError:
        raise HTTPException(404, "Book not found.")
    except LookupError as e:
        raise HTTPException(404, str(e))
    except ValueError as e:
        raise HTTPException(400, str(e))
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        logging.getLogger(__name__).warning("sarvam call failed: %s", e)
        raise HTTPException(502, "Couldn't prepare this. Try again in a moment.")


async def _read(f: UploadFile, limit: int, what: str) -> bytes:
    data = await f.read()
    if len(data) > limit:
        raise HTTPException(413, f"{what} is too large.")
    if not data:
        raise HTTPException(400, f"{what} is empty.")
    return data


# ---------- Ingest (7.1) ----------

@router.post("/capture/check")
async def capture_check(photo: UploadFile = File(...)) -> dict:
    """1.3 Smart capture: blur, light, contrast, tilt and two-page spread, checked before any Vision call."""
    return await _off(ing.check_image, await _read(photo, MAX_PHOTO, "Photo"))


@router.post("/books/digitise")
async def digitise(files: list[UploadFile] = File(...), title: str = Form(""), language: str = Form("en-IN")) -> dict:
    """1.5 Digitise mode: many page photos (or a scanned PDF) → one book. Poll GET /digitise/{job_id}."""
    if len(files) > 400:
        raise HTTPException(413, "Up to 400 pages at a time.")
    if sum(f.size or 0 for f in files) > MAX_DIGITISE:
        raise HTTPException(413, "These pages are too large together. Send them in smaller batches.")
    items = [(f.filename or f"page-{i}.jpg", await _read(f, MAX_PHOTO * 4, "File")) for i, f in enumerate(files)]
    return await _off(ing.start_digitise, items, title.strip() or None, language)


@router.get("/digitise/{job_id}")
def digitise_status(job_id: str) -> dict:
    """Progress + 1.10 page check report."""
    return _run(ing.digitise_status, job_id)


@router.post("/digitise/{job_id}/pages/{index}/retake")
async def digitise_retake(job_id: str, index: int, photo: UploadFile = File(...)) -> dict:
    return await _off(ing.retake_page, job_id, index, await _read(photo, MAX_PHOTO, "Photo"))


@router.get("/books/{book_id}/page-report")
def page_report(book_id: str) -> dict:
    return _run(ing.page_report, book_id)


@router.get("/books/{book_id}/languages")
def languages(book_id: str, chapter: int | None = None, page: int | None = None, refresh: bool = False) -> dict:
    """1.6 Language per paragraph. With chapter+page: that page's passages; else the book mix."""
    if chapter is not None and page is not None:
        return _run(ing.page_languages, book_id, chapter, page)
    data = _run(ing.detect_languages, book_id, refresh)
    return {k: v for k, v in data.items() if k != "by_passage"}


@router.get("/books/{book_id}/meta/suggest")
def meta_suggest(book_id: str) -> dict:
    """1.7 Title and author read from the first pages (only if printed there)."""
    return _run(ing.suggest_meta, book_id)


class MetaConfirm(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    author: str | None = Field(default=None, max_length=300)


@router.post("/books/{book_id}/meta", dependencies=[Depends(access.owner_only)])
def meta_confirm(book_id: str, req: MetaConfirm) -> dict:
    return _run(ing.confirm_meta, book_id, req.title, req.author)


@router.get("/books/{book_id}/cover")
def cover(book_id: str):
    p = _run(ing.cover_path, book_id)
    if p is None:
        raise HTTPException(404, "No cover image for this book.")
    return FileResponse(p, media_type="image/jpeg")


@router.post("/books/{book_id}/brain/wake")
def brain_wake(book_id: str, upto_chapter: int | None = None) -> dict:
    """1.8 Build the Brain in the background; poll /brain/progress for the constellation."""
    return _run(ing.wake_brain, book_id, upto_chapter)


@router.get("/books/{book_id}/brain/progress")
def brain_progress(book_id: str) -> dict:
    return _run(ing.brain_progress, book_id)


class ShelfCheck(BaseModel):
    sha256: str = Field(min_length=64, max_length=64)


@router.post("/books/check")
def shelf_check(req: ShelfCheck) -> dict:
    """1.9 Before uploading: hash the file in the browser (SubtleCrypto SHA-256) and ask if it's already here."""
    dup = _run(ing.check_duplicate, req.sha256.lower())
    return {"duplicate": bool(dup), **(dup or {})}


@router.post("/books/smart")
async def smart_upload(file: UploadFile = File(...), language: str = Form("en-IN")) -> dict:
    """Upload with the shelf check (1.9), cover (1.7) and language map (1.6)."""
    data = await _read(file, 100 * 1024 * 1024, "File")
    try:
        return await _off(ing.smart_upload, file.filename or "book.txt", data, language)
    except HTTPException:
        raise
    except Exception:
        logging.warning("upload could not be read", exc_info=True)
        raise HTTPException(400, "Couldn't read this file. Try a PDF, EPUB or TXT that opens on your device.")


# ---------- Sessions (1.12, 1.14, 2.3, 2.21-2.23, D4) ----------

class SessionEvent(BaseModel):
    position: int = Field(ge=0)
    event: str = Field(default="progress", pattern="^(start|progress|end)$")


@router.post("/books/{book_id}/session")
def session(book_id: str, req: SessionEvent) -> dict:
    """Report the reader's position on open / page turn / close; powers progress, wrap-up and heartbeat."""
    return _run(sess.log_session, book_id, req.position, req.event)


class SittingRequest(BaseModel):
    position: int = Field(ge=0)
    minutes: int = 15
    mode: str = "read"
    days_away: float = 0
    language: str = "en-IN"


@router.post("/books/{book_id}/sitting")
def sitting(book_id: str, req: SittingRequest) -> dict:
    """Today = your next sitting (PRD 6.2): warm-up (2+ days away) → recall → pages to a breath mark → knot or cliff."""
    return _run(sess.sitting, book_id, req.position, req.minutes, req.mode, req.days_away, req.language)


@router.get("/books/{book_id}/bites")
def bites(book_id: str, position: int, minutes: float = 15, count: int = 4) -> dict:
    return _run(sess.bites, book_id, position, minutes, max(1, min(count, 12)))


@router.get("/books/{book_id}/breath-marks")
def breath_marks(book_id: str, chapter: int) -> list[dict]:
    from app import reading as rd
    return _run(lambda: sess.breath_marks(rd.book(book_id), chapter))


@router.get("/books/{book_id}/recap/depth")
def recap_depth(book_id: str, position: int, depth: str = "medium", language: str = "en-IN", audio: bool = False) -> dict:
    """1.14 Pick up where you stopped: short / medium / full recap of only what's been read."""
    return _run(sess.recap_depth, book_id, position, depth, language, audio)


@router.get("/books/{book_id}/progress")
def progress(book_id: str, position: int) -> dict:
    return _run(sess.progress, book_id, position)


class Goal(BaseModel):
    chapters_per_day: int = Field(ge=1, le=20)


@router.post("/books/{book_id}/progress/goal")
def progress_goal(book_id: str, req: Goal) -> dict:
    return _run(sess.set_goal, book_id, req.chapters_per_day)


@router.get("/books/{book_id}/cliff")
def cliff(book_id: str, position: int) -> dict:
    """2.22 Stop at a cliff or one more scene (Prism tension; never reveals what's next)."""
    return _run(sess.cliff, book_id, position)


@router.get("/books/{book_id}/heartbeat")
def heartbeat(book_id: str, from_position: int | None = None, to_position: int | None = None) -> dict:
    """2.23 Tension line of today's pages (or a range) with the peak to replay."""
    return _run(sess.heartbeat, book_id, from_position, to_position)


@router.get("/books/{book_id}/wrapup")
def wrapup(book_id: str, position: int, session_start: int | None = None, language: str = "en-IN") -> dict:
    """2.21 One skippable genre moment for the session's end. Prefer GET /moment, which applies the priority rule."""
    return _run(sess.wrapup, book_id, position, session_start, language)


class WrapupAnswer(BaseModel):
    kind: str
    answer: str = Field(min_length=1, max_length=2000)
    position: int = Field(ge=0)
    chapter: int | None = None


@router.post("/books/{book_id}/wrapup/answer")
def wrapup_answer(book_id: str, req: WrapupAnswer) -> dict:
    return _run(sess.wrapup_answer, book_id, req.kind, req.answer, req.position, req.chapter)


@router.get("/books/{book_id}/my-contents")
def my_contents(book_id: str) -> dict:
    return _run(sess.chapter_names, book_id)


@router.get("/books/{book_id}/moment")
def moment(book_id: str, position: int, event: str = "chapter_end", chapter: int | None = None,
           language: str = "en-IN", peek: bool = False) -> dict:
    """D4: at most ONE moment by the 4.2a priority (envelope reveal > pin chime > echo > prediction > wrap-up)."""
    from app import reader_model

    return _run(reader_model.next_moment, book_id, position, peek, language, event, chapter)


# ---------- Voice and language (2.2, 2.5, 2.8, 2.13, 2.19, D1) ----------

@router.get("/books/{book_id}/narrator/audition")
def narrator_audition(book_id: str, language: str | None = None) -> dict:
    return _run(voice.audition, book_id, language)


class NarratorChoice(BaseModel):
    language: str
    voice: str


@router.post("/books/{book_id}/narrator")
def narrator_choose(book_id: str, req: NarratorChoice) -> dict:
    return _run(voice.choose_narrator, book_id, req.language, req.voice)


class NarrateRequest(BaseModel):
    chapter: int = Field(ge=0)
    page: int = Field(ge=0)
    language: str | None = None
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


@router.post("/books/{book_id}/narrate")
def narrate(book_id: str, req: NarrateRequest) -> dict:
    """2.5 Page audio with per-clip sentence timings, for sentence highlight and tap-to-jump."""
    return _run(voice.narrate, book_id, req.chapter, req.page, req.language, req.pace)


@router.get("/books/{book_id}/codeswitch")
def codeswitch(book_id: str, chapter: int, page: int, level: int, language: str) -> dict:
    """2.8 Code-switch dial: 20 (dialogue) / 60 (most paragraphs) / 100 (all) in the weaker language."""
    return _run(voice.codeswitch, book_id, chapter, page, level, language)


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    help_level: str = "companion"
    language: str = "en-IN"


@router.post("/books/{book_id}/ask-in")
def ask_in(book_id: str, req: AskIn) -> dict:
    """2.13 + 2.16: ask with nicknames resolved; the answer is guaranteed in the asked language."""
    return _run(voice.ask_in, book_id, req.question, req.position, req.help_level, req.language)


class TalkIn(BaseModel):
    character: str
    message: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    history: list[dict] = []
    language: str = "en-IN"


@router.post("/books/{book_id}/talk-in")
def talk_in(book_id: str, req: TalkIn) -> dict:
    return _run(voice.talk_in, book_id, req.character, req.message, req.position, req.history, req.language)


@router.post("/books/{book_id}/voice-ask")
async def voice_ask(book_id: str, audio: UploadFile = File(...), position: int = Form(...),
                    help_level: str = Form("companion"), reply_language: str = Form(""), speak: bool = Form(True)) -> dict:
    """2.13 Speak in any language: Saaras auto-detects it and the answer comes back in it, as text and voice."""
    data = await _read(audio, MAX_AUDIO, "Recording")
    return await _off(voice.voice_ask, book_id, data, audio.filename or "speech.webm", position, help_level,
                reply_language or None, speak)


@router.post("/books/{book_id}/journal")
async def journal_add(book_id: str, position: int = Form(...), audio: UploadFile | None = File(None),
                      text: str = Form(""), language: str = Form("auto")) -> dict:
    """2.19 Book journal note: voice (Sarvam Dictate, Saaras fallback) or typed."""
    data = await _read(audio, MAX_AUDIO, "Recording") if audio is not None else None
    return await _off(voice.add_journal, book_id, position, data, (audio.filename if audio else None) or "note.webm",
                text or None, language)


@router.get("/books/{book_id}/journal")
def journal(book_id: str, position: int | None = None) -> dict:
    return _run(voice.journal, book_id, position)


@router.get("/books/{book_id}/journal/{entry_id}/audio")
def journal_audio(book_id: str, entry_id: str):
    p = _run(voice.journal_audio_path, book_id, entry_id)
    if p is None:
        raise HTTPException(404, "No recording for this note.")
    return FileResponse(p)


class SummaryRequest(BaseModel):
    language: str | None = None


@router.post("/books/{book_id}/journal/summary")
def journal_summary(book_id: str, req: SummaryRequest) -> dict:
    return _run(voice.journal_summary, book_id, req.language)


class CommandRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    position: int = Field(ge=0)
    chapter: int | None = None
    page: int | None = None


@router.post("/books/{book_id}/command")
def command(book_id: str, req: CommandRequest) -> dict:
    """D1 Voice commands from text (already transcribed)."""
    return _run(voice.command, book_id, req.text, req.position, req.chapter, req.page)


@router.post("/books/{book_id}/command/voice")
async def command_voice(book_id: str, audio: UploadFile = File(...), position: int = Form(...),
                        chapter: int | None = Form(None), page: int | None = Form(None)) -> dict:
    data = await _read(audio, MAX_AUDIO, "Recording")
    return await _off(voice.voice_command, book_id, data, audio.filename or "speech.webm", position, chapter, page)


# ---------- Follow and pull (2.1, 2.14-2.16, 2.18, 2.24, D3) ----------

@router.get("/books/{book_id}/opening")
def opening(book_id: str, position: int = 0) -> dict:
    """2.1 Opening card: three chapter-1 silhouettes (lit once met) + the reader's 'why this book' line."""
    return _run(follow.opening, book_id, position)


@router.post("/books/{book_id}/why")
async def why_set(book_id: str, audio: UploadFile | None = File(None), text: str = Form(""),
                  language: str = Form("unknown")) -> dict:
    data = await _read(audio, MAX_AUDIO, "Recording") if audio is not None else None
    return await _off(follow.set_why, book_id, text or None, data, (audio.filename if audio else None) or "why.webm", language)


@router.get("/books/{book_id}/why")
def why_get(book_id: str) -> dict:
    return _run(lambda: follow.get_why(book_id) or {"text": None, "has_audio": False})


@router.get("/books/{book_id}/why/audio")
def why_audio(book_id: str):
    p = _run(follow.why_audio_path, book_id)
    if p is None:
        raise HTTPException(404, "No recording yet.")
    return FileResponse(p)


class RewindRequest(BaseModel):
    query: str = Field(min_length=1, max_length=500)
    position: int = Field(ge=0)


@router.post("/books/{book_id}/rewind")
def rewind(book_id: str, req: RewindRequest) -> dict:
    """2.14 'Go back to when she found the letter' → a position among pages already read, plus a back chip."""
    return _run(follow.rewind, book_id, req.query, req.position)


class UnlockRequest(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    confirm: bool = False
    language: str = "en-IN"


@router.post("/books/{book_id}/spoiler-unlock")
def spoiler_unlock(book_id: str, req: UnlockRequest) -> dict:
    """2.15 Spoilers by choice: first call returns a warning; confirm=true answers once and logs it."""
    return _run(follow.unlock_spoiler, book_id, req.question, req.position, req.confirm, req.language)


@router.get("/books/{book_id}/spoiler-log")
def spoiler_log(book_id: str) -> list[dict]:
    return _run(follow.spoiler_log, book_id)


@router.get("/books/{book_id}/cards")
def cards(book_id: str, position: int) -> dict:
    return _run(follow.cards, book_id, position)


class SignCard(BaseModel):
    name: str
    position: int = Field(ge=0)
    confirmed: bool = True
    nickname: str | None = None
    note: str | None = None


@router.post("/books/{book_id}/cards")
def sign_card(book_id: str, req: SignCard) -> dict:
    """2.16 Confirm a character card and give them your own nickname (works in ask, talk, rewind, commands)."""
    return _run(follow.sign_card, book_id, req.name, req.position, req.confirmed, req.nickname, req.note)


@router.get("/books/{book_id}/fold")
def fold(book_id: str, chapter: int, page: int, preview: bool = False) -> dict:
    """2.18 Fold / filter labels for a page (off by default; stubs always expand to the full text)."""
    return _run(follow.fold, book_id, chapter, page, preview)


class FoldSettings(BaseModel):
    enabled: bool
    mode: str = "descriptions"


@router.post("/books/{book_id}/fold/settings")
def fold_settings(book_id: str, req: FoldSettings) -> dict:
    return _run(follow.set_fold, book_id, req.enabled, req.mode)


class LibraryRequest(BaseModel):
    books: list[dict] = Field(default_factory=list)  # [{book_id, position}]; empty = every book with a saved position


@router.post("/library/links")
def library_links(req: LibraryRequest) -> dict:
    """2.24 Library brain: links between your books, through only the parts you've read."""
    return _run(follow.library_links, req.books)


@router.get("/books/{book_id}/library-links")
def book_library_links(book_id: str, position: int) -> dict:
    return _run(follow.book_links, book_id, position)


class GuessOffer(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


@router.post("/guess-first/offer")
def guess_offer(req: GuessOffer) -> dict:
    """D3: should the UI offer 'Let me guess first' / 'Just tell me'? (why-questions)"""
    return follow.guess_offer(req.question)


class GuessCheck(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    guess: str = Field(min_length=1, max_length=1000)
    position: int = Field(ge=0)
    language: str = "en-IN"


@router.post("/books/{book_id}/guess-first")
def guess_check(book_id: str, req: GuessCheck) -> dict:
    return _run(follow.guess_check, book_id, req.question, req.guess, req.position, req.language)
