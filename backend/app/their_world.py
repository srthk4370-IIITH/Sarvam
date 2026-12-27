"""Their world (PRD 7.15, TW1): when this page is, what was going on around them, and why it is written so.

"When" and "around" are background from sarvam-105b's general knowledge and are labelled as such; the quote
is always an exact copy from the reader's page; nothing past the reader's position goes in or comes out.
"""

from __future__ import annotations

import logging
import re

from app import store
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

SOURCES_NOTE = ("When and around are general background from Sarvam's model, not from this book, so check anything "
                "that matters. The quoted line is copied exactly from your page.")

SYSTEM = """You help a reader understand the world behind one page of a biography, memoir, autobiography, history
or historical novel. Reply with JSON:
{"when": the period this page is about, in one short line. Use a year the page states; otherwise say "about ..." and be cautious,
 "around": [2 to 4 items, each ONE sentence about what was happening in the world or in that place then that bears on this page. General history only],
 "why_written": 3 to 4 sentences: who the author was writing for, the conventions of that era's writing, what this writing is for, and how that shows in THIS page's wording,
 "passage_quote": one line of at most 25 words copied EXACTLY, character for character, from the page, that best shows the way it is written}
Rules:
- The reader has read only up to this page. NEVER mention anything that happens later in the book or later in the
  person's life: no later achievements, fame, offices, inventions, marriages, deaths or how anything turns out.
- In "around", give nothing later than the period of the page.
- Do not invent quotations, sources or precise figures. Say "probably" or "typically" when unsure.
- Plain, warm, modern English."""

LEAK_Q = ("'answer' is background shown to someone who has read a book only up to 'passage'. Does it reveal events "
          "of this person's life or of the plot that come AFTER the passage, such as later achievements, fame or how "
          "things turn out? General history of the period, and why or for whom the book was written, are fine.")

MAX_QUOTE_WORDS = 25


def story_passages(ch: dict, page: int, position: int) -> list[str]:
    """The page as the author wrote it, up to the reader's position: no editor's footnotes, picture
    captions or printers' notes (scanned editions carry all three)."""
    out = []
    for i in ch["pages"][page]:
        p = ch["passages"][i]
        text = " ".join(s for n, s in enumerate(p["sentences"]) if p["start"] + n <= position).strip()
        if re.match(r"\[\d+\]", text):  # a footnote: "[16] Small books, sold by ..."
            continue
        text = re.sub(r"\[Illustration[^\]]*\]?|_?Copyright \d{4}[^.\]]*\.?_?\]?|\[\d+\]", "", text).strip()
        if text and text != "]":
            out.append(text)
    return out


def exact_quote(page_text: str, wanted: str) -> str:
    """At most 25 words that are an exact substring of the page: the model's line when it really is on the
    page, otherwise the page sentence closest to it."""
    def clip(s: str) -> str:
        words = list(re.finditer(r"\S+", s))
        return s[: words[min(len(words), MAX_QUOTE_WORDS) - 1].end()].strip() if words else ""

    wanted = (wanted or "").strip().strip("\"“”")
    if wanted and "\n" not in wanted and wanted in page_text:
        return clip(wanted)
    target = set(re.findall(r"\w{4,}", wanted.lower()))
    sentences = [s for s in re.split(r"(?<=[.!?;])\s+|\n+", page_text) if len(s.split()) >= 6]
    if not sentences:
        return clip(page_text)
    return clip(max(sentences, key=lambda s: len(target & set(re.findall(r"\w{4,}", s.lower())))))


def their_world(book_id: str, chapter: int, page: int, position: int) -> dict:
    book = store.get_book(book_id) if book_id.isalnum() else None
    if book is None:
        raise KeyError(book_id)
    if not 0 <= chapter < len(book["chapters"]):
        raise LookupError("Chapter not found.")
    ch = book["chapters"][chapter]
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    parts = story_passages(ch, page, position)
    if not parts:
        raise PermissionError("Nothing from the author on this page yet (only notes, or it is still ahead). Turn a page and try again.")
    text = "\n".join(parts)
    user = (f"Book: {book['title']}\nAuthor: {book.get('author') or 'not recorded'}\nChapter: {ch['title']}\n\n"
            f"The page:\n{text[:8000]}")

    system = SYSTEM
    data: dict = {}
    around: list[str] = []
    why = ""
    for attempt in range(2):
        data = sarvam.chat_json(system, user, max_tokens=8000)
        around = [str(x.get("text") if isinstance(x, dict) else x).strip() for x in (data.get("around") or [])]
        around = [a for a in around if a][:4]
        why = str(data.get("why_written") or "").strip()
        if not around or not why:
            raise sarvam.SarvamError("The background came back empty. Try again.")
        leaked, _ = sarvam.is_yes({"book": book["title"], "passage": text[:4000], "answer": [*around, why]}, LEAK_Q, 0.7)
        if not leaked:
            break
        if attempt:
            raise sarvam.SarvamError("Couldn't write this background without giving away what comes later.")
        system = SYSTEM + "\nYour last attempt gave away something from later on. Stay strictly at the time of this page."

    return {
        "when": str(data.get("when") or "").strip(),
        "around": around,
        "why_written": why,
        "passage_quote": exact_quote(text, str(data.get("passage_quote") or "")),
        "sources_note": SOURCES_NOTE,
    }
