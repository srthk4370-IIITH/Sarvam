"""Page engine (PRD 6.4, roadmap R2): everything the living page needs, in one call per page.

One cached sarvam-105b call per page gives the scene, who is present and (on one page per chapter) a
pondering question. Entity spans, wisps and narration settings are worked out locally. Nothing about
people or places the reader hasn't met is returned (spoiler wall), and an AI failure still returns the
entities with a neutral scene.

Cache: data/books/<id>.page.json.
"""

from __future__ import annotations

import json
import logging
import re
import time
from collections import Counter

from app.sarvam.client import NOT_AFTER_SHORTENED
from app import brain as brain_mod, user_state
from app import fiction_core as fc
from app import reader_model, search, state, store
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

# ---------- Vocabulary the UI can rely on ----------

PLACE_KINDS = ("indoor", "outdoor", "ballroom", "study", "church", "street", "garden", "wild", "ship", "carriage", "shop")
TIMES = ("dawn", "day", "dusk", "night", "unknown")
WEATHERS = ("clear", "rain", "storm", "snow", "fog", "unknown")
SOUNDS = ("rain", "crowd", "bells", "wind", "fire", "sea", "night", "birds", "carriage", "clock", "river", "forest", "city")
MOODS = ("calm", "tense", "sad", "joyful", "mysterious", "romantic", "eerie", "grand")
# label -> (hue, warmth, intensity)
LIGHTS = {
    "candlelight": (32, 0.9, 0.45), "firelight": (20, 0.95, 0.55), "lamplight": (40, 0.75, 0.55),
    "morning light": (45, 0.65, 0.7), "daylight": (50, 0.5, 0.8), "overcast": (215, 0.3, 0.5),
    "golden hour": (34, 0.85, 0.65), "moonlight": (220, 0.15, 0.3), "ballroom gold": (42, 0.85, 0.85),
    "storm light": (230, 0.2, 0.35), "dim": (260, 0.35, 0.25),
}
MUSIC = {  # mood -> (tempo, key)
    "calm": ("slow", "major"), "tense": ("medium", "minor"), "sad": ("slow", "minor"), "joyful": ("lively", "major"),
    "mysterious": ("slow", "minor"), "romantic": ("slow", "major"), "eerie": ("slow", "minor"), "grand": ("medium", "major"),
}
# mood -> Bulbul v4 delivery (pace 0.5-2, pitch -0.5..0.5, loudness 0.1-2.5; temperature = expressiveness, default 0.6)
NARRATION = {
    "calm": (0.98, 0.0, 1.0, 0.75, "warm storyteller"),
    "tense": (1.08, -0.05, 1.15, 0.9, "urgent and gripping"),
    "sad": (0.88, -0.1, 0.9, 0.8, "soft and tender"),
    "joyful": (1.1, 0.1, 1.15, 0.95, "bright and enthusiastic"),
    "mysterious": (0.92, -0.08, 0.95, 0.85, "hushed suspense"),
    "romantic": (0.93, 0.03, 0.95, 0.85, "intimate and lilting"),
    "eerie": (0.86, -0.15, 0.9, 0.9, "low and uneasy"),
    "grand": (0.97, 0.0, 1.25, 0.85, "rich and stately"),
}


def narration_for(mood: str | None) -> dict:
    pace, pitch, loudness, temperature, style = NARRATION.get(mood or "", NARRATION["calm"])
    return {"pace": pace, "pitch": pitch, "loudness": loudness, "temperature": temperature, "style": style}


def neutral_scene(genre: str | None) -> dict:
    study = genre in ("self_help", "academic", "ideas")
    return _scene({"place": "a quiet study" if study else "", "place_kind": "study" if study else "indoor",
                   "light": "lamplight", "mood": "calm"})


def _scene(raw: dict) -> dict:
    """Validate the model's scene and derive light and music from it."""
    def pick(key: str, allowed, default: str) -> str:
        v = str(raw.get(key) or "").strip().lower()
        return v if v in allowed else default

    mood = pick("mood", MOODS, "calm")
    label = pick("light", LIGHTS, "daylight")
    hue, warmth, intensity = LIGHTS[label]
    place_kind, time_ = pick("place_kind", PLACE_KINDS, "indoor"), pick("time", TIMES, "unknown")
    if label in ("daylight", "morning light") and time_ in ("night", "dusk"):
        label = "candlelight"
        hue, warmth, intensity = LIGHTS[label]
    indoors = place_kind in ("indoor", "ballroom", "study")
    sounds = raw.get("sounds") if isinstance(raw.get("sounds"), list) else []
    kinds = [k for k in dict.fromkeys(str(x).strip().lower() for x in sounds)
             if k in SOUNDS and not (indoors and k in ("city", "river", "forest", "sea"))]
    layers = [{"kind": k, "level": level} for k, level in zip(kinds, (0.5, 0.35, 0.25))]
    tempo, key = MUSIC[mood]
    return {"place": str(raw.get("place") or "")[:60], "place_kind": place_kind, "time": time_, "weather": pick("weather", WEATHERS, "unknown"), "mood": mood,
            "light": {"hue": hue, "warmth": warmth, "intensity": intensity, "label": label},
            "sound": {"layers": layers, "music": {"mood": mood, "tempo": tempo, "key": key}}}


# ---------- Cache ----------

CACHE_VERSION = 2  # bump when the prompts or the cached shape change

def _load(book_id: str) -> dict:
    try:
        data = store.read_sidecar(book_id, "page") or {}
    except (OSError, json.JSONDecodeError):
        return {}
    return data if data.get("v") == CACHE_VERSION else {}


def _save(book_id: str, section: str, key: str, value) -> None:
    with fc.lock_for(f"page-file:{book_id}"):
        data = _load(book_id)
        data["v"] = CACHE_VERSION
        data.setdefault(section, {})[key] = value
        store.write_sidecar(book_id, "page", data)


def cached_mood(book_id: str, chapter: int, page: int) -> str | None:
    """Mood of an already-annotated page (no AI call)."""
    return ((_load(book_id).get("pages", {}).get(f"{chapter}:{page}") or {}).get("scene") or {}).get("mood")


def cached_confrontation(book_id: str, chapter: int, page: int) -> bool:
    """Did two people clash on an already-annotated page (no AI call)? Older notes only have the mood."""
    hit = _load(book_id).get("pages", {}).get(f"{chapter}:{page}") or {}
    return hit.get("confrontation", (hit.get("scene") or {}).get("mood") == "tense")


# ---------- Entities (local, no AI) ----------

def _slug(s: str) -> str:
    return re.sub(r"\W+", "-", s.lower()).strip("-")


def _known_entities(book: dict, position: int) -> list[dict]:
    """People and places met by `position`, with the names they can be matched by."""
    br = book.get("brain") or {}
    out = []
    for p in (br.get("people") or {}).values():
        if p["first_pos"] > position or p["name"].lower() in ("narrator", "the narrator"):
            continue
        names = [p["name"]]
        for a in p.get("aliases") or []:
            # "Miss Bennet" names a family; "Sir William" (start of the full name) is safe.
            if brain_mod._matchable(a) or (p["name"].startswith(a) and not a.startswith(("Mr", "Mrs", "Miss", "Lady"))):
                names.append(a)
        out.append({"id": f"person-{_slug(p['name'])}", "name": p["name"], "kind": "person", "names": names, "raw": p})
    for p in (br.get("places") or {}).values():
        if p["first_pos"] > position or p["name"].lower() in ("narrator", "the narrator"):
            continue
        name = p["name"]
        names = [name]
        if name.lower().startswith("the "):
            names += ["the " + name[4:], "The " + name[4:]]
        out.append({"id": f"place-{_slug(name)}", "name": name, "kind": "place", "names": names, "raw": p})
    return out


def _matcher(entities: list[dict]):
    owners: dict[str, list[dict]] = {}
    for e in entities:
        for n in dict.fromkeys(e["names"]):
            if len(n.strip()) > 2:
                owners.setdefault(n.strip(), []).append(e)
    lookup = {}
    for n, es in owners.items():
        exact = [e for e in es if e["name"] == n]
        if len(es) == 1 or exact:  # an alias shared by two entities is dropped
            lookup[" ".join(n.split())] = (exact or es)[0]
    if not lookup:
        return None, lookup
    alts = "|".join(r"\s+".join(map(re.escape, n.split())) for n in sorted(lookup, key=len, reverse=True))
    return re.compile(rf"(?<!\w)(?:{alts})(?!\w)"), lookup


def _spans(passages: list[dict], entities: list[dict]) -> dict[str, list[dict]]:
    """Entity id -> spans. Offsets index into the passage's sentences joined with one space."""
    rx, lookup = _matcher(entities)
    found: dict[str, list[dict]] = {}
    if rx is None:
        return found
    for p in passages:
        for m in rx.finditer(" ".join(p["sentences"])):
            e = lookup.get(" ".join(m.group(0).split()))
            if e:
                found.setdefault(e["id"], []).append({"passage_start": p["start"], "char_start": m.start(), "char_end": m.end()})
    return found


SENT_END = re.compile(NOT_AFTER_SHORTENED + r"(?<=[.!?।])[\"”’]?\s+")


def _summary(book: dict, e: dict, position: int) -> str:
    """What the reader knows so far. Brain descriptions are written from a whole chapter, so one is only used
    once that chapter is finished; before that, the first sentence of the book that names them."""
    raw = e["raw"]

    def finished(ch_index: int) -> bool:
        return position >= book["chapters"][ch_index]["end"] - 1

    if e["kind"] == "person":
        for n in reversed(raw.get("notes") or []):
            if n.get("text") and finished(n["chapter"]):
                return n["text"]
    elif raw.get("description") and finished(raw["first_chapter"]):
        return raw["description"]
    rx, _ = _matcher([e])
    # from the first story chapter: the Brain's first_chapter can be later than the first line naming them
    start = min(raw["first_chapter"], brain_mod._first_story_chapter(book))
    for p in (p for ch in book["chapters"][start:] for p in ch["passages"]):
        if p["start"] > position or rx is None:
            break
        text = " ".join(p["sentences"][: position - p["start"] + 1])
        m = rx.search(text)
        if m:
            ends = [x.end() for x in SENT_END.finditer(text)]
            a = max([x for x in ends if x <= m.start()], default=0)
            z = min([x for x in ends if x >= m.end()], default=len(text))
            quote = text[a:z].strip()
            if len(quote) > 200:
                quote = quote[:200].rsplit(" ", 1)[0] + "…"
            return "\u201c" + quote + "\u201d"
    return ""


# ---------- The one AI call per page ----------

SYSTEM = f"""You annotate one page of a book for an immersive reader. Use ONLY the page text. Never use outside knowledge of the
book and never mention anything that happens later. Return ONE flat JSON object with these keys:
"place": where the people on this page physically are, max 5 words. A place only talked about is NOT where the page happens.
  Use a proper name only if this page (or the lines just before it) names it as where they are; otherwise describe it
  plainly ("a family sitting room", "a ballroom").
"place_kind": one of {", ".join(PLACE_KINDS)}
"time": one of {", ".join(TIMES)}
"weather": one of {", ".join(WEATHERS)}
"mood": how the page FEELS to read. Choose "calm" whenever unsure.
  calm = everyday life and talk, news, visits, reflection, explanation. Example: relatives discussing a new neighbour.
  joyful = wit, teasing, comic irony, excitement, celebration. Example: a husband dryly teasing his eager wife; a lively dance.
  tense = real stakes right now: an open quarrel, a threat, danger, a painful confrontation. Example: an angry refusal to
    someone's face. NOT ordinary nagging, curiosity, gossip, suspense about news, or sharp but playful talk.
  sad = loss, grief, disappointment or loneliness that someone actually feels. Example: a farewell.
  mysterious (an unexplained secret), romantic (two people drawn to each other), eerie (fear of something uncanny) and
  grand (ceremony, vastness, a great public occasion): only when the page clearly shows it.
"light": the light a reader would imagine, one of {", ".join(LIGHTS)}. Keep the period in mind: indoors in an old story is
  usually lamplight, candlelight or firelight.
"sounds": list of 0 to 3 strings, loudest first, only sounds really heard in that place, from: {", ".join(SOUNDS)}
  (city = a town street only; clock = a quiet room; fire = a hearth; birds = gardens and mornings)
"present": names, exactly as in the people list, of people PHYSICALLY in the scene on this page: they speak, act or are
  spoken to here. Never include someone who is only talked about, remembered, expected or written of.
"speaking": every name in "present" that has a line of dialogue on this page
"confrontation": true only if two people in the scene openly quarrel, accuse, refuse or challenge each other on this page
If the page argues or explains instead of telling a scene, use place "a quiet study", place_kind "study", mood "calm"."""

PONDER_RULE = """
Also add the keys "question" and "why" about the passage marked [PAUSE HERE]. "question" is one open question about meaning or
feeling, addressed to the reader ("Would you have ...?"), max 18 words. Never trivia, never about facts, never anything that
depends on or hints at text after that passage. "why" is max 12 words on why this moment matters."""


def _pick_passage(book: dict, ch_index: int) -> int | None:
    """The chapter's most emotionally loaded passage (Prism). It only picks a number, so nothing ahead can leak."""
    cached = _load(book["id"]).get("picks", {}).get(str(ch_index))
    if cached is not None:
        return cached
    if ch_index < fc.first_story_chapter(book):
        return None
    cands = [(p["start"], " ".join(p["sentences"])) for p in book["chapters"][ch_index]["passages"]]
    cands = [(s, t) for s, t in cands if len(t) >= 100 and not t.startswith("[Illustration")]
    if len(cands) > 24:
        cands = sorted(sorted(cands, key=lambda c: -len(c[1]))[:24])
    if not cands:
        return None
    if len(cands) == 1:
        pick = cands[0][0]
    else:
        choice, _ = sarvam.choose(
            {"book": book["title"], "chapter": book["chapters"][ch_index]["title"]},
            "Which passage is the most emotionally loaded moment, the one a thoughtful reader would pause over?",
            {f"p{s}": t[:300] for s, t in cands},
        )
        pick = int(choice[1:]) if choice.startswith("p") and choice[1:].isdigit() else cands[0][0]
    _save(book["id"], "picks", str(ch_index), pick)
    return pick


def _clean_ponder(book: dict, passages: list[dict], target: int, data: dict) -> dict | None:
    """A ponder question from the model, or None if it isn't a question or fails the spoiler check."""
    question = str(data.get("question") or "").strip()
    if not question.endswith("?"):
        return None
    ponder = {"passage_start": target, "question": question[:200], "why": str(data.get("why") or "")[:120]}
    try:
        from app.companion import _spoiler_check

        read = [{"text": " ".join(p["sentences"])} for p in passages if p["start"] <= target][-4:]
        if _spoiler_check(book, target, f"{ponder['question']} {ponder['why']}", read[::-1]):
            return None
    except sarvam.SarvamError:
        return None  # unchecked questions are not shown
    return ponder


FALLBACK_SYSTEM = """A reader has reached one passage of a book. Ask them one open question about what it means or how it feels,
addressed to them ("Would you ...?" or "What would you ...?"), max 18 words. Use only the text given. Never trivia, never a
question with a factual answer, never anything about or hinting at what comes later.
Reply JSON: {"question": str, "why": str (max 12 words on why the moment matters)}"""


def _chapter_ponder(book: dict, ch_index: int) -> None:
    """The chapter got no question from its page call: ask once about its picked passage. Cached per chapter."""
    data = _load(book["id"])
    pages = data.get("pages", {})
    if str(ch_index) in data.get("ponders", {}) or any(
            v.get("ponder") for k, v in pages.items() if k.startswith(f"{ch_index}:")):
        return
    ch = book["chapters"][ch_index]
    target = data.get("picks", {}).get(str(ch_index))
    page = next((i for i, pg in enumerate(ch["pages"]) if any(ch["passages"][j]["start"] == target for j in pg)), None)
    if page is None:
        return
    # wait until the picked passage's page has been tried, or every page has
    if f"{ch_index}:{page}" not in pages and not all(f"{ch_index}:{i}" in pages for i in range(len(ch["pages"]))):
        return
    with fc.lock_for(f"ponder:{book['id']}:{ch_index}"):
        if str(ch_index) in _load(book["id"]).get("ponders", {}):
            return
        passages = fc.page_passages(book, ch_index, page)
        read = "\n".join(" ".join(p["sentences"]) for p in passages if p["start"] < target)[-2500:]
        moment = next(" ".join(p["sentences"]) for p in passages if p["start"] == target)
        ponder = None
        for extra in ("", "\nAsk only about the reader's own feelings in such a moment; name no one."):
            out = sarvam.chat_json(FALLBACK_SYSTEM + extra, f"Before it:\n{read}\n\nThe passage:\n{moment[:3000]}", max_tokens=3000)
            ponder = _clean_ponder(book, passages, target, out)
            if ponder:
                break
        _save(book["id"], "ponders", str(ch_index), ponder)


GENERIC_PLACE = {"ballroom": "a ballroom", "study": "a quiet study", "church": "a church", "street": "a street",
                 "garden": "a garden", "wild": "open country", "ship": "aboard ship", "carriage": "a carriage",
                 "shop": "a shop", "outdoor": "out of doors", "indoor": "indoors"}


def _check_place(scene: dict, text: str) -> None:
    """A named place must be named in the text the model saw."""
    proper = [w for w in re.findall(r"\b[A-Z][\w'’]*", scene["place"]) if w not in ("A", "An", "The", "In", "At")]
    if any(w.removesuffix("'s").removesuffix("’s") not in text for w in proper):
        scene["place"] = GENERIC_PLACE[scene["place_kind"]]


def _keep_place(scene: dict, before: dict | None) -> None:
    """One scene keeps its first, more specific name ("the Bennet sitting room", not later "a sitting room")."""
    if not before or before.get("place_kind") != scene["place_kind"]:
        return
    old, new = before.get("place") or "", scene["place"]
    if not old or old in GENERIC_PLACE.values() or old == new:
        return
    words = new.lower().split()
    vague = new in GENERIC_PLACE.values() or not words or (words[0] in ("a", "an") and words[-1] == old.lower().split()[-1])
    if vague:
        scene["place"] = old


SPEECH_VERBS = "said|replied|cried|asked|answered|returned|observed|continued|added|exclaimed|repeated"


def _tagged_speakers(passages: list[dict], entities: list[dict]) -> set[str]:
    """Names with a speech tag ("said Elizabeth", "Mr. Bennet replied") outside the quotes, in passages with dialogue."""
    from app import cast

    out: set[str] = set()
    carry = False
    for p in passages:
        parts, carry = cast._split_quotes(" ".join(p["sentences"]), carry)
        if not any(x["quote"] for x in parts):
            continue
        narration = " | ".join(" ".join(x["text"].split()) for x in parts if not x["quote"])
        for e in entities:
            if e["kind"] != "person":
                continue
            alts = "|".join(re.escape(n) for n in e["names"])
            if re.search(rf"(?<!\w)(?:(?:{SPEECH_VERBS})\s+(?:{alts})|(?:{alts})\s+(?:{SPEECH_VERBS}))(?!\w)", narration):
                out.add(e["name"])
    return out


def _before(book: dict, ch_index: int, page: int) -> str:
    """The previous page's text (already read)."""
    if page:
        return fc.page_text(book, ch_index, page - 1)
    if ch_index > fc.first_story_chapter(book):
        return fc.page_text(book, ch_index - 1, len(book["chapters"][ch_index - 1]["pages"]) - 1)
    return ""


def _annotate_ai(book: dict, ch_index: int, page: int) -> dict:
    """{scene, present, ponder} for a page, cached. Raises when the scene call fails."""
    book_id, key = book["id"], f"{ch_index}:{page}"
    with fc.lock_for(f"page:{book_id}:{key}"):
        cached = _load(book_id).get("pages", {}).get(key)
        if cached:
            return cached
        passages = fc.page_passages(book, ch_index, page)
        try:
            pick = _pick_passage(book, ch_index)
        except sarvam.SarvamError:
            log.warning("ponder pick failed", exc_info=True)
            pick = None
        target = pick if any(p["start"] == pick for p in passages) else None
        text = "\n".join(("[PAUSE HERE] " if p["start"] == target else "") + " ".join(p["sentences"]) for p in passages)
        met = [p["name"] for p in (book.get("brain") or {}).get("people", {}).values() if p["first_pos"] <= fc.page_end(book, ch_index, page)]
        tail = _before(book, ch_index, page)[-600:]
        data = sarvam.chat_json(SYSTEM + (PONDER_RULE if target is not None else ""),
                                f"People met so far: {', '.join(met) or '(none listed)'}\n\n"
                                f"Just before this page (context only):\n{tail}\n\nPage:\n{text[:8000]}", max_tokens=4000)
        if data.get("mood") not in MOODS:
            raise sarvam.SarvamError("sarvam-105b returned no scene.")

        def names(k: str) -> list[str]:
            return [str(n) for n in data.get(k) or [] if isinstance(n, str)] if isinstance(data.get(k), list) else []

        ponder = _clean_ponder(book, passages, target, data) if target is not None else None
        speaking = set(names("speaking"))
        scene = _scene(data)
        _check_place(scene, f"{tail}\n{text}")
        if page:
            _keep_place(scene, (_load(book_id).get("pages", {}).get(f"{ch_index}:{page - 1}") or {}).get("scene"))
        result = {"scene": scene, "ponder": ponder, "confrontation": data.get("confrontation") is True,
                  "present": [{"name": n, "speaking": n in speaking} for n in dict.fromkeys(names("present") + names("speaking"))]}
        _save(book_id, "pages", key, result)
        return result


# ---------- Presence and wisps (local) ----------

def _narration(passages: list[dict]) -> str:
    """The text outside quotation marks: someone named only inside dialogue is being talked about."""
    from app import cast

    out, carry = [], False
    for p in passages:
        parts, carry = cast._split_quotes(" ".join(p["sentences"]), carry)
        out += [x["text"] for x in parts if not x["quote"]]
    return " ".join(out)


def _present(book: dict, ch_index: int, page: int, ai: list[dict], entities: list[dict]) -> list[dict]:
    """People physically in the scene: the AI's list checked against the text, plus anyone with a speech tag."""
    people = [e for e in entities if e["kind"] == "person"]
    brain_people = [{"name": e["name"], "aliases": e["names"][1:]} for e in people]
    ids = {e["name"]: e["id"] for e in people}
    passages = fc.page_passages(book, ch_index, page)
    before = {"sentences": [_before(book, ch_index, page)]}
    seen = _spans([{"start": 0, "sentences": [_narration([before, *passages])]}], people)
    out: dict[str, bool] = {}
    for x in ai:
        name = fc.canonical(str(x["name"]), brain_people)
        if not name:
            continue
        speaking = bool(x.get("speaking"))
        if speaking or ids[name] in seen:
            out[name] = out.get(name, False) or speaking
    try:
        for name in _tagged_speakers(passages, people):
            out[name] = True
        from app import cast  # speakers the full cast already attributed on this page

        for seg in (cast._load(book["id"])["pages"].get(f"{ch_index}:{page}") or {}).get("segments", []):
            if seg.get("speaker") in ids:
                out[seg["speaker"]] = True
    except Exception:
        log.warning("speaker check failed", exc_info=True)
    return [{"id": ids[n], "name": n, "speaking": sp} for n, sp in sorted(out.items(), key=lambda kv: not kv[1])][:5]


RETURN_GAP = 120  # sentences without a mention before someone "returns"
DARK = {"tense", "sad", "eerie", "mysterious"}
STOP = set("what when where which that this with from will would could should does have they them their there about into "
           "been being were your just more than then some very much also because after before mean why how who ever never".split())


def _clipped(passages: list[dict], position: int) -> list[dict]:
    """This page's sentences as far as `position` (spoiler wall)."""
    out = [{"start": p["start"], "sentences": p["sentences"][: max(position - p["start"] + 1, 0)]} for p in passages]
    return [p for p in out if p["sentences"]]


def _clue_wisp(book: dict, ch_index: int, page: int, position: int, passages: list[dict], names: set[str]) -> dict | None:
    """Mysteries: a passage repeats the words of a clue the reader pinned earlier (each clue points out one page)."""
    genre = book.get("genre") or {}
    if "mystery_thriller" not in (genre.get("subgenre"), genre.get("secondary")) or not passages:
        return None
    here = f"{ch_index}:{page}"
    shown = _load(book["id"]).get("clue_pages", {})
    texts = {p["start"]: set(search._tokens(" ".join(p["sentences"]))) for p in passages}
    for clue in reversed(fc.side_load(book["id"]).get("clues", [])):
        if clue.get("position", 0) >= passages[0]["start"] or shown.get(clue["id"], here) != here:
            continue
        words = search._tokens(f"{clue.get('text') or ''} {clue.get('quote') or ''}")
        terms = {t for t in words if len(t) > 3 and t not in STOP} - names
        anchor = max(texts, key=lambda s: len(terms & texts[s]))
        if len(terms & texts[anchor]) >= 2:
            _save(book["id"], "clue_pages", clue["id"], here)
            return {"kind": "clue", "text": "This passage brushes against a clue you pinned.", "anchor_passage": anchor,
                    "action": f"open_clue:{clue['id']}"}
    return None


# Common words that make two sentences look alike without echoing each other.
PLAIN = STOP | set("""said say says mrs miss sir lady colonel little great good well never ever must might shall being
    nothing something anything every other another first last long time day know knew think thought make made come came
    went going see saw seen give gave take took upon without within much many such only even still quite really soon
    young dear man woman sister brother mother father family room house may can one two own same any all too out her him
    our your their its myself himself herself cannot indeed however though although till until again away back down over
    yet now here there very more most some no""".split())
NOT_STORY = re.compile(r"illustration|copyright|[\[\]]", re.I)  # captions and credits are not lines of the book
_sentences: dict[tuple, list] = {}  # book text never changes: (position, chapter, sentence, distinctive words)


def _distinct(sentence: str, names: set[str]) -> set[str]:
    return {t for t in search._tokens(sentence) if len(t) > 3 and t not in PLAIN and t not in names}


def _sentence_index(book: dict) -> list:
    key = (book["id"], book.get("total_positions"))
    if key not in _sentences:
        _sentences[key] = [(pos, c["index"], s, frozenset(_distinct(s, set())))
                           for c in book["chapters"][fc.first_story_chapter(book) :] for pos, s in fc.sentences(c) if not NOT_STORY.search(s)]
    return _sentences[key]


def _quote(sentence: str, shared: set[str], limit: int = 12) -> str:
    """The stretch of at most `limit` words holding the most shared words, exactly as written."""
    words = list(re.finditer(r"\S+", sentence))
    hits = [bool(shared & set(search._tokens(w.group()))) for w in words]
    best = max(range(max(len(words) - limit, 0) + 1), key=lambda i: sum(hits[i : i + limit]))
    window = words[best : best + limit]
    cut = sentence[window[0].start() : window[-1].end()]
    return ("…" if best else "") + cut.strip("\"“”‘’_ ") + ("…" if best + limit < len(words) else "")


def _echo_wisp(book: dict, ch_index: int, page: int, position: int, passages: list[dict], names: set[str]) -> dict | None:
    """A sentence here closely repeats the distinctive words of one from an earlier chapter."""
    if not passages:
        return None
    # only earlier chapters are looked at, including when counting how rare a word is
    start = book["chapters"][ch_index]["start"]
    earlier = [(pos, ch, s, t - names) for pos, ch, s, t in _sentence_index(book) if pos < start and pos <= position]
    df = Counter(w for x in earlier for w in x[3])
    where: dict[str, list[int]] = {}
    for i, x in enumerate(earlier):
        for w in x[3]:
            if df[w] <= 12:
                where.setdefault(w, []).append(i)
    best = None
    for p in passages:
        for sentence in p["sentences"]:
            if NOT_STORY.search(sentence):
                continue
            here = _distinct(sentence, names)
            if len(here) < 3:
                continue
            for i in {i for w in here for i in where.get(w, [])}:
                _, ch, old, words = earlier[i]
                shared = here & words
                rare = sum(df[w] <= 12 for w in shared)
                score = len(shared) / max(min(len(here), len(words)), 1)
                if len(shared) >= 3 and rare >= 2 and score >= 0.5 and (best is None or (len(shared), score) > best[0]):
                    best = ((len(shared), score), p["start"], earlier[i], shared)
    if not best:
        return None
    _, anchor, (pos, ch, old, _words), shared = best
    title = re.sub(r"^chapter\b", "Chapter", book["chapters"][ch]["title"].strip(" .]"), flags=re.I)
    return {"kind": "echo", "text": f"An echo from {title}: “{_quote(old, shared)}”", "anchor_passage": anchor,
            "action": f"jump:{pos}"}


def _word_wisp(book: dict, ch_index: int, page: int, position: int, passages: list[dict], names: set[str]) -> dict | None:
    """A word the reader kept turns up again, or an old word the world pass found on this page. Once per word."""
    if not passages:
        return None
    side = fc.side_load(book["id"])  # read only: never starts a world pass (that costs a model call)
    start, here = passages[0]["start"], f"{ch_index}:{page}"
    shown = _load(book["id"]).get("word_pages", {})
    kept = [(i["front"], f"‘{i['front']}’, a word you kept, is here again: {i['back'].rstrip('.')}.")
            for i in reversed(side.get("memory_items", []))
            if i.get("kind") == "word" and i.get("source_position", position) < start]
    old = [(w["word"], f"‘{w['word']}’ meant “{w['meaning'].rstrip('.')}” then.")
           for w in ((side.get("world") or {}).get(str(ch_index)) or {}).get("old_words", [])
           if w.get("meaning") and start <= w.get("pos", -1) <= position]
    for word, text in kept + old:
        key = word.lower()
        if shown.get(key, here) != here or key in names:
            continue
        rx = re.compile(rf"(?<!\w){re.escape(word)}(?!\w)", re.I)
        anchor = next((p["start"] for p in passages if rx.search(" ".join(p["sentences"]))), None)
        if anchor is not None:
            _save(book["id"], "word_pages", key, here)
            return {"kind": "word", "text": text, "anchor_passage": anchor, "action": f"open_word:{word}"}
    return None


def _wisp(book: dict, ch_index: int, page: int, position: int, passages: list[dict], entities: list[dict],
          spans: dict, mood: str | None) -> dict | None:
    """At most one thing worth noticing on this page. Never says what happens.

    Order: a pinned question, someone's return, a pinned clue, an echo, a word, the mood."""
    try:
        profile = reader_model.profile(book["id"])
    except Exception:
        log.warning("reader profile unavailable", exc_info=True)
        profile = {}
    if profile.get("prompt_appetite", 1.0) < 0.25:
        return None  # this reader lets wisps pass
    favourites = profile.get("favourite_people") or []
    curious = set().union(*(reader_model.terms(q) for q in profile.get("open_curiosities") or []), set())
    start = passages[0]["start"]
    # 1. an open pin of the reader's shares words with a passage here (each pin points out one page only)
    texts = {p["start"]: set(search._tokens(" ".join(p["sentences"]))) for p in passages}
    names = {t for e in entities for n in e["names"] for t in search._tokens(n)}
    here = f"{ch_index}:{page}"
    shown = _load(book["id"]).get("pin_pages", {})
    pins = reversed(state.load(book["id"]).get("pins", []))  # newest first, then what the reader is curious about
    for pin in sorted(pins, key=lambda x: -len(curious & reader_model.terms(x.get("question", "")))):
        if pin.get("position", 0) >= start or shown.get(pin["id"], here) != here:
            continue
        if pin.get("answer_position") is not None and pin["answer_position"] < start:
            continue
        terms = {t for t in search._tokens(pin.get("question", "")) if len(t) > 3 and t not in STOP}
        anchor = max(texts, key=lambda s: len(terms & texts[s]))
        if len(terms & texts[anchor]) >= 2 and terms & texts[anchor] - names:
            _save(book["id"], "pin_pages", pin["id"], here)
            return {"kind": "pin_near", "text": "This page touches a question you pinned.", "anchor_passage": anchor,
                    "action": f"open_pin:{pin['id']}"}
    # 2. someone comes back after a long gap
    for e in sorted(entities, key=lambda x: favourites.index(x["name"]) if x["name"] in favourites else len(favourites)):
        if e["kind"] != "person" or e["id"] not in spans:
            continue
        rx, _ = _matcher([e])
        last = None
        for c in reversed(book["chapters"][fc.first_story_chapter(book) : ch_index + 1]):
            for p in reversed(c["passages"]):
                if p["start"] < start and rx.search(" ".join(p["sentences"])):
                    last = (p["start"], c["index"])
                    break
            if last:
                break
        if last and start - last[0] >= RETURN_GAP and last[1] < ch_index:
            gap = ch_index - last[1]
            return {"kind": "return", "text": f"{e['name']} is back, after {gap} chapter{'s' if gap > 1 else ''} away.",
                    "anchor_passage": spans[e["id"]][0]["passage_start"], "action": f"open_presence:{e['id']}"}
    # 3-5. a pinned clue, an echo of an earlier line, a word (all local; only text up to `position`)
    read = _clipped(passages, position)
    for finder in (_clue_wisp, _echo_wisp, _word_wisp):
        try:
            found = finder(book, ch_index, page, position, read, names)
        except Exception:
            log.warning("%s failed", finder.__name__, exc_info=True)
            continue
        if found:
            return found
    # 6. the mood turns
    if mood:
        prev = cached_mood(book["id"], ch_index, page - 1) if page else (
            cached_mood(book["id"], ch_index - 1, len(book["chapters"][ch_index - 1]["pages"]) - 1) if ch_index else None)
        if prev and prev != mood and (prev in DARK) != (mood in DARK):
            return {"kind": "mood_shift", "text": f"The air changes: {prev} turns {mood}.", "anchor_passage": start, "action": "none"}
    return None


# ---------- The endpoint ----------

MEMO_SECONDS, MEMO_SIZE = 300, 256
_memo: dict[tuple, tuple] = {}  # (book, chapter, page, position, user) -> (revision, expires, response)
_page_ends: dict[tuple, int] = {}

def annotations(book_id: str, chapter: int, page: int = 0, position: int | None = None) -> dict:
    """Memoised until the reader's pins, clues, words or tags change (or the book's Brain grows)."""
    end = _page_ends.get((book_id, chapter, page))  # book text never changes
    if end is None:
        book = store.get_book(book_id) if book_id.isalnum() else None
        if book is None:
            raise KeyError(book_id)
        end = _page_ends[(book_id, chapter, page)] = fc.page_end(book, chapter, page)
    position = end if position is None else position
    key = (book_id, chapter, page, position, user_state.current())
    with fc.lock_for(f"annotations:{book_id}:{chapter}:{page}"):
        revision = store.revision(book_id)
        hit = _memo.get(key)
        if hit and hit[0] == revision and hit[1] > time.monotonic():
            return hit[2]
        out = _build(book_id, chapter, page, position)
        if "error" not in out:
            while len(_memo) >= MEMO_SIZE:
                _memo.pop(next(iter(_memo)), None)
            _memo[key] = (revision, time.monotonic() + MEMO_SECONDS, out)
        return out


def prefetch(book_id: str, chapter: int, page: int, position: int | None = None) -> None:
    """Warm a page before the reader turns to it (runs in the background; failures only logged)."""
    try:
        annotations(book_id, chapter, page, position)
    except Exception:
        log.warning("prefetch failed", exc_info=True)


def _build(book_id: str, chapter: int, page: int, position: int) -> dict:
    book = store.get_book(book_id) if book_id.isalnum() else None
    if book is None:
        raise KeyError(book_id)
    passages = fc.page_passages(book, chapter, page)  # LookupError for a bad chapter/page
    genre = (book.get("genre") or {}).get("primary")
    error = None
    try:
        ai = _annotate_ai(book, chapter, page)
    except Exception as e:  # the page must still come alive
        log.warning("page annotation failed", exc_info=True)
        ai = {"scene": neutral_scene(genre), "present": [], "ponder": None}
        error = "Sarvam credits have run out." if isinstance(e, sarvam.CreditsExhausted) else "Scene not available right now."
    ponder = ai["ponder"]
    if not error:
        try:
            _chapter_ponder(book, chapter)
            extra = _load(book_id).get("ponders", {}).get(str(chapter))
            if not ponder and extra and any(p["start"] == extra["passage_start"] for p in passages):
                ponder = extra
        except Exception:
            log.warning("chapter ponder failed", exc_info=True)
    brain_mod.ensure_ahead(book_id, chapter)  # entities fill in as the Brain catches up (background)

    entities = _known_entities(book, position)
    spans = _spans(passages, entities)
    scene = ai["scene"]
    try:
        wisp = _wisp(book, chapter, page, position, passages, entities, spans, None if error else scene["mood"])
    except Exception:
        log.warning("wisp failed", exc_info=True)
        wisp = None
    try:  # RD3 first impressions: which characters to offer a one-word tag on
        from app import genre_pieces

        flagged = genre_pieces.impression_flags(book, chapter, page, [e for e in entities if e["id"] in spans])
    except Exception:
        log.warning("impression flags failed", exc_info=True)
        flagged = set()
    n = narration_for(scene["mood"])
    out = {
        "scene": scene,
        "entities": [{"id": e["id"], "name": e["name"], "kind": e["kind"], "spans": spans[e["id"]],
                      "summary_so_far": _summary(book, e, position), "can_talk": e["kind"] == "person",
                      "impression_prompt": e["id"] in flagged}
                     for e in entities if e["id"] in spans],
        "present": _present(book, chapter, page, ai["present"], entities),
        "ponder": ponder,
        "wisp": wisp,
        "narration": {k: n[k] for k in ("pace", "pitch", "loudness", "style")},
    }
    if error:
        out["error"] = error
    return out
