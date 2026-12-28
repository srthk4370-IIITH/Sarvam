"""Book Brain (PRD 5.1): people, places, events and open threads, each tied to a position.

Built chapter by chapter in reading order with sarvam-105b. Each item records the chapter
and position where it first appears, so the spoiler wall (PRD 5.2, layer 1) can filter by
the reader's position.
"""

from __future__ import annotations

import logging
import re
import threading

from app import graph, store
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)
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
A name in a date line or heading (such as "TWYFORD, 1771. Dear son:") is where something was written, never who wrote it.
In first-person text the one saying "I" is the narrator: name them only if the chapter does, otherwise write "the narrator".
Keep it short: at most 8 people, 5 places, 6 events, 4 threads."""

MAX_CHAPTER_CHARS = 24000


# ---------- Grounding: nothing the chapter doesn't say ----------
_DATELINE = re.compile(r"\b([A-Z]{3,}),[^!?\n]{0,60}?\b1[5-9]\d\d\b")  # "TWYFORD, _at the Bishop's_, 1771"
_PERSON_VERBS = ("writes|wrote|says|said|tells|told|asks|asked|recounts|recalls|describes|explains|decides|"
                 "addresses|begins|reflects|visits|meets|marries|dies")


def _place_acting(summary: str, places: set[str]) -> bool:
    """"Twyford writes a letter": a place doing what only a person can."""
    return any(re.match(rf"{re.escape(p)}\s+(?:{_PERSON_VERBS})\b", summary.strip(), re.IGNORECASE) for p in places if p)


def _ground(data: dict, text: str, known_places: set[str], english: bool) -> dict:
    """Drop what the model made up: names the text never says, and places treated as people."""
    places = {p["name"].strip().lower() for p in _items(data, "places", "name") if p.get("name")}
    places |= known_places | {m.lower() for m in _DATELINE.findall(text)}
    low = text.lower()

    def said(name: str) -> bool:
        words = [w for w in re.findall(r"\w+", name.lower()) if len(w) > 2 and w not in _TITLES and w != "the"]
        return not english or not words or "narrator" in words or any(w in low for w in words)

    return {
        **data,
        "people": [p for p in _items(data, "people", "name")
                   if said(p.get("name") or "") and (p.get("name") or "").strip().lower() not in places],
        "places": [p for p in _items(data, "places", "name") if said(p.get("name") or "")],
        "events": [e for e in _items(data, "events", "summary") if not _place_acting(e.get("summary") or "", places)],
    }


# ---------- Entity resolution: one person, one entry ----------
_TITLES = {"mr": "m", "sir": "m", "master": "m", "lord": "m", "colonel": "m", "captain": "m", "uncle": "m",
           "mrs": "f", "miss": "f", "lady": "f", "ms": "f", "madam": "f", "aunt": "f", "dr": None, "rev": None}


def _parse_name(name: str) -> tuple[str | None, list[str]]:
    """(the title word, e.g. 'mrs', or None; core name tokens without titles)."""
    toks = [w.strip(".,'’").lower() for w in name.split()]
    title = None
    core = []
    for w in toks:
        if w in _TITLES:
            title = title or w
        elif w and w not in ("the", "of"):
            core.append(w)
    return title, core


def _same_person(a: str, b: str) -> bool:
    if a.lower() == b.lower():
        return True
    ta, ca = _parse_name(a)
    tb, cb = _parse_name(b)
    if not ca or not cb:
        return False
    if ta and tb and ta != tb:
        return False  # Mr. ≠ Mrs., Lady Lucas ≠ Miss Lucas, Mrs. Hurst ≠ Miss Bingley
    small, big = (ca, cb) if len(ca) <= len(cb) else (cb, ca)
    if small == big:
        # "Lucas" alone is a family, not a person: only merge single tokens when the titles match exactly.
        return len(small) > 1 or ta == tb
    # "Elizabeth" ⊂ "Elizabeth Bennet": the shorter name must start with the same given name and carry no
    # conflicting title. Surname-only names ("Bennet") never merge into a full name.
    return set(small) <= set(big) and small[0] == big[0] and len(small[0]) > 2


def _matchable(alias: str) -> bool:
    """Model-given aliases like "Miss Bennet" or "Mrs. Hurst" (title + one name) name a family, not a person:
    in Pride and Prejudice "Miss Bennet" is Jane, but the model listed it for Elizabeth. Don't match on those."""
    title, core = _parse_name(alias)
    return not (title and len(core) == 1) and "," not in alias


def _find_person(people: dict, name: str, aliases: list[str]) -> str | None:
    names = [name, *[a for a in aliases if _matchable(a)]]
    for key, e in people.items():
        theirs = [e["name"], *[a for a in e.get("aliases", []) if _matchable(a)]]
        if any(_same_person(x, y) for x in names for y in theirs):
            return key
    return None


def _merge_into(people: dict, keep: str, drop: str) -> None:
    a, b = people[keep], people.pop(drop)
    if len(b["name"]) > len(a["name"]):  # the fuller name becomes the display name
        a["aliases"] = list(dict.fromkeys([a["name"], *a.get("aliases", [])]))
        a["name"] = b["name"]
    a["aliases"] = [x for x in dict.fromkeys([*a.get("aliases", []), b["name"], *b.get("aliases", [])]) if x != a["name"]]
    if b["first_pos"] < a["first_pos"]:
        a["first_pos"], a["first_chapter"] = b["first_pos"], b["first_chapter"]
    a["notes"] = sorted([*a["notes"], *b["notes"]], key=lambda n: n["pos"])


def dedupe_people(people: dict) -> dict:
    """Merge duplicate entries ("Elizabeth" + "Elizabeth Bennet"). Returns a re-keyed dict."""
    keys = list(people)
    for i, k in enumerate(keys):
        if k not in people:
            continue
        for k2 in keys[i + 1 :]:
            if k2 in people and k in people and _find_person({k: people[k]}, people[k2]["name"], people[k2].get("aliases", [])):
                _merge_into(people, k, k2)
    primary = {e["name"].lower() for e in people.values()}
    for e in people.values():  # an alias that is someone else's name is model noise
        e["aliases"] = [a for a in dict.fromkeys(x for part in e.get("aliases", []) for x in part.split(","))
                        if a.strip() and a.strip().lower() not in primary and a.strip() != e["name"]]
        e["aliases"] = [a.strip() for a in e["aliases"]]
    return {e["name"].lower(): e for e in people.values()}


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
        data = _ground(sarvam.chat_json(SYSTEM, user), _chapter_text(ch), set(brain["places"]),
                       str(book.get("language", "en-IN")).startswith("en"))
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
            key = _find_person(brain["people"], name, aliases) or name.lower()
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
                for alias in [name, *aliases]:
                    if alias != entry["name"] and alias not in entry["aliases"]:
                        entry["aliases"].append(alias)
                if len(name) > len(entry["name"]) and _same_person(name, entry["name"]):
                    entry["aliases"] = [a for a in [entry["name"], *entry["aliases"]] if a != name]
                    entry["name"] = name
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
        brain["people"] = dedupe_people(brain["people"])
        brain["chapters_done"].append(ch["index"])
        store.update_key(book_id, "brain", brain)
        graph.project_async(book_id)  # background; no-op without Neo4j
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


# ---------- the chapter being read, up to the reader's line ----------
PARTIAL_STEP = 15  # sentences: one extra read per step, kept
PARTIAL_VERSION = 2  # bump when the prompt or grounding changes: older partial reads are ignored
_partial_threads: dict[str, threading.Thread] = {}


def _partial_cut(book: dict, position: int) -> tuple[dict, int] | None:
    """(chapter, last sentence to read) for an unfinished chapter; None when there is nothing to add."""
    for ch in book["chapters"][_first_story_chapter(book):]:
        if ch["start"] <= position < ch["end"] - 1 and ch["passages"]:
            n = position - ch["start"] + 1
            n -= n % PARTIAL_STEP
            return (ch, ch["start"] + n - 1) if n else None
    return None


def build_partial(book_id: str, position: int) -> None:
    """Events and open questions from the current chapter, reading nothing past the reader's line."""
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    cut = _partial_cut(book, position)
    if cut is None:
        return
    ch, upto = cut
    key = f"{ch['index']}:{upto}:v{PARTIAL_VERSION}"
    if key in book.get("brain", {}).get("partial", {}):
        return
    text = " ".join(s for p in ch["passages"] for i, s in enumerate(p["sentences"]) if p["start"] + i <= upto)
    data = _ground(sarvam.chat_json(SYSTEM, f"Chapter title: {ch['title']}\n\nThe chapter so far (unfinished):\n{text[-MAX_CHAPTER_CHARS:]}"),
                   text, set(book.get("brain", {}).get("places", {})), str(book.get("language", "en-IN")).startswith("en"))
    found = {
        "v": PARTIAL_VERSION, "chapter": ch["index"], "upto": upto, "end": ch["end"] - 1,
        "events": [e["summary"] for e in _items(data, "events", "summary") if e.get("summary")][:6],
        "threads": [t["question"] for t in _items(data, "threads", "question") if t.get("question")][:4],
    }
    with _locks.setdefault(book_id, threading.Lock()):
        brain = store.get_book(book_id).get("brain") or {"chapters_done": [], "people": {}, "places": {}, "events": [], "threads": []}
        brain.setdefault("partial", {})[key] = found
        store.update_key(book_id, "brain", brain)


def _demo_request() -> bool:
    from app import user_state, you

    return you.is_demo(user_state.uid_var.get())


def ensure_partial(book_id: str, position: int) -> bool:
    """Start build_partial in the background if this stretch isn't read yet. True while it's working."""
    if _demo_request():  # demo readers use what's built; their background work isn't charged to them
        return False
    t = _partial_threads.get(book_id)
    if t and t.is_alive():
        return True
    book = store.get_book(book_id)
    cut = book and _partial_cut(book, position)
    if not cut or f"{cut[0]['index']}:{cut[1]}:v{PARTIAL_VERSION}" in book.get("brain", {}).get("partial", {}):
        return False

    def run() -> None:
        try:
            build_partial(book_id, position)
        except Exception:  # the finished-chapter Brain still works; next visit retries
            log.warning("partial brain read failed", exc_info=True)

    t = threading.Thread(target=run, name=f"brain-partial-{book_id}", daemon=True)
    _partial_threads[book_id] = t
    t.start()
    return True


def _partials(brain: dict, position: int) -> list[dict]:
    # a partial read stays until the full chapter has been built, so counts never drop at a chapter's end
    """The furthest safe partial read of each chapter the reader hasn't finished."""
    best: dict[int, dict] = {}
    for p in (brain.get("partial") or {}).values():
        if p.get("v") == PARTIAL_VERSION and p["upto"] <= position and (position < p["end"] or p["chapter"] not in brain["chapters_done"]) and p["upto"] >= best.get(p["chapter"], p)["upto"]:
            best[p["chapter"]] = p
    return list(best.values())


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
    now = _partials(brain, position)
    return {
        "built_chapters": sorted(brain["chapters_done"]),
        "people": people,
        "places": [pl for pl in brain["places"].values() if pl["first_pos"] <= position],
        # partial items go last, so the indexes of finished-chapter events stay put
        "events": [e for e in brain["events"] if e["pos"] <= position and not _place_acting(e["summary"], set(brain["places"]))]
        + [{"summary": s, "pos": p["upto"], "chapter": p["chapter"], "partial": True} for p in now for s in p["events"]],
        "threads": [
            {"question": t["question"], "chapter": t["chapter"], "position": t["pos"], "resolved": t["resolved_pos"] is not None and t["resolved_pos"] <= position}
            for t in brain["threads"] if t["pos"] <= position
        ] + [{"question": q, "chapter": p["chapter"], "position": p["upto"], "resolved": False} for p in now for q in p["threads"]],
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
    if _demo_request():  # demo readers use what's built; their background work isn't charged to them
        return None
    book = store.get_meta(book_id)
    if book is None:
        return
    target = min(chapter + ahead, book["chapters"] - 1)
    st = _status.setdefault(book_id, {})
    # already built that far and the book unchanged since: nothing to load on this page turn
    if st.get("built") == (store.revision(book_id), target):
        return
    st["target"] = max(st.get("target") or 0, target)
    t = _ahead_threads.get(book_id)
    if t and t.is_alive():
        return  # the running thread re-reads the target when it finishes a chapter

    def run() -> None:
        try:
            while True:
                goal = _status[book_id]["target"]
                done = set(store.get_book(book_id).get("brain", {}).get("chapters_done", []))
                b = store.get_book(book_id)
                if all(c["index"] in done or not c["passages"] for c in b["chapters"][_first_story_chapter(b) : goal + 1]):
                    _status[book_id]["built"] = (store.revision(book_id), goal)
                    break
                build(book_id, goal)
            _status[book_id]["error"] = None
        except sarvam.CreditsExhausted:
            _status[book_id]["error"] = "Sarvam credits have run out."
        except Exception as e:  # keep the reader working; ask/echo will retry on demand
            _status[book_id]["error"] = f"Story map build paused: {e}"

    t = threading.Thread(target=run, name=f"brain-ahead-{book_id}", daemon=True)
    _ahead_threads[book_id] = t
    t.start()
