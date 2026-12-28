"""Traits and building blocks (PRD 5.3) and Genre blend (PRD 1.11), decided with Sarvam Prism.

Detect: Prism scores the book's genre blend (book level) and each chapter's traits.
Decide: every feature declares what it needs; the system switches on the ones whose needs are
met in this chapter, caps how many show at once, and says why ("Lots of dialogue here → full
cast on"). The reader can still switch anything on or off in the UI.

Prism results are cached on disk by the client helper, and also kept on the book JSON
("genre" and "chapter_traits") so they survive cache clears and are cheap to read.
"""

from __future__ import annotations

import logging
import re
import threading

from app import reader_model, store

log = logging.getLogger(__name__)
from app.sarvam import client as sarvam

# ---------- Vocabularies ----------

CATEGORIES: dict[str, str] = {
    "fiction": "Fiction: novels, short stories, invented characters and plot",
    "life_history": "Biography, memoir, autobiography or history: real people and real events",
    "self_help": "Self-help or personal development: advice, habits, practical steps for the reader's life",
    "academic": "Academic or textbook: teaches a subject with definitions, methods, formulas or worked problems",
    "ideas": "Ideas, philosophy or essays: the author argues positions and develops concepts",
    "poetry_plays": "Poetry or plays: verse, or a script of speeches by named roles",
    "children": "Children's book: simple language and a story written for young readers",
}

SUBGENRES: dict[str, str] = {
    "fantasy_scifi": "Fantasy or science fiction: invented worlds, magic, future technology",
    "mystery_thriller": "Mystery, crime or thriller: a puzzle, clues, suspects, danger",
    "romance_drama": "Romance, family or social drama: relationships, courtship, manners, feelings",
    "adventure": "Adventure or war: journeys, quests, battles",
    "literary": "Literary or realist fiction centred on inner life, without a strong genre pull",
    "not_fiction": "Not a work of fiction",
}

TRAITS: dict[str, str] = {
    "dialogue_heavy": "A large share of this text is spoken dialogue between characters or people (quoted speech).",
    "defines_concepts": "This text introduces and explains specialised terms or concepts the reader may not know.",
    "argues_a_case": "The author argues for or against a position, building a case with reasons and counterpoints.",
    "long_description": "This text contains long passages of description (landscape, rooms, appearance) with little action or dialogue.",
    "action_steps": "This text gives the reader practical steps, exercises or instructions to apply in their own life.",
    "worked_examples": "This text works through examples or problems step by step (calculations, formulas, code or methods).",
    "verse": "This text is written in verse (poetry lines, meter or rhyme), not prose.",
    "historical_context": "This text depends on a real historical period, customs or events the reader may need context for.",
    "many_characters": "Many different named people or characters (five or more) appear or are mentioned in this text.",
    "frame_narrative": "This text is told inside a frame: a narrator or character relates a long story to a listener (a story within a story).",
    "epic_or_myth": "This text tells an episode from an epic, mythology or legend that many people already know from oral retellings (for example the Ramayana or Mahabharata).",
}

SECONDARY_THRESHOLD = 0.25  # second category counts only when Prism gives it at least this much
TRAIT_THRESHOLD = 0.5
MAX_ACTIVE = 4
STATE_CHARS = 20000  # well inside Prism's 32k tokens per question (state + question)

# ---------- Feature registry (Decide step) ----------
# needs: a list of alternatives; a feature is on if ANY alternative matches.
# An alternative is a dict of conditions, ALL of which must hold:
#   genre: [category, ...]   primary or (strong) secondary category is one of these
#   sub:   [subgenre, ...]   fiction sub-genre is one of these
#   classic: True            the book is an older classic
#   traits: [trait, ...]     every listed chapter trait is on
# why: shown to the reader for that alternative.

FEATURES: list[dict] = [
    {"feature": "full_cast", "prd": "F1", "block": "voice_cast", "tier": 0, "label": "Full cast",
     "needs": [{"genre": ["fiction", "poetry_plays", "children"], "traits": ["dialogue_heavy"]}],
     "why": ["Lots of dialogue here → full cast on"]},
    {"feature": "who_is_this", "prd": "F7", "block": "reminder", "tier": 1, "label": "Who's who",
     "needs": [{"traits": ["many_characters"]}],
     "why": ["Many people in this chapter → \"who is this?\" ready"]},
    {"feature": "argument_map", "prd": "I1", "block": "lens", "tier": 1, "label": "Argument map",
     "needs": [{"traits": ["argues_a_case"]}],
     "why": ["The author argues a case here → argument map on"]},
    {"feature": "formula_sheet", "prd": "A1", "block": "lens", "tier": 1, "label": "Formula sheet",
     "needs": [{"traits": ["worked_examples"]}],
     "why": ["Worked examples here → formula sheet and step-by-step on"]},
    {"feature": "try_it", "prd": "S3", "block": "moment", "tier": 1, "label": "Try-it experiment",
     "needs": [{"genre": ["self_help"], "traits": ["action_steps"]}, {"traits": ["action_steps"]}],
     "why": ["Practical steps in a self-help book → try-it experiment at the break",
             "This chapter gives steps to apply → try-it experiment at the break"]},
    {"feature": "jargon_explainer", "prd": "I1", "block": "reminder", "tier": 1, "label": "Term explainer",
     "needs": [{"traits": ["defines_concepts"]}],
     "why": ["New terms defined here → tap any term for its meaning"]},
    {"feature": "line_meanings", "prd": "P1", "block": "reminder", "tier": 1, "label": "Line meanings",
     "needs": [{"traits": ["verse"]}],
     "why": ["Verse here → line meanings and expressive recital on"]},
    {"feature": "fold_descriptions", "prd": "2.18", "block": "fold", "tier": 1, "label": "Fold descriptions",
     "needs": [{"traits": ["long_description"]}],
     "why": ["Long descriptions here → fold available (off until you turn it on; tap to read in full)"]},
    {"feature": "era_card", "prd": "C2/B2", "block": "recall", "tier": 1, "label": "Era card",
     # Book-level alternatives first: in a classic the era card is a default, not a per-chapter extra.
     "needs": [{"genre": ["life_history"]}, {"classic": True}, {"traits": ["historical_context"]}],
     "why": ["Biography or history → \"what was happening then\" card",
             "An older classic → era card for its customs (labelled outside the book)",
             "Rooted in a real period → era card (labelled outside the book)"]},
    {"feature": "decision_points", "prd": "B4", "block": "moment", "tier": 0, "label": "Decision points",
     "needs": [{"genre": ["life_history"]}],
     "why": ["A real life → \"what would you do?\" decision points"]},
    {"feature": "clue_board", "prd": "M1/M2", "block": "lens", "tier": 1, "label": "Clue board",
     "needs": [{"sub": ["mystery_thriller"]}],
     "why": ["A mystery → clue board and suspect sliders"]},
    {"feature": "predict_twist", "prd": "M3", "block": "moment", "tier": 0, "label": "Predict the twist",
     "needs": [{"sub": ["mystery_thriller"]}],
     "why": ["A mystery → make a whodunit prediction"]},
    {"feature": "relationship_map", "prd": "RD1/F10", "block": "lens", "tier": 1, "label": "Relationship map",
     "needs": [{"sub": ["romance_drama"]}],
     "why": ["Relationships drive this story → relationship map"]},
    {"feature": "lore_codex", "prd": "FS1", "block": "reminder", "tier": 1, "label": "Lore codex",
     "needs": [{"sub": ["fantasy_scifi"]}],
     "why": ["An invented world → glossary unlocks as the book explains it"]},
    {"feature": "old_words", "prd": "C1", "block": "reminder", "tier": 1, "label": "Old words",
     "needs": [{"classic": True}],
     "why": ["Older language → tap old words for their meaning"]},
    {"feature": "talk_to_character", "prd": "T1", "block": "converse", "tier": 0, "label": "Talk to a character",
     "needs": [{"genre": ["fiction", "children"]}],
     "why": ["A story with characters → talk to one, as of your page"]},
    {"feature": "threads_board", "prd": "F9", "block": "lens", "tier": 0, "label": "Open threads",
     "needs": [{"genre": ["fiction", "children"]}],
     "why": ["A story → open threads board"]},
    {"feature": "sealed_envelopes", "prd": "2.10", "block": "moment", "tier": 0, "label": "Sealed envelopes",
     "needs": [{"genre": ["fiction", "children"]}],
     "why": ["A story → seal predictions at chapter breaks"]},
    {"feature": "life_timeline", "prd": "B1", "block": "lens", "tier": 1, "label": "Life timeline",
     "needs": [{"genre": ["life_history"]}],
     "why": ["Biography or history → life timeline and people map"]},
    {"feature": "takeaways", "prd": "S1", "block": "lens", "tier": 1, "label": "Takeaways checklist",
     "needs": [{"genre": ["self_help"]}],
     "why": ["Self-help → takeaways checklist"]},
    {"feature": "mind_shift_meter", "prd": "I2", "block": "moment", "tier": 1, "label": "Mind-shift meter",
     "needs": [{"genre": ["ideas"]}],
     "why": ["An argument-driven book → rate your agreement before and after"]},
    {"feature": "guess_next_step", "prd": "A2", "block": "moment", "tier": 1, "label": "Guess the next step",
     "needs": [{"genre": ["academic"], "traits": ["worked_examples"]}],
     "why": ["A textbook with worked examples → guess the next step"]},
    {"feature": "book_club", "prd": "F11", "block": "converse", "tier": 2, "label": "AI book club", "needs": [{"genre": ["fiction"]}], "why": ["A story → fan, critic and theorist talk over the part you finished"]},
    {"feature": "soundscape", "prd": "F3", "block": "voice", "tier": 2, "label": "Ambient soundscape", "needs": [{"genre": ["fiction", "children"]}], "why": ["A story → soft ambient sound for the scene (off by default)"]},
    {"feature": "scene_light", "prd": "F4", "block": "voice", "tier": 2, "label": "Scene light", "needs": [{"genre": ["fiction"]}], "why": ["A story → background tint follows the mood (off by default)"]},
    {"feature": "world_map", "prd": "FS2", "block": "lens", "tier": 1, "label": "Places map", "needs": [{"sub": ["fantasy_scifi", "adventure"]}], "why": ["An invented or travelling world → places map with your journey"]},
    {"feature": "world_rules", "prd": "FS3", "block": "recall", "tier": 2, "label": "World rules notebook", "needs": [{"sub": ["fantasy_scifi"]}], "why": ["An invented world → note its rules; we flag when one seems broken"]},
    {"feature": "farewells", "prd": "T6", "block": "moment", "tier": 2, "label": "Farewell cards", "needs": [{"genre": ["fiction"]}], "why": ["Characters you talked to → a farewell card when they leave the story"]},
    {"feature": "word_bank", "prd": "C6", "block": "recall", "tier": 1, "label": "Word bank", "needs": [{"classic": True}], "why": ["Older language → words you tap go to your review deck"]},
    {"feature": "kids_corner", "prd": "K1", "block": "voice", "tier": 1, "label": "Kids corner", "needs": [{"genre": ["children"]}], "why": ["A children's book → expressive narration, picture words, fun questions"]},
    {"feature": "read_along", "prd": "K3", "block": "voice", "tier": 1, "label": "Read-along", "needs": [{"genre": ["children"]}], "why": ["A children's book → words light up as the child reads aloud"]},
    {"feature": "storyteller", "prd": "K2", "block": "moment", "tier": 1, "label": "Your turn, storyteller", "needs": [{"genre": ["children"]}], "why": ["A children's book → the child predicts what happens next, aloud"]},
    {"feature": "interview_at_age", "prd": "B5", "block": "converse", "tier": 1, "label": "Interview them at that age", "needs": [{"genre": ["life_history"]}], "why": ["A real life → interview the person as of your page"]},
    {"feature": "letters_across_time", "prd": "B6", "block": "moment", "tier": 2, "label": "Letters across time", "needs": [{"genre": ["life_history"]}], "why": ["A real life → write a letter at a decision point; the reply comes on the last page"]},
    {"feature": "where_it_happened", "prd": "B7", "block": "lens", "tier": 2, "label": "Where it happened", "needs": [{"genre": ["life_history"]}], "why": ["Real places → where it happened, with today's names"]},
    {"feature": "research_behind", "prd": "S2", "block": "claim", "tier": 2, "label": "Research behind it", "needs": [{"genre": ["self_help"]}], "why": ["Self-help claims → what general research says (model knowledge, labelled)"]},
    {"feature": "my_rulebook", "prd": "S4", "block": "recall", "tier": 1, "label": "My rulebook", "needs": [{"genre": ["self_help"]}], "why": ["Self-help → keep, tweak or drop each rule; your own edition"]},
    {"feature": "teach_kid", "prd": "A3", "block": "converse", "tier": 2, "label": "Teach the curious kid", "needs": [{"genre": ["academic", "ideas"]}, {"traits": ["defines_concepts"]}], "why": ["Concepts here → explain one to a curious kid"]},
    {"feature": "confusion_pin", "prd": "A4", "block": "recall", "tier": 1, "label": "Confusion pin", "needs": [{"genre": ["academic"]}, {"traits": ["defines_concepts", "worked_examples"]}], "why": ["Dense material → mark ?? and it comes back, often resolved"]},
    {"feature": "exam_mode", "prd": "A5", "block": "recall", "tier": 2, "label": "Exam mode", "needs": [{"genre": ["academic"]}], "why": ["A textbook → plan reviews back from your exam date"]},
    {"feature": "debate_author", "prd": "I2", "block": "converse", "tier": 1, "label": "Debate the author", "needs": [{"genre": ["ideas"]}, {"traits": ["argues_a_case"]}], "why": ["An argument → debate the author, from the text"]},
    {"feature": "steelman", "prd": "I3", "block": "converse", "tier": 2, "label": "Steelman me", "needs": [{"genre": ["ideas"]}], "why": ["An argument → the strongest case from the book; you rebut"]},
    {"feature": "thinkers_table", "prd": "I4", "block": "converse", "tier": 2, "label": "Thinkers' table", "needs": [{"genre": ["ideas"]}], "why": ["Ideas across your books → another thinker answers this author"]},
    {"feature": "many_readings", "prd": "P2", "block": "reminder", "tier": 1, "label": "Many readings of a line", "needs": [{"genre": ["poetry_plays"]}, {"traits": ["verse"]}], "why": ["Verse → several readings of a line; pick or add yours"]},
    {"feature": "recital", "prd": "P1", "block": "voice", "tier": 1, "label": "Expressive recital", "needs": [{"genre": ["poetry_plays"]}, {"traits": ["verse"]}], "why": ["Verse → hear it recited slowly"]},
    {"feature": "play_roles", "prd": "P1", "block": "voice", "tier": 1, "label": "Voices per role", "needs": [{"genre": ["poetry_plays"], "traits": ["dialogue_heavy"]}], "why": ["A play → a voice per role; read one role yourself"]},
    {"feature": "anthology", "prd": "P3", "block": "recall", "tier": 2, "label": "The line that hit you", "needs": [{"genre": ["poetry_plays"]}, {"traits": ["verse"]}], "why": ["Lines that hit you → your anthology and a morning line"]},
    {"feature": "first_impressions", "prd": "RD3", "block": "moment", "tier": 1, "label": "First impressions", "needs": [{"genre": ["fiction"]}], "why": ["A story → one word for each new character; we ask again when they turn"]},
    {"feature": "shaky_map", "prd": "A6", "block": "lens", "tier": 1, "label": "Shaky map", "needs": [{"genre": ["academic", "ideas"]}], "why": ["Ideas to hold on to → see which ones you can explain later"]},
    {"feature": "other_voice", "prd": "I5", "block": "voice", "tier": 1, "label": "The other voice", "needs": [{"genre": ["ideas", "academic"], "traits": ["argues_a_case"]}, {"genre": ["ideas"]}], "why": ["The author answers opponents → their passages get a second voice", "A book of ideas → hear who is speaking"]},
    {"feature": "who_is_telling", "prd": "EP1", "block": "lens", "tier": 1, "label": "Who is telling this", "needs": [{"traits": ["frame_narrative"]}, {"genre": ["fiction", "poetry_plays"], "traits": ["epic_or_myth"]}], "why": ["A story inside a story → a thread shows who is telling", "An epic → a thread shows who is telling"]},
    {"feature": "way_i_heard_it", "prd": "EP2", "block": "moment", "tier": 1, "label": "The way I heard it", "needs": [{"traits": ["epic_or_myth"]}], "why": ["A story you may already know → say how you heard it, then compare"]},
]

FEATURES += [
    {"feature": "hot_seat", "prd": "T4", "block": "converse", "tier": 0, "label": "Hot seat",
     "needs": [{"sub": ["romance_drama"]}], "why": ["A romance → put two of them in the hot seat"]},
    {"feature": "forecasts", "prd": "RD2", "block": "moment", "tier": 0, "label": "Relationship weather",
     "needs": [{"sub": ["romance_drama"]}], "why": ["A romance → sun or storm between these two?"]},
    {"feature": "character_cards", "prd": "2.16", "block": "reminder", "tier": 0, "label": "People you've met",
     "needs": [{"sub": ["romance_drama"]}], "why": ["A romance → keep track of who's who"]},
]

# The subgenre decides which tools lead; children see only theirs; no people panels in books without characters.
SUB_LEADS = {"romance_drama": ["hot_seat", "forecasts", "character_cards"],
             "mystery_thriller": ["clue_board", "predict_twist"]}
KIDS_TOOLS = {"kids_corner", "read_along", "storyteller", "full_cast", "soundscape"}
PEOPLE_TOOLS = {"who_is_this", "character_cards", "hot_seat", "forecasts", "talk_to_character", "relationship_map",
                "first_impressions", "threads_board"}
NO_PEOPLE = {"self_help", "academic", "ideas", "poetry_plays"}


def fits_book(feature: str, genre: dict, traits_on: set[str]) -> bool:
    primary = genre.get("primary")
    if primary == "children":
        return feature in KIDS_TOOLS
    if primary in NO_PEOPLE and feature in PEOPLE_TOOLS:
        return primary == "poetry_plays" and "dialogue_heavy" in traits_on  # a play has people
    return True


_locks: dict[str, threading.Lock] = {}


def _lock(book_id: str) -> threading.Lock:
    return _locks.setdefault(book_id, threading.Lock())


def _book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise KeyError(book_id)
    return b


def _save_key(book_id: str, key: str, update) -> None:
    """Re-read the book just before saving and only touch our own key (others save it too)."""
    with _lock(book_id):
        fresh = store.get_book(book_id)
        if fresh is None:
            return
        store.update_key(book_id, key, update(fresh.get(key)))


def _text(ch: dict) -> str:
    return "\n".join(" ".join(p["sentences"]) for p in ch["passages"])


def _sample(text: str, limit: int) -> str:
    """Whole text if short, else beginning, middle and end so the sample represents it."""
    if len(text) <= limit:
        return text
    third = limit // 3
    mid = len(text) // 2
    return "\n[...]\n".join([text[:third], text[mid - third // 2: mid + third // 2], text[-third:]])


def _story_chapters(book: dict) -> list[dict]:
    from app.brain import _first_story_chapter

    first = _first_story_chapter(book)
    chs = [c for c in book["chapters"] if c["index"] >= first and c["passages"]]
    return chs or book["chapters"]


# ---------- Detect: genre blend (book level) ----------

# Library catalogue subjects -> our category, checked in this order (most specific first).
_CATALOGUE = [
    (r"juvenile|children's|children'?s literature|nursery", "children"),
    (r"poetry|poems|drama|tragedies|comedies|plays|verse", "poetry_plays"),
    (r"autobiograph|biograph|memoir|diaries|correspondence|history\b|historical", "life_history"),
    (r"self-help|success|conduct of life|new thought|mental healing", "self_help"),
    (r"textbook|study and teaching|arithmetic|mathematics|grammar|science -- ", "academic"),
    (r"philosophy|ethics|stoics|essays|political science", "ideas"),
    (r"fiction|stories|novel", "fiction"),
]


def catalogue_subjects(book: dict) -> list[str]:
    """Subjects and bookshelves from the Project Gutenberg catalogue (Gutendex), cached on the book."""
    if "subjects" in book:
        return book["subjects"] or []
    gid = book.get("gutenberg_id")
    subjects: list[str] = []
    if gid:
        import json as _json
        import urllib.request as _url

        try:
            req = _url.Request(f"https://gutendex.com/books/?ids={int(gid)}", headers={"User-Agent": "reading-companion/0.1"})
            r = (_json.load(_url.urlopen(req, timeout=45)).get("results") or [{}])[0]
            subjects = [*r.get("subjects", []), *r.get("bookshelves", [])]
        except Exception as e:  # catalogue down: decide from the text alone, try again next time
            log.warning("catalogue lookup failed for %s: %s", gid, e)
            return []
    _save_key(book["id"], "subjects", lambda _old: subjects)
    return subjects


def _catalogue_category(subjects: list[str]) -> str | None:
    text = " | ".join(subjects).lower()
    for pattern, cat in _CATALOGUE:
        if re.search(pattern, text):
            return cat
    return None


def genre_blend(book_id: str, refresh: bool = False) -> dict:
    book = _book(book_id)
    if book.get("genre") and not refresh:
        return book["genre"]

    chs = _story_chapters(book)
    picks = chs[:3] + ([chs[len(chs) // 2]] if len(chs) > 4 else [])
    per = STATE_CHARS // max(len(picks), 1)
    contents = ", ".join(c["title"] for c in book["chapters"][:30])
    sample = "\n\n".join(f"## {c['title']}\n{_sample(_text(c), per)}" for c in picks)
    subjects = catalogue_subjects(book)
    state = (f"Book title: {book['title']}\nAuthor: {book.get('author') or 'unknown'}\n"
             + (f"Library catalogue subjects: {'; '.join(subjects[:12])}\n" if subjects else "")
             + f"Contents: {contents}\n\nSample of the text:\n{sample}")

    ans = sarvam.decide(state, {
        "category": {"type": "choice",
                     "instructions": "Which category best describes this whole book?",
                     "criteria": CATEGORIES},
        "subgenre": {"type": "choice",
                     "instructions": "If this book is fiction, which sub-genre fits it best? Otherwise choose not_fiction.",
                     "criteria": SUBGENRES},
        "classic": {"type": "noul",
                    "instructions": "Is this an older classic (written before about 1930), with old-fashioned language and customs a modern reader may need help with?"},
    })

    cat_probs = {k: round(float(v), 3) for k, v in (ans["category"].get("probabilities") or {}).items()}
    ranked = sorted(cat_probs.items(), key=lambda kv: kv[1], reverse=True)
    primary = ans["category"].get("choice") or (ranked[0][0] if ranked else "fiction")
    secondary = next((k for k, p in ranked if k != primary and p >= SECONDARY_THRESHOLD), None)
    sub_probs = {k: round(float(v), 3) for k, v in (ans["subgenre"].get("probabilities") or {}).items()}
    sub = ans["subgenre"].get("choice") or (max(sub_probs, key=sub_probs.get) if sub_probs else None)
    classic_p = round(float(ans["classic"].get("noul", 0.0)), 3)
    # cross-check with the library catalogue: when it clearly names a category, it wins and the
    # model's pick (if different) becomes the secondary genre
    source = "sarvam-prism"
    cat = _catalogue_category(subjects)
    if cat and cat != primary:
        primary, secondary = cat, (primary if primary != cat else secondary)
        source = "catalogue+sarvam-prism"
    elif cat:
        source = "catalogue+sarvam-prism"

    genre = {
        "primary": primary,
        "secondary": secondary,
        "subgenre": None if sub == "not_fiction" else sub,
        "classic": classic_p >= 0.5,
        "probabilities": cat_probs,
        "subgenre_probabilities": sub_probs,
        "classic_probability": classic_p,
        "user_set": False,
        "source": source,
        "subjects": subjects[:12],
    }
    _save_key(book_id, "genre", lambda _old: genre)
    return genre


def set_genre(book_id: str, primary: str, secondary: str | None = None,
              subgenre: str | None = None, classic: bool | None = None) -> dict:
    """The reader edits the blend (PRD 1.11 "user can edit"). Keeps Prism's scores for reference."""
    if primary not in CATEGORIES or (secondary and secondary not in CATEGORIES):
        raise ValueError(f"Category must be one of: {', '.join(CATEGORIES)}")
    if subgenre and subgenre not in SUBGENRES:
        raise ValueError(f"Sub-genre must be one of: {', '.join(SUBGENRES)}")
    current = genre_blend(book_id)
    genre = {**current, "primary": primary, "secondary": secondary if secondary != primary else None,
             "subgenre": None if subgenre in (None, "not_fiction") else subgenre,
             "classic": current["classic"] if classic is None else classic, "user_set": True}
    _save_key(book_id, "genre", lambda _old: genre)
    return genre


# ---------- Detect: chapter traits ----------

def chapter_traits(book_id: str, chapter: int, refresh: bool = False) -> dict:
    book = _book(book_id)
    if not 0 <= chapter < len(book["chapters"]):
        raise IndexError(chapter)
    cached = (book.get("chapter_traits") or {}).get(str(chapter))
    if cached and not refresh:
        return cached

    ch = book["chapters"][chapter]
    state = f"Book: {book['title']}\nChapter: {ch['title']}\n\n{_sample(_text(ch), STATE_CHARS)}"
    ans = sarvam.decide(state, {t: {"type": "noul", "instructions": q} for t, q in TRAITS.items()})
    probs = {t: round(float(ans.get(t, {}).get("noul", 0.0)), 3) for t in TRAITS}
    result = {"chapter": chapter, "title": ch["title"], "probabilities": probs,
              "on": [t for t, p in probs.items() if p >= TRAIT_THRESHOLD]}

    def merge(old):
        old = dict(old or {})
        old[str(chapter)] = result
        return old

    _save_key(book_id, "chapter_traits", merge)
    return result


# ---------- Decide: which blocks run here ----------

def _matches(alt: dict, genre: dict, traits_on: set[str]) -> bool:
    cats = {genre.get("primary"), genre.get("secondary")} - {None}
    if "genre" in alt and not cats & set(alt["genre"]):
        return False
    if "sub" in alt and genre.get("subgenre") not in alt["sub"]:
        return False
    if alt.get("classic") and not genre.get("classic"):
        return False
    if "traits" in alt and not set(alt["traits"]) <= traits_on:
        return False
    return True


def active_blocks(book_id: str, chapter: int) -> dict:
    genre = genre_blend(book_id)
    traits = chapter_traits(book_id, chapter)
    on = set(traits["on"])

    try:
        prof = reader_model.profile(book_id)
    except Exception:  # the reader model only reorders; lenses must still work without it
        prof = None
    matched = []
    for order, f in enumerate(FEATURES):
        if not fits_book(f["feature"], genre, on):
            continue
        for i, alt in enumerate(f["needs"]):
            if _matches(alt, genre, on):
                chapter_driven = "traits" in alt  # chapter traits add extras on top of book defaults
                strength = min((traits["probabilities"][t] for t in alt.get("traits", [])), default=1.0)
                matched.append({
                    "feature": f["feature"], "label": f["label"], "prd": f["prd"], "block": f["block"],
                    "why": (f.get("why") or [""])[min(i, len(f.get("why") or [""]) - 1)], "source": "chapter" if chapter_driven else "book",
                    "interest": 0.0,
                    "_rank": (0 if chapter_driven else 1, f["tier"], -strength, order),
                })
                score, kind = reader_model.interest_for(f["feature"], prof) if prof else (0.0, None)
                if kind:
                    m = matched[-1]
                    m.update(interest=score, why_book=m["why"], why=reader_model.WHY[kind])
                    m["_rank"] = (m["_rank"][0], -score, *m["_rank"][1:])
                else:
                    matched[-1]["_rank"] = (matched[-1]["_rank"][0], 0.0, *matched[-1]["_rank"][1:])
                break

    matched.sort(key=lambda m: m["_rank"])
    for m in matched:
        m.pop("_rank")
    # Chapter extras first, but always keep one slot for the book's top default.
    extras = [m for m in matched if m["source"] == "chapter"]
    defaults = [m for m in matched if m["source"] == "book"]
    take = min(len(extras), MAX_ACTIVE - 1) if defaults else min(len(extras), MAX_ACTIVE)
    active = extras[:take] + defaults[: MAX_ACTIVE - take]
    active.sort(key=lambda m: -m["interest"])  # stable: the reader's lenses lead, the rest keep their order
    leads = [m for name in SUB_LEADS.get(genre.get("subgenre") or "", []) for m in matched if m["feature"] == name]
    active = (leads + [m for m in active if m not in leads])[:MAX_ACTIVE]
    rest = [m for m in matched if m not in active]
    return {
        "book_id": book_id,
        "chapter": chapter,
        "genre": genre,
        "traits": traits,
        "active": active,
        "available": rest,  # also fit; the reader can switch these on
    }
