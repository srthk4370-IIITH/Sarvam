"""Ingest: turn an uploaded file into a clean book of chapters → passages → sentences with positions.

PRD 7.1 (1.1 Any input). Digital PDFs use their text layer (PyMuPDF), EPUBs are parsed directly,
TXT is split on chapter headings. Image pages and photos go to Sarvam Vision (next step).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from io import BytesIO

CHAPTER_RE = re.compile(
    r"^\s*(chapter|chap\.|part|book|adhyay|अध्याय|letter)\s+([0-9ivxlcdm]+|[a-z-]+)\b.*$",
    re.IGNORECASE,
)
SENTENCE_RE = re.compile(r"(?<=[.!?।”\"])\s+(?=[A-Z“\"'\u0900-\u0DFF])")
PAGE_CHARS = 1400  # target characters per reader page


@dataclass
class RawChapter:
    title: str
    paragraphs: list[str] = field(default_factory=list)


def _clean(text: str) -> str:
    text = text.replace("\r", "")
    text = re.sub(r"-\n(?=[a-z])", "", text)  # re-join hyphenated line breaks
    return text


def _paragraphs(text: str) -> list[str]:
    text = _clean(text)
    blocks = re.split(r"\n\s*\n", text)
    paras = []
    for b in blocks:
        p = re.sub(r"\s*\n\s*", " ", b).strip()
        if p and not re.fullmatch(r"\d{1,4}", p):  # drop bare page numbers
            paras.append(p)
    return paras


def _split_by_headings(paragraphs: list[str], default_title: str) -> list[RawChapter]:
    chapters: list[RawChapter] = []
    current = RawChapter(default_title)
    for p in paragraphs:
        if len(p) < 80 and CHAPTER_RE.match(p):
            if current.paragraphs:
                chapters.append(current)
            current = RawChapter(p.strip())
        else:
            current.paragraphs.append(p)
    if current.paragraphs:
        chapters.append(current)
    return chapters


def parse_txt(data: bytes, title: str) -> list[RawChapter]:
    text = data.decode("utf-8", errors="replace")
    return _split_by_headings(_paragraphs(text), title)


def parse_pdf(data: bytes, title: str) -> tuple[list[RawChapter], list[int]]:
    """Returns chapters and the page numbers that had no text layer (need Vision)."""
    import fitz  # PyMuPDF

    doc = fitz.open(stream=data, filetype="pdf")
    image_pages: list[int] = []
    page_texts: list[str] = []
    for i, page in enumerate(doc):
        t = page.get_text("text")
        if len(t.strip()) < 20:
            image_pages.append(i + 1)
        page_texts.append(t)

    toc = [(lvl, t, p) for lvl, t, p in doc.get_toc() if lvl <= 2]
    if len(toc) >= 2:
        chapters = []
        for idx, (_, t, start) in enumerate(toc):
            end = toc[idx + 1][2] if idx + 1 < len(toc) else len(page_texts) + 1
            text = "\n\n".join(page_texts[max(start - 1, 0) : max(end - 1, start)])
            paras = _paragraphs(text)
            if paras:
                chapters.append(RawChapter(t.strip(), paras))
        if chapters:
            return chapters, image_pages

    return _split_by_headings(_paragraphs("\n\n".join(page_texts)), title), image_pages


def parse_epub(data: bytes, title: str) -> tuple[list[RawChapter], str | None, str | None]:
    import ebooklib
    from bs4 import BeautifulSoup
    from ebooklib import epub

    import tempfile, os

    with tempfile.NamedTemporaryFile(suffix=".epub", delete=False) as f:
        f.write(data)
        path = f.name
    try:
        book = epub.read_epub(path)
    finally:
        os.unlink(path)

    meta_title = book.get_metadata("DC", "title")
    meta_author = book.get_metadata("DC", "creator")
    chapters: list[RawChapter] = []
    for item_id, _ in book.spine:
        item = book.get_item_with_id(item_id)
        if item is None or item.get_type() != ebooklib.ITEM_DOCUMENT:
            continue
        soup = BeautifulSoup(item.get_content(), "html.parser")
        heading = soup.find(["h1", "h2", "h3"])
        paras = [p.get_text(" ", strip=True) for p in soup.find_all(["p", "blockquote"])]
        paras = [p for p in paras if p]
        if not paras:
            continue
        chapters.append(RawChapter(heading.get_text(" ", strip=True) if heading else f"Section {len(chapters) + 1}", paras))
    return (
        chapters,
        meta_title[0][0] if meta_title else None,
        meta_author[0][0] if meta_author else None,
    )


def split_sentences(paragraph: str) -> list[str]:
    return [s.strip() for s in SENTENCE_RE.split(paragraph) if s.strip()]


def build_book(raw: list[RawChapter]) -> dict:
    """Assign stable sentence positions and group passages into reader pages."""
    position = 0
    chapters = []
    for c_idx, ch in enumerate(raw):
        passages = []
        for p in ch.paragraphs:
            sentences = split_sentences(p) or [p]
            passages.append({"start": position, "sentences": sentences})
            position += len(sentences)
        pages: list[list[int]] = []  # each page = list of passage indexes
        current: list[int] = []
        size = 0
        for i, ps in enumerate(passages):
            length = sum(len(s) for s in ps["sentences"])
            if current and size + length > PAGE_CHARS:
                pages.append(current)
                current, size = [], 0
            current.append(i)
            size += length
        if current:
            pages.append(current)
        chapters.append(
            {
                "index": c_idx,
                "title": ch.title,
                "start": passages[0]["start"] if passages else position,
                "end": position,
                "passages": passages,
                "pages": pages,
            }
        )
    return {"chapters": chapters, "total_positions": position}


def _markdown_to_paragraphs(md: str) -> list[str]:
    """Vision returns Markdown: headings become chapter titles, images/tables are dropped."""
    out = []
    for block in re.split(r"\n\s*\n", md):
        b = block.strip()
        if not b or b.startswith(("![", "|", "<")):
            continue
        b = re.sub(r"^#{1,6}\s*", "", b)
        b = re.sub(r"[*_`]{1,2}", "", b)
        out.append(re.sub(r"\s*\n\s*", " ", b))
    return out


def ingest(filename: str, data: bytes, language: str = "en-IN") -> dict:
    name = filename.rsplit("/", 1)[-1]
    base_title = re.sub(r"[_-]+", " ", name.rsplit(".", 1)[0]).strip().title() or "Untitled"
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    author = None
    image_pages: list[int] = []
    if ext in ("jpg", "jpeg", "png", "tif", "tiff", "zip"):
        from app.sarvam import client as sarvam

        md = sarvam.parse_document(data, name, language)
        raw = _split_by_headings(_markdown_to_paragraphs(md), base_title)
        title = base_title
    elif ext == "pdf":
        raw, image_pages = parse_pdf(data, base_title)
        title = base_title
        total_text = sum(len(" ".join(c.paragraphs)) for c in raw)
        if image_pages and total_text < 200 * max(1, len(image_pages)):
            # Scanned PDF: no usable text layer, so read it with Sarvam Vision (PRD 1.1).
            from app.sarvam import client as sarvam

            md = sarvam.parse_document(data, name, language)
            raw = _split_by_headings(_markdown_to_paragraphs(md), base_title)
            image_pages = []
    elif ext == "epub":
        raw, meta_title, author = parse_epub(data, base_title)
        title = meta_title or base_title
    elif ext in ("txt", "md"):
        raw = parse_txt(data, base_title)
        title = base_title
    else:
        raise ValueError("Unsupported file type. Upload a PDF, EPUB, TXT or page photos (JPG/PNG, or a ZIP of them).")
    raw = [c for c in raw if c.paragraphs]
    if not raw:
        raise ValueError("No readable text found in this file.")
    book = build_book(raw)
    book.update({"title": title, "author": author, "format": ext, "image_pages": image_pages})
    return book
