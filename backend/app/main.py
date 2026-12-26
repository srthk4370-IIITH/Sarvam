"""FastAPI entry point: ingest books, serve reader pages, read aloud in any language."""

import os

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app import ingest as ingest_mod
from app import store
from app.sarvam import client as sarvam
from app.sarvam import models

app = FastAPI(title="Reading companion API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True, "sarvam_key_set": bool(os.getenv("SARVAM_API_KEY"))}


@app.get("/languages")
def languages() -> list[dict]:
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
        raise HTTPException(502, str(e))
    return ReadAloudResponse(
        text=text, language=req.language, voice=models.NARRATOR_VOICES[req.language], audios=audios
    )


MAX_UPLOAD_BYTES = 100 * 1024 * 1024


@app.post("/books")
async def upload_book(file: UploadFile = File(...), language: str = Form("en-IN")) -> dict:
    """PRD 1.1: upload a PDF, EPUB or TXT; returns the book summary."""
    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File is larger than 100 MB.")
    try:
        book = ingest_mod.ingest(file.filename or "book.txt", data)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:  # corrupt files and parser failures
        raise HTTPException(400, f"Couldn't read this file: {e}")
    book["language"] = language
    store.save_book(book)
    return store.summary(book)


@app.get("/books")
def books() -> list[dict]:
    return store.list_books()


@app.get("/books/{book_id}")
def book_contents(book_id: str) -> dict:
    """Table of contents with page counts per chapter."""
    b = store.get_book(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    out = store.summary(b)
    out["toc"] = [
        {"index": c["index"], "title": c["title"], "pages": len(c["pages"]), "start": c["start"], "end": c["end"]}
        for c in b["chapters"]
    ]
    return out


@app.get("/books/{book_id}/chapters/{chapter}/pages/{page}")
def book_page(book_id: str, chapter: int, page: int) -> dict:
    """One reader page: its passages, sentences and positions (PRD 2.4, paginated)."""
    b = store.get_book(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    if not 0 <= chapter < len(b["chapters"]):
        raise HTTPException(404, "Chapter not found.")
    ch = b["chapters"][chapter]
    if not 0 <= page < len(ch["pages"]):
        raise HTTPException(404, "Page not found.")
    passages = [ch["passages"][i] for i in ch["pages"][page]]
    return {
        "book_id": book_id,
        "chapter": chapter,
        "chapter_title": ch["title"],
        "page": page,
        "pages_in_chapter": len(ch["pages"]),
        "chapters": len(b["chapters"]),
        "passages": passages,
        "start": passages[0]["start"],
        "language": b.get("language", "en-IN"),
    }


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
        raise HTTPException(502, str(e))
    return {"built_chapters": sorted(b["chapters_done"])}


@app.get("/books/{book_id}/brain")
def get_brain(book_id: str, position: int) -> dict:
    """The Brain as of the reader's position: nothing later is returned (spoiler wall)."""
    from app import brain

    try:
        return brain.view(book_id, position)
    except KeyError:
        raise HTTPException(404, "Book not found.")
