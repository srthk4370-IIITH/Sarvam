"""Classics help (PRD 7.3 C1-C6): old words inline, historical background, then-and-now money,
the author's world, then vs your city, and the word bank (spaced deck).

Anything that is not from the book's text is labelled "outside the book" (PRD 2, 10).
Book facts come only from text the reader has read; era and dictionary knowledge comes from the model
and is always marked as such and kept away from plot.
"""

from __future__ import annotations

import logging
import re
import time

from app import fiction_core as fc
from app import fiction_world as world
from app import memory, user_state
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

OUTSIDE = "Outside the book"
DICTIONARY = "Dictionary meaning (outside the book)"


def _translate(text: str, language: str) -> str | None:
    if not text or language == "en-IN":
        return None
    try:
        return sarvam.translate(text, language, "en-IN")
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        return None


# ---------- C1: old words inline + tap any word ----------

def old_words_on_page(book_id: str, ch: int, page: int) -> dict:
    """Old words the world pass found, limited to this page, so the reader can see them underlined."""
    b = fc.book(book_id)
    passages = fc.page_passages(b, ch, page)
    lo, hi = passages[0]["start"], fc.page_end(b, ch, page)
    words = [w for w in world.items(book_id, hi, "old_words") if lo <= w["pos"] <= hi]
    seen, out = set(), []
    for w in words:
        if w["word"].lower() not in seen:
            seen.add(w["word"].lower())
            out.append({"word": w["word"], "meaning": w["meaning"], "position": w["pos"], "label": DICTIONARY})
    return {"chapter": ch, "page": page, "words": out}


WORD_SYSTEM = """You explain one word as it is used in one sentence of an old novel, for a modern Indian reader.
Use only the sentence for context; do not discuss the plot. Reply JSON:
{"meaning": str (plain modern meaning in this sentence, 4-14 words), "part_of_speech": str, "old_fashioned": bool,
 "modern_word": str (a modern everyday word or phrase with the same sense, or "")}"""


def word_meaning(book_id: str, word: str, position: int, language: str = "en-IN") -> dict:
    b = fc.book(book_id)
    word = re.sub(r"[^\w'\- ]", "", word).strip()[:40]
    if not word:
        raise ValueError("Pick a word.")
    sent = fc.sentence_at(b, position)
    if word.lower() not in sent.lower():  # the tap may be a sentence or two off; look nearby, never ahead
        ch = b["chapters"][fc.chapter_of(b, position)]
        near = [s for pos, s in fc.sentences(ch, upto=position + 0) if position - 6 <= pos <= position and word.lower() in s.lower()]
        sent = near[-1] if near else sent
    data = sarvam.chat_json(WORD_SYSTEM, f"Word: {word}\nSentence: {sent[:600]}", max_tokens=1500)
    meaning = str(data.get("meaning") or "").strip()
    return {"word": word, "sentence": sent, "meaning": meaning, "part_of_speech": data.get("part_of_speech") or "",
            "old_fashioned": bool(data.get("old_fashioned")), "modern_word": data.get("modern_word") or "",
            "meaning_translated": _translate(meaning, language), "language": language, "label": DICTIONARY}


# ---------- C2: historical background (labelled outside the book) ----------

ERA_SYSTEM = """You give short historical background for customs that appear in an old novel, for a modern Indian reader.
Explain the custom as it was in the society and period of the book (general history only).
NEVER mention this novel's plot, characters' futures or how the story goes; talk only about the custom in general.
Reply JSON: {"notes": [{"custom": str (as given), "background": str (2-3 sentences of history)}]}"""


def background(book_id: str, ch: int, position: int) -> dict:
    b = fc.book(book_id)
    c = fc.chapter(b, ch)
    if c["start"] > position:
        raise ValueError("Background opens for chapters you've reached.")
    customs = [x for x in world.items(book_id, position, "customs") if x["chapter"] == ch]
    if not customs:
        return {"chapter": ch, "notes": [], "label": OUTSIDE}
    era = f"Book: {b['title']} by {b.get('author') or 'unknown author'}"
    data = sarvam.chat_json(ERA_SYSTEM, era + "\nCustoms:\n" + "\n".join(f"- {x['custom']}" for x in customs), max_tokens=3000)
    notes = []
    by_name = {x["custom"].lower(): x for x in customs}
    for n in data.get("notes") or []:
        if isinstance(n, dict) and n.get("background"):
            src = by_name.get(str(n.get("custom", "")).lower())
            notes.append({"custom": n.get("custom"), "background": n["background"], "position": src and src["pos"],
                          "from_the_book": src and src.get("evidence")})
    return {"chapter": ch, "notes": notes, "label": OUTSIDE}


# ---------- C3: then-and-now converter ----------

CONVERT_SYSTEM = """You convert money, distances and measures from an old book into today's terms for a reader in India.
Give a rough modern equivalent: money in today's Indian rupees (purchasing power, rounded, as a range if unsure) and,
where useful, an everyday comparison. Distances/weights in km/kg. Be honest that it is approximate and say the basis briefly.
Never discuss the plot. Reply JSON: {"items": [{"phrase": str (as given), "today": str (e.g. "about ₹4-5 crore a year"),
"comparison": str (e.g. "a top surgeon's income"), "basis": str (1 short sentence)}]}"""


def then_and_now(book_id: str, ch: int, position: int) -> dict:
    b = fc.book(book_id)
    found = [m for m in world.items(book_id, position, "money") if m["chapter"] == ch]
    if not found:
        return {"chapter": ch, "items": [], "label": f"{OUTSIDE} · approximate"}
    ctx = f"Book: {b['title']} by {b.get('author') or 'unknown author'}"
    data = sarvam.chat_json(CONVERT_SYSTEM, ctx + "\nPhrases:\n" + "\n".join(f"- {m['phrase']} ({m['kind']})" for m in found), max_tokens=3000)
    by = {m["phrase"].lower(): m for m in found}
    items = []
    for it in data.get("items") or []:
        if isinstance(it, dict) and it.get("today"):
            src = by.get(str(it.get("phrase", "")).lower())
            items.append({"phrase": it.get("phrase"), "today": it["today"], "comparison": it.get("comparison") or "",
                          "basis": it.get("basis") or "", "position": src and src["pos"]})
    return {"chapter": ch, "items": items, "label": f"{OUTSIDE} · approximate"}


def convert(book_id: str, phrase: str, position: int) -> dict:
    b = fc.book(book_id)
    ctx = f"Book: {b['title']} by {b.get('author') or 'unknown author'}\nSentence: {fc.sentence_at(b, position)[:400]}"
    data = sarvam.chat_json(CONVERT_SYSTEM, ctx + f"\nPhrases:\n- {phrase.strip()[:120]}", max_tokens=2000)
    items = [i for i in (data.get("items") or []) if isinstance(i, dict) and i.get("today")]
    return {"phrase": phrase, **(items[0] if items else {"today": "", "comparison": "", "basis": "Couldn't convert this one."}),
            "label": f"{OUTSIDE} · approximate"}


# ---------- C4: author's world card ----------

AUTHOR_SYSTEM = """You write a short "author's world" card for a reader starting an old book. General history and biography only.
NEVER describe this book's plot, characters or ending. Reply JSON:
{"author": str, "lived": str (years), "place": str, "era": str (one line), "world": [str, str, str] (three short facts about society
in the author's time and place that help a modern Indian reader), "life": str (2 sentences about the author's life, no plot of this book),
"read_with": str (one tip on reading the book with this in mind, no plot)}"""


def author_card(book_id: str, language: str = "en-IN") -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    cached = fc.side_load(book_id).get("author_card", {}).get(language)
    if cached:
        return cached
    data = sarvam.chat_json(AUTHOR_SYSTEM + f"\nWrite the values in the language with code {language}.",
                            f"Book: {b['title']}\nAuthor: {b.get('author') or 'unknown'}", max_tokens=3000)
    card = {k: data.get(k) for k in ("author", "lived", "place", "era", "world", "life", "read_with")}
    blob = " ".join(str(v) for v in card.values() if v)
    first = b["chapters"][fc.first_story_chapter(b)]
    if fc.leaks([fc.chapter_text(first, limit=3000)], blob, b["title"]):
        card["life"], card["read_with"] = None, None  # keep only the era facts if anything drifted into plot
    card.update(label=OUTSIDE, language=language)
    fc.side_update(book_id, lambda s: s.setdefault("author_card", {}).__setitem__(language, card))
    return card


# ---------- C5: then vs your city ----------

CITY_SYSTEM = """You map customs from an old novel to everyday life in a modern Indian city, so a reader can relate.
For each custom give the closest equivalent in {city} today (concrete, warm, a little playful, never mocking).
General social history only: NEVER mention the novel's plot or characters' futures.
Reply JSON: {{"pairs": [{{"custom": str (as given), "then": str (1 sentence, how it worked then), "now": str (1 sentence, the {city} equivalent)}}]}}"""


CUSTOMS_SYSTEM = """List the customs this text takes for granted and a reader today may miss: social rules (who must call on whom
before anyone can be introduced, rank, what may be said or done), visiting and hospitality, courtship and marriage, money
and inheritance, manners, dress, meals, letters, work, and rituals, mourning or festivals. Everyday rules count as much as
ceremonies; do not look only for festivals. Nearer the end of the text matters most: list those first.
Only customs that this text itself shows. "evidence" must be copied word for word from the text, one sentence or less.
Reply JSON: {"customs": [{"custom": str (short name), "evidence": str}]} at most 5; an empty list if there are none."""


def _find_customs(c: dict, position: int) -> list[dict]:
    """Customs shown in the chapter up to the reader's sentence, each tied to a quoted line."""
    lines: list[tuple[int, str]] = []
    for p in c["passages"]:
        lines += [(p["start"] + i, s) for i, s in enumerate(p["sentences"]) if p["start"] + i <= position]
    if not lines:
        return []

    def norm(s: str) -> str:
        return " ".join(re.sub(r"[^\w ]", " ", s.lower()).split())

    data = sarvam.chat_json(CUSTOMS_SYSTEM, " ".join(s for _, s in lines)[-14000:], max_tokens=3000)
    out = []
    for x in data.get("customs") or []:
        if not isinstance(x, dict) or not x.get("custom") or len(norm(str(x.get("evidence") or ""))) < 8:
            continue
        key = norm(str(x["evidence"]))[:60]
        hit = next(((pos, s) for pos, s in lines if key in norm(s) or (len(norm(s)) > 20 and norm(s) in key)), None)
        if hit:
            out.append({"custom": str(x["custom"])[:80], "evidence": hit[1], "pos": hit[0], "chapter": c["index"]})
    return out[:5]


def _remembered_city() -> str | None:
    try:
        return memory.get(user_state.current(), "city")
    except Exception:
        log.warning("memory unavailable", exc_info=True)
        return None


def then_vs_city(book_id: str, ch: int, position: int, city: str | None = None) -> dict:
    b = fc.book(book_id)
    city = re.sub(r"[^\w .'-]", "", city or _remembered_city() or "").strip()[:40] or "Bengaluru"
    customs = _find_customs(fc.chapter(b, ch), position)
    if not customs:
        customs = [x for x in world.items(book_id, position, "customs") if x["chapter"] <= ch][-6:]
    if not customs:
        return {"city": city, "pairs": [], "label": OUTSIDE}
    data = sarvam.chat_json(CITY_SYSTEM.format(city=city), f"Book: {b['title']}\nCustoms:\n" + "\n".join(f"- {x['custom']}" for x in customs),
                            max_tokens=3000)
    by = {x["custom"].lower(): x for x in customs}
    pairs = []
    for p in data.get("pairs") or []:
        if isinstance(p, dict) and p.get("now"):
            src = by.get(str(p.get("custom", "")).lower())
            if src and src.get("evidence"):  # only what the text itself shows
                pairs.append({"custom": p.get("custom"), "then": p.get("then") or "", "now": p["now"],
                              "from_the_book": src["evidence"], "position": src["pos"]})
    return {"city": city, "pairs": pairs, "label": OUTSIDE}


# ---------- C6: word bank (spaced deck) ----------
# Memory items live in the fiction sidecar under "memory_items" so today.py can read them later:
#   {"id": "word:<id>", "kind": "word", "book_id", "front": word, "back": meaning, "context": sentence,
#    "source_position": int, "level": 0-4, "due": epoch seconds, "created": epoch seconds}

DAY = 86400
INTERVALS = [1, 3, 7, 14, 30]


def words_add(book_id: str, word: str, meaning: str, sentence: str, position: int) -> dict:
    fc.book(book_id)
    word = word.strip()[:40]
    if not word or not meaning.strip():
        raise ValueError("A word and its meaning are needed.")
    now = time.time()
    item = {"id": f"word:{fc.new_id()}", "kind": "word", "book_id": book_id, "front": word, "back": meaning.strip()[:200],
            "context": sentence.strip()[:400], "source_position": position, "level": 0, "due": now + DAY, "created": now}

    def save(s: dict) -> dict:
        items = s.setdefault("memory_items", [])
        existing = next((i for i in items if i["kind"] == "word" and i["front"].lower() == word.lower()), None)
        if existing:
            return existing
        items.append(item)
        return item
    return fc.side_update(book_id, save)


def words_list(book_id: str, due_only: bool = False) -> dict:
    fc.book(book_id)
    now = time.time()
    items = [i for i in fc.side_load(book_id).get("memory_items", []) if i["kind"] == "word"]
    due = [i for i in items if i["due"] <= now]
    return {"words": due if due_only else items, "due": len(due), "total": len(items)}


def words_review(book_id: str, item_id: str, remembered: bool) -> dict:
    def save(s: dict) -> dict | None:
        for i in s.get("memory_items", []):
            if i["id"] == item_id:
                i["level"] = min(i["level"] + 1, len(INTERVALS) - 1) if remembered else 0
                i["due"] = time.time() + INTERVALS[i["level"]] * DAY
                return i
        return None
    item = fc.side_update(book_id, save)
    if item is None:
        raise LookupError("Word not found.")
    return {"id": item_id, "next_in_days": INTERVALS[item["level"]], "level": item["level"]}


def words_delete(book_id: str, item_id: str) -> dict:
    fc.side_update(book_id, lambda s: s.__setitem__("memory_items", [i for i in s.get("memory_items", []) if i["id"] != item_id]))
    return {"deleted": item_id}


def memory_items(book_id: str) -> list[dict]:
    """For today.py: every fiction memory item of a book (currently words), with due times."""
    return list(fc.side_load(book_id).get("memory_items", []))
