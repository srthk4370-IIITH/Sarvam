"""Book Brain (PRD 5.1): people, places, events and open threads, each tied to a position.

Built chapter by chapter in reading order with sarvam-105b. Each item records the chapter
and position where it first appears, so the spoiler wall (PRD 5.2, layer 1) can filter by
the reader's position.
"""

from __future__ import annotations

import threading

from app import store
from app.sarvam import client as sarvam

_locks: dict[str, threading.Lock] = {}


def _items(data: dict, key: str, field: str) -> list[dict]:
    """The model sometimes returns plain strings instead of objects; normalise both."""
    out = []
    for x in data.get(key, []) or []:
        if isinstance(x, str):
            out.append({field: x})
        elif isinstance(x, dict):
            out.append(x)
    return out

SYSTEM = """You build a reader's notes for a book, one chapter at a time.
Use ONLY the chapter text given. Never use outside knowledge of the book, never mention later events.
Return JSON with these keys:
"people": [{"name": str, "aliases": [str], "description": str (who they are as of this chapter, 1 sentence)}],
"places": [{"name": str, "description": str}],
"events": [{"summary": str (1 sentence, what happened)}],
"threads": [{"question": str (an open question or mystery a reader would wonder about after this chapter)}],
"resolved": [str (questions from the earlier open threads that this chapter answers, copied exactly)]
Keep it short: at most 8 people, 5 places, 6 events, 4 threads."""

MAX_CHAPTER_CHARS = 24000


def _first_mention(ch: dict, names: list[str]) -> int:
    """Position of the first sentence in the chapter that mentions any of the names.

    Falls back to the chapter end, so an unmatched name never appears early (spoiler-safe).
    """
    keys = [n.lower() for n in names if n and len(n) > 2]
    for p in ch["passages"]:
        for i, s in enumerate(p["sentences"]):
            low = s.lower()
            if any(k in low for k in keys):
                return p["start"] + i
    return max(ch["end"] - 1, ch["start"])


def _chapter_text(ch: dict) -> str:
    text = "\n\n".join(" ".join(p["sentences"]) for p in ch["passages"])
    return text[:MAX_CHAPTER_CHARS]


def _first_story_chapter(book: dict) -> int:
    """Skip front matter (prefaces, contents) when the book has real chapter headings.

    Prefaces often discuss the whole plot, so feeding them to the Brain would leak spoilers.
    """
    from app.ingest import CHAPTER_RE

    for ch in book["chapters"]:
        if CHAPTER_RE.match(ch["title"]):
            return ch["index"]
    return 0


def build(book_id: str, upto_chapter: int) -> dict:
    """Build the Brain for chapters 0..upto_chapter (skips chapters already built)."""
    lock = _locks.setdefault(book_id, threading.Lock())
    with lock:
        return _build(book_id, upto_chapter)


def _build(book_id: str, upto_chapter: int) -> dict:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    brain = book.setdefault("brain", {"chapters_done": [], "people": {}, "places": {}, "events": [], "threads": []})
    first = _first_story_chapter(book)
    for ch in book["chapters"][first : upto_chapter + 1]:
        if ch["index"] in brain["chapters_done"] or not ch["passages"]:
            continue
        open_threads = [t["question"] for t in brain["threads"] if t.get("resolved_pos") is None]
        user = f"Chapter title: {ch['title']}\n\nEarlier open threads: {open_threads}\n\nChapter text:\n{_chapter_text(ch)}"
        data = sarvam.chat_json(SYSTEM, user)
        end_pos = max(ch["end"] - 1, ch["start"])
        for p in _items(data, "people", "name"):
            name = (p.get("name") or "").strip()
            if not name:
                continue
            aliases = p.get("aliases") or []
            if isinstance(aliases, str):
                aliases = [aliases]
            short = [w for w in name.replace("Mr. ", "").replace("Mrs. ", "").replace("Miss ", "").split() if len(w) > 2]
            pos = _first_mention(ch, [name, *aliases, *short[-1:]])
            key = name.lower()
            entry = brain["people"].get(key)
            if entry is None:
                brain["people"][key] = {
                    "name": name,
                    "aliases": aliases,
                    "first_pos": pos,
                    "first_chapter": ch["index"],
                    "notes": [{"pos": pos, "chapter": ch["index"], "text": p.get("description", "")}],
                }
            else:
                entry["notes"].append({"pos": end_pos, "chapter": ch["index"], "text": p.get("description", "")})
        for pl in _items(data, "places", "name"):
            name = (pl.get("name") or "").strip()
            if name and name.lower() not in brain["places"]:
                brain["places"][name.lower()] = {
                    "name": name, "description": pl.get("description", ""), "first_pos": _first_mention(ch, [name]), "first_chapter": ch["index"],
                }
        for ev in _items(data, "events", "summary"):
            if ev.get("summary"):
                brain["events"].append({"summary": ev["summary"], "pos": end_pos, "chapter": ch["index"]})
        resolved = {r.strip().lower() for r in data.get("resolved", []) if isinstance(r, str)}
        for t in brain["threads"]:
            if t.get("resolved_pos") is None and t["question"].strip().lower() in resolved:
                t["resolved_pos"] = ch["end"]
        for th in _items(data, "threads", "question"):
            if th.get("question"):
                brain["threads"].append({"question": th["question"], "pos": ch["end"], "chapter": ch["index"], "resolved_pos": None})
        brain["chapters_done"].append(ch["index"])
        store.update_key(book_id, "brain", brain)
        try:  # semantic index for ask/rewind (embeddinggemma-2), built as the Brain advances
            from app import search as search_mod
            search_mod.index_chapter(book, ch["index"])
        except Exception:
            pass
        try:  # hmm pins answered by this chapter (PRD 2.11)
            from app import moments
            moments.resolve_pins(book_id, ch["index"], ch["end"], _chapter_text(ch))
        except Exception:
            pass
    return brain


def view(book_id: str, position: int) -> dict:
    """Spoiler wall layer 1: only what the reader could know at `position`."""
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    brain = book.get("brain")
    if not brain:
        return {"built_chapters": [], "people": [], "places": [], "events": [], "threads": []}
    people = []
    for p in brain["people"].values():
        if p["first_pos"] > position:
            continue
        notes = [n for n in p["notes"] if n["pos"] <= position]
        people.append({"name": p["name"], "aliases": p["aliases"], "about": notes[-1]["text"] if notes else "", "first_chapter": p["first_chapter"]})
    return {
        "built_chapters": sorted(brain["chapters_done"]),
        "people": people,
        "places": [pl for pl in brain["places"].values() if pl["first_pos"] <= position],
        "events": [e for e in brain["events"] if e["pos"] <= position],
        "threads": [
            {"question": t["question"], "chapter": t["chapter"], "resolved": t["resolved_pos"] is not None and t["resolved_pos"] <= position}
            for t in brain["threads"] if t["pos"] <= position
        ],
    }


# ---------- Ahead of the reader (PRD 1.2) ----------
# The Brain is built in the background a few chapters ahead of the furthest page the reader has opened,
# so asks, echoes and envelopes never wait. Built ahead, served behind: view() still filters by position.
AHEAD = 2
_ahead_threads: dict[str, threading.Thread] = {}
_status: dict[str, dict] = {}


def status(book_id: str) -> dict:
    """Build progress for the UI (waking Brain): chapters done, counts found so far, and whether it's working."""
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    br = book.get("brain", {})
    t = _ahead_threads.get(book_id)
    return {
        "chapters_done": len(br.get("chapters_done", [])),
        "chapters_total": len(book["chapters"]),
        "people": len(br.get("people", {})),
        "places": len(br.get("places", {})),
        "threads": len(br.get("threads", [])),
        "events": len(br.get("events", [])),
        "working": bool(t and t.is_alive()),
        "target_chapter": _status.get(book_id, {}).get("target"),
        "error": _status.get(book_id, {}).get("error"),
    }


def ensure_ahead(book_id: str, chapter: int, ahead: int = AHEAD) -> None:
    """Start (or extend) a background build up to chapter + ahead. Never blocks the request."""
    book = store.get_book(book_id)
    if book is None:
        return
    target = min(chapter + ahead, len(book["chapters"]) - 1)
    st = _status.setdefault(book_id, {})
    st["target"] = max(st.get("target") or 0, target)
    t = _ahead_threads.get(book_id)
    if t and t.is_alive():
        return  # the running thread re-reads the target when it finishes a chapter

    def run() -> None:
        try:
            while True:
                goal = _status[book_id]["target"]
                done = set(store.get_book(book_id).get("brain", {}).get("chapters_done", []))
                if all(i in done for i in range(_first_story_chapter(store.get_book(book_id)), goal + 1)):
                    break
                build(book_id, goal)
            _status[book_id]["error"] = None
        except sarvam.CreditsExhausted:
            _status[book_id]["error"] = "Sarvam credits have run out."
        except Exception as e:  # keep the reader working; ask/echo will retry on demand
            _status[book_id]["error"] = f"Brain build paused: {e}"

    t = threading.Thread(target=run, name=f"brain-ahead-{book_id}", daemon=True)
    _ahead_threads[book_id] = t
    t.start()
