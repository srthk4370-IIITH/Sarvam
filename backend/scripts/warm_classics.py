"""Warm the free classics shelf (PRD G9, 9.5a "warm start").

Downloads public-domain books from Project Gutenberg, ingests them, flags them public, and
pre-builds the Book Brain plus chapter-1 full-cast audio so a judge gets instant answers.

Costs Sarvam credits (Brain = sarvam-105b per chapter; cast = 105B attribution + Bulbul per page).
Everything is cached in backend/.cache, so re-running is cheap.

Usage (from backend/):
    uv run python scripts/warm_classics.py --list
    uv run python scripts/warm_classics.py --only 1342 --chapters 1          # one chapter of one book
    uv run python scripts/warm_classics.py --chapters 3 --audio-pages 4      # every listed book
    uv run python scripts/warm_classics.py --only 1342 --adopt-existing      # flag an already-uploaded copy public
    uv run python scripts/warm_classics.py --no-sarvam                       # ingest + flag only, no credits
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import brain, ingest, store  # noqa: E402
from app.sarvam import client as sarvam  # noqa: E402

# Gutenberg id → shelf blurb. Matches the PRD demo set where Gutenberg has the book.
CLASSICS: dict[int, dict] = {
    1342: {"blurb": "Five sisters, one proud stranger, and a ball that changes everything."},
    1661: {"blurb": "Twelve cases from 221B Baker Street, told by Dr Watson."},
    4507: {"blurb": "A short, quiet book on how thought shapes a life."},
    20203: {"blurb": "Benjamin Franklin tells his own life, from runaway apprentice to statesman."},
    7164: {"blurb": "Tagore's song offerings, the poems that won the Nobel Prize."},
}

UA = {"User-Agent": "reading-companion-warmup/0.1 (hackathon project)"}
START = re.compile(r"\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", re.I | re.S)
END = re.compile(r"\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG EBOOK", re.I)


def fetch(gid: int) -> str:
    for url in (f"https://www.gutenberg.org/cache/epub/{gid}/pg{gid}.txt",
                f"https://www.gutenberg.org/files/{gid}/{gid}-0.txt"):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read().decode("utf-8-sig", errors="replace")
        except Exception as e:  # try the next mirror path
            print(f"  {url}: {e}")
    raise RuntimeError(f"Couldn't download Gutenberg #{gid}")


def meta(raw: str, field: str) -> str | None:
    m = re.search(rf"^{field}:\s*(.+)$", raw, re.M)
    return m.group(1).strip() if m else None


def body(raw: str) -> str:
    s = START.search(raw)
    e = END.search(raw)
    return raw[s.end() if s else 0 : e.start() if e else len(raw)].strip()


def find_existing(gid: int, title: str, adopt: bool) -> dict | None:
    for p in store.DATA_DIR.glob("*.json"):
        if p.name.count(".") != 1:
            continue
        b = json.loads(p.read_text(encoding="utf-8"))
        if b.get("gutenberg_id") == gid:
            return b
        if adopt and b.get("title", "").strip().lower() == title.strip().lower():
            return b
    return None


def warm_one(gid: int, chapters: int, audio_pages: int, adopt: bool, use_sarvam: bool, language: str) -> None:
    print(f"\n== Gutenberg #{gid}")
    raw = fetch(gid)
    title = meta(raw, "Title") or f"Gutenberg {gid}"
    author = meta(raw, "Author")
    book = find_existing(gid, title, adopt)
    if book is None:
        text = body(raw)
        book = ingest.ingest(f"{title}.txt", text.encode("utf-8"), language)
        book["language"] = language
        print(f"  ingested {title!r}: {len(book['chapters'])} chapters")
    else:
        print(f"  already on the shelf as {book['id']} ({book['title']})")
    book.update({"title": title, "author": author, "public": True, "source": "gutenberg", "gutenberg_id": gid,
                 "blurb": CLASSICS.get(gid, {}).get("blurb"), "license": "Public domain (Project Gutenberg)"})
    book_id = store.save_book(book)
    if not use_sarvam:
        return
    first = brain._first_story_chapter(book)
    upto = min(first + max(1, chapters) - 1, len(book["chapters"]) - 1)
    t = time.time()
    brain.build(book_id, upto)
    print(f"  Brain built through chapter {upto} ({time.time() - t:.0f}s)")
    if audio_pages:
        from app import cast

        ch = store.get_book(book_id)["chapters"][first]
        for page in range(min(audio_pages, len(ch["pages"]))):
            t = time.time()
            res = cast.cast_audio(book_id, first, page, language)
            print(f"  cast audio ch{first} p{page}: {len(res['clips'])} clips ({time.time() - t:.0f}s)")
    b = store.get_book(book_id)
    b["warm"] = True
    store.save_book(b)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", type=int, action="append", help="Gutenberg id(s) to warm (default: all listed)")
    ap.add_argument("--chapters", type=int, default=1, help="Brain chapters to pre-build from the first story chapter")
    ap.add_argument("--audio-pages", type=int, default=99, help="Cast-audio pages of chapter 1 to pre-build (0 = none)")
    ap.add_argument("--adopt-existing", action="store_true", help="Flag an uploaded copy with the same title public")
    ap.add_argument("--no-sarvam", action="store_true", help="Only download, ingest and flag; no Sarvam calls")
    ap.add_argument("--language", default="en-IN")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()
    if a.list:
        for gid, m in CLASSICS.items():
            print(gid, m["blurb"])
        return
    for gid in a.only or list(CLASSICS):
        try:
            warm_one(gid, a.chapters, a.audio_pages, a.adopt_existing, not a.no_sarvam, a.language)
        except sarvam.CreditsExhausted:
            print("Sarvam credits have run out. Stopping.")
            return
        except Exception as e:
            print(f"  failed: {e}")


if __name__ == "__main__":
    main()
