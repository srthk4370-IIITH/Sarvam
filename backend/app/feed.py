"""For-you feed (FY1): what happened, or is waiting, across the reader's books. Newest activity first.

Every item is built only from text and state at or before the reader's saved position in that book.
Character posts are written by sarvam-105b once per (book, character, chapter) and kept in the state sidecar.
No audio is made here.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor

from app import brain as brain_mod
from app import companion, define, search, state, store, today, you, you_progress
from app.ingest import split_sentences
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

MAX_POSTS = 3
ABBREVIATION = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|St|Messrs)\.$")


def _reading(uid: str, positions: dict[str, int]) -> list[dict]:
    """[{book_id, position, at}] newest first. `positions` (from the client) overrides the saved ones."""
    saved = you.load_user(uid)["books"]
    out = []
    for book_id in dict.fromkeys([*saved, *positions]):
        s = saved.get(book_id) or {}
        pos = positions.get(book_id, s.get("position"))
        if pos is None or not book_id.isalnum():
            continue
        out.append({"book_id": book_id, "position": max(0, int(pos)), "at": s.get("last_at") or time.time()})
    return sorted(out, key=lambda r: -r["at"])


def _item(kind: str, key: str, book: dict | None, at: float, **payload) -> dict:
    book_id = book["id"] if book else None
    return {"id": f"{kind}:{book_id or 'you'}:{key}", "kind": kind, "book_id": book_id,
            "book_title": book["title"] if book else None, "at": at, **payload}


def _state_items(book: dict, position: int, st: dict, at: float) -> list[dict]:
    out = []
    for p in st.get("pins", []):
        if p["position"] > position:
            continue
        answer = p.get("answer_position")
        if answer is not None and answer <= position:
            out.append(_item("pin_answered", p["id"], book, p.get("at", at), question=p["question"],
                             position=p["position"], answer_position=answer))
        else:  # never say where (or whether) it gets answered
            out.append(_item("pin_waiting", p["id"], book, p.get("at", at), question=p["question"], position=p["position"]))
    for e in st.get("envelopes", []):
        if e["position"] > position:
            continue
        if e.get("status") == "opened" and e.get("opened_at", 0) <= position:
            out.append(_item("envelope_opened", e["id"], book, e.get("at", at), question=e["question"], guess=e["guess"],
                             outcome=e.get("outcome"), correct=e.get("correct"), closeness=e.get("closeness")))
        else:
            out.append(_item("envelope_sealed", e["id"], book, e.get("at", at), question=e["question"], guess=e["guess"],
                             position=e["position"]))
    return out


def is_prose(s: str) -> bool:
    """A real sentence, not a table row or a column of figures (letters and vowel signs of any script)."""
    words = sum(1 for c in s if c.isspace() or unicodedata.category(c)[0] in "LM")
    return "|" not in s and "   " not in s and words >= 0.85 * len(s)


def _quote(book: dict, position: int, at: float) -> dict | None:
    start = search._story_start(book)
    lines = []
    for ch in book["chapters"]:
        for p in ch["passages"]:
            if p["start"] < start or p["start"] > position:
                continue
            for i, s in enumerate(p["sentences"][: position - p["start"] + 1]):
                s = s.strip()
                # the splitter cuts at "Mr." and friends: skip either half of such a sentence
                if ABBREVIATION.search(s) or (i and ABBREVIATION.search(p["sentences"][i - 1].strip())):
                    continue
                if is_prose(s) and 60 <= len(s) <= 220 and s[-1] in ".!?”\"'।" and s[0] not in "[(_" and s.count("“") == s.count("”"):
                    lines.append((p["start"] + i, ch["title"], ch["index"], s))
    if not lines:
        return None
    day = you.today_ist()
    pos, title, chapter, text = lines[int(hashlib.sha256(f"{day}{book['id']}".encode()).hexdigest(), 16) % len(lines)]
    return _item("quote_of_day", day, book, at, text=text, position=pos, chapter=chapter, chapter_title=title)


def _recall(book: dict, position: int, at: float) -> dict | None:
    try:
        item = today._due_item(book["id"], position)
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        log.warning("recall question failed", exc_info=True)
        return None
    if not item or not item.get("question"):
        return None
    # no "answer": the reader recalls it, then POSTs /today/answer
    return _item("recall", item["id"], book, at, item_id=item["id"], question=item["question"],
                 chapter=item["chapter"], why=item.get("why"))


# ---------- character posts ----------

def _post_slots(book: dict, position: int) -> list[dict]:
    """Characters met, the ones most on the page lately first, each with the cutoff its post may draw on."""
    here = search.locate(book, position)["chapter"]
    start = book["chapters"][here]["start"]
    # Up to the end of the previous chapter, so one post per chapter stays safe even if the reader flips back.
    cutoff = start - 1 if start - 1 >= search._story_start(book) else position
    chapter = search.locate(book, cutoff)["chapter"]
    view = brain_mod.view(book["id"], cutoff)
    docs = search.readable(book, cutoff)
    recent = " ".join(d["text"] for d in docs[-60:])
    ranked = []
    for p in view["people"]:
        n = sum(recent.count(w) for w in {p["name"], *p.get("aliases", [])} if len(w) > 2)
        if n >= 3:  # someone only mentioned in passing has nothing to post about
            ranked.append((n, p))
    ranked.sort(key=lambda x: -x[0])
    # once pages have been attributed, only people with lines of their own post
    if (store.read_sidecar(book["id"], "cast") or {}).get("pages"):
        ranked = [(n, p) for n, p in ranked
                  if _lines_of(book["id"], {x.lower() for x in [p["name"], *p.get("aliases", [])]}, cutoff, book)]
    return [{"book": book, "person": p, "cutoff": cutoff, "chapter": chapter, "view": view, "docs": docs}
            for _, p in ranked[:MAX_POSTS]]


def _lines_of(book_id: str, names: set[str], cutoff: int, book: dict) -> list[str]:
    """What the character has said, from pages the cast has already attributed."""
    pages = (store.read_sidecar(book_id, "cast") or {}).get("pages", {})
    found = []
    for page in pages.values():
        ch = book["chapters"][page["chapter"]]
        for s in page["segments"]:
            if s.get("speaker", "").lower() in names and not s.get("skip"):
                psg = ch["passages"][s["passage"]]
                if psg["start"] + len(psg["sentences"]) - 1 <= cutoff:
                    found.append((psg["start"], s["text"]))
    return [t[:200] for _, t in sorted(found)[-8:]]


def _says_something(text: str) -> bool:
    """The model answers "…" for someone it has nothing on."""
    return len(text) >= 12 and any(c.isalpha() for c in text)


def _write_post(slot: dict) -> dict | None:
    book, person, cutoff = slot["book"], slot["person"], slot["cutoff"]
    name = person["name"]
    names = {n.lower() for n in [name, *person.get("aliases", [])]}
    events = "\n".join(f"- {e['summary']}" for e in slot["view"]["events"][-20:])
    lines = "\n".join(_lines_of(book["id"], names, cutoff, book))
    seen = [d for d in slot["docs"] if any(n in d["text"].lower() for n in names)][-4:]
    passages = "\n\n".join(d["text"][:700] for d in seen)
    try:
        text = str(sarvam.chat_json(
            f'You are {name} from "{book["title"]}", posting on a social feed. Write 1-2 short sentences in first person, '
            "in your own manner, about something that has ALREADY happened in the material given. Use only that material: no "
            "outside knowledge, nothing later, no prediction, no hashtags, no emoji. Only speak of things you were there "
            "for or could know. Never call yourself by your own name. Write in English. Reply JSON: {\"text\": str}",
            f"Who you are so far: {person.get('about', '')}\n\nWhat has happened:\n{events}\n\nYour own words:\n{lines}\n\n"
            f"Passages that mention you:\n{passages}",
        ).get("text") or "").strip()
        if not _says_something(text) or name.lower() in text.lower() or define.future_names(book, cutoff, text):
            return None
        if companion._spoiler_check(book, cutoff, text, [{"text": events}, *seen]):
            return None
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        log.warning("character post failed", exc_info=True)
        return None
    return {"character": name, "text": text, "chapter": slot["chapter"], "position": cutoff, "at": time.time()}


def _posts(slots: list[dict]) -> list[dict]:
    keys = [f"{s['person']['name'].lower()}|{s['chapter']}" for s in slots]
    found: list[dict | None] = []
    for s, key in zip(slots, keys):
        p = state.load(s["book"]["id"]).get("posts", {}).get(key)
        found.append(p if p and p["position"] <= s["cutoff"] and _says_something(p["text"]) else None)
    missing = [i for i, p in enumerate(found) if p is None]
    if missing:
        with ThreadPoolExecutor(max_workers=MAX_POSTS) as pool:
            for i, post in zip(missing, pool.map(_write_post, [slots[i] for i in missing])):
                if post:
                    found[i] = post
                    state.update(slots[i]["book"]["id"], lambda s, k=keys[i], v=post: s.setdefault("posts", {}).__setitem__(k, v))
    return [_item("character_post", f"{p['character'].lower()}|{p['chapter']}", s["book"], p["at"],
                  character=p["character"], text=p["text"], chapter=p["chapter"], position=p["position"])
            for s, p in zip(slots, found) if p]


# ---------- the feed ----------

def feed(uid: str, limit: int = 20, positions: dict[str, int] | None = None) -> dict:
    items: list[dict] = []
    slots: list[list[dict]] = []
    episodes: dict[str, dict] = {}
    reading = []
    for r in _reading(uid, positions or {}):
        book = store.get_book(r["book_id"])
        if book is None:
            continue
        pos = min(r["position"], book["total_positions"] - 1)
        reading.append((book, pos, r["at"]))
    now_at = {b["id"]: p for b, p, _ in reading}
    for book, pos, at in reading:
        brain_mod.ensure_ahead(book["id"], search.locate(book, pos)["chapter"], ahead=0)  # never wait for the Brain
        st = state.load(book["id"])
        items += _state_items(book, pos, st, at)
        items += [x for x in (_quote(book, pos, at), _recall(book, pos, at)) if x]
        slots.append(_post_slots(book, pos))
        ep = st.get("episode")
        # today's episode, only if the reader is still at or past every page it was made from
        if ep and ep["day"] == you.today_ist() and all(now_at.get(b, -1) >= p for b, p in ep["books"].items()):
            episodes.setdefault(ep["id"], _item("episode", ep["id"], book, ep["at"], available=True, can_make=True,
                                                script=ep["script"], books=ep["books"]))
    # at most MAX_POSTS, taking turns between books
    chosen = [s[i] for i in range(MAX_POSTS) for s in slots if i < len(s)][:MAX_POSTS]
    items += _posts(chosen)
    items += list(episodes.values())
    from app import feed_social  # imports this module

    items += feed_social.items(uid)
    if reading:
        book, _, at = reading[0]
        if not episodes:
            items.append(_item("episode", you.today_ist(), book, at, available=False, can_make=True, script=None,
                               books=now_at))
    latest = reading[0][2] if reading else time.time()
    goal = you_progress.today(uid)
    items.append(_item("goal", you.today_ist(), None, latest, **goal))
    st = you_progress.streak(uid)
    if st.get("opt_in"):
        items.append(_item("streak", you.today_ist(), None, latest, current=st["current"], best=st["best"],
                           today_done=st["today_done"], minutes_needed_today=st["minutes_needed_today"],
                           freezes=st["freezes"], fresh_start=st["fresh_start"]))
    items.sort(key=lambda x: -x["at"])
    return {"items": items[:limit]}


def parse_positions(raw: str | None) -> dict[str, int]:
    if not raw:
        return {}
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("positions must be a JSON object.")
    return {str(k): int(v) for k, v in data.items()}
