"""Ingest: turn an uploaded file into a clean book of chapters → passages → sentences with positions.

PRD 7.1 (1.1 Any input). Digital PDFs use their text layer (PyMuPDF), EPUBs are parsed directly,
TXT is split on chapter headings. Image pages and photos go to Sarvam Vision (next step).
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from io import BytesIO

from app.sarvam.client import NOT_AFTER_SHORTENED

CHAPTER_RE = re.compile(
    r"^\s*(chapter|chap\.|part|book|adhyay|अध्याय|letter|act|scene|section|canto|stave|sarga|kanda|kand|पाठ|भाग)"
    r"\s+([0-9ivxlcdm]+|[a-z-]+)\b.*$",
    re.IGNORECASE,
)
# "THE FIRST BOOK", "BOOK THE SECOND", "THE SECOND PART"
ORDINAL_RE = re.compile(
    r"^\s*(the\s+)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\s+"
    r"(book|part|chapter|act)\.?\s*$|^\s*(book|part|chapter)\s+the\s+\w+\.?\s*$",
    re.IGNORECASE,
)
# Bare numbered headings ("XIV.", "12", "IV") — only used when a book has many of them (poems, numbered sections).
BARE_NUM_RE = re.compile(r"^\s*([0-9]{1,3}|[IVXLCDM]{1,7})\.?\s*$")


def _is_heading(p: str) -> bool:
    return len(p) < 80 and bool(CHAPTER_RE.match(p) or ORDINAL_RE.match(p))
SENTENCE_RE = re.compile(NOT_AFTER_SHORTENED + r"(?<=[.!?।”\"])\s+(?=[A-Z“\"'\u0900-\u0DFF])")
PAGE_CHARS = 1400  # target characters per reader page


@dataclass
class RawChapter:
    title: str
    paragraphs: list[str] = field(default_factory=list)


def _clean(text: str) -> str:
    text = text.replace("\r", "")
    text = re.sub(r"-\n(?=[a-z])", "", text)  # re-join hyphenated line breaks
    return text


_SPEAKER = re.compile(r"^([A-Z][A-Z' ]{1,28}\.)[ \t]+(?=\S)", re.MULTILINE)


def _is_verse(lines: list[str]) -> bool:
    """Verse and play text: several lines that stop well short of the width prose is wrapped at."""
    return len(lines) > 1 and all(len(line) < 60 for line in lines[:-1]) and len(lines[-1]) < 70


def _paragraphs(text: str, keep_lines: bool = False) -> list[str]:
    text = _clean(text)
    blocks = re.split(r"\n\s*\n", text)
    paras = []
    for b in blocks:
        lines = [line.strip() for line in b.split("\n") if line.strip()]
        if keep_lines and (_is_verse(lines) or (lines and _SPEAKER.match(lines[0]))):
            # keep the poet's and the playwright's line breaks, with each speaker's name on its own line
            p = _SPEAKER.sub(r"\1\n", "\n".join(lines))
        else:
            p = " ".join(lines)
        if p and not re.fullmatch(r"\d{1,4}", p):  # drop bare page numbers
            paras.append(p)
    return paras


def _drop_contents(paragraphs: list[str]) -> list[str]:
    """Remove a printed table of contents, whose entries would otherwise be read as chapter headings.

    The list is the run of short lines after "Contents"; the book's own text starts again where an entry
    repeats (the first real heading), or, failing that, at the last line of the run.
    """
    def key(p: str) -> str:
        return re.sub(r"\W+", "", p).lower()

    for i, p in enumerate(paragraphs):
        if key(p) not in ("contents", "tableofcontents"):
            continue
        seen: set[str] = set()
        j = i + 1
        while j < len(paragraphs) and len(paragraphs[j]) < 80 and key(paragraphs[j]) not in seen:
            seen.add(key(paragraphs[j]))
            j += 1
        if j < len(paragraphs) and key(paragraphs[j]) not in seen:
            j -= 1  # ran into body text: the last short line is its heading
        if j - i > 3:
            return paragraphs[:i] + paragraphs[j:]
    return paragraphs


def _split_by_headings(paragraphs: list[str], default_title: str) -> list[RawChapter]:
    paragraphs = _drop_contents(paragraphs)
    is_heading = _is_heading
    if sum(1 for p in paragraphs if _is_heading(p)) < 2 and sum(1 for p in paragraphs if BARE_NUM_RE.match(p)) >= 3:
        is_heading = lambda p: bool(BARE_NUM_RE.match(p))  # noqa: E731  (numbered poems or sections)
    chapters: list[RawChapter] = []
    current = RawChapter(default_title)
    for p in paragraphs:
        if is_heading(p.replace("\n", " ")):
            if current.paragraphs:
                chapters.append(current)
            current = RawChapter(p.strip())
        else:
            current.paragraphs.append(p)
    if current.paragraphs:
        chapters.append(current)
    return chapters


def decode_text(data: bytes) -> str:
    """UTF-8 first; fall back to Windows-1252 (common in older Gutenberg files) so quotes don't become '�'."""
    for enc in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


GUTENBERG_START = re.compile(r"\*\*\*\s*START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\*\*\*", re.IGNORECASE)
GUTENBERG_END = re.compile(r"\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG", re.IGNORECASE)


def gutenberg_meta(text: str) -> tuple[str, str | None, str | None]:
    """Strip the Project Gutenberg header and licence; return (body, title, author) from the header."""
    title = author = None
    m = GUTENBERG_START.search(text)
    if m:
        head = text[: m.start()]
        if t := re.search(r"^Title:\s*(.+)$", head, re.MULTILINE):
            title = t.group(1).strip()
        if a := re.search(r"^Author:\s*(.+)$", head, re.MULTILINE):
            author = a.group(1).strip()
        text = text[m.end():]
    e = GUTENBERG_END.search(text)
    if e:
        text = text[: e.start()]
    return text, title, author


# What Gutenberg volunteers and printers put before the text: none of it is the book.
_FRONT = re.compile(r"^\[?\s*(produced by|e-?(text|book) (was )?(prepared|produced)|transcribed (from|by)|transcriber|"
                    r"this (e-?text|e-?book) (was|is)|prepared by|illustration|dedicated to|dedication\b|copyright|"
                    r"all rights reserved|printed in)", re.IGNORECASE)
# Title-page lines: the byline, the publisher and date, bracketed notes. Only dropped when short.
_TITLE_PAGE = re.compile(r"^(by [A-Z]|\[.*\]$|(new york|london|boston|calcutta)\b.*\d{4})", re.IGNORECASE)
_DEDICATION = re.compile(r"^to\s+([A-Z]\.\s*)*[A-Z][\w.' -]{0,40}$", re.IGNORECASE)


def _drop_front(paragraphs: list[str]) -> list[str]:
    """Remove producer credits and short dedications near the start."""
    def front(i: int, p: str) -> bool:
        flat = " ".join(p.split())
        if i >= 25:
            return False
        return bool(_FRONT.match(flat)) and len(flat) < 600 or len(flat) < 90 and bool(_TITLE_PAGE.match(flat)) or len(flat) < 50 and flat[:2] in ("To", "TO") \
            and bool(_DEDICATION.match(flat))

    return [p for i, p in enumerate(paragraphs) if not front(i, p)]


def parse_txt(data: bytes, title: str) -> list[RawChapter]:
    text, _, _ = gutenberg_meta(decode_text(data))
    return _split_by_headings(_drop_front(_paragraphs(text, keep_lines=True)), title)


PART_CHARS = PAGE_CHARS * 6


def _split_long(chapters: list[RawChapter]) -> list[RawChapter]:
    """A book that came out as one endless chapter is cut into readable parts, between paragraphs."""
    if len(chapters) != 1 or sum(map(len, chapters[0].paragraphs)) <= PART_CHARS * 2:
        return chapters
    parts: list[list[str]] = [[]]
    size = 0
    for p in chapters[0].paragraphs:
        if size >= PART_CHARS:
            parts.append([])
            size = 0
        parts[-1].append(p)
        size += len(p)
    return [RawChapter(f"Part {i + 1}", ps) for i, ps in enumerate(parts)]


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


SMALL_WORDS = {"a", "an", "and", "at", "for", "from", "in", "of", "on", "or", "the", "to", "with"}
ROMAN_RE = re.compile(r"(?=[IVXLCDM])M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})")


def clean_title(title: str) -> str:
    """A chapter heading fit to show: no stray brackets or trailing dots, ALL CAPS turned into title case."""
    t = re.sub(r"\s+", " ", title).strip()
    for opening, closing in ("[]", "()"):
        while t.count(closing) > t.count(opening):
            i = t.rindex(closing)
            t = t[:i] + t[i + 1:]
        while t.count(opening) > t.count(closing):
            i = t.index(opening)
            t = t[:i] + t[i + 1:]
    t = t.strip().rstrip(" .:;,_-\u2013\u2014").strip()
    if not t or t != t.upper():  # already mixed case, or a script without capitals
        return t or title.strip()

    def word(m: re.Match) -> str:
        w = m.group(0)
        if ROMAN_RE.fullmatch(w):
            return w
        if m.start() and w.lower() in SMALL_WORDS and t[: m.start()].rstrip()[-1:] not in ".:\u2014-":
            return w.lower()
        return w[0] + w[1:].lower()

    return re.sub(r"[^\W\d_]+(?:['\u2019][^\W\d_]+)*", word, t)


def split_sentences(paragraph: str) -> list[str]:
    pieces = re.split(f"({SENTENCE_RE.pattern})", paragraph)
    out = []
    for i in range(0, len(pieces), 2):
        if s := pieces[i].strip():
            # a sentence that ended at a line break keeps it
            out.append(s + ("\n" if i + 1 < len(pieces) and "\n" in pieces[i + 1] else ""))
    return out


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
                "title": clean_title(ch.title),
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
        _, g_title, g_author = gutenberg_meta(decode_text(data))
        title = g_title or base_title
        author = author or g_author
    else:
        raise ValueError("Unsupported file type. Upload a PDF, EPUB, TXT or page photos (JPG/PNG, or a ZIP of them).")
    raw = _split_long([c for c in raw if c.paragraphs])
    if not raw:
        raise ValueError("No readable text found in this file.")
    book = build_book(raw)
    book.update({"title": title, "author": author, "format": ext, "image_pages": image_pages})
    return book
