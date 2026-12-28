"""The social items of the For-you feed and the reels (PRD 7.14, backend/SOCIAL_API.md "Feed additions").

Everything is sealed per viewer. A failure here never breaks the rest of the feed.
"""

from __future__ import annotations

import hashlib
import logging
import re
import time

from app import cast, feed, feed_reels, reader_model, search, state, store, you
from app.forum import store as forum
from app.sarvam import client as sarvam
from app.sarvam import models
from app.social import friends, lines, profiles, spoilers, store_social as db

log = logging.getLogger(__name__)

REELS_PAGE = 8
LINES_PER_BOOK = 16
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


def _line_reels(book_id: str, book: dict, position: int, language: str) -> list[dict]:
    day = you.today_ist()

    def pick(found: list, n: int) -> list:
        return sorted(found, key=lambda x: hashlib.sha256(f"{day}{book_id}{x[0]}".encode()).hexdigest())[:n]

    w = spoilers.work_for_book(book_id)
    spoken = [(pos, spoilers.chapter_of(book_id, pos), text, who)
              for pos, (text, who) in _spoken(book_id, book).items() if pos <= position]
    plain = [(pos, ch, s, None) for pos, ch, p, i, s in _sentences(book, position) if _quotable(p, i, s)]
    chosen = pick(spoken, LINES_PER_BOOK // 2)
    chosen += pick([x for x in plain if x[0] not in {c[0] for c in chosen}], LINES_PER_BOOK - len(chosen))
    out = []
    for pos, chapter, text, who in chosen:
        reel = {"id": f"{'line' if who else 'quote'}:{book_id}:{pos}", "kind": "line" if who else "quote",
                "work": forum.work_card(w), "chapter": chapter, "text": text, "book_id": book_id, "position": pos,
                "audio_url": f"/feed/reels/audio/{book_id}/{pos}?language={language or book.get('language', 'en-IN')}"}
        if who:
            reel["by"] = {"character": who}
        out.append(reel)
    return out


def reels(uid: str, cursor: int = 0, language: str | None = None) -> dict:
    view = forum.View(uid)
    own, posts = [], []
    reading = []
    for r in feed._reading(uid, {})[:5]:
        book = store.get_book(r["book_id"])
        if book:
            reading.append((r["book_id"], book, min(r["position"], book["total_positions"] - 1)))
    for book_id, book, position in reading:
        own.append(_line_reels(book_id, book, position, language or ""))
    # one line from each book in turn
    own = [b[i] for i in range(LINES_PER_BOOK) for b in own if i < len(b)]
    if cursor == 0 and reading:  # written once per character and chapter, then kept
        try:
            feed._posts(feed._post_slots(reading[0][1], reading[0][2]))
        except sarvam.CreditsExhausted:
            raise
        except Exception:
            log.warning("character posts for reels failed", exc_info=True)
    for book_id, book, position in reading:
        w = spoilers.work_for_book(book_id)
        for key, p in state.load(book_id).get("posts", {}).items():
            if p["position"] <= position:
                posts.append({"id": f"character_post:{book_id}:{key}", "kind": "character_post",
                              "work": forum.work_card(w), "chapter": p["chapter"], "text": p["text"],
                              "by": {"character": p["character"]}, "book_id": book_id, "position": p["position"]})
    shared = []
    demo = you.is_demo(uid)  # a demo reader's reels are their own lines and the characters, nobody else's
    for item in ([] if demo else _friend_line_items(uid, view)):
        shared.append({"id": f"friend_line:{item['line_id']}", "kind": "friend_line", "work": item["work"],
                        "chapter": item["chapter"], "by": item["user"], "line_id": item["line_id"],
                        **{k: item[k] for k in ("text", "note", "audio_url", "sealed", "sealed_reason") if item.get(k) is not None}})
    try:
        talk, teasers = ([], []) if demo else feed_reels.community(uid, view, spoilers.work_for_book)
    except Exception:  # a broken forum must not take the lines with it
        log.exception("community reels failed")
        talk, teasers = [], []
    mixed = feed_reels.mix({"own": own, "talk": talk, "people": posts, "friends": shared, "teaser": teasers}, REELS_PAGE)
    return {"reels": mixed[cursor:cursor + REELS_PAGE],
            "next": cursor + REELS_PAGE if len(mixed) > cursor + REELS_PAGE else None}


def reel_audio(uid: str, book_id: str, position: int, language: str | None = None) -> str:
    """One base64 WAV of a line the viewer has read, in the speaker's cast voice (else the narrator's).
    Made on first request; Bulbul and translation results are cached by the client."""
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    rec = you.load_user(uid)["books"].get(book_id) or {}
    if position > max(int(rec.get("max_position") or 0), int(rec.get("position") or 0)) or not rec:
        raise LookupError("You haven't read that line yet.")
    source = book.get("language", "en-IN")
    language = language or source
    if language not in models.NARRATOR_VOICES:
        raise ValueError(f"Language {language} is not supported yet.")
    text, who = _spoken(book_id, book).get(position, (None, None))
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
