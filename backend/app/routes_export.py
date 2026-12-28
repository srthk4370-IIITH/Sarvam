"""Export routes (PRD feature 1.13): EPUB or PDF, original or translated with Sarvam Translate."""

from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from . import access, export, user_state

router = APIRouter()


class ExportRequest(BaseModel):
    language: str = "en-IN"
    format: str = "epub"
    from_chapter: int | None = None  # 0-based chapter index, inclusive
    to_chapter: int | None = None  # 0-based chapter index, inclusive


@router.post("/books/{book_id}/export")
def start(book_id: str, req: ExportRequest):
    book = export.store.get_book(book_id)
    if book is None:
        raise HTTPException(404, "Book not found.")
    try:
        chapters = export.resolve_range(book, req.from_chapter, req.to_chapter)
        job_id = export.start_export(book_id, req.language, req.format.lower(), chapters)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"job_id": job_id}


def _job(job_id: str) -> dict:
    job = export.job_status(job_id)
    if job is not None and job.get("uid"):
        mine = job["uid"] == user_state.current()
    else:  # made before jobs carried an owner: whoever may read the book
        book = export.store.get_book(job["book_id"]) if job else None
        mine = book is not None and access.can_read(book)
    if job is None or not mine:
        raise HTTPException(404, "Export not found.")
    return job


@router.get("/exports/{job_id}")
def status(job_id: str):
    job = _job(job_id)
    return {k: job.get(k) for k in (
        "job_id", "book_id", "language", "format", "status", "progress", "chapters_done",
        "chapters_total", "from_chapter", "to_chapter", "error", "error_status", "filename",
    )} | {"download_path": f"/exports/{job_id}/download" if job["status"] == "done" else None}


@router.get("/exports/{job_id}/download")
def download(job_id: str):
    job = _job(job_id)
    if job["status"] == "failed":
        raise HTTPException(job.get("error_status") or 500, job.get("error") or "Export failed.")
    if job["status"] != "done":
        raise HTTPException(409, "Export is not ready yet.")
    path = Path(job["download_path"])
    if not path.exists():
        raise HTTPException(404, "Export file is gone. Start the export again.")
    return FileResponse(path, media_type=export.FORMATS[job["format"]], filename=job["filename"])
