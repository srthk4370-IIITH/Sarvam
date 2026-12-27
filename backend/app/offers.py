"""Tools that offer themselves (PRD 7.15, TO1).

After a page settles the reader asks for at most one offer. Triggers come from the page itself (cheap
heuristics, plus one cached Sarvam Prism tension score for Heartbeat); the pace adapts to the reader:
offers they open come sooner, offers they let pass come later, muted tools never come, and the same
tool never comes twice in a row. State is per reader per book ("offers" sidecar).
"""

from __future__ import annotations

import functools
import logging
import re
import threading
from dataclasses import dataclass

from app import reader_model, store
from app.sarvam import client as sarvam
from app.their_world import story_passages

log = logging.getLogger(__name__)

TITLES = {
    "word_bank": "Word bank", "character_cards": "People you've met", "heartbeat": "Heartbeat",
    "tellers": "Who is telling this", "hot_seat": "Hot seat", "clue_board": "Clue tracker",
    "book_club": "Book club", "forecasts": "Relationship weather", "world_rules": "World rules",
    "fair_play": "Fair-play check", "their_world": "Their world", "interview_at_age": "Interview them",
    "letters_across_time": "Letters across time", "takeaways": "Takeaways", "try_it": "Try it today",
    "my_rulebook": "My rulebook", "guess_next_step": "Guess the next step", "teach_kid": "Teach the curious kid",
    "formula_sheet": "Study pack", "debate_author": "Debate the author", "thinkers_table": "Thinkers' table",
    "play_roles": "Voices by role", "recital": "Recital",
}

# Which tools may offer themselves, by the book's category ("*" = every book). Sub-genre gates are in SUBGENRE_ONLY.
CATEGORY_TOOLS: dict[str, tuple[str, ...]] = {
    "*": ("word_bank", "character_cards", "heartbeat", "tellers"),
    "fiction": ("hot_seat", "clue_board", "book_club", "forecasts", "world_rules", "fair_play", "their_world"),
    "life_history": ("their_world", "interview_at_age", "letters_across_time"),
    "self_help": ("takeaways", "try_it", "my_rulebook"),
    "academic": ("guess_next_step", "teach_kid", "formula_sheet"),
    "ideas": ("debate_author", "thinkers_table"),
    "poetry_plays": ("play_roles", "recital"),
    "children": (),
}
# Offers that ask something of the reader become envelopes (one per chapter, never on page 1); the rest are glimpses.
ENVELOPE_KINDS = {"hot_seat": "hot_seat", "book_club": "book_club", "try_it": "try_it", "guess_next_step": "guess_next_step",
                  "debate_author": "debate", "thinkers_table": "debate", "teach_kid": "practice", "formula_sheet": "practice"}
SUBGENRE_ONLY = {"clue_board": "mystery_thriller", "fair_play": "mystery_thriller", "world_rules": "fantasy_scifi"}

DEFAULT_GAP = 2  # pages between offers for a new reader
MIN_GAP, MAX_GAP = 1, 10

_lock = threading.RLock()


@dataclass
class Candidate:
    score: float
    feature: str
    kicker: str
    reason: str
    text: str | None = None  # what the tool should open on (a word, two names)


@dataclass
class PageView:
    """What the triggers look at: the page as far as the reader has got."""

    book: dict
    chapter: int
    page: int
    position: int
    start: int
    passages: list[str]
    chapter_end: bool
    genre: dict
    traits: dict  # chapter trait probabilities, when already detected

    @property
    def text(self) -> str:
        return " ".join(self.passages)

    @property
    def category(self) -> str:
        return self.genre.get("primary") or "fiction"


# ---------- State ----------

def _load(book_id: str) -> dict:
    data = store.read_sidecar(book_id, "offers") or {}
    for key, default in (("muted", []), ("opens", {}), ("ignores", {}), ("shown", {}), ("words", [])):
        data.setdefault(key, default)
    return data


def _save(book_id: str, data: dict) -> None:
    store.write_sidecar(book_id, "offers", data)


def feedback(book_id: str, kind: str, data: dict) -> None:
    """offer_open / offer_ignore / offer_mute from the reader. Open shortens the spacing, ignore lengthens it."""
    feature = str(data.get("feature") or "")
    if feature not in TITLES or not book_id.isalnum() or store.get_book(book_id) is None:
        return
    with _lock:
        state = _load(book_id)
        last = state.get("last") or {}
        live = last.get("feature") == feature and not last.get("done")
        if kind == "offer_mute":
            if feature not in state["muted"]:
                state["muted"].append(feature)
        elif not live:  # each offer counts once
            return
        elif kind == "offer_open":
            state["opens"][feature] = state["opens"].get(feature, 0) + 1
            state["gap"] = max(MIN_GAP, state.get("gap", DEFAULT_GAP) - 1)
        elif kind == "offer_ignore":
            state["ignores"][feature] = state["ignores"].get(feature, 0) + 1
            state["gap"] = min(MAX_GAP, state.get("gap", DEFAULT_GAP) + 1)
        else:
            return
        if live:
            last["done"] = True
        _save(book_id, state)


# ---------- Page helpers ----------

def _page_number(book: dict, chapter: int, page: int) -> int:
    return sum(len(c["pages"]) for c in book["chapters"][:chapter]) + page


def _has(pattern: str, text: str) -> int:
    return len(re.findall(pattern, text, re.I))


def _people_on_page(v: PageView) -> list[str]:
    """Brain people (met by now) whose name appears on this page, most mentioned first."""
    found: list[tuple[int, str]] = []
    for p in (v.book.get("brain", {}).get("people") or {}).values():
        if p.get("first_pos", 10**9) > v.position:
            continue
        words = [w for w in p["name"].split() if w.lower().rstrip(".") not in
                 ("mr", "mrs", "miss", "lady", "sir", "the", "king", "lord", "dr", "colonel", "captain")]
        forms = {p["name"], *(words[:1])}
        n = sum(len(re.findall(rf"\b{re.escape(f)}\b", v.text)) for f in forms if len(f) > 2)
        if n:
            found.append((n, p["name"]))
    return [name for _, name in sorted(found, key=lambda x: -x[0])]


def _newcomer(v: PageView) -> str | None:
    for p in (v.book.get("brain", {}).get("people") or {}).values():
        name = p["name"]
        if v.start <= p.get("first_pos", -1) <= v.position and name.lower() not in ("the author", "narrator", "author") \
                and name[:1].isupper() and name.split()[-1].lower() in v.text.lower():
            return name
    return None


OLD_WORDS = frozenset(
    "vouchsafe hither thither whither wherefore perforce peradventure sennight fortnight alacrity obsequious sagacious "
    "sagacity countenance solicitude felicity propriety imprudence diffidence disapprobation approbation abhorrence "
    "indolent indolence superciliousness supercilious querulous munificence benefaction chaise curricle entail "
    "indenture chapmen reconnoitre harbinger minion gallowglasses kerns thane palfrey posset rapine foison "
    "affability ductility pusillanimous ebullition animadversion eleemosynary ratiocination".split())


@functools.lru_cache(maxsize=4)
def _corpus(book_ids: tuple[str, ...]) -> dict[str, int]:
    """Lower-case word counts over every book on the shelf: a free stand-in for "how common is this word"."""
    counts: dict[str, int] = {}
    for bid in book_ids:
        book = store.get_book(bid) or {}
        for c in book.get("chapters", []):
            for p in c["passages"]:
                for w in re.findall(r"[A-Za-z]+", " ".join(p["sentences"])):
                    counts[w.lower()] = counts.get(w.lower(), 0) + 1
    return counts


def _stems(word: str) -> set[str]:
    out = {word}
    for suffix in ("s", "es", "ed", "d", "ing", "ly", "ness", "ment", "ments", "able", "ation", "ations", "al", "ful"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            base = word[: -len(suffix)]
            out |= {base, base + "e"}
            if base.endswith("i"):
                out.add(base[:-1] + "y")
    return out


def _unusual_word(v: PageView, seen: list[str]) -> str | None:
    words = [w for w in re.findall(r"(?<![\w'’\-])[a-z]{5,}(?![\w'’\-])", v.text) if w not in seen]
    for w in words:
        if w in OLD_WORDS:
            return w
    counts = _corpus(tuple(sorted(b["id"] for b in store.list_books())))
    rare = [w for w in words if len(w) >= 9
            and sum(counts.get(s, 0) for s in _stems(w)) <= 2
            and not w.endswith(("ing", "ly", "ness", "ed", "tion", "sion", "less", "ive", "ment", "able", "ists"))]
    return max(rare, key=len) if rare else None


def _trading_speakers(book_id: str, v: PageView) -> tuple[str, str] | None:
    """Two speakers trading lines, from the cached full-cast attribution of this page (never computed here)."""
    cast = store.read_sidecar(book_id, "cast") or {}
    hit = (cast.get("pages") or {}).get(f"{v.chapter}:{v.page}")
    if not hit:
        return None
    turns: list[str] = []
    for s in hit.get("segments", []):
        who = s.get("speaker")
        if s.get("skip") or not who or who == "narrator" or (turns and turns[-1] == who):
            continue
        turns.append(who)
    for i in range(len(turns) - 2):
        if turns[i] == turns[i + 2]:  # A, B, A
            return turns[i], turns[i + 1]
    return None


def _confronted(book_id: str, v: PageView) -> tuple[str, str] | None:
    """The two people in a confrontation on this page or the one just before it (same chapter)."""
    from app import page_engine

    for page in (v.page, v.page - 1):
        if page < 0 or not page_engine.cached_confrontation(book_id, v.chapter, page):
            continue
        at = v if page == v.page else _view(v.book, v.chapter, page, v.position)
        pair = _trading_speakers(book_id, at) or tuple(_people_on_page(at)[:2])
        if len(pair) == 2:
            return pair
    return None


def _tension(book_id: str, v: PageView) -> float:
    try:
        from app import reading_session as sess

        key = f"{v.chapter}:{v.page}"
        return float(sess.tensions(book_id, [(v.chapter, v.page)]).get(key, 0))
    except sarvam.CreditsExhausted:
        raise
    except Exception:  # an offer is optional: never fail the page over it
        log.warning("tension score unavailable for %s", book_id, exc_info=True)
        return 0.0


# ---------- Triggers ----------

YEAR = r"\b(1[0-9]{3}|20[0-2][0-9])\b"
CUSTOMS = (r"\b(apprentice\w*|indentur\w*|shillings?|guineas?|parish|governor|colon(y|ies)|proprietor\w*|militia|"
           r"parliament|monarch\w*|regiment|stage-?coach|chaise|entail\w*|dowry|caste|zamindar\w*|satyagraha|empire)\b")


def candidates(book_id: str, v: PageView, state: dict, allowed: set[str]) -> list[Candidate]:
    out: list[Candidate] = []
    text = v.text

    def add(score: float, feature: str, kicker: str, reason: str, extra: str | None = None) -> None:
        if feature in allowed:
            out.append(Candidate(score, feature, kicker, reason, extra))

    newcomer = _newcomer(v)
    if newcomer:
        add(2.9, "character_cards", "NEW PERSON", f"{newcomer} just walked in. Sign their card and give them your own name for them?")

    if "word_bank" in allowed:
        word = _unusual_word(v, state["words"])
        if word:
            add(2.2, "word_bank", "AN UNUSUAL WORD", f"“{word}” is not a word you meet often. See what it means here and keep it?", word)

    people = _people_on_page(v) if {"hot_seat", "forecasts"} & allowed else []
    if "hot_seat" in allowed:
        pair = _confronted(book_id, v)
        if pair:
            add(3.3, "hot_seat", "AFTER THE CLASH", f"{pair[0]} and {pair[1]} just had it out. Put them both in the hot seat?", "|".join(pair))

    if len(people) >= 2 and _has(r"\b(love\w*|marr(y|ied|iage)|admir\w+|dislik\w+|angry|anger|jealous\w*|proud|pride|affection)\b", text) >= 2:
        add(2.4, "forecasts", "BETWEEN THE TWO", f"Feelings are moving between {people[0]} and {people[1]}. Forecast sun or storm and seal it?")

    if _has(r"\b(clue|suspicious\w*|strange\w*|missing|footprints?|stain\w*|alibi|noticed|observed|hidden|letter|secret)\b", text) >= 2:
        add(2.8, "clue_board", "SOMETHING TO PIN", "This page lays down details that may matter later. Pin what feels off?")

    if _has(r"\b(magic\w*|spell|enchant\w*|law|rule|forbidden|cannot|can never|only (the|a|those|when))\b", text) >= 2:
        add(2.6, "world_rules", "A RULE OF THIS WORLD", "This page says what can and cannot happen here. Write the rule down?")

    if v.chapter_end:
        add(3.1, "book_club", "CHAPTER END", "That's the chapter. Hear a fan, a critic and a theorist talk it over?")
        if v.chapter >= len(v.book["chapters"]) / 2:
            add(2.5, "fair_play", "CHAPTER END", "Past halfway now. Check which clues were there to be seen?")
        add(3.3, "takeaways", "CHAPTER END", "That's the chapter. Keep the ideas worth keeping before you move on?")
        add(3.3, "formula_sheet", "CHAPTER END", "That's the section. Turn it into cards, practice and a short quiz?")

    # a story told inside a story: a long quoted first-person passage, or the chapter is known to be framed
    inner = any(p.startswith(("“", '"')) and len(p.split()) > 60 and _has(r"\bI\b", p) >= 3 for p in v.passages)
    if inner:
        add(2.7, "tellers", "A NEW TELLER", "Someone on this page has begun telling a story of their own. Keep track of who is telling?")
    elif v.traits.get("frame_narrative", 0) >= 0.7:
        add(2.1, "tellers", "WHO IS TELLING", "This chapter is told inside another telling. See the thread of who is speaking?")

    years = re.findall(YEAR, text)
    custom = re.search(CUSTOMS, text, re.I)
    historical = v.category == "life_history" or v.traits.get("historical_context", 0) >= 0.7
    if historical and (years or custom):
        hook = f"mentions {years[0]}" if years else f"speaks of “{custom.group(0)}”"
        add(3.0 if years else 2.6, "their_world", "THEIR WORLD",
            f"This page {hook}. See what was going on around them, and why it's written like this?")

    if _has(r"\bI\b", text) >= 3 and _has(r"\b(resolv\w+|determin\w+|decid\w+|afraid|fear\w*|hop(ed|ing)|wish\w*|I thought)\b", text):
        add(2.5, "interview_at_age", "ASK THEM NOW", "They're weighing something on this page. Ask them about it, as they are right now?")
    if _has(r"\b(quarrel\w*|ruin\w*|died|death|debts?|disappoint\w*|misfortune|ran away|left home|alone)\b", text) >= 1:
        add(2.3, "letters_across_time", "A HARD TURN", "This is a hard turn for them. Write them a letter now; the reply waits on the last page?")

    if _has(r"\b(let (him|her|us|a man)|you (should|must|can)|we (should|must)|try to|practi[sc]e\w*|begin (to|by)|habit\w*)\b", text) >= 2:
        add(2.6, "try_it", "SOMETHING TO TRY", "This page asks you to do something, not just agree. Turn it into a one-day experiment?")
    if _has(r"\b(must|always|never|law of|rule)\b", text) >= 2:
        add(2.4, "my_rulebook", "A RULE OFFERED", "The author is laying down a rule. Keep it, tweak it or drop it in your own edition?")

    if (_has(r"\b(suppose|for example|for instance|required to|let |thus|example|we have|multiply|divide|subtract)\b", text)
            and _has(r"\d", text) >= 3):
        add(2.9, "guess_next_step", "A WORKED EXAMPLE", "A worked example is under way. Guess the next step before you read it?")
    if _has(r"\b(is called|are called|is defined|is termed|we mean|is said to be|is denoted|we call|signifies|is known as)\b", text):
        add(2.6, "teach_kid", "A NEW IDEA", "This page defines something. Explain it to Mini and see what you missed?")

    claim = _has(r"\b(all men|every (man|one|thing)|nothing (is|can)|no one can|must be|cannot be|therefore|it follows|the truth is|is nothing but)\b", text)
    if claim:
        add(2.6, "debate_author", "A STRONG CLAIM", "The author is staking a claim here. Argue back and hear the answer?")
        if "thinkers_table" in allowed and _other_thinkers(book_id):
            add(2.3, "thinkers_table", "ANOTHER VOICE", "Another author on your shelf might disagree. Bring them to the table?")

    speeches = 0
    if v.category == "poetry_plays":
        from app.cast import _play_speaker

        speeches = sum(1 for p in v.passages if _play_speaker(p))
        if speeches >= 2:
            add(2.9, "play_roles", "VOICES", "Several parts speak on this page. Hear a voice for each, and read one yourself?")
        long_speech = max((len(p.split()) for p in v.passages), default=0) >= 60
        if v.traits.get("verse", 0) >= 0.6 and (speeches < 2 or long_speech):
            add(2.7, "recital", "VERSE", "This is made to be heard. Listen to it read slowly?")

    # the only trigger that costs a call: one cached Prism score, and only if nothing stronger is on the page
    if "heartbeat" in allowed and v.category != "academic" and not v.chapter_end and not any(c.score >= 3 for c in out) and _tension(book_id, v) >= 0.7:
        add(2.8, "heartbeat", "THE PULSE", "This is as tense as it has felt in a while. See the heartbeat of your reading?")
    return out


def _other_thinkers(book_id: str) -> bool:
    for row in store.list_books():
        if row["id"] != book_id and ((store.get_book(row["id"]) or {}).get("genre") or {}).get("primary") in ("ideas", "self_help"):
            return True
    return False


def allowed_tools(category: str, subgenre: str | None, traits: dict) -> set[str]:
    tools = set(CATEGORY_TOOLS["*"]) | set(CATEGORY_TOOLS.get(category, ()))
    if category == "fiction" and traits.get("historical_context", 0) < 0.7:
        tools.discard("their_world")
    return {t for t in tools if t not in SUBGENRE_ONLY or SUBGENRE_ONLY[t] == subgenre}


# ---------- Decide ----------

def _view(book: dict, chapter: int, page: int, position: int) -> PageView:
    if not 0 <= chapter < len(book["chapters"]):
        raise LookupError("Chapter not found.")
    ch = book["chapters"][chapter]
    if not 0 <= page < len(ch["pages"]):
        raise LookupError("Page not found.")
    start = ch["passages"][ch["pages"][page][0]]["start"]
    texts = story_passages(ch, page, position)  # spoiler wall: nothing past the reader's position
    genre = book.get("genre")
    if not genre:
        from app import traits

        genre = traits.genre_blend(book["id"])
    probs = ((book.get("chapter_traits") or {}).get(str(chapter)) or {}).get("probabilities") or {}
    return PageView(book, chapter, page, position, start, texts,
                    page == len(ch["pages"]) - 1, genre, probs)


def _pick(found: list[Candidate], state: dict) -> Candidate | None:
    def rank(c: Candidate) -> float:
        f = c.feature
        return (c.score - 0.6 * min(state["ignores"].get(f, 0), 4) + 0.3 * min(state["opens"].get(f, 0), 4)
                - 0.25 * min(state["shown"].get(f, 0), 6))

    return max(found, key=rank, default=None)


def next_offer(book_id: str, chapter: int, page: int, position: int, *, questions: bool = True,
               glimpses: bool = True, never: tuple[str, ...] = ()) -> dict:
    book = store.get_book(book_id) if book_id.isalnum() else None
    if book is None:
        raise KeyError(book_id)
    v = _view(book, chapter, page, position)
    here, number = f"{chapter}:{page}", _page_number(book, chapter, page)
    none = {"offer": None}
    front_matter = chapter == 0 and len(book["chapters"]) > 1 and book["chapters"][0]["title"].lower() == book["title"].lower()
    if front_matter or not v.passages:
        return none

    with _lock:
        state = _load(book_id)
        last = state.get("last")
        def unwanted(feature: str) -> bool:  # the reader's off switches and "never this kind"
            kind = ENVELOPE_KINDS.get(feature)
            return (not questions or kind in never) if kind else not glimpses

        if last and last["page"] == here:  # the same page asked again: same answer, unless already dealt with
            gone = last.get("done") or last["feature"] in state["muted"] or unwanted(last["feature"])
            return none if gone else {"offer": last["offer"]}
        if "gap" not in state:
            try:
                appetite = reader_model.profile(book_id)["prompt_appetite"]
            except Exception:
                log.exception("reader profile unavailable")
                appetite = 0.6
            state["gap"] = DEFAULT_GAP + 1 if appetite < 0.35 else DEFAULT_GAP
        if last:
            # a chapter's end is a natural breath, so it may come a little sooner
            need = max(MIN_GAP, state["gap"] // 2) if v.chapter_end else state["gap"]
            if abs(number - last["number"]) < need:
                return none

    allowed = allowed_tools(v.category, v.genre.get("subgenre"), v.traits) - set(state["muted"])
    if last:
        allowed.discard(last["feature"])  # never the same tool twice in a row
    allowed = {f for f in allowed if not unwanted(f)}
    if number == 0 or state.get("envelope_chapter") == chapter:  # none on page 1, one envelope a chapter
        allowed -= set(ENVELOPE_KINDS)
    best = _pick(candidates(book_id, v, state, allowed), state)  # outside the lock: may call Sarvam
    if best is None:
        return none
    offer = {"feature": best.feature, "title": TITLES[best.feature], "kicker": best.kicker, "reason": best.reason,
             "text": best.text}
    with _lock:
        state = {**_load(book_id), "gap": state["gap"]}
        if best.feature in state["muted"]:
            return none
        state["last"] = {"page": here, "number": number, "feature": best.feature, "offer": offer, "done": False}
        state["shown"][best.feature] = state["shown"].get(best.feature, 0) + 1
        if best.feature in ENVELOPE_KINDS:
            state["envelope_chapter"] = chapter
        if best.feature == "word_bank" and best.text:
            state["words"] = [*state["words"], best.text][-200:]
        _save(book_id, state)
    return {"offer": offer}
