"""Warm the judge's two minutes so nothing on the demo path waits on a cold Sarvam call.

Run on the server that serves the demo, once, after deploying:   uv run python scripts/warm_demo.py [book_id]
1. Full-cast narration for the first pages of Pride and Prejudice's Chapter I (Bulbul clips are cached on disk).
2. The demo's Ask questions at the exact spots a first-time reader stands on (end of each opening page), asked
   as a brand-new reader so the kept answers match what a judge gets (see companion.ANSWERS_DIR).
3. Prints the voice map for the opening speakers so a wrong voice (a man read by a woman's voice) is caught
   before a judge hears it. Fix one with POST /books/{id}/voices.

Cost: about 3 pages of cast audio and ~15 asks, once. Re-running is free (everything is cached).
"""

from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import cast, companion, search, store, user_state  # noqa: E402

PAGES = 3
LANGUAGE = "en-IN"
QUESTIONS = [
    ("Who is Mrs. Long?", "companion", LANGUAGE),
    ("Why does Mrs. Bennet care who rents Netherfield?", "companion", LANGUAGE),
    ("What does Mr. Bennet think of his wife?", "companion", LANGUAGE),
    ("Does Elizabeth marry Darcy?", "companion", LANGUAGE),  # the wall: should come back as a pin
    ("मिसेज़ बेनेट नेदरफ़ील्ड को लेकर इतनी उत्साहित क्यों हैं?", "companion", "hi-IN"),  # ask in Hindi
]


def _book_id() -> str:
    if len(sys.argv) > 1:
        return sys.argv[1]
    for b in store.list_books():
        if "pride and prejudice" in (b.get("title") or "").lower():
            return b["id"]
    raise SystemExit("No Pride and Prejudice on this server. Pass a book id.")


def _story_chapter(book: dict) -> dict:
    """The first chapter that is the story (skips a title page or preface)."""
    return next((c for c in book["chapters"] if c["title"].lower().startswith("chapter")), book["chapters"][0])


def _page_end(chapter: dict, page: int) -> int:
    last = chapter["passages"][chapter["pages"][page][-1]]
    return last["start"] + len(last["sentences"]) - 1


def main() -> None:
    book_id = _book_id()
    book = store.get_book(book_id)
    ch = _story_chapter(book)
    print(f"{book['title']} · {ch['title']} (chapter index {ch['index']})")

    for page in range(min(PAGES, len(ch["pages"]))):
        t0 = time.time()
        clips = cast.cast_audio(book_id, ch["index"], page, LANGUAGE, 1.0)
        n = len(clips.get("clips", clips) if isinstance(clips, dict) else clips)
        print(f"  narration page {page + 1}: {n} clips, {time.time() - t0:.1f}s")

    voices = cast.voice_list(book_id, LANGUAGE, _page_end(ch, min(PAGES, len(ch["pages"])) - 1))
    print("  voices:", ", ".join(f"{c['name']}={c['voice']} ({c.get('gender') or '?'})" for c in voices.get("characters", [])))

    for page in range(min(PAGES, len(ch["pages"]))):
        at = _page_end(ch, page)
        for question, level, language in QUESTIONS:
            with user_state.as_user(f"demo_warm{uuid.uuid4().hex[:10]}"):  # a brand-new reader each time
                t0 = time.time()
                r = companion.ask(book_id, question, at, level, language)
            print(f"  ask p{page + 1} [{r['kind']:7}] {time.time() - t0:5.1f}s  {question}")
    print("done:", search.locate(book, _page_end(ch, 0)))


if __name__ == "__main__":
    main()
