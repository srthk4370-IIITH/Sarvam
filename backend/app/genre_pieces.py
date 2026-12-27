"""Genre pieces (PRD 7.3 RD3, 7.6 A6, 7.7 I5, 7.8a EP1/EP2).

Spoiler wall: every call takes the reader's position (or a page they are on). Text handed to a model is
either cut at that position, or (EP1 only, one call per chapter) filtered afterwards so that nothing
anchored or named beyond the position is returned.

Reader-made things and cached model results live in the book's "genre" sidecar.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import re
import time

from app import brain as brain_mod
from app import fiction_core as fc
from app import search, store
from app import study as S
from app.nonfiction_core import page_bounds
from app.sarvam import client as sarvam
from app.sarvam import models

log = logging.getLogger(__name__)


# ---------- Sidecar ----------

def _load(book_id: str) -> dict:
    try:
        return store.read_sidecar(book_id, "genre") or {}
    except json.JSONDecodeError:
        return {}


def _update(book_id: str, fn):
    with fc.lock_for(f"genre-file:{book_id}"):
        data = _load(book_id)
        result = fn(data)
        store.write_sidecar(book_id, "genre", data)
        return result


def _book(book_id: str) -> dict:
    if not book_id.isalnum():
        raise KeyError(book_id)
    return fc.book(book_id)


def _clamp(b: dict, position: int) -> int:
    return max(0, min(position, b["total_positions"] - 1))


def _norm(s: str) -> str:
    return fc._norm(s or "")


def _has(haystack: str, needle: str) -> bool:
    """`needle` appears in `haystack` as whole words (both normalised)."""
    n = _norm(needle)
    return bool(n) and f" {n} " in f" {_norm(haystack)} "


# ======================================================================
# RD3 First impressions
# ======================================================================

def _people(book_id: str, position: int) -> list[dict]:
    return brain_mod.view(book_id, position)["people"]


def _character(book_id: str, name: str, position: int) -> str:
    found = fc.canonical(name, _people(book_id, position))
    if not found:
        raise LookupError("You haven't met this character yet.")
    return found


def _clean_word(word: str) -> str:
    w = " ".join((word or "").split()).strip(" .,!?\"'")
    if not w or len(w) > 30 or len(w.split()) > 2:
        raise ValueError("Give one word.")
    return w


def save_impression(book_id: str, character: str, word: str, position: int) -> dict:
    """The first word stays: it is the *first* impression. Later changes go through revisit."""
    b = _book(book_id)
    position = _clamp(b, position)
    name = _character(book_id, character, position)
    word = _clean_word(word)

    def fn(d):
        entry = d.setdefault("impressions", {}).setdefault(
            name, {"word": word, "position": position, "chapter": fc.chapter_of(b, position), "at": time.time()})
        return {"character": name, **entry}

    return _update(book_id, fn)


TURN_SYSTEM = """A reader noted a one-word first impression of a character. Below are numbered events from the chapters they have
finished since. Use ONLY these events; never use outside knowledge of the book. We want the first moment worth asking the
reader "is that still your word?": an event where this character does something that cuts against or complicates the word,
shows a side of themselves not seen before, or does the opposite of what they said or led others to expect (for example,
secretly doing what they had refused to do, insulting someone, or admitting a feeling). Events where the character is merely
present, visits, or is talked about do not count.
Return JSON: {"turn": <number of the FIRST such event, or 0 if there is none>}"""


def _turning_point(b: dict, name: str, entry: dict, position: int) -> dict | None:
    br = b.get("brain") or {}
    person = next((p for p in (br.get("people") or {}).values() if p["name"] == name), None)
    names = [name] + [a for a in (person or {}).get("aliases") or [] if brain_mod._matchable(a)]
    first = name.split()[0]
    if first.rstrip(".").lower() not in brain_mod._TITLES:
        names.append(first)
    events = [e for e in br.get("events") or []
              if entry["position"] < e["pos"] <= position and any(_has(e["summary"], n) for n in names)]
    if not events:
        return None
    listed = "\n".join(f"{i}. (chapter {e['chapter']}) {e['summary']}" for i, e in enumerate(events[:30], 1))
    data = sarvam.chat_json(TURN_SYSTEM, f"Character: {name}\nFirst impression: {entry['word']}\n\nEvents:\n{listed}",
                            max_tokens=3000)
    try:
        i = int(data.get("turn") or 0)
    except (TypeError, ValueError):
        return None
    if not 1 <= i <= len(events[:30]):
        return None
    e = events[:30][i - 1]
    return {"chapter": e["chapter"], "position": e["pos"], "what": e["summary"]}


def impressions(book_id: str, position: int) -> dict:
    """Each tagged character: your word, when, and a revisit prompt once a turning point has passed."""
    b = _book(book_id)
    position = _clamp(b, position)
    out = []
    for name, entry in _load(book_id).get("impressions", {}).items():
        if entry["position"] > position:
            continue
        turn = entry.get("turn")
        if not turn:
            with fc.lock_for(f"turn:{book_id}:{name}"):
                try:
                    turn = _turning_point(b, name, entry, position)
                except sarvam.CreditsExhausted:
                    raise
                except sarvam.SarvamError:
                    log.warning("turning point check failed", exc_info=True)
                    turn = None
                if turn:
                    _update(book_id, lambda d: d["impressions"][name].update(turn=turn))
        visible = turn if turn and turn["position"] <= position else None
        revisit = entry.get("revisit")
        if revisit and revisit["position"] > position:
            revisit = None
        out.append({"character": name, "word": entry["word"], "position": entry["position"], "chapter": entry["chapter"],
                    "at": entry["at"], "turning_point": visible, "revisited": revisit,
                    "revisit": {"prompt": f"You said \u201c{entry['word']}\u201d. Still?"} if visible and not revisit else None})
    return {"position": position, "impressions": sorted(out, key=lambda x: x["position"])}


def revisit(book_id: str, character: str, still: bool, new_word: str | None, position: int) -> dict:
    b = _book(book_id)
    position = _clamp(b, position)
    name = _character(book_id, character, position)
    word = None if still else _clean_word(new_word or "")

    def fn(d):
        entry = d.get("impressions", {}).get(name)
        if not entry:
            raise LookupError("No first impression for this character yet.")
        entry["revisit"] = {"still": still, "new_word": word, "position": position, "at": time.time()}
        return {"character": name, "word": entry["word"], **entry["revisit"]}

    return _update(book_id, fn)


FIRST_SCENES = 2  # pages naming the character, counted from their first


def impression_flags(b: dict, chapter: int, page: int, entities: list[dict]) -> set[str]:
    """Entity ids (from page_engine) to offer a first-impression tag on. Local, no AI call.

    `entities` are page_engine._known_entities that appear on this page.
    """
    from app.page_engine import _matcher

    if (b.get("genre") or {}).get("primary", "fiction") not in ("fiction", "children"):
        return set()
    tagged = _load(b["id"]).get("impressions", {})
    out = set()
    for e in entities:
        if e["kind"] != "person" or e["name"] in tagged:
            continue
        start = e["raw"]["first_chapter"]
        if chapter - start > 3:  # long past their first scenes
            continue
        rx, _ = _matcher([e])
        if rx is None:
            continue
        seen = 0
        for ch in b["chapters"][start : chapter + 1]:
            for i in range(len(ch["pages"])):
                if (ch["index"], i) >= (chapter, page):
                    break
                seen += any(rx.search(" ".join(ch["passages"][j]["sentences"])) for j in ch["pages"][i])
        if seen < FIRST_SCENES:
            out.add(e["id"])
    return out


# ======================================================================
# A6 Shaky map
# ======================================================================

MIN_PAGES = 3  # delayed self-test: this many pages past the concept ...
MIN_MINUTES = 10  # ... or this long since the reader first saw it on the map
NEW_CHAPTERS_PER_CALL = 3

CONCEPT_SYSTEM = """You list the key ideas and terms of ONE part of a book, for a reader who will later explain them in their own words.
Use ONLY the text given (lines numbered [position]). Never use outside knowledge of the book or anything later.
Choose ideas the text itself explains or argues, not names of people or places. "term": 1 to 4 words. "quote": an exact phrase
of 5 to 20 words copied from the text where the idea is introduced. At most 5.
Return JSON: {"concepts": [{"term": str, "quote": str}]}"""


def _chapter_concepts(b: dict, ch: dict) -> list[dict]:
    key = str(ch["index"])
    with fc.lock_for(f"concepts:{b['id']}:{key}"):
        cached = _load(b["id"]).get("concepts", {}).get(key)
        if cached is not None:
            return cached
        sents = S.sentences(b, ch["end"] - 1, ch["index"])
        data = S.llm(CONCEPT_SYSTEM, f"Book: {b['title']}\nPart: {ch['title']}\n\n{S.numbered(sents, 20000)}", max_tokens=5000)
        out = []
        for c in data.get("concepts") or []:
            if not isinstance(c, dict) or not str(c.get("term") or "").strip():
                continue
            term = str(c["term"]).strip()[:60]
            g = S.ground(c.get("quote"), sents)
            named = next((s["pos"] for s in sents if _has(s["text"], term)), None)
            if not g and named is None:
                continue  # not in the text: never shown
            # the later of the two, so neither the term nor its quote can appear early
            pos = max(x for x in (named, g["position"] if g else None) if x is not None)
            out.append({"concept": term, "position": pos, "chapter": ch["index"], "quote": g["text"] if g else None})
        _update(b["id"], lambda d: d.setdefault("concepts", {}).__setitem__(key, out))
        return out


def _concepts(b: dict, position: int) -> tuple[list[dict], list[int]]:
    """Concepts introduced by `position`, plus chapters still to be extracted (done a few per call)."""
    first = fc.first_story_chapter(b)
    reached = [c for c in b["chapters"] if c["index"] >= first and c["start"] <= position and c["passages"]]
    done = _load(b["id"]).get("concepts", {})
    todo = [c for c in reached if str(c["index"]) not in done]
    for ch in todo[-NEW_CHAPTERS_PER_CALL:]:  # the latest first: that is where the reader is
        _chapter_concepts(b, ch)
    done = _load(b["id"]).get("concepts", {})
    seen, out = set(), []
    for ch in reached:
        for c in done.get(str(ch["index"]), []):
            if c["position"] <= position and _norm(c["concept"]) not in seen:
                seen.add(_norm(c["concept"]))
                out.append(c)
    return out, [c["index"] for c in reached if str(c["index"]) not in done]


def _page_no(b: dict, position: int, bounds: list) -> int:
    return next((i for i, (_, end) in enumerate(bounds) if position < end), len(bounds) - 1)


def _state(c: dict, record: dict | None, position: int, b: dict, bounds: list) -> str:
    if record and record.get("result") and record["result"]["position"] <= position:
        return record["result"]["state"]
    # still on the page that introduces it: not yet "read but untested"
    return "unseen" if _page_no(b, c["position"], bounds) >= _page_no(b, position, bounds) else "read"


def shaky_map(book_id: str, position: int) -> dict:
    b = _book(book_id)
    position = _clamp(b, position)
    concepts, pending = _concepts(b, position)
    bounds = page_bounds(b)
    now = time.time()

    def fn(d):
        recs = d.setdefault("shaky", {})
        out = []
        for c in concepts:
            r = recs.setdefault(c["concept"], {"seen_at": now})
            state = _state(c, r, position, b, bounds)
            res = r.get("result") if state in ("explained", "confident_miss") or r.get("result") else None
            out.append({"concept": c["concept"], "state": state, "chapter": c["chapter"], "position": c["position"],
                        "quote": c["quote"], "tries": r.get("tries", 0),
                        "grew": bool(res and res["state"] == "explained" and r.get("missed_before"))})
        return out

    return {"position": position, "concepts": _update(book_id, fn), "pending_chapters": pending}


GRADE_SYSTEM = """A reader explains an idea from a book in their own words. Judge ONLY against the passages given, which are all from
pages they have read. Never use outside knowledge of the book or the subject. Plain, simple wording and their own examples
are fine; what matters is whether the CORE of the idea, as these passages put it, is there.
Return JSON: {"core": true | false,
"got": str (one warm sentence to the reader on what their explanation captures; "" if nothing),
"missing": str (one gentle question pointing them at what to look at again, WITHOUT giving the answer away; "" if core is true),
"quote": str (an exact phrase of 5-20 words copied from the passages that they should look at)}
Never give a mark, score or grade."""


def explain_concept(book_id: str, concept: str, text: str, position: int, confidence: str = "medium",
                    language: str = "en-IN") -> dict:
    b = _book(book_id)
    position = _clamp(b, position)
    concepts, _ = _concepts(b, position)
    c = next((x for x in concepts if _norm(x["concept"]) == _norm(concept)), None)
    if c is None:
        raise LookupError("That idea isn't on your map yet.")
    bounds = page_bounds(b)
    rec = _load(book_id).get("shaky", {}).get(c["concept"], {})
    pages = _page_no(b, position, bounds) - _page_no(b, c["position"], bounds)
    minutes = (time.time() - rec.get("seen_at", time.time())) / 60
    if pages < MIN_PAGES and minutes < MIN_MINUTES:
        return {"too_soon": True, "concept": c["concept"],
                "come_back_after": {"pages": MIN_PAGES - max(pages, 0), "minutes": max(1, round(MIN_MINUTES - minutes))}}

    own = S.sentences(b, min(position, c["position"] + 8), start=max(0, c["position"] - 4))
    hits = S.author_search(b, position, c["concept"], k=4)
    sents = list({s["pos"]: s for h in hits for s in S.passage_window(b, h["position"], before=3) if s["pos"] <= position}.values())
    sents = sorted({s["pos"]: s for s in [*own, *sents]}.values(), key=lambda s: s["pos"])
    data = S.llm(GRADE_SYSTEM + S.lang_rule(language),
                 f"Idea: {c['concept']}\n\nPassages:\n{S.numbered(sents, 14000)}\n\nThe reader's explanation:\n{text[:2000]}",
                 max_tokens=4000)
    if not isinstance(data.get("core"), bool):
        raise sarvam.SarvamError("Couldn't check that just now. Try again.")
    core = data["core"]
    state = "explained" if core else ("confident_miss" if confidence == "high" else "read")
    got, missing = str(data.get("got") or "")[:300], "" if core else str(data.get("missing") or "")[:300]
    if fc.leaks([" ".join(s["text"] for s in sents)], f"{got} {missing}".strip(), b["title"]):
        got, missing = "", "" if core else "Have another look at the line below."
    g = S.ground(data.get("quote"), sents)

    def fn(d):
        r = d.setdefault("shaky", {}).setdefault(c["concept"], {"seen_at": time.time()})
        if r.get("result") and r["result"]["state"] != "explained":
            r["missed_before"] = True
        r["tries"] = r.get("tries", 0) + 1
        r["result"] = {"state": state, "position": position, "confidence": confidence, "said": text[:2000], "at": time.time()}
        return bool(core and r.get("missed_before"))

    grew = _update(book_id, fn)
    return {"too_soon": False, "concept": c["concept"], "state": state, "got": got, "missing": missing,
            "source": g, "grew": grew}


# ======================================================================
# I5 The other voice
# ======================================================================

VOICES = ("author", "opponent", "quoted_other")
PRETESTS = 3
QUESTION = "Who is speaking here: the author or the one they will answer?"

VOICE_SYSTEM = """Below is a passage from a book of ideas, sentence by sentence. Which sentences state a view held by people other
than the author (what "men say", what "you will say", what an objector would ask, a quoted opinion), as opposed to the author's
own voice? Use only the text given. Answer with JSON only: {"other": [{"n": sentence number, "kind": "opponent" if the author
corrects, answers or disagrees with it, "quoted_other" if the author quotes it approvingly or as material}]}
An empty list if every sentence is the author's own."""


def _ask_json(system: str, user: str, key: str, json_mode: bool, max_tokens: int = 12000) -> list:
    """One 105B call whose answer must hold a list under `key` (asked twice before giving up). Callers cache."""
    for _ in range(2):
        msg = sarvam.chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                          max_tokens=max_tokens, json_mode=json_mode, temperature=0.2)
        data = sarvam.parse_json(msg.content)
        if isinstance(data.get(key), list):
            return [x for x in data[key] if isinstance(x, dict)]
    raise sarvam.SarvamError("Couldn't read that page just now. Try again.")


def _page_voices(b: dict, chapter: int, page: int) -> list[dict]:
    key = f"{chapter}:{page}"
    with fc.lock_for(f"voices:{b['id']}:{key}"):
        cached = _load(b["id"]).get("voices", {}).get(key)
        if cached is not None:
            return cached
        passages = fc.page_passages(b, chapter, page)
        sents = [t for p in passages for t in p["sentences"]]
        user = "\n".join(f"{i}. {t}" for i, t in enumerate(sents, 1))
        kinds = {x["n"]: x.get("kind") for x in _ask_json(VOICE_SYSTEM, user[:14000], "other", json_mode=False)
                 if isinstance(x.get("n"), int) and x.get("kind") in VOICES[1:]}
        out, n = [], 0
        for p in passages:
            roles = [kinds.get(n + i, "author") for i in range(1, len(p["sentences"]) + 1)]
            n += len(p["sentences"])
            if any(r != "author" for r in roles):  # does the author answer this voice, or lean on it?
                kind, _ = sarvam.choose(
                    {"passage_and_what_follows_on_the_page": " ".join(sents[n - len(p["sentences"]):])[:4000],
                     "other_voice": " ".join(t for t, r in zip(p["sentences"], roles) if r != "author")[:2000]},
                    "How does the author treat the view in other_voice?",
                    {"opponent": "The author does not accept it as the whole truth: they are examining it, will answer it, correct it "
                                 "or go beyond it. A popular opinion introduced as what people usually think or say is this.",
                     "quoted_other": "The author plainly endorses it, or cites it as support or as an example to follow"})
                roles = [kind if r != "author" and kind in VOICES[1:] else r for r in roles]
            voice = next((v for v in VOICES[1:] if v in roles), "author")
            evidence = " ".join(t for t, r in zip(p["sentences"], roles) if r == voice) if voice != "author" else None
            out.append({"passage_start": p["start"], "voice": voice, "evidence": evidence, "roles": roles})
        _update(b["id"], lambda d: d.setdefault("voices", {}).__setitem__(key, out))
        return out


def _public(label: dict) -> dict:
    return {k: label[k] for k in ("passage_start", "voice", "evidence")}


def other_voice(book_id: str, chapter: int, page: int) -> dict:
    """Labels for one page. While the reader is new to this, one other-voice passage is asked, not told."""
    b = _book(book_id)
    fc.page_passages(b, chapter, page)
    labels = _page_voices(b, chapter, page)
    answered = _load(book_id).get("voice_answers", {})
    pretest = None
    if len(answered) < PRETESTS:
        target = next((x for x in labels if x["voice"] != "author" and str(x["passage_start"]) not in answered), None)
        if target:
            pretest = {"passage_start": target["passage_start"], "question": QUESTION, "options": ["author", "other"]}
    voices = [{"passage_start": x["passage_start"], "voice": None, "evidence": None}
              if pretest and x["passage_start"] == pretest["passage_start"] else x for x in map(_public, labels)]
    return {"chapter": chapter, "page": page, "voices": voices, "pretest": pretest}


def answer_other_voice(book_id: str, chapter: int, page: int, passage_start: int, guess: str) -> dict:
    b = _book(book_id)
    fc.page_passages(b, chapter, page)
    label = next((x for x in _page_voices(b, chapter, page) if x["passage_start"] == passage_start), None)
    if label is None:
        raise LookupError("That passage isn't on this page.")
    correct = (guess == "author") == (label["voice"] == "author")
    _update(book_id, lambda d: d.setdefault("voice_answers", {}).setdefault(
        str(passage_start), {"guess": guess, "correct": correct, "at": time.time()}))
    return {"correct": correct, **_public(label)}


def _second_voice(language: str) -> str:
    pools = fc.pool_voices(language)
    narrator = models.NARRATOR_VOICES[language]
    from app import cast

    female = narrator in cast.VOICE_POOLS.get(language, {}).get("female", [])
    order = ("male", "female") if female else ("female", "male")
    return next((pools[k][0] for k in order if pools.get(k)), narrator)


def _voice_parts(sentences: list[str], roles: list[str]) -> list[tuple[str, str]]:
    """(role, text) runs of a passage: only the voiced sentences get the label, the answer stays the author's."""
    runs: list[list[str]] = []
    for text, role in zip(sentences, roles):
        if runs and runs[-1][0] == role:
            runs[-1][1] += " " + text
        else:
            runs.append([role, text])
    out = [(r, re.sub(r"\s+", " ", t.replace("_", "")).strip()) for r, t in runs]
    return [(r, t) for r, t in out if re.search(r"\w", t)]


def other_voice_audio(book_id: str, chapter: int, page: int, language: str | None = None, pace: float = 1.0) -> dict:
    """The page read aloud: the narrator for the author, a second voice for the opponent's words."""
    b = _book(book_id)
    source = b.get("language", "en-IN")
    language = language or source
    fc.check_language(language)
    passages = fc.page_passages(b, chapter, page)
    labels = {x["passage_start"]: x for x in _page_voices(b, chapter, page)}
    other = _second_voice(language)
    clips = []
    for p in passages:
        roles = (labels.get(p["start"]) or {}).get("roles") or ["author"] * len(p["sentences"])
        for role, text in _voice_parts(p["sentences"], roles):
            voice = other if role == "opponent" else models.NARRATOR_VOICES[language]
            if language != source:
                text = sarvam.translate(text, language, source)
            for chunk in sarvam.split_text(text, 1500):
                for audio in fc.tts(chunk, language, voice, pace):
                    clips.append({"passage_start": p["start"], "role": role, "voice": voice, "text": chunk, "audio": audio})
    return {"chapter": chapter, "page": page, "language": language, "clips": clips}


# ======================================================================
# EP1 Who is telling this
# ======================================================================

FRAME_SYSTEM = """Find the narrators in this text: who is telling a story or account to whom? A later teller may pass on what an earlier
teller said, so tellers nest. Ordinary dialogue between characters, or plain narration with nobody telling anybody, does not
count. Use only the text given. List, in the order they appear, every point where a new telling begins. Answer with JSON only:
{"tellings": [{"teller": str, "listener": str, "quote": "first 5-15 words, copied exactly, of the sentence where this telling
begins", "inside": "teller of the surrounding telling, or empty"}]}. Empty list if nobody is telling anybody."""


def _chapter_frames(b: dict, ch_index: int) -> list[dict]:
    """[{position, stack}] changes in one chapter; a stack lists the open tellings, outermost first."""
    key = str(ch_index)
    with fc.lock_for(f"frames:{b['id']}:{key}"):
        cache = _load(b["id"]).get("frames", {})
        if key in cache:
            return cache[key]
        ch = fc.chapter(b, ch_index)
        previous = cache.get(str(ch_index - 1))
        stack = previous[-1]["stack"] if previous else []
        carried = f"Tellings still open from the previous part: {json.dumps(stack, ensure_ascii=False)}\n\n" if stack else ""
        user = f"{carried}Text:\n{fc.chapter_text(ch, limit=22000)}"
        found = []
        for x in _ask_json(FRAME_SYSTEM, user, "tellings", json_mode=True):
            pos = fc.locate(ch, str(x.get("quote") or ""))
            if pos is not None and str(x.get("teller") or "").strip():  # must be anchored in the text
                found.append((pos, x))
        out = [{"position": ch["start"], "stack": stack}] if stack else []
        for pos, x in sorted(found, key=lambda f: f[0]):
            teller = str(x["teller"]).strip()[:60]
            names = [f["teller"].lower() for f in stack]
            inside = str(x.get("inside") or "").strip().lower()
            if teller.lower() in names:  # an earlier teller takes up the thread again
                stack = stack[: names.index(teller.lower())]
            elif inside in names:
                stack = stack[: names.index(inside) + 1]
            else:  # not placed inside another: a new telling on its own, unless it follows on inside the open ones
                stack = stack if inside else []
            stack = [*stack, {"teller": teller, "listener": str(x.get("listener") or "").strip()[:60]}][-5:]
            out.append({"position": pos, "stack": stack})
        _update(b["id"], lambda d: d.setdefault("frames", {}).__setitem__(key, out))
        return out


GENERIC_NAME = re.compile(r"(?i)^(the |a |an )?(narrator|author|writer|reader|listener|unnamed.*)?$")


def _read_name(name: str, read: str, generic: str) -> str:
    """A teller or listener is only named once the read text has named them (spoiler wall)."""
    if GENERIC_NAME.match(name):
        return name or generic
    words = [w for w in _norm(name).split() if w not in ("the", "a", "an", "his", "her", "my", "their", "of")]
    return name if words and all(_has(read, w) for w in words) else generic


def tellers(book_id: str, chapter: int, page: int) -> dict:
    b = _book(book_id)
    passages = fc.page_passages(b, chapter, page)
    end = fc.page_end(b, chapter, page)
    changes = [c for c in _chapter_frames(b, chapter) if c["position"] <= end]
    read = " ".join(s["text"] for s in S.sentences(b, end))

    def stack_at(pos: int) -> list[dict]:
        return next((c["stack"] for c in reversed(changes) if c["position"] <= pos), [])

    layers = [{"passage_start": p["start"], "depth": len(stack_at(p["start"] + max(len(p["sentences"]) - 1, 0)))}
              for p in passages]
    stack = [{"teller": _read_name(f["teller"], read, "a narrator"), "listener": _read_name(f["listener"], read, "a listener")}
             for f in stack_at(end)]
    return {"chapter": chapter, "page": page, "stack": stack, "passage_layers": layers}


# ======================================================================
# EP2 The way I heard it
# ======================================================================

def heard_it(book_id: str, episode_hint: str, position: int, language: str = "en-IN",
             text: str | None = None, audio: str | None = None) -> dict:
    """Keep the reader's own telling, spoken or typed, before they read the episode."""
    b = _book(book_id)
    position = _clamp(b, position)
    fc.check_language(language)
    if audio:
        try:
            data = base64.b64decode(audio.split(",", 1)[-1], validate=True)
        except (binascii.Error, ValueError):
            raise ValueError("The recording couldn't be read.")
        if len(data) > 10 * 1024 * 1024:
            raise ValueError("Recording too long.")
        text = sarvam.transcribe(data, "heard.wav" if data[:4] == b"RIFF" else "heard.webm", language)["text"]
    text = (text or "").strip()[:4000]
    if not text:
        raise ValueError("Tell it in a few words, typed or spoken.")
    entry = {"id": fc.new_id(), "episode_hint": episode_hint.strip()[:200], "text": text, "language": language,
             "position": position, "at": time.time()}
    _update(book_id, lambda d: d.setdefault("heard", []).append(entry))
    return entry


def heard_list(book_id: str, position: int) -> list[dict]:
    _book(book_id)
    return [{k: v for k, v in h.items() if k != "result"} for h in _load(book_id).get("heard", []) if h["position"] <= position]


COMPARE_SYSTEM = """Before reading an episode, a reader told it the way they had heard it. Compare ONLY their words with the text of
THIS book given below, which is what they have read since (lines numbered [position]).
Rules: use nothing but those two texts. Never mention or guess at other versions, traditions, films or sources. Never say which
telling is right, better or original; no "actually", "wrong", "correct" or "mistake". Stories told in families are respected:
write warmly and neutrally, as in "In this telling, ...".
First decide: "found": the text contains the episode they mean. "finished": the text shows the episode through to its end
(not cut off midway).
If both are true list 1 to 4 differences and 0 to 2 things the two share. "yours": words copied exactly from the reader's
telling. "book": a short phrase (at most 20 words) copied exactly from the book text. "note": one sentence on how this telling
puts it. Only list a difference you can show with both.
Return JSON: {"found": bool, "finished": bool, "differs": [{"yours": str, "book": str, "note": str}],
"shared": [{"yours": str, "book": str, "note": str}]}"""

RANKING = re.compile(r"(?i)\b(wrong|incorrect|correct(ly)?|mistaken?|actually|original|authentic|other (version|telling)s?|"
                     r"traditionally|usually told|popular version)\b")


def heard_compare(book_id: str, entry_id: str, position: int) -> dict:
    b = _book(book_id)
    position = _clamp(b, position)
    h = next((x for x in _load(book_id).get("heard", []) if x["id"] == entry_id), None)
    if h is None:
        raise LookupError("That telling wasn't found.")
    saved = h.get("result")
    if saved and saved["upto"] <= position:
        return saved["out"]
    waiting = {"ready": False, "id": entry_id, "message": "Read on: this opens once you're past the episode."}
    if position <= h["position"]:
        return waiting

    source, lang = b.get("language", "en-IN"), h["language"]
    told = sarvam.translate(h["text"], source, lang) if lang != source else h["text"]
    sents = S.sentences(b, position, start=h["position"] + 1)
    if sum(len(s["text"]) for s in sents) > 18000:  # keep the stretches that match what they told
        keep: set[int] = set()
        for query in (h["episode_hint"], told[:600]):
            for hit in search.search(b, position, query, k=6):
                if hit["position"] > h["position"]:
                    keep.update(range(hit["position"] - 8, hit["position"] + 25))
        sents = [s for s in sents if s["pos"] in keep]
    if not sents:
        return waiting
    data = S.llm(COMPARE_SYSTEM, f"Episode they meant: {h['episode_hint']}\n\nThe reader's telling:\n{told}\n\n"
                                 f"This book:\n{S.numbered(sents, 20000)}", max_tokens=8000)
    if not (data.get("found") is True and data.get("finished") is True):
        return waiting

    joined = _norm(" ".join(s["text"] for s in sents))

    def items(key: str, limit: int) -> list[dict]:
        out = []
        for x in data.get(key) or []:
            if not isinstance(x, dict):
                continue
            yours, quote, note = (str(x.get(k) or "").strip().strip('"') for k in ("yours", "book", "note"))
            if not yours or _norm(yours) not in _norm(told) or len(quote.split()) > 30:
                continue
            if len(_norm(quote)) < 4 or _norm(quote) not in joined:
                continue  # only the book's own words are quoted
            g = S.ground(quote, sents)
            note = "" if RANKING.search(note) else note[:300]
            if lang != source:
                yours, note = sarvam.translate(yours, lang, source), sarvam.translate(note, lang, source) if note else ""
            out.append({"yours": yours, "book": quote, "position": g["position"] if g else None, "note": note,
                        "book_translated": sarvam.translate(quote, lang, source) if lang != source else None})
        return out[:limit]

    out = {"ready": True, "id": entry_id, "episode_hint": h["episode_hint"], "language": lang, "your_telling": h["text"],
           "differs": items("differs", 4), "shared": items("shared", 2)}

    def fn(d):
        for x in d.get("heard", []):
            if x["id"] == entry_id:
                x["result"] = {"upto": position, "out": out}

    _update(book_id, fn)
    return out
