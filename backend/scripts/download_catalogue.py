"""Download the book catalogue (PRD 7.15, FY3): metadata only, never the text of a book.

Sources: Project Gutenberg's catalogue CSV (every book) and Gutendex (popularity order, summaries, covers).
Keeps the most popular English books plus every Indian-language book, sorts them into the app's categories
(by library subjects; sarvam-105b for the rest only when asked) and saves them through app.store.

Raw downloads are kept in data/catalogue_raw/ (gitignored); re-running resumes where it stopped.

Usage (from backend/):
    uv run python scripts/download_catalogue.py                 # 20000 English books, no credits spent
    uv run python scripts/download_catalogue.py --english 500   # a smaller catalogue
    uv run python scripts/download_catalogue.py --sarvam        # also let the model place the unsorted ones
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import catalogue, store  # noqa: E402
from app.sarvam import client as sarvam  # noqa: E402

RAW = Path(__file__).resolve().parents[1] / "data" / "catalogue_raw"
CSV_URL = "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv"
GUTENDEX = "https://gutendex.com/books/"
INDIAN = [code for code in catalogue.LANGUAGES if code != "en"]
UA = {"User-Agent": "reading-companion-catalogue/0.1"}


def get(url: str, attempts: int = 5, timeout: int = 180) -> bytes | None:
    delay = 3.0
    for n in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            print(f"  {url}: HTTP {e.code} (try {n + 1}/{attempts})", flush=True)
        except Exception as e:  # timeouts and dropped connections are common here
            print(f"  {url}: {e} (try {n + 1}/{attempts})", flush=True)
        time.sleep(delay)
        delay *= 2
    return None


def csv_rows() -> list[dict]:
    path = RAW / "pg_catalog.csv"
    if not path.exists():
        print("Downloading the Project Gutenberg catalogue CSV...", flush=True)
        data = get(CSV_URL, timeout=600)
        if not data:
            raise SystemExit("Couldn't download the CSV. Run again to retry.")
        tmp = path.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(path)
    csv.field_size_limit(10**7)
    with path.open(encoding="utf-8", newline="") as f:
        return [r for r in csv.DictReader(f) if r.get("Type") == "Text" and r.get("Text#", "").isdigit()]


def gutendex_page(name: str, url: str) -> dict | None:
    """One Gutendex page, from disk if we already have it."""
    path = RAW / f"{name}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    data = get(url)
    if not data:
        return None
    try:
        page = json.loads(data)
    except ValueError:
        return None
    path.write_text(json.dumps(page, ensure_ascii=False), encoding="utf-8")
    return page


def gutendex_books(english: int, workers: int) -> tuple[list[dict], list[str]]:
    """Popular English pages first, then the Indian-language ones (that query is the slow one)."""
    books, failed = [], []

    def run(pool: ThreadPoolExecutor, pages: list[tuple[str, str]]) -> None:
        for n, ((name, _), page) in enumerate(zip(pages, pool.map(lambda p: gutendex_page(*p), pages)), 1):
            if page is None:
                failed.append(name)
            else:
                books.extend(page.get("results", []))
            if n % 10 == 0:
                print(f"  {n}/{len(pages)} pages, {len(books)} books", flush=True)

    indian = f"{GUTENDEX}?languages={','.join(INDIAN)}"
    with ThreadPoolExecutor(workers) as pool:
        run(pool, [(f"popular-{n}", f"{GUTENDEX}?languages=en&sort=popular&page={n}") for n in range(1, english // 32 + 2)])
        first = gutendex_page("indian-1", f"{indian}&page=1")
        if first:
            books.extend(first.get("results", []))
            run(pool, [(f"indian-{n}", f"{indian}&page={n}") for n in range(2, (first.get("count", 0) + 31) // 32 + 1)])
        else:  # the CSV still lists every Indian-language book, without summaries
            failed.append("indian-1")
    return books, failed


def clean(text: str) -> str:
    text = re.sub(r"\s*:?\s*\$b\s*", ": ", text or "")  # library record markers in some titles
    return re.sub(r"\s+", " ", text).strip()


def from_gutendex(g: dict) -> dict | None:
    readable = any(k.startswith("text/plain") for k in g.get("formats") or {})
    if g.get("copyright") or g.get("media_type") != "Text" or not g.get("title") or not readable:
        return None
    summary = clean(" ".join(g.get("summaries") or [])[:600])
    summary = clean(summary.replace("(This is an automatically generated summary.)", ""))
    shelves = g.get("bookshelves") or []
    return {
        "gutenberg_id": int(g["id"]),
        "title": clean(g["title"])[:200],
        "author": " & ".join(catalogue.person(a["name"]) for a in (g.get("authors") or [])[:2]) or None,
        "description": summary,
        "description_source": "gutenberg" if summary else None,
        "subjects": [clean(s) for s in [*(g.get("subjects") or []), *shelves]][:12],
        "language": (g.get("languages") or ["en"])[0],
        "cover": (g.get("formats") or {}).get("image/jpeg"),
        "downloads": int(g.get("download_count") or 0),
    }


def from_csv(r: dict) -> dict:
    gid = int(r["Text#"])
    split = lambda s: [clean(x) for x in (s or "").split(";") if x.strip()]  # noqa: E731
    people = [a for a in split(r.get("Authors")) if not re.search(r"\[(?!Author)", a)]
    return {
        "gutenberg_id": gid,
        "title": clean(r.get("Title"))[:200],
        "author": " & ".join(catalogue.person(a) for a in people[:2]) or None,
        "description": "",
        "description_source": None,
        "subjects": [*split(r.get("Subjects")), *split(r.get("Bookshelves"))][:12],
        "language": split(r.get("Language"))[0] if split(r.get("Language")) else "en",
        "cover": f"https://www.gutenberg.org/cache/epub/{gid}/pg{gid}.cover.medium.jpg",
        "downloads": 0,
    }


def merge(rows: list[dict], popular: list[dict], english: int) -> list[dict]:
    """The most popular English books and every Indian-language one; one entry per work."""
    table = {int(r["Text#"]): r for r in rows}
    books: dict[int, dict] = {}
    for g in popular:
        b = from_gutendex(g)
        if b:
            books[b["gutenberg_id"]] = b
    for gid, r in table.items():
        first = (r.get("Language") or "").split(";")[0].strip()
        if first in INDIAN and gid not in books:
            books[gid] = from_csv(r)
    for b in books.values():
        r = table.get(b["gutenberg_id"])
        if r:
            b["locc"] = r.get("LoCC") or ""
    ordered = sorted(books.values(), key=lambda b: (-b["downloads"], b["gutenberg_id"]))
    seen, out, count = set(), [], 0
    for b in ordered:
        key = (catalogue.work_key(b["title"], b["author"]), b["language"])
        if key in seen:
            continue
        if b["language"] not in INDIAN:
            if count >= english:
                continue
            count += 1
        seen.add(key)
        out.append(b)
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--english", type=int, default=20000, help="how many popular English books to keep")
    ap.add_argument("--workers", type=int, default=3, help="Gutendex pages fetched at once")
    ap.add_argument("--sarvam", action="store_true", help="let sarvam-105b place what the subjects cannot (spends credits)")
    ap.add_argument("--no-sarvam", action="store_true", help="the default: classify by library subjects only")
    a = ap.parse_args()
    RAW.mkdir(parents=True, exist_ok=True)

    rows = csv_rows()
    print(f"CSV: {len(rows)} texts", flush=True)
    popular, failed = gutendex_books(a.english, a.workers)
    books = merge(rows, popular, a.english)
    if not books:
        raise SystemExit("Nothing downloaded from Gutendex. Run again to resume.")

    unplaced = []
    for b in books:
        b["category"], b["subgenre"] = catalogue.classify(b["subjects"], b.pop("locc", ""))
        b["category_source"] = "catalogue" if b["category"] else None
        if not b["category"]:
            unplaced.append(b)
    print(f"{len(books)} books; {len(unplaced)} not placed by subjects", flush=True)
    if unplaced and a.sarvam and not a.no_sarvam:
        try:
            print(f"  sarvam-105b placed {catalogue.classify_with_model(unplaced)}", flush=True)
        except sarvam.CreditsExhausted:
            print("Sarvam credits have run out: the rest stay unsorted (and are not recommended).", flush=True)

    store.write_catalogue(books)
    print(f"Saved {len(books)} books ({type(store.backend).__name__}).")
    print("Categories:", dict(Counter(b["category"] for b in books).most_common()))
    print("Fiction sub-genres:", dict(Counter(b["subgenre"] for b in books if b["subgenre"]).most_common()))
    print("Languages:", dict(Counter(b["language"] for b in books).most_common(12)))
    print("With a description:", sum(1 for b in books if b["description"]))
    if failed:
        print(f"{len(failed)} Gutendex pages failed ({', '.join(failed[:8])}...). Run again to fill them in.")


if __name__ == "__main__":
    main()
