"""Glimpses, envelopes and interrupts for one page (PRD 6.0): the server side of the single moment queue.

Built only from what already exists (cached page annotations, the Brain, sidecars, tool offers) and grounded
in the page's own text up to the reader's position. Nothing here writes, except the offer pacing state.
"""

from __future__ import annotations

import logging
import re

from app import offers, page_engine, reading_follow, state, store, user_state

log = logging.getLogger(__name__)

OLD_WORDS = r"\b(thee|thou|thy|thine|hath|doth|whence|wherefore|forsooth|ere)\b"
OTHER_VOICE = r"\b(it is (often )?said|some (will )?(say|think)|people (say|think|tell)|many (say|believe)|you (may|might) say)\b"
RESEARCH = r"\b(stud(y|ies)|research(ers)?|experiments?|evidence|statistics)\b"
FIRST_PERSON = r"^(I|My)\b"
SOUND_WORDS = r"\b(bang|boom|splash|buzz|roar|moo|woof|meow|hiss|crash|pop|tick-tock|quack|growl)\b"
# a custom on the page: social rules, visiting, marriage, money, manners, rituals (for "Then and your city")
CITY_CUSTOM = (r"\b(marri(age|ed|es)|marry(ing)?|wedding|courtship|dowry|inherit(ed|ance)?|entail(ed)?|(pounds|thousand) a[- ]year|"
               r"waited on|call(ed)? (on|upon)|(pay|paid|return(ed)?)\b[^.]{0,20}\bvisit|visiting|introduc(e|ed|tion)|dinner|"
               r"curts(e)?y(ed)?|bow(ed)? to|manners|civility|propriety|etiquette|ceremony|ritual|custom(ary)?|festival|"
               r"feast|mourning|funeral|caste|touch(ed)? (his|her|their) feet)\b")
CLAIM = r"\b(we must|everyone|no one|always|never|all men|every man)\b"


def moment(id: str, type: str, kind: str, who: str, why: str, title: str, **extra) -> dict:
    return {"id": id, "type": type, "kind": kind, "who": who, "why": why, "title": title,
            **{k: v for k, v in extra.items() if v is not None}}


def action(label: str, payoff: str, tool: str | None = None, href: str | None = None) -> dict:
    return {k: v for k, v in {"label": label, "payoff": payoff, "tool": tool, "href": href}.items() if v}


def _sentence(pattern: str, sentences: list[tuple[int, str]]) -> tuple[int, str] | None:
    """The first sentence matching, verbatim with its position."""
    return next(((i, s) for i, s in sentences if re.search(pattern, s, re.I)), None)


def _city() -> str | None:
    try:
        from app import memory

        return memory.get(user_state.current(), "city")
    except ImportError:
        return None
    except Exception:
        log.warning("memory unavailable", exc_info=True)
        return None


def _hints() -> str:
    """The remembered-life line (never sensitive), or "" where there is no memory yet."""
    try:
        from app import memory

        return memory.hints(user_state.current())
    except ImportError:
        return ""
    except Exception:
        log.warning("memory unavailable", exc_info=True)
        return ""


def _glimpses(v: offers.PageView, sentences: list[tuple[int, str]]) -> list[dict]:
    b, ch, pg = v.book, v.chapter, v.page
    out: list[dict] = []
    here = f"{b['id']}:{ch}:{pg}"

    def add(kind: str, key: str, title: str, why: str, tool: str, label: str, payoff: str, hit=None, **extra) -> None:
        out.append(moment(f"g:{kind}:{key}", "glimpse", kind, "The book", why, title,
                          line=hit[1] if hit else None, position=hit[0] if hit else v.position,
                          action=action(label, payoff, tool), **extra))

    brain = b.get("brain") or {}
    for p in (brain.get("people") or {}).values():
        if v.start <= p.get("first_pos", -1) <= v.position and p["name"].lower() not in ("the author", "narrator", "author"):
            add("person", p["name"], p["name"], "Someone new walks in.", "character_cards",
                "Who is this", "what you know of them so far", _sentence(re.escape(p["name"]), sentences))
            break
    scene = (page_engine._load(b["id"]).get("pages", {}).get(f"{ch}:{pg}") or {}).get("scene") or {}
    place = scene.get("place") or ""
    if place and place not in page_engine.GENERIC_PLACE.values() and re.search(r"\b[A-Z]\w+", place):
        city = _city()
        add("place", place, place, "This is where you are.", "then_vs_city", "Then and now",
            f"set beside {city}" if city else "set beside your own city")
    habit = _sentence(CITY_CUSTOM, sentences) if v.category in ("fiction", "life_history") else None
    if habit:
        city = _city()
        add("custom", here, "A custom of their time", "There is a rule at work here.", "then_vs_city", "Then and now",
            f"set beside {city}" if city else "set beside your own city", habit)
    word = offers._unusual_word(v, [])
    if word:
        add("word", word, f"“{word}”", "A word worth keeping.", "word_bank", "What it means",
            "kept in your word bank", _sentence(rf"\b{re.escape(word)}\b", sentences))
    first = _sentence(FIRST_PERSON, sentences) if pg == 0 and v.category in ("fiction", "life_history") else None
    if first:
        add("pov", here, "Who is telling this?", "Someone here says “I”.", "tellers", "See who",
            "whose eyes you are reading through", first)
    old = _sentence(OLD_WORDS, sentences)
    if old:
        add("old_words", here, "An old way of saying it", "The words have changed since.", "old_words",
            "Hear it plainly", "the same line in today's words", old)
    custom = _sentence(offers.CUSTOMS, sentences)
    if custom and v.category in ("fiction", "life_history"):
        add("world", here, "Their world", "Life worked differently here.", "their_world",
            "Look around", "what this meant then", custom)
    if v.genre.get("subgenre") == "fantasy_scifi":
        add("lore", f"{b['id']}:{ch}", "This world has rules", "Built from what you have read.", "lore_codex",
            "Open the codex", "names and places explained so far")
    if v.category == "life_history":
        add("life_thread", f"{b['id']}:{ch}", "The thread of a life", "One more piece of it.", "life_timeline",
            "See the thread", "this life up to your page")
    if v.category == "ideas":
        other = _sentence(OTHER_VOICE, sentences)
        if other:
            add("pov", here, "The other voice", "This may not be the author speaking.", "other_voice",
                "Who says this", "the view being answered", other)
        study = _sentence(RESEARCH, sentences)
        if study:
            add("research", here, "What is behind this?", "The author leans on evidence here.", "research_behind",
                "Look behind it", "what the claim rests on", study)
    hints = _hints()
    if hints and sentences and v.category in ("ideas", "academic", "self_help"):
        add("in_my_world", f"{b['id']}:{ch}", "In your world", f"Put beside what you told the room ({hints[:80]}).",
            "analogy", "Show me", "this idea in terms of your life", sentences[-1])
    if v.category == "ideas":
        add("many_readings", f"{b['id']}:{ch}", "This can be read more than one way", "It is a claim, not a fact.",
            "many_readings", "See the readings", "the same idea from other sides")
    if v.category == "children":
        sound = _sentence(SOUND_WORDS, sentences)
        if sound:
            add("sound_tap", here, "Tap to hear it", "This page makes a noise.", "sound_taps", "Play", "the sound", sound)
    if v.category == "poetry_plays" and sentences:
        add("sit_with_line", here, "Sit with a line", "No rush.", "line_meanings", "Sit with it",
            "what this line holds", sentences[0])
    others = 0
    for uid in store.sidecar_users(b["id"], "state"):
        if uid == user_state.current():
            continue
        with user_state.as_user(uid):
            others += any(v.start <= p.get("position", -1) <= v.position for p in state.load(b["id"])["pins"])
    if others:
        title = "1 reader stopped here" if others == 1 else f"{others} readers stopped here"
        out.insert(min(1, len(out)), moment(f"g:readers_here:{here}", "glimpse", "readers_here", "Other readers",
                          "They pinned a question on this page.", title, position=v.position))
    return out


def _envelope(v: offers.PageView, sentences: list[tuple[int, str]], number: int, never: tuple[str, ...]) -> dict | None:
    """The one question this page could put to the reader. None on page 1."""
    if number == 0 or not sentences:
        return None
    b = v.book
    key = f"{b['id']}:{v.chapter}"

    def make(kind: str, title: str, why: str, hit, label: str, payoff: str, tool=None, href=None, who="The book"):
        if kind in never:
            return None
        return moment(f"e:{kind}:{key}", "envelope", kind, who, why, title, line=hit[1] if hit else None,
                      position=hit[0] if hit else v.position, action=action(label, payoff, tool, href))

    saved = state.load(b["id"])
    found = []
    pages = len(b["chapters"][v.chapter]["pages"])
    if v.page >= 1 and not reading_follow.get_why(b["id"]):
        found.append(make("future_line", "Why this book?", "A line for future you, kept for the last page.", None,
                          "Keep it", "it plays back when you finish"))
    threads = [t for t in (b.get("brain") or {}).get("threads", [])
               if (t.get("resolved_pos") or 10**9) > v.position and t.get("pos", 10**9) <= v.position]
    asked = {e["question"] for e in saved["envelopes"]}
    open_q = next((t["question"] for t in reversed(threads) if t["question"] not in asked), None)
    if open_q and v.category in ("fiction", "life_history", "children") and v.page + 1 >= pages * 0.6:
        found.append(make("guess", open_q, "The story hasn't answered this yet.", sentences[-1], "Make a prediction",
                          "it opens itself when the story answers"))
    if v.category == "ideas":
        claim = _sentence(CLAIM, sentences)
        if claim:
            found.append(make("debate", "Would you let that stand?", "The author says this flatly.", claim,
                              "Argue back", "the author answers from the text", "debate_author", who="The author"))
    if v.category == "academic":
        found.append(make("practice", "Try it before you turn", "It sticks when you use it.", sentences[-1], "Practise",
                          "a short check on this part", "teach_kid"))
    if v.category in ("self_help", "academic", "ideas") and v.chapter >= 1:
        found.append(make("pin", "What are you still unsure of?", "Pin it and the book watches for the answer.",
                          sentences[-1], "Pin it", "you'll be told when a later page answers"))
    if v.chapter >= 1:
        found.append(make("push_optin", "A nudge tomorrow?", "Only if you want one.", None, "Remind me",
                          "one reminder a day, off any time", who="The room"))
        if not _city():
            found.append(make("memory_ask", "Which city do you read from?", "So places can be set beside yours.", None,
                              "Tell the room", "you can see and delete it", href="/you/memory", who="The room"))
    return next((m for m in found if m), None)


def _interrupts(v: offers.PageView) -> list[dict]:
    saved = state.load(v.book["id"])
    here = lambda pos: pos is not None and v.start <= pos <= v.position  # noqa: E731
    out = [moment(f"i:guess:{e['id']}", "interrupt", "guess_true", "Your sealed guess", "The story just answered it.",
                  e["question"], body=e.get("outcome"), position=e.get("opened_at"))
           for e in saved["envelopes"] if e.get("status") == "opened" and here(e.get("opened_at"))]
    out += [moment(f"i:pin:{p['id']}", "interrupt", "pin_answered", "Your pinned question", "This page answers it.",
                   p["question"], position=p.get("answer_position"))
            for p in saved["pins"] if here(p.get("answer_position"))]
    return out


def for_page(book_id: str, chapter: int, page: int, position: int, *, glimpses: bool = True, questions: bool = True,
             never: tuple[str, ...] = ()) -> dict:
    book = store.get_book(book_id) if book_id.isalnum() else None
    if book is None:
        raise KeyError(book_id)
    v = offers._view(book, chapter, page, position)
    out: dict = {"glimpses": [], "envelope": None, "interrupts": _interrupts(v)}
    if not v.passages:
        return out
    sentences = [(p["start"] + i, s) for n in book["chapters"][chapter]["pages"][page]
                 for p in [book["chapters"][chapter]["passages"][n]]
                 for i, s in enumerate(p["sentences"])
                 if p["start"] + i <= position and not page_engine.NOT_STORY.search(s)]
    number = offers._page_number(book, chapter, page)
    if glimpses:
        out["glimpses"] = _glimpses(v, sentences)
    if questions:
        out["envelope"] = _envelope(v, sentences, number, never)
    try:  # a tool that offers itself joins the same queue
        offer = offers.next_offer(book_id, chapter, page, position, glimpses=glimpses,
                                  questions=questions and out["envelope"] is None, never=never)["offer"]
    except Exception:
        log.warning("offer unavailable", exc_info=True)
        offer = None
    if offer:
        feature = offer["feature"]
        kind = offers.ENVELOPE_KINDS.get(feature)
        m = moment(f"offer:{feature}:{book_id}:{chapter}:{page}", "envelope" if kind else "glimpse",
                   kind or {"word_bank": "word", "tellers": "pov", "their_world": "world", "world_rules": "lore"}.get(feature, "tip"),
                   "The book", offer["reason"], offer["title"], position=position,
                   action=action(f"Open {offer['title']}", offer["reason"], feature))
        if kind:
            out["envelope"] = m
        else:
            out["glimpses"] = [m, *(g for g in out["glimpses"] if g["kind"] != m["kind"])]
    return out
