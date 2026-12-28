"""The social items of the For-you feed and the reels (PRD 7.14, backend/SOCIAL_API.md "Feed additions").

Everything is sealed per viewer. A failure here never breaks the rest of the feed.
"""

from __future__ import annotations

import hashlib
import logging
import re
import time

from app import access, cast, feed, feed_reels, reader_model, search, store, you
from app.forum import store as forum
from app.sarvam import client as sarvam
from app.sarvam import models
from app.social import friends, lines, links, profiles, spoilers, store_social as db

log = logging.getLogger(__name__)

REELS_PAGE = 8
LINES_PER_BOOK = 3
DAY = 86400
SEEN_KEPT = 1000
# which of the reader model's interests each kind of book serves
AFFINITY = {"fiction": ("people", "plot", "feelings"), "poetry_plays": ("words", "feelings"),
            "ideas": ("ideas",), "self_help": ("ideas", "feelings"), "academic": ("ideas", "words"),
            "life_history": ("history", "people", "places"), "children": ("plot", "places")}


def _friend_line_items(uid: str, view: forum.View) -> list[dict]:
    catalog, out = forum.catalog(), []
    for line in sorted(lines.friend_lines(uid), key=lambda x: -(x.get("at") or 0))[:4]:
        w = catalog.get(line.get("work_id"))
        sender = line.get("from") or line.get("user") or {}
        if not w:
            continue
        shown = view.sealer.seal({
            "work_id": w["work_id"], "author_id": sender.get("user_id"), "chapter": line.get("chapter"),
            "user": sender, "work": forum.work_card(w), "text": line.get("text"), "note": line.get("note"),
            "audio_url": line.get("audio_url"), "transcript": line.get("transcript"),
            "line_id": line.get("line_id") or line.get("id")})
        shown.pop("author_id")
        out.append(feed._item("friend_line", str(shown["line_id"]), None, line.get("at") or time.time(), **shown))
    return out


def _friend_progress(uid: str) -> list[dict]:
    out = []
    for friend in friends.friend_ids(uid):  # blocked people are never friends
        record = you.load_user(friend)
        if not you.sharing_allowed(record["profile"]) or not record.get("books"):
            continue
        book_id, rec = max(record["books"].items(), key=lambda kv: kv[1].get("last_at") or 0)
        w = spoilers.work_for_book(book_id)
        if not w:
            continue
        chapter = spoilers.chapter_of(book_id, max(int(rec.get("max_position") or 0), int(rec.get("position") or 0)))
        out.append(feed._item("friend_progress", friend, None, rec.get("last_at") or time.time(),
                              user=profiles.user_card(friend), work=forum.work_card(w), chapter=chapter,
                              finished=bool(rec.get("finished_at")), sealed=False))
    return sorted(out, key=lambda x: -x["at"])[:4]


def _forum_posts(view: forum.View, limit: int = 4) -> list[dict]:
    """Others' posts at or below the viewer's chapter in the works they read, hottest first."""
    view.sealer.chapter("")  # load the viewer's chapters
    found = []
    for work_id, have in view.sealer._have.items():
        if not forum.catalog().get(work_id):
            continue
        forum.ensure_moved(forum.code_of(work_id))
        found += db.find("forum_posts", {"work_id": work_id, "chapter": {"$lte": have}, "thread": {"$exists": False},
                                         "author_id": {"$nin": sorted(view.hidden | {view.uid})},
                                         "hidden": {"$ne": True}}, sort=[("rank", -1)], limit=limit)
    return sorted(found, key=lambda p: -p["rank"])[:limit]


def _discover(uid: str, public_only: bool = False) -> list[dict]:
    """public_only (a demo reader): free classics only, with no counts or hints about other readers."""
    record = you.load_user(uid)
    catalog = forum.catalog()
    mine = {w["work_id"]: w for bid in record["books"] if (s := spoilers.work_for_book(bid))
            and (w := catalog.get(s["work_id"]))}
    interests: dict[str, float] = {}
    if not you.is_minor(record["profile"]):  # no inferred interests for under-18s
        for bid in list(record["books"])[:5]:
            try:
                for k, v in reader_model.profile(bid)["interests"].items():
                    interests[k] = interests.get(k, 0) + v
            except KeyError:
                continue
    authors = {w["author"] for w in mine.values() if w["author"]}
    ranked = []
    for work_id, w in catalog.items():
        others = w["readers"] - {uid}
        free = bool(w["public_book_id"])
        # a private upload without an author is more likely a personal document than a book
        if work_id in mine or not (free or (others and w["author"])) or (public_only and not free):
            continue
        if public_only:
            ranked.append((2, work_id, w, "A free classic.", 0))
            continue
        kindred = sum(1 for m in mine.values() for _ in others & (m["readers"] - {uid}))
        fits = {k: interests.get(k, 0) for k in AFFINITY.get(w["genre"], ())}
        top = max(fits, key=fits.get, default=None)
        total = (2 if free else 0) + min(len(others), 5) * 0.5 + min(kindred, 5) + sum(fits.values()) \
            + (1 if w["author"] in authors else 0)
        if w["author"] in authors:
            reason = f"Also by {w['author']}."
        elif kindred:
            reason = "Read by people who share your books."
        elif top and fits[top] > 0:
            reason = f"Suits a reader drawn to {top}."
        elif free:
            reason = "A free classic."
        else:
            reason = "Others here are reading it."
        ranked.append((total, work_id, w, reason, len(others)))
    day = you.today_ist()
    ranked.sort(key=lambda x: (-x[0], x[1]))
    return [feed._item("discover_book", f"{work_id}:{day}", None, time.time(), work=forum.work_card(w), reason=reason,
                       blurb=(store.get_book(w["public_book_id"]) or {}).get("blurb") if w["public_book_id"] else None,
                       book_id=w["public_book_id"], readers=readers, sealed=False)
            for _, work_id, w, reason, readers in ranked[:3]]


def items(uid: str) -> list[dict]:
    """friend_progress, friend_line, forum_post and discover_book items."""
    out: list[dict] = []
    if you.is_demo(uid):  # a demo reader sees books, never other people's posts, lines or progress
        try:
            return _discover(uid, public_only=True)
        except Exception:
            log.exception("social feed items failed")
            return out
    try:
        view = forum.View(uid)
    except Exception:
        log.exception("social feed items failed")
        return out

    def posts() -> list[dict]:
        found = _forum_posts(view)
        view.prime(found)
        return [feed._item("forum_post", p["id"], None, p["at"], post=view.post(p), sealed=False) for p in found]

    for make in (lambda: _friend_progress(uid), lambda: _friend_line_items(uid, view), posts, lambda: _discover(uid)):
        try:
            out += make()
        except Exception:  # one broken source must not empty the feed
            log.exception("social feed items failed")
    return out


# ---------- reels ----------

def _sentences(book: dict, upto: int):
    """(position, chapter, sentence) from the story's start to the reader's page."""
    start = search._story_start(book)
    for ch in book["chapters"]:
        for p in ch["passages"]:
            if p["start"] < start or p["start"] > upto:
                continue
            for i, s in enumerate(p["sentences"][: upto - p["start"] + 1]):
                yield p["start"] + i, ch["index"], p, i, s.strip()


def _spoken(book_id: str, book: dict) -> dict[int, tuple[str, str]]:
    """{position: (quote, speaker)} for speech on pages the cast has already attributed."""
    out = {}
    for page in (store.read_sidecar(book_id, "cast") or {}).get("pages", {}).values():
        ch = book["chapters"][page["chapter"]]
        for seg in page["segments"]:
            speaker, text = seg.get("speaker", ""), seg.get("text", "").strip()
            # a cast speaker means speech: prose quotes keep their marks, a play's lines have none
            if seg.get("skip") or not speaker or speaker == cast.NARRATOR:
                continue
            psg = ch["passages"][seg["passage"]]
            for i, s in enumerate(psg["sentences"]):
                if text[:25] in s:
                    if 6 <= len(text.split()) <= forum.QUOTE_WORDS:
                        out[psg["start"] + i] = (text, speaker)
                    break
    return out


def _quotable(passage: dict, i: int, s: str) -> bool:
    previous = passage["sentences"][i - 1].strip() if i else ""
    if feed.ABBREVIATION.search(s) or feed.ABBREVIATION.search(previous):
        return False
    if not feed.is_prose(s):  # a table row or a contents entry, not a sentence
        return False
    return 60 <= len(s) and len(s.split()) <= forum.QUOTE_WORDS and s[-1] in ".!?”\"'।" and s[0] not in "[(_" \
        and s.count("“") == s.count("”")


# Reels are for finding the next book: openings and early lines of books the reader hasn't opened, what
# others made of them, and a few cards from the rooms of books they do read.

def _unopened(uid: str) -> dict[str, dict]:
    """{work_id: {book_id, work}} of shared books this reader has neither opened nor added. A reader who
    has been through them all gets every shared book again: reels are never left with nothing to show."""
    record = you.load_user(uid)
    have = {w["work_id"] for bid in [*(record.get("books") or {}), *(record.get("added") or [])]
            if (w := spoilers.work_for_book(bid))}
    shared: dict[str, dict] = {}
    for b in store.list_summaries():
        if not links.public_classic(b) or not access.can_read(b, uid):
            continue
        if w := spoilers.work_for_book(b["id"]):
            shared.setdefault(w["work_id"], {"book_id": b["id"], "work": w})
    new = {k: v for k, v in shared.items() if k not in have}
    return new if any(openings(v["book_id"]) for v in new.values()) else shared


_openings: dict[str, list[tuple[int, int, str]]] = {}  # book_id -> (position, chapter, line)


def openings(book_id: str) -> list[tuple[int, int, str]]:
    """The first quotable sentence of the story, then a few more from that same chapter."""
    if book_id not in _openings:
        book = store.get_book(book_id)
        if book is None:
            return []
        from app.brain import _first_story_chapter

        first = book["chapters"][_first_story_chapter(book)]
        found = [(p["start"] + i, first["index"], s.strip()) for p in first["passages"]
                 for i, s in enumerate(p["sentences"]) if _quotable(p, i, s.strip())]
        picks = found[:1] + sorted(found[1:40], key=lambda x: hashlib.sha256(f"{book_id}{x[0]}".encode()).hexdigest())
        _openings[book_id] = picks[:LINES_PER_BOOK]
    return _openings[book_id]


def _seen(uid: str) -> dict[str, float]:
    return (db.get("reel_seen", uid) or {}).get("seen") or {}


def mark_seen(uid: str, ids: list[str]) -> None:
    if you.is_demo(uid) or not ids:
        return
    now = time.time()

    def add(doc: dict) -> None:
        seen = {**doc.get("seen", {}), **{i[:200]: now for i in ids}}
        doc["seen"] = dict(sorted(seen.items(), key=lambda kv: kv[1])[-SEEN_KEPT:])

    db.insert_new("reel_seen", {"id": uid, "seen": {}})
    db.update("reel_seen", uid, add)


def _cursor(cursor: str | None) -> tuple[float, int]:
    """"<when this round began>:<place in it>". Seen marks made during a round don't reorder it."""
    try:
        since, offset = str(cursor).split(":")
        return float(since), max(0, int(offset))
    except ValueError:
        return time.time(), 0


def _deck(uid: str, since: float, books: dict, view: forum.View) -> list[tuple[str, str, object]]:
    """(card id, kind, what to build it from): unseen ones, three to every one from a room."""
    def mixed(card: str) -> str:
        return hashlib.sha256(f"{int(since)}{card}".encode()).hexdigest()

    lines_ = [(f"open:{w}:{k}", "opening", (w, k)) for k in range(LINES_PER_BOOK) for w in books]
    lines_.sort(key=lambda x: (x[2][1], mixed(x[0])))
    hidden = friends.hidden(uid) | {uid}
    reviews = [(f"review:{d['id']}", "review", d)
               for d in (db.find("reviews", {"work_id": {"$in": sorted(books)}, "hidden": {"$ne": True}},
                                 desc=True, limit=200) if books else []) if d["uid"] not in hidden]
    reviews.sort(key=lambda x: mixed(x[0]))
    main = []
    while lines_ or reviews:
        main += lines_[:2] + reviews[:1]
        del lines_[:2], reviews[:1]
    try:
        talk, teasers = feed_reels.community(uid, view, spoilers.work_for_book)
    except Exception:  # a broken forum must not take the books with it
        log.exception("community reels failed")
        talk, teasers = [], []
    rooms = [(r["id"], "room", r) for r in [*talk, *teasers]]

    seen = {card: at for card, at in _seen(uid).items() if at < since}

    def fresh(cards: list) -> list:
        return [c for c in cards if since - seen.get(c[0], 0) >= DAY]

    if unseen := fresh(main):
        main, rooms = unseen, fresh(rooms)
    else:  # nothing new about any book: the longest unseen come round again
        main.sort(key=lambda c: seen.get(c[0], 0))
        rooms.sort(key=lambda c: seen.get(c[0], 0))
    out = []
    for i in range(0, len(main), 3):
        out += main[i:i + 3]
        if len(main[i:i + 3]) == 3 and rooms:
            out.append(rooms.pop(0))
    return out


def _card(uid: str, card: str, kind: str, ref, books: dict, language: str | None) -> dict | None:
    if kind == "room":
        return ref
    if kind == "review":
        from app import reviews

        book = books[ref["work_id"]]
        shown = reviews.public(ref, uid)
        return {"id": card, "kind": "review", "chapter": 0, "text": shown["text"], "rating": shown["rating"],
                "by": shown["user"], **_about(book)}
    work_id, k = ref
    book = books[work_id]
    found = openings(book["book_id"])
    if k >= len(found):
        return None
    position, chapter, text = found[k]
    source = book["work"].get("language") or (store.get_meta(book["book_id"]) or {}).get("language") or "en-IN"
    return {"id": card, "kind": "opening", "chapter": chapter, "position": position, "text": text,
            "audio_url": f"/feed/reels/audio/{book['book_id']}/{position}?language={language or source}",
            **_about(book)}


def _about(book: dict) -> dict:
    return {"book_id": book["book_id"], "work": forum.work_card(book["work"]), "title": book["work"]["title"],
            "author": book["work"]["author"]}


def reels(uid: str, cursor: str | None = None, language: str | None = None) -> dict:
    if you.is_demo(uid):
        return {"reels": [], "next": None}
    since, at = _cursor(cursor)
    books = _unopened(uid)
    deck = _deck(uid, since, books, forum.View(uid))
    out: list[dict] = []
    while at < len(deck) and len(out) < REELS_PAGE:
        card = _card(uid, *deck[at], books, language)
        at += 1
        if card:
            out.append(card)
    if at < len(deck):
        next_ = f"{since}:{at}"
    else:  # round over: the next one leaves out what has been seen meanwhile
        next_ = f"{time.time()}:0" if out else None
    return {"reels": out, "next": next_}


def reel_audio(uid: str, book_id: str, position: int, language: str | None = None) -> str:
    """One base64 WAV of a book's opening line, or of a line the viewer has read, in the speaker's cast
    voice (else the narrator's).
    Made on first request; Bulbul and translation results are cached by the client."""
    book = store.get_book(book_id)
    if book is None or not access.can_read(book, uid):
        raise KeyError(book_id)
    opening = not you.is_demo(uid) and links.public_classic(book) \
        and position in {p for p, _, _ in openings(book_id)}
    rec = you.load_user(uid)["books"].get(book_id) or {}
    if not opening and (position > max(int(rec.get("max_position") or 0), int(rec.get("position") or 0)) or not rec):
        raise LookupError("You haven't read that line yet.")
    source = book.get("language", "en-IN")
    language = language or source
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    text, who = (None, None) if opening else _spoken(book_id, book).get(position, (None, None))
    if text is None:
        line = next((s for pos, _, _, _, s in _sentences(book, position) if pos == position), None)
        if not line:
            raise LookupError("No line there.")
        text = " ".join(line.split()[:forum.QUOTE_WORDS])
    text = re.sub(r"\s+", " ", text.replace("_", "")).strip()
    at = search.locate(book, position)
    voice = cast.voices_for(book_id, [who], language)[who] if who else \
        cast.narrator_voice(book_id, at["chapter"], at["page"], language)
    if language != source:
        text = sarvam.translate(text, language, source)
    return sarvam.speak_one(text, language, voice)
