"""Reader model, per book and per reader (PRD 6.4 "Dynamic by default").

Events (what the reader asks, pins, guesses, skips, lingers on, their mood and goal) are kept in
data/books/<id>.reader.json. The profile is computed locally (decayed counts); the only model call is
an optional, cached summary of the reader's own questions. The profile changes only *when* and *how*
features show, never what they are, and never adds book facts.
"""

from __future__ import annotations

import logging
import os
import re
import threading
import time

from fastapi import HTTPException
from fastapi.responses import JSONResponse

from app import store, user_state
from app.sarvam import client as sarvam

EVENT_TYPES = ("ask", "pin", "seal", "talk", "lens_open", "wisp_open", "wisp_ignore", "ponder_answer",
               "ponder_skip", "linger", "skip", "word_lookup", "mood", "goal",
               "offer_open", "offer_ignore", "offer_mute")
INTERESTS = ("people", "places", "plot", "ideas", "words", "feelings", "history")
MAX_EVENTS = 500
HALF_LIFE = 40  # events
SUMMARY_EVERY = 5  # new questions

KEYWORDS = {
    "people": r"\b(who|whom|character|friend|sister|brother|mother|father|family|relationship|love|like[sd]? (her|him)|marr\w*|between|each other|person|people|she|he|they)\b",
    "places": r"\b(where|place|house|town|city|country|village|estate|room|map|travel\w*|journey)\b",
    "plot": r"\b(what happen\w*|happens?|why did|next|secret|clue|mystery|suspect|twist|end(s|ing)?|plan\w*)\b",
    "ideas": r"\b(idea|argu\w*|theme|concept|theory|principle|believ\w*|philosoph\w*|moral|claim|society|class)\b",
    "words": r"\b(word|words|mean(s|ing|t)?|phrase|define|definition|language|line|metaphor|idiom|pronounc\w*|irony|ironic)\b",
    "feelings": r"\b(feel\w*|emotion\w*|sad|happy|angry|upset|afraid|hurt|proud|pride|jealous\w*|embarrass\w*|mood)\b",
    "history": r"\b(histor\w*|era|century|period|back then|in those days|custom\w*|law|entail\w*|inherit\w*|militia|war|regency|victorian|money|pounds|a year)\b",
}

# Which interest each lens/feature serves (used for lens_open events and for ranking lenses).
FEATURE_INTERESTS = {
    "relationship_map": ("people",), "talk_to_character": ("people", "feelings"), "who_is_this": ("people",),
    "full_cast": ("feelings",), "interview_at_age": ("people",), "book_club": ("ideas", "people"),
    "farewells": ("people",), "old_words": ("words",), "word_bank": ("words",), "line_meanings": ("words",),
    "many_readings": ("words", "feelings"), "jargon_explainer": ("words", "ideas"), "recital": ("words",),
    "era_card": ("history",), "life_timeline": ("history",), "where_it_happened": ("places", "history"),
    "world_map": ("places",), "lore_codex": ("places", "words"), "clue_board": ("plot",),
    "threads_board": ("plot",), "predict_twist": ("plot",), "sealed_envelopes": ("plot",),
    "decision_points": ("plot",), "argument_map": ("ideas",), "debate_author": ("ideas",),
    "steelman": ("ideas",), "thinkers_table": ("ideas",), "mind_shift_meter": ("ideas",),
}

WHY = {
    "people": "you often ask about people", "places": "you often ask about places",
    "plot": "you keep following the plot's open questions", "ideas": "you often ask about ideas",
    "words": "you often ask about words", "feelings": "you often ask how people feel",
    "history": "you often ask about the period",
}

STOP = set("the a an and or of to in on at is are was were be been do does did what why how who whom where when which "
           "this that these those she he they her his their them it its i you we my your about with for from as by "
           "will would could should can has have had not no so if me mr mrs miss".split())

_lock = threading.RLock()
log = logging.getLogger(__name__)

# The user named on this request (see app.you.identify); None when the request names nobody.
_uid = user_state.uid_var


def _public(method: str, path: str) -> bool:
    return method == "OPTIONS" or (method == "POST" and path == "/auth/demo") or (method in ("GET", "HEAD") and (
        path in ("/health", "/languages", "/docs", "/openapi.json")
        or path.startswith(("/i18n/", "/you/cards/",  # share cards are public by their code
                            "/public/lines/", "/social/avatars/"))))  # so are line links; pictures by their id


# Without an account: if it needs saving, it is out. Reading, listening, ten questions, translation, the
# period's background, old words and the reading guide. Anything not listed is refused (and storage drops
# a demo reader's writes anyway, see app.user_state).
_DEMO_GET = re.compile(
    r"^/(health|languages|books|i18n/[A-Za-z-]+|auth/media-token|you/(me|profile)|books/[A-Za-z0-9]+"
    r"(/(fiction/(old-words|word|background)|cover|guide|traits|contents|mood|pins|envelopes|codeswitch|old-words|word|background|cast|soundscape|scene-light"
    r"|page/annotations|ask/sources|pages|chapters/\d+/pages/\d+))?)$")
_DEMO_POST = re.compile(r"^/(read-aloud|stt|i18n/[A-Za-z-]+|books/[A-Za-z0-9]+/(ask|cast-audio|cast-audio/stream|page/prefetch|guide/path))$")
_ASK = re.compile(r"^/books/[A-Za-z0-9]+/ask$")
DEMO_REFUSED = "That needs an account. Sign in to use it."
DEMO_QUESTIONS = 10
DEMO_ASKED_OUT = "That's ten questions. Sign in to keep asking."
_demo_asked: dict[str, tuple[int, float]] = {}  # session id -> (questions, first asked). Memory only.


def demo_allowed(method: str, path: str) -> bool:
    if method == "OPTIONS":
        return True
    if method in ("GET", "HEAD"):
        return bool(_DEMO_GET.match(path))
    return method == "POST" and bool(_DEMO_POST.match(path))


def _demo_question(uid: str, give_back: bool = False) -> bool:
    """Count one question for this session; False once all of them are used."""
    now = time.time()
    with _lock:
        for k in [k for k, (_, at) in _demo_asked.items() if now - at > 86400]:  # long expired sessions
            del _demo_asked[k]
        used, at = _demo_asked.get(uid, (0, now))
        if not give_back and used >= DEMO_QUESTIONS:
            return False
        _demo_asked[uid] = (max(0, used + (-1 if give_back else 1)), at)
        return True


def _refusal(request, status: int, detail: str) -> JSONResponse:
    """This middleware sits outside CORS, so add its header by hand."""
    origin = request.headers.get("origin", "")
    allowed = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    headers = {"Access-Control-Allow-Origin": origin, "Vary": "Origin"} if origin and (origin in allowed or "*" in allowed) else None
    return JSONResponse({"detail": detail}, status, headers)


async def identify_reader(request, call_next):
    """HTTP middleware: sign-in first. Turns away anyone not signed in, then remembers who is asking, so each
    reader sees only their own data (app.user_state) and the under-18 gate applies to the right profile."""
    from app import you

    uid = None
    if not _public(request.method, request.url.path):
        try:
            uid = you.identify(request)["user_id"]
        except HTTPException as e:
            return _refusal(request, e.status_code, e.detail)
    asking = False
    if you.is_demo(uid):
        if not demo_allowed(request.method, request.url.path):
            return _refusal(request, 403, DEMO_REFUSED)
        asking = request.method == "POST" and bool(_ASK.match(request.url.path))
        if asking and not _demo_question(uid):
            return _refusal(request, 429, DEMO_ASKED_OUT)
    token = _uid.set(uid)
    try:
        response = await call_next(request)
        if asking and response.status_code >= 400:  # a question that failed isn't one of the ten
            _demo_question(uid, give_back=True)
        return response
    finally:
        _uid.reset(token)


def tracking_allowed() -> bool:
    """PRD 4.3 (DPDP): no behavioural events for under-18s.

    The reader model is one per book. A request that names no user could be anyone on this device, so
    tracking is off if any stored profile is a minor's.
    """
    from app import you

    try:
        uid = _uid.get()
        uids = [uid] if uid else store.user_ids()
        return not any(you.is_minor(you.load_user(u)["profile"]) for u in uids)
    except Exception:
        log.exception("age check failed; not tracking")
        return False


def forget_all(uid: str) -> None:
    """Delete this reader's reader model for every book (their profile just became a minor's)."""
    with _lock:
        store.delete_user_sidecars(uid, "reader")
        store.backend.delete_sidecars("reader")  # the old one-per-book files


def _check(book_id: str) -> str:
    if not book_id.isalnum():
        raise KeyError(book_id)
    return book_id


def load(book_id: str) -> dict:
    _check(book_id)
    with _lock:
        if tracking_allowed():
            data = store.read_sidecar(book_id, "reader")
            if data is not None:
                return data
    return {"events": [], "new_asks": 0, "summary": []}


def _save(book_id: str, data: dict) -> None:
    store.write_sidecar(_check(book_id), "reader", data)


def add_events(book_id: str, events: list[dict]) -> int:
    """Append events; returns how many were stored (unknown types and instant repeats are dropped)."""
    if store.get_book(book_id) is None:
        raise KeyError(book_id)
    allowed = tracking_allowed()
    for e in events:  # the pace of tool offers (and a mute, even for readers we don't track)
        kind = e.get("type") or ""
        if kind.startswith("offer_") and (allowed or kind == "offer_mute"):
            from app import offers

            offers.feedback(book_id, kind, e.get("data") or {})
    if not allowed:
        return 0
    added = 0
    with _lock:
        data = load(book_id)
        now = time.time()
        for e in events:
            if e.get("type") not in EVENT_TYPES:
                continue
            payload = {k: (v[:1000] if isinstance(v, str) else v) for k, v in (e.get("data") or {}).items()}
            item = {"type": e["type"], "at_position": max(0, int(e.get("at_position") or 0)), "data": payload, "ts": now}
            if item["type"] in ("ask", "pin", "seal", "talk") and any(
                    x["type"] == item["type"] and x["data"].get("text") == payload.get("text") and now - x["ts"] < 30
                    for x in data["events"][-10:]):
                continue
            data["events"].append(item)
            added += 1
            if item["type"] in ("ask", "pin"):
                data["new_asks"] = data.get("new_asks", 0) + 1
        data["events"] = data["events"][-MAX_EVENTS:]
        _save(book_id, data)
    return added


def record(book_id: str, type_: str, position: int, **data) -> None:
    """Server-side hook. Never breaks the feature that calls it."""
    try:
        add_events(book_id, [{"type": type_, "at_position": position, "data": data}])
    except Exception:
        log.exception("reader event not recorded")


def _name_patterns(book: dict, upto: int) -> dict[str, re.Pattern]:
    """Names of people the reader has met by `upto` (spoiler wall). Shared surnames are skipped."""
    people = [p for p in (book.get("brain", {}).get("people") or {}).values() if p.get("first_pos", 10**9) <= upto]
    titles = {"mr.", "mrs.", "miss", "lady", "sir", "colonel", "the", "mr", "mrs", "dr.", "aunt", "uncle"}
    keys: dict[str, list[str]] = {}
    for p in people:
        forms = {p["name"], *p.get("aliases", [])}
        words = p["name"].split()
        if words and words[0].lower() not in titles:
            forms.add(words[0])
        if len(words) > 1:
            forms.add(words[-1])
        for f in forms:
            if len(f) > 2 and f.lower() not in titles:
                keys.setdefault(f.lower(), []).append(p["name"])
    out: dict[str, list[str]] = {}
    for form, names in keys.items():
        if len(set(names)) == 1:
            out.setdefault(names[0], []).append(re.escape(form))
    return {n: re.compile(r"\b(" + "|".join(f) + r")\b", re.I) for n, f in out.items()}


def terms(text: str) -> set[str]:
    return {w for w in re.findall(r"[^\W\d_]{3,}", (text or "").lower()) if w not in STOP}


def _event_text(e: dict) -> str:
    d = e["data"]
    return " ".join(str(d.get(k, "")) for k in ("text", "question", "answer", "word", "character") if d.get(k))


def profile(book_id: str, summarise: bool = False) -> dict:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    data = load(book_id)
    events = data["events"]
    patterns = _name_patterns(book, max((e["at_position"] for e in events), default=0))
    interests = dict.fromkeys(INTERESTS, 0.0)
    hits = dict.fromkeys(INTERESTS, 0)
    people: dict[str, float] = {}
    visits: dict[str, int] = {}
    appetite = 0.6
    lingers: list[float] = []
    skips = 0
    mood = goal = None
    questions: list[str] = []

    for age, e in enumerate(reversed(events)):
        w = 0.5 ** (age / HALF_LIFE)
        t, d = e["type"], e["data"]
        text = _event_text(e)
        cats: set[str] = set()
        if t in ("ask", "pin", "seal", "talk", "ponder_answer"):
            cats = {c for c, rx in KEYWORDS.items() if re.search(rx, text, re.I)}
            met = {n for n, rx in _name_patterns_at(patterns, book, e["at_position"]) if rx.search(text)}
            for n in met:
                people[n] = people.get(n, 0) + w
                visits[n] = visits.get(n, 0) + 1
            if met:
                cats.add("people")
            if t == "talk":
                cats.add("people")
        elif t == "word_lookup":
            cats = {"words"}
        elif t == "lens_open":
            cats = set(FEATURE_INTERESTS.get(d.get("feature") or d.get("lens"), ()))
        for c in cats:
            interests[c] += w
            hits[c] += 1
        if t in ("ask", "pin") and text and len(questions) < 12 and text not in questions:
            questions.append(text)
        if t == "linger" and age < 30:
            lingers.append(float(d.get("seconds") or 0))
        if t == "skip" and age < 30:
            skips += 1
        if t == "mood" and mood is None:
            mood = d.get("mood") or d.get("text")
        if t == "goal" and goal is None:
            goal = d.get("minutes")

    for e in events:  # oldest first: recent reactions count most
        if e["type"] in ("wisp_ignore", "ponder_skip"):
            appetite *= 0.8
        elif e["type"] in ("wisp_open", "ponder_answer"):
            appetite += (1 - appetite) * 0.25
        elif e["type"] == "lens_open":
            appetite += (1 - appetite) * 0.1

    total = sum(interests.values())
    scores = {c: round(v / (total + 1), 2) if total else 0.0 for c, v in interests.items()}

    seen = len(lingers) + skips
    pace = "steady"
    if seen >= 3 and skips / seen > 0.4:
        pace = "fast"
    elif len(lingers) >= 3 and sum(lingers) / len(lingers) > 75:
        pace = "slow"

    recent = questions[:8]
    deep = sum(1 for q in recent if len(q.split()) >= 14 or re.search(r"\b(why|how come|what does .{0,60}(show|reveal|symboli[sz]e)|symbol|theme|significan)", q, re.I))
    depth = "medium"
    try:
        short_goal = goal is not None and float(goal) <= 10
    except (TypeError, ValueError):
        short_goal = False
    if short_goal or str(mood or "").lower() in ("tired", "sleepy", "distracted"):
        depth = "light"
    elif len(recent) >= 3 and deep / len(recent) >= 0.4:
        depth = "deep"
    elif pace == "fast" and len(recent) < 3:
        depth = "light"

    new = data.get("new_asks", 0)
    if summarise and new >= SUMMARY_EVERY and questions:
        try:
            out = sarvam.chat_json(
                "Rewrite a reader's own questions as up to 5 short curiosity phrases (3-8 words each), merging duplicates. "
                "Use only what they asked; add no facts and no answers. Reply JSON: {\"phrases\": [str]}",
                "\n".join(questions), max_tokens=1500)
            phrases = [p.strip() for p in out.get("phrases", []) if isinstance(p, str) and p.strip()][:5]
            if phrases:
                with _lock:
                    fresh = load(book_id)
                    fresh["summary"], fresh["new_asks"] = phrases, 0
                    _save(book_id, fresh)
                data, new = fresh, 0
        except sarvam.SarvamError:
            log.warning("curiosity summary failed; using the raw questions")
    newer = [q[:80] for q in questions[: min(new, 5)]] if data.get("summary") else [q[:80] for q in questions]
    curiosities = list(dict.fromkeys([*newer, *data.get("summary", [])]))[:5]

    return {
        "interests": scores,
        "interest_counts": hits,
        "favourite_people": [n for n, _ in sorted(people.items(), key=lambda kv: -kv[1])[:3]],
        "open_curiosities": curiosities,
        "regulars": [n for n, v in sorted(visits.items(), key=lambda kv: -kv[1]) if v >= 3][:3],  # "you keep coming back"
        "pace": pace,
        "prompt_appetite": round(min(1.0, max(0.1, appetite)), 2),
        "depth": depth,
        "mood": mood,
        "updated_at": events[-1]["ts"] if events else None,
    }


def _name_patterns_at(patterns: dict, book: dict, position: int):
    people = book.get("brain", {}).get("people") or {}
    first = {p["name"]: p.get("first_pos", 10**9) for p in people.values()}
    return [(n, rx) for n, rx in patterns.items() if first.get(n, 10**9) <= position]


# ---------- What features ask for ----------

def known_favourites(book_id: str, position: int, prof: dict | None = None) -> list[str]:
    """Favourite people the reader has met by this position."""
    prof = prof or profile(book_id)
    people = (store.get_book(book_id) or {}).get("brain", {}).get("people") or {}
    met = {p["name"] for p in people.values() if p.get("first_pos", 10**9) <= position}
    return [n for n in prof["favourite_people"] if n in met]


def focus_hint(book_id: str, position: int) -> str:
    """One prompt sentence for recaps and memory prompts; empty for a new reader."""
    try:
        names = known_favourites(book_id, position)
    except Exception:
        log.exception("reader profile unavailable")
        return ""
    if not names:
        return ""
    return (f" This reader follows {', '.join(names)} closely: where the given events involve them, give them a little "
            "more room. Add nothing that is not in the events.")


def ask_context(book_id: str, position: int) -> str:
    """Extra system-prompt lines for 'ask anything'. Adapts depth and examples only."""
    try:
        prof = profile(book_id)
        names = known_favourites(book_id, position, prof)
        earlier = _earlier_questions(book_id, position)
    except Exception:
        log.exception("reader profile unavailable")
        return ""
    lines = [{"light": "Keep it very short: 1-2 plain sentences.",
              "medium": "Keep it brief: 2-4 sentences.",
              "deep": "This reader likes depth: you may use up to 5 sentences on why it matters or what it shows, quoting a few words."}[prof["depth"]]]
    if names:
        lines.append(f"They often ask about {', '.join(names)}: when an example helps and the passages support it, use them.")
    if earlier:
        lines.append("EARLIER questions of theirs (not the one you are answering now): " + " | ".join(earlier)
                     + ". Only if the passages you read bear directly on one of these, add one sentence beginning 'This touches your question about'. Never say or hint how anything turns out.")
    lines.append("Every claim must be in text the tools returned. A longer answer is never a reason to add anything from memory; "
                 "if the passages say little, say little.")
    return ("\nADAPTING TO THIS READER (changes depth and examples only; the STRICT RULES and help style still win):\n- "
            + "\n- ".join(lines))


def talk_context(book_id: str) -> str:
    try:
        prof = profile(book_id)
    except Exception:
        log.exception("reader profile unavailable")
        return ""
    out = ""
    if prof["depth"] == "light":
        out += "\nBe brief and light: 1-2 sentences."
    elif prof["depth"] == "deep":
        out += "\nThis reader likes depth: share what you think and feel about it, and why (still 2-4 sentences)."
    if prof["mood"]:
        out += f"\nThe reader says they feel: {str(prof['mood'])[:40]}. Adapt your tone gently."
    return out


def interest_for(feature: str, prof: dict) -> tuple[float, str | None]:
    """(score, interest) for a lens; 0 until the reader has shown that interest at least twice."""
    best = (0.0, None)
    for c in FEATURE_INTERESTS.get(feature, ()):
        s = prof["interests"].get(c, 0)
        if s >= 0.15 and prof["interest_counts"].get(c, 0) >= 2 and s > best[0]:
            best = (s, c)
    return best


def best_match(book_id: str, position: int, candidates: list[str]) -> tuple[int | None, str | None]:
    """Index of the candidate text closest to what this reader has asked about, and why. None if nothing matches."""
    try:
        prof = profile(book_id)
        names = known_favourites(book_id, position, prof)
        mine = set()
        for e in load(book_id)["events"][-60:]:
            if e["type"] in ("ask", "pin", "talk", "word_lookup") and e["at_position"] <= position:
                mine |= terms(_event_text(e))
        best, score, why = None, 0.0, None
        for i, text in enumerate(candidates):
            low = text.lower()
            name = next((n for n in names if any(t in terms(low) for t in terms(n))), None)
            overlap = len(mine & terms(text))
            s = overlap + (3 - names.index(name) if name else 0)
            if s > score and (name or overlap >= 2):
                best, score = i, s
                why = f"you often ask about {name}" if name else "it touches something you asked"
        return best, why
    except Exception:
        log.exception("reader profile unavailable")
        return None, None


def _earlier_questions(book_id: str, position: int, limit: int = 3) -> list[str]:
    out: list[str] = []
    for e in reversed(load(book_id)["events"]):
        d = e["data"]
        # Questions that became pins are about the future: never feed those back.
        if e["type"] == "ask" and d.get("kind") != "pin" and e["at_position"] <= position and d.get("text") and d["text"] not in out:
            out.append(d["text"][:120])
        if len(out) == limit:
            break
    return out


def club_hint(book_id: str, position: int) -> str:
    """Book club: let the closing question pick up what this reader cares about."""
    try:
        names, asked = known_favourites(book_id, position), _earlier_questions(book_id, position)
    except Exception:
        log.exception("reader profile unavailable")
        return ""
    if not names and not asked:
        return ""
    return (("This reader follows " + ", ".join(names) + ". " if names else "")
            + ("They have asked: " + " | ".join(asked) + ". " if asked else "")
            + "Make question_for_you pick up one of these if the part just finished bears on it. Say nothing about how it turns out.\n")


def hot_seat_pick(book_id: str, position: int) -> dict:
    """Two characters and a question for the hot seat, from who and what this reader asks about."""
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    met = sorted((p for p in (b.get("brain", {}).get("people") or {}).values() if p.get("first_pos", 10**9) <= position),
                 key=lambda p: -len(p.get("notes", [])))
    favourites = known_favourites(book_id, position)
    names = list(dict.fromkeys([*favourites, *(p["name"] for p in met)]))[:2]
    question = next((q for q in _earlier_questions(book_id, position, 10)
                     if any(terms(n) & terms(q) for n in names)), None)
    return {"characters": names if len(names) == 2 else [], "question": question,
            "why": f"you often ask about {favourites[0]}" if favourites else None}


def by_interest(book_id: str, position: int, rows: list, text) -> list:
    """Stable reorder: rows that share words with what this reader asked come first."""
    try:
        mine: set[str] = set()
        for e in load(book_id)["events"][-60:]:
            if e["type"] in ("ask", "pin", "talk", "word_lookup") and e["at_position"] <= position:
                mine |= terms(_event_text(e))
        return sorted(rows, key=lambda r: -len(mine & terms(text(r)))) if mine else rows
    except Exception:
        log.exception("reader profile unavailable")
        return rows


# ---------- One moment per breath (PRD 4.2a) ----------

def _breath(b: dict, position: int) -> tuple[str, int]:
    from app import reading as rd
    from app import reading_session as sess

    ch = rd.locate(b, position)["chapter"]
    if position >= b["chapters"][ch]["end"] - 3:
        return "chapter_end", ch
    if any(0 <= position - m["position"] <= 2 for m in sess.breath_marks(b, ch)):
        return "scene_break", ch
    return "page_turn", ch


def next_moment(book_id: str, position: int, peek: bool = False, language: str = "en-IN",
                event: str | None = None, chapter: int | None = None) -> dict:
    """The one decision behind both GET /moment and GET /reader/next-moment: at most one moment: envelope reveal > pin > echo > prediction > wrap-up.

    Reveals and answered pins (the reader started them) always show. The app's own prompts come at every
    breath for a willing reader, every 2nd or 3rd chapter for one who tends to ignore them.
    """
    from app import reading as rd
    from app import reading_session as sess

    b = rd.book(book_id)
    position = max(0, min(position, b["total_positions"] - 1))
    prof = profile(book_id)
    found_event, found_chapter = _breath(b, position)
    event = event or found_event
    chapter = found_chapter if chapter is None else chapter
    a = prof["prompt_appetite"]
    every = 1 if a >= 0.5 else 2 if a >= 0.3 else 3
    allow = chapter % every == 0
    out = sess.moment(book_id, position, event, chapter, language, peek=peek, allow_prompts=allow)
    moment = out["moment"]
    if moment:
        texts = [str(v) for v in (moment.get("prompt"), moment.get("question"),
                                  (moment.get("pin") or {}).get("question"),
                                  (moment.get("envelope") or {}).get("question")) if v]
        _, why = best_match(book_id, position, texts)
        moment["why"] = why
    reason = None
    if not moment and event != "page_turn" and not allow:
        reason = "Holding back: you usually let prompts pass."
    return {"moment": moment, "event": event, "chapter": chapter, "prompt_appetite": a,
            "prompts_every_chapters": every, "held_back": reason}
