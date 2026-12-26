"""Export a book as EPUB or PDF, in its own language or any Indian language (PRD 7.1, feature 1.13).

Translation uses Sarvam Translate, paragraph by paragraph: consecutive passages are packed into
requests of up to ~1800 characters joined by blank lines (Sarvam Translate keeps the blank lines),
so a chapter costs a few calls instead of one per paragraph. Every call is cached on disk by the
Sarvam client, so re-exporting, or exporting the same range as PDF after EPUB, costs nothing.

Exports run as background jobs (a thread each). Job state lives in memory and in
data/exports/jobs.json so a restart still serves finished downloads.

Exports of uploaded books are for private use (PRD 10); every export carries that line.
"""

from __future__ import annotations

import html
import io
import json
import re
import threading
import time
import uuid
from pathlib import Path
from typing import Callable

from . import store
from .sarvam import client as sarvam
from .sarvam import models

EXPORT_DIR = Path(__file__).resolve().parents[1] / "data" / "exports"
EXPORT_DIR.mkdir(parents=True, exist_ok=True)
JOBS_FILE = EXPORT_DIR / "jobs.json"

FORMATS = {"epub": "application/epub+zip", "pdf": "application/pdf"}
BATCH_CHARS = 1800  # under sarvam-translate:v1's 2000-character input limit
MIN_GAP_S = 1.1  # stay under 60 requests/minute for uncached calls

PERSONAL_USE = "for personal use"


# ---------------------------------------------------------------- translation


_last_call = 0.0
_rate_lock = threading.Lock()


def _translate_block(text: str, target: str, source: str) -> str:
    """One Sarvam Translate request that keeps paragraph breaks ("\\n\\n").

    The shared `sarvam.translate` helper re-splits on sentences and joins with spaces, which loses
    paragraph breaks, so blocks that fit in one request go straight through the client's cached,
    retrying call path with the same cache key the helper uses.
    TODO(client owner): move this into sarvam/client.py as `translate_paragraphs`.
    """
    global _last_call
    if target == source or not text.strip():
        return text
    if len(text) > models.TRANSLATE_MAX_CHARS - 100:
        return sarvam.translate(text, target, source)
    payload = {"input": text, "source": source, "target": target, "model": models.TRANSLATE}

    def call() -> str:
        global _last_call
        with _rate_lock:
            wait = MIN_GAP_S - (time.time() - _last_call)
            if wait > 0:
                time.sleep(wait)
            _last_call = time.time()
        resp = sarvam._get_client().text.translate(
            input=text, source_language_code=source, target_language_code=target, model=models.TRANSLATE,
        )
        return resp.translated_text

    return sarvam._cached("translate", payload, lambda: sarvam._with_retry(call))


def _batches(paragraphs: list[str], limit: int = BATCH_CHARS) -> list[list[str]]:
    out: list[list[str]] = []
    cur: list[str] = []
    size = 0
    for p in paragraphs:
        if cur and size + len(p) + 2 > limit:
            out.append(cur)
            cur, size = [], 0
        cur.append(p)
        size += len(p) + 2
    if cur:
        out.append(cur)
    return out


def translate_paragraphs(paragraphs: list[str], target: str, source: str) -> list[str]:
    if target == source:
        return list(paragraphs)
    result: list[str] = []
    for batch in _batches(paragraphs):
        if len(batch) == 1:
            result.append(_translate_block(batch[0], target, source).strip())
            continue
        translated = _translate_block("\n\n".join(batch), target, source)
        parts = [p.strip() for p in re.split(r"\n\s*\n", translated) if p.strip()]
        if len(parts) != len(batch):
            # Breaks were not kept this time: translate the batch paragraph by paragraph instead.
            parts = [_translate_block(p, target, source).strip() for p in batch]
        result.extend(parts)
    return result


# ---------------------------------------------------------------- book content


def _chapter_paragraphs(chapter: dict) -> list[str]:
    return [" ".join(p["sentences"]).strip() for p in chapter["passages"] if p.get("sentences")]


def build_content(book: dict, language: str, chapters: range, progress: Callable[[int], None]) -> dict:
    """Return {title, chapters: [{title, paragraphs}]} in the target language."""
    source = book.get("language", "en-IN")
    chosen = [book["chapters"][i] for i in chapters]
    titles = [book["title"]] + [c["title"].strip(" .]") for c in chosen]
    tr_titles = translate_paragraphs(titles, language, source) if language != source else titles
    out = []
    for n, ch in enumerate(chosen):
        out.append({"title": tr_titles[n + 1] or ch["title"], "paragraphs": translate_paragraphs(
            _chapter_paragraphs(ch), language, source)})
        progress(n + 1)
    return {"title": tr_titles[0], "original_title": book["title"], "author": book.get("author"),
            "chapters": out, "translated": language != source}


def _colophon(content: dict, language: str) -> str:
    name = models.LANGUAGE_NAMES.get(language, language)
    if content["translated"]:
        return f"Translated into {name} with Sarvam AI · {PERSONAL_USE}"
    return f"Exported for reading · {PERSONAL_USE}"


# ---------------------------------------------------------------- writers

CSS = """
body { font-family: "Noto Sans Tamil", "Noto Sans Devanagari", "Noto Sans", "Nirmala UI", serif;
       line-height: 1.7; margin: 0 5%; }
h1 { font-size: 1.6em; text-align: center; margin: 1.5em 0 1em; }
h2 { font-size: 1.3em; text-align: center; margin: 1.2em 0 1em; }
p { text-indent: 1.2em; margin: 0 0 0.6em; text-align: justify; }
p.meta, p.colophon { text-indent: 0; text-align: center; color: #555; font-size: 0.85em; }
"""


def _paras_html(paras: list[str]) -> str:
    return "\n".join(f"<p>{html.escape(p)}</p>" for p in paras)


def write_epub(content: dict, language: str, path: Path) -> None:
    from ebooklib import epub

    lang = language.split("-")[0]
    book = epub.EpubBook()
    book.set_identifier(f"export-{uuid.uuid4().hex}")
    book.set_title(content["title"])
    book.set_language(lang)
    if content.get("author"):
        book.add_author(content["author"])
    book.add_metadata("DC", "rights", PERSONAL_USE.capitalize())
    style = epub.EpubItem(uid="style", file_name="style/book.css", media_type="text/css", content=CSS)
    book.add_item(style)

    colophon = _colophon(content, language)
    title_page = epub.EpubHtml(title=content["title"], file_name="title.xhtml", lang=lang)
    meta = [f"<h1>{html.escape(content['title'])}</h1>"]
    if content["translated"]:
        meta.append(f'<p class="meta">{html.escape(content["original_title"])}</p>')
    if content.get("author"):
        meta.append(f'<p class="meta">{html.escape(content["author"])}</p>')
    meta.append(f'<p class="colophon">{html.escape(colophon)}</p>')
    title_page.content = "\n".join(meta)
    title_page.add_item(style)
    book.add_item(title_page)

    items = []
    for i, ch in enumerate(content["chapters"], 1):
        item = epub.EpubHtml(title=ch["title"], file_name=f"chapter-{i:03d}.xhtml", lang=lang)
        item.content = (f"<h2>{html.escape(ch['title'])}</h2>\n{_paras_html(ch['paragraphs'])}\n"
                        f'<p class="colophon">{html.escape(colophon)}</p>')
        item.add_item(style)
        book.add_item(item)
        items.append(item)

    book.toc = [epub.Link("title.xhtml", content["title"], "title")] + items
    book.add_item(epub.EpubNcx())
    book.add_item(epub.EpubNav())
    book.spine = ["nav", title_page, *items]
    epub.write_epub(str(path), book)


def write_pdf(content: dict, language: str, path: Path) -> None:
    """PDF through PyMuPDF's Story API (HarfBuzz shaping, so Indic conjuncts render correctly).

    MuPDF falls back to its bundled Noto fonts for Indic scripts.
    """
    import pymupdf

    colophon = html.escape(_colophon(content, language))
    front = [f"<h1>{html.escape(content['title'])}</h1>"]
    if content["translated"]:
        front.append(f'<p class="meta">{html.escape(content["original_title"])}</p>')
    if content.get("author"):
        front.append(f'<p class="meta">{html.escape(content["author"])}</p>')
    front.append(f'<p class="colophon">{colophon}</p>')
    sections = ["\n".join(front)] + [
        f"<h2>{html.escape(ch['title'])}</h2>\n{_paras_html(ch['paragraphs'])}" for ch in content["chapters"]
    ]
    # Justified Indic text spaces badly in MuPDF, so the PDF is left-aligned.
    css = CSS + " body { margin: 0; font-size: 11pt; } p { text-align: left; }"

    page = pymupdf.paper_rect("a5")
    where = page + (36, 40, -36, -48)
    raw = io.BytesIO()  # in memory: Windows keeps a file written by DocumentWriter locked
    writer = pymupdf.DocumentWriter(raw)
    for section in sections:  # each chapter starts on a new page
        story = pymupdf.Story(html=section, user_css=css)
        more = True
        while more:
            dev = writer.begin_page(page)
            more, _ = story.place(where)
            story.draw(dev)
            writer.end_page()
    writer.close()

    # Footer with the personal-use line and page numbers.
    doc = pymupdf.open("pdf", raw.getvalue())
    footer = _colophon(content, language)
    for i, pg in enumerate(doc, 1):
        r = pymupdf.Rect(36, page.height - 38, page.width - 36, page.height - 16)
        pg.insert_htmlbox(r, f'<p style="font-size:7pt;color:#777;text-align:center">'
                             f"{html.escape(footer)} · {i}</p>")
    doc.subset_fonts()  # embedded Noto/Charis fonts are most of the file size
    doc.save(str(path), garbage=3, deflate=True)
    doc.close()


# ---------------------------------------------------------------- jobs

_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()


def _load_jobs() -> None:
    if JOBS_FILE.exists():
        try:
            for jid, j in json.loads(JOBS_FILE.read_text(encoding="utf-8")).items():
                if j["status"] in ("queued", "running"):  # interrupted by a restart
                    j.update(status="failed", error="The server restarted during this export. Start it again.")
                _jobs[jid] = j
        except (json.JSONDecodeError, KeyError):
            pass


def _save_jobs() -> None:
    JOBS_FILE.write_text(json.dumps(_jobs, ensure_ascii=False, indent=1), encoding="utf-8")


def _update(job_id: str, **fields) -> None:
    with _jobs_lock:
        _jobs[job_id].update(fields)
        _save_jobs()


_load_jobs()


def slug(title: str) -> str:
    s = re.sub(r"[^\w]+", "-", title, flags=re.ASCII).strip("-")
    return s or "book"


def resolve_range(book: dict, from_chapter: int | None, to_chapter: int | None) -> range:
    """Chapter numbers are the book's 0-based chapter indices, both ends inclusive."""
    n = len(book["chapters"])
    lo = 0 if from_chapter is None else from_chapter
    hi = n - 1 if to_chapter is None else to_chapter
    if not (0 <= lo <= hi < n):
        raise ValueError(f"Chapter range must be within 0–{n - 1}.")
    return range(lo, hi + 1)


def export_book(book_id: str, language: str, fmt: str = "epub", chapters: range | None = None,
                progress: Callable[[int], None] = lambda _: None, out_path: Path | None = None) -> Path:
    """Build the export synchronously and return the file path."""
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    if fmt not in FORMATS:
        raise ValueError(f"Format must be one of {', '.join(FORMATS)}.")
    chapters = chapters if chapters is not None else range(len(book["chapters"]))
    content = build_content(book, language, chapters, progress)
    path = out_path or EXPORT_DIR / f"{book_id}-{language}-{chapters.start}-{chapters.stop - 1}.{fmt}"
    (write_epub if fmt == "epub" else write_pdf)(content, language, path)
    return path


def start_export(book_id: str, language: str, fmt: str = "epub", chapters: range | None = None) -> str:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    if language not in models.LANGUAGE_NAMES:
        raise ValueError(f"Language {language} is not supported yet.")
    if fmt not in FORMATS:
        raise ValueError(f"Format must be one of {', '.join(FORMATS)}.")
    chapters = chapters if chapters is not None else range(len(book["chapters"]))
    job_id = uuid.uuid4().hex[:12]
    filename = f"{slug(book['title'])}.{language.split('-')[0]}.{fmt}"
    with _jobs_lock:
        _jobs[job_id] = {
            "job_id": job_id, "book_id": book_id, "language": language, "format": fmt,
            "from_chapter": chapters.start, "to_chapter": chapters.stop - 1,
            "chapters_total": len(chapters), "chapters_done": 0, "progress": 0.0,
            "status": "queued", "error": None, "download_path": None, "filename": filename,
            "created": time.time(),
        }
        _save_jobs()

    def run() -> None:
        _update(job_id, status="running")
        total = len(chapters)

        def progress(done: int) -> None:
            # Writing the file is the last ~5%.
            _update(job_id, chapters_done=done, progress=round(0.95 * done / total, 3))

        try:
            path = export_book(book_id, language, fmt, chapters, progress, EXPORT_DIR / f"{job_id}.{fmt}")
            _update(job_id, status="done", progress=1.0, download_path=str(path))
        except sarvam.CreditsExhausted:
            _update(job_id, status="failed", error="Sarvam credits have run out.", error_status=402)
        except sarvam.SarvamError as e:
            _update(job_id, status="failed", error=f"Sarvam Translate failed: {e}", error_status=502)
        except Exception as e:  # writer failures (e.g. PDF font shaping)
            hint = " Try EPUB instead." if fmt == "pdf" else ""
            _update(job_id, status="failed", error=f"Couldn't build the {fmt.upper()}: {e}.{hint}",
                    error_status=500)

    threading.Thread(target=run, name=f"export-{job_id}", daemon=True).start()
    return job_id


def job_status(job_id: str) -> dict | None:
    with _jobs_lock:
        j = _jobs.get(job_id)
        return dict(j) if j else None
