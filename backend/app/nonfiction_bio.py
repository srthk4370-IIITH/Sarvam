"""Biography, memoir and history (PRD 7.4, B1-B7).

From the book (grounded, spoiler-walled): life events, people, places, decision points and the
person's state of mind, extracted chapter by chapter with sarvam-105b; every quote is checked
against the text and shown as the book's own sentence.
Outside the book (always labelled): what was happening in the world, what the era felt like,
the era's social climate, present-day place names and coordinates.
"""

from __future__ import annotations

import datetime as _dt
import json

from app import companion, reader_model
from app.nonfiction_core import (
    OUTSIDE_LABEL, ChapterIndex, llm_json, _norm, chapter_chunks, chapter_of, extract_chapters, get_book, items,
    last_page_start, load, new_id, offer_from, update,
)
from app.sarvam import client as sarvam

GROUPS = ("family", "friend", "mentor", "colleague", "rival", "official", "other")

BIO_SYSTEM = """You take notes on one part of a biography, memoir, autobiography or history book, for a reader.
Use ONLY the text given. Never use outside knowledge of this person or this book. Never mention anything not in this text.
Every "quote" must be copied WORD FOR WORD from the text (8-20 words; never longer), so it can be found again.
Return JSON with these keys:
"subject": the main person whose life the book tells, as the text names them (for "I" in a memoir, give the author's name if the text gives it, else "the author"),
"subject_birth_year": integer ONLY if the text states it, else null,
"events": [{"when": the time phrase as the text gives it or "", "year": integer only if the text states the year or it follows directly from dates the text states, else null, "summary": one sentence, "kind": "life" (something in the subject's own life at the time the story has reached) | "background" (before their birth, or about others' pasts) | "frame" (the time of writing, the author looking back), "quote": str}],
"people": [{"name": their proper name if the text gives it anywhere (not "my father"), "aliases": [other ways the text refers to them, e.g. "my father"], "relation": who they are to the subject (short phrase), "group": one of family|friend|mentor|colleague|rival|official|other, "quote": str}],
"places": [{"name": the place name exactly as written, "quote": str}],
"decisions": [{"situation": the dilemma the subject faced, from the setup only: do NOT reveal what they chose or what happened (1-2 sentences), "options": [2 or 3 short neutral options a reasonable person might pick, one of them what the subject actually did], "chosen": index into options of what they actually did, "what_they_did": one sentence, "why": their reason as the text gives it (one sentence), "setup_quote": verbatim text from BEFORE the choice is revealed, "outcome_quote": verbatim text where the choice is revealed}],
"mind": {"state": the subject's mood, worries and hopes in this part as the text shows them (1-2 sentences), "quote": str}
Limits: at most 8 events, 8 people, 6 places, 3 decisions. Decisions must be real choices the subject made where the text shows a dilemma or alternatives; if there are none, return []."""


def _int(x) -> int | None:
    try:
        v = int(x)
        return v if 0 < v < 2200 else None
    except (TypeError, ValueError):
        return None


def _extract_bio(book: dict, ch: dict) -> dict:
    idx = ChapterIndex(ch)
    end_pos = max(ch["end"] - 1, ch["start"])
    out = {"subject": None, "birth_year": None, "events": [], "people": [], "places": [], "decisions": [], "mind": None}
    for n, chunk in enumerate(chapter_chunks(ch)):
        data = llm_json(BIO_SYSTEM, f"Book: {book['title']}\nChapter: {ch['title']} (part {n + 1})\n\nText:\n{chunk}")
        out["subject"] = out["subject"] or (data.get("subject") if isinstance(data.get("subject"), str) else None)
        if _int(data.get("subject_birth_year")):
            out["birth_year"] = _int(data.get("subject_birth_year"))
        for e in items(data, "events"):
            ev = idx.evidence(e.get("quote"))
            if not e.get("summary"):
                continue
            kind = e.get("kind") if e.get("kind") in ("life", "background", "frame") else "life"
            out["events"].append({
                "when": str(e.get("when") or ""), "year": _int(e.get("year")), "summary": e["summary"], "kind": kind,
                "position": ev["position"] if ev else end_pos, "evidence": ev, "chapter": ch["index"],
            })
        for p in items(data, "people"):
            name = (p.get("name") or "").strip()
            if not name:
                continue
            ev = idx.evidence(p.get("quote"))
            pos = idx.find(name) if len(name.split()) >= 3 else _first_word_pos(idx, name)
            pos = pos if pos is not None else (ev["position"] if ev else end_pos)
            group = p.get("group") if p.get("group") in GROUPS else "other"
            aliases = [str(a) for a in (p.get("aliases") or []) if isinstance(a, str)][:4]
            out["people"].append({"name": name, "aliases": aliases, "relation": p.get("relation") or "", "group": group,
                                  "position": pos, "evidence": ev, "chapter": ch["index"]})
        for pl in items(data, "places"):
            name = (pl.get("name") or "").strip()
            if not name:
                continue
            ev = idx.evidence(pl.get("quote"))
            pos = _first_word_pos(idx, name)
            if pos is None and ev is None:
                continue  # the place isn't in the text: drop it
            out["places"].append({"name": name, "position": pos if pos is not None else ev["position"],
                                  "evidence": ev, "chapter": ch["index"]})
        for d in items(data, "decisions"):
            opts = [str(o) for o in (d.get("options") or []) if str(o).strip()][:3]
            chosen = d.get("chosen")
            outcome = idx.evidence(d.get("outcome_quote"))
            if len(opts) < 2 or not isinstance(chosen, int) or not 0 <= chosen < len(opts) or outcome is None:
                continue  # an outcome we can't find in the text can't be revealed honestly
            setup = idx.evidence(d.get("setup_quote"))
            setup_pos = setup["position"] if setup and setup["position"] < outcome["position"] else outcome["position"]
            out["decisions"].append({
                "id": f"d{ch['index']}_{len(out['decisions'])}", "chapter": ch["index"],
                "situation": d.get("situation") or "", "options": opts, "chosen": chosen,
                "what_they_did": d.get("what_they_did") or opts[chosen], "why": d.get("why") or "",
                "setup": setup if setup and setup["position"] < outcome["position"] else None, "outcome": outcome,
                "setup_pos": setup_pos, "outcome_pos": outcome["position"],
                "offer_pos": offer_from(book, setup_pos, outcome["position"]),
            })
        m = data.get("mind") if isinstance(data.get("mind"), dict) else None
        if m and m.get("state"):
            ev = idx.evidence(m.get("quote"))
            out["mind"] = {"state": m["state"], "evidence": ev, "position": end_pos}  # summarises the whole chapter
    return out


def _first_word_pos(idx: ChapterIndex, name: str) -> int | None:
    """First sentence mentioning the name (or its last word for people), as a whole word."""
    keys = [_norm(name)]
    words = [w for w in keys[0].split() if len(w) > 3 and w not in ("mrs", "miss", "lord", "king", "saint")]
    if len(words) > 1:
        keys.append(words[-1])
    for pos, s in idx.sentences:
        low = f" {_norm(s)} "
        if any(f" {k} " in low for k in keys if k):
            return pos
    return None


def bio_extracts(book_id: str, position: int, lookahead: int = 0) -> tuple[dict, dict]:
    book = get_book(book_id)
    upto = min(chapter_of(book, position) + lookahead, len(book["chapters"]) - 1)
    return book, extract_chapters(book_id, "bio", upto, _extract_bio)


def _subject(ex: dict) -> str:
    counts: dict[str, int] = {}
    for e in ex.values():
        if e.get("subject"):
            counts[e["subject"]] = counts.get(e["subject"], 0) + 1
    return max(counts, key=counts.get) if counts else "the author"


def _birth_year(ex: dict, position: int, book: dict) -> int | None:
    for k in sorted(ex, key=int):
        if book["chapters"][int(k)]["start"] <= position and ex[k].get("birth_year"):
            return ex[k]["birth_year"]
    return None


def _periods(book: dict, ex: dict, position: int) -> list[dict]:
    """Year span per chapter read so far, from years the text states; gaps carry the last known year."""
    out, last = [], None
    for k in sorted(ex, key=int):
        ch = book["chapters"][int(k)]
        if ch["start"] > position:
            break
        years = sorted(e["year"] for e in ex[k]["events"]
                       if e["year"] and e["position"] <= position and e.get("kind", "life") == "life")
        if years:
            span, approx = [years[0], years[-1]], False
            last = years[-1]
        else:
            span, approx = ([last, last] if last else None), True
        out.append({"chapter": ch["index"], "title": ch["title"], "years": span, "approx": approx,
                    "start": ch["start"], "end": ch["end"]})
    # Memoirs look back and forward; a chapter's span ends where the next chapter's story begins.
    for i, p in enumerate(out):
        nxt = next((q["years"][0] for q in out[i + 1:] if q["years"] and not q["approx"]), None)
        if p["years"] and not p["approx"] and nxt and p["years"][0] <= nxt < p["years"][1]:
            p["years"] = [p["years"][0], nxt]
    return out


# ---------- B1 life timeline + people map ----------

_GENERIC = {"he", "him", "she", "her", "they", "them", "it", "i", "me", "dear son"}


def _is_subject(p: dict, subject: str) -> bool:
    name, subj = _norm(p["name"]), _norm(subject)
    rel = (p.get("relation") or "").lower()
    return name == subj or name.endswith(" " + subj) and any(w in rel for w in ("subject", "himself", "herself", "author", "narrator"))


def _person_key(p: dict, people: dict) -> str | None:
    """Merge the same person across chapters: "James" = "James Franklin", alias "Ralph" = "James Ralph"."""
    name = _norm(p["name"])
    if not name or name.split()[0] in ("my", "the", "a", "an", "his", "her", "our") or name in _GENERIC:
        return None  # unnamed references ("my brother", "an old woman") stay out of the map
    if name in people:
        return name
    proper = [_norm(a) for a in p.get("aliases", []) if a[:1].isupper() and _norm(a) and _norm(a).split()[0] not in ("my", "the", "a", "an", "his", "her")]
    for key, cur in people.items():
        cur_words, words = key.split(), name.split()
        if name in cur.get("_aliases", ()) or key in proper:
            return key
        if len(words) == 1 and len(cur_words) > 1 and words[0] in (cur_words[0], cur_words[-1]):
            return key
        if len(cur_words) == 1 and len(words) > 1 and cur_words[0] in (words[0], words[-1]):
            people[name] = people.pop(key)  # upgrade the key to the fuller name
            return name
    people.setdefault(name, None)
    people.pop(name)
    return name

def timeline(book_id: str, position: int) -> dict:
    book, ex = bio_extracts(book_id, position)
    birth = _birth_year(ex, position, book)
    subject = _subject(ex)
    events, people = [], {}
    for k in sorted(ex, key=int):
        for e in ex[k]["events"]:
            if e["position"] > position:
                continue
            life = e.get("kind", "life") == "life"
            age = e["year"] - birth if life and birth and e["year"] and e["year"] >= birth else None
            events.append({**e, "age": age})
        for p in ex[k]["people"]:
            if p["position"] > position or _is_subject(p, subject):
                continue
            key = _person_key(p, people)
            if key is None:
                continue
            cur = people.get(key)
            if cur is None:
                people[key] = {**p, "mentions": 1, "first_chapter": p["chapter"],
                               "_aliases": [_norm(a) for a in p.get("aliases", []) if a[:1].isupper()]}
            else:  # latest description wins; first appearance is kept
                cur.update({"relation": p["relation"] or cur["relation"], "evidence": p["evidence"] or cur["evidence"]})
                if len(p["name"]) > len(cur["name"]):
                    cur["name"] = p["name"]
                cur["mentions"] += 1
    events.sort(key=lambda e: e["position"])
    return {
        "subject": subject, "birth_year": birth, "position": position,
        "events": events,
        "people": [{k: v for k, v in p.items() if k != "_aliases"} for p in sorted(people.values(), key=lambda p: p["position"])],
        "periods": _periods(book, ex, position), "groups": list(GROUPS),
    }


# ---------- B1 "what was happening then" + B2 era mind-mashup + B3 mind in its time ----------

ERA_SYSTEM = """You give a reader background on the world around one stretch of a real person's life.
This is OUTSIDE THE BOOK: general historical knowledge from you, and the reader will see it labelled that way.
Rules:
- Describe only the wider world in the years and places given. Never describe this person's own later life, and nothing after the last year given.
- No quotations, no named sources, no citations. Avoid exact figures unless they are very well known; say "typically" when unsure.
- Keep each item to one sentence.
Return JSON:
{"headline": 5-9 words naming the period and place,
 "happening": [3-5 items {"text": str, "scope": "local"|"region"|"world"}],
 "felt_like": {"sights_and_sounds": str, "everyday_life": str, "worries": str, "hopes_and_beliefs": str, "how_news_travelled": str},
 "climate": the social and psychological climate of the time and place: what people commonly valued, feared and expected (1-2 sentences),
 "contrast": compare the person's state AS GIVEN FROM THE BOOK with that climate: where they fit their time and where they stand apart (1-2 sentences; use only the book state given),
 "confidence": "high"|"medium"|"low" (how sure you are about this period's background)}"""


def _world_items(raw, subject: str) -> list[dict]:
    """Keep well-formed world items; drop any about the person (those belong to the book side)."""
    surname = _norm(subject).split()[-1] if subject and subject != "the author" else ""
    out = []
    for h in raw or []:
        if isinstance(h, str):
            h = {"text": h, "scope": "world"}
        if not isinstance(h, dict) or not isinstance(h.get("text"), str) or not h["text"].strip():
            continue
        if surname and surname in _norm(h["text"]).split():
            continue
        out.append({"text": h["text"].strip(), "scope": h.get("scope") if h.get("scope") in ("local", "region", "world") else "world"})
    return out[:5]


def era(book_id: str, chapter: int, position: int) -> dict:
    book, ex = bio_extracts(book_id, position)
    if not 0 <= chapter < len(book["chapters"]):
        raise IndexError(chapter)
    if book["chapters"][chapter]["start"] > position:
        raise PermissionError("You haven't reached this chapter yet.")
    periods = {p["chapter"]: p for p in _periods(book, ex, position)}
    period = periods.get(chapter) or {"years": None, "approx": True, "title": book["chapters"][chapter]["title"]}
    chx = ex.get(str(chapter), {})
    # Spoiler wall: only what the reader has reached in this chapter goes into the prompt.
    places = [p["name"] for p in chx.get("places", []) if p["position"] <= position][:6]
    # The state of mind summarises the whole chapter, so it shows once the chapter is finished.
    finished = position >= max(book["chapters"][chapter]["end"] - 1, book["chapters"][chapter]["start"])
    mind = chx.get("mind") if finished else None
    subject = _subject(ex)
    years = f"{period['years'][0]}-{period['years'][1]}" if period["years"] else "not stated in the text"
    events = [e["summary"] for e in chx.get("events", []) if e["position"] <= position][:6]
    user = (f"Person: {subject}\nYears (from the book{', approximate' if period['approx'] else ''}): {years}\n"
            f"Places in this stretch (from the book): {places}\nWhat happens to them here (from the book): {events}\n"
            f"Their state of mind (from the book): {mind['state'] if mind else 'not clear from the text'}")
    if not period["years"]:
        user += "\nThe book gives no year here: infer the era only cautiously from the details, and set confidence to low."
    import hashlib
    key = f"{chapter}:{hashlib.sha1(user.encode()).hexdigest()[:10]}"
    cache = load(book_id).get("era", {})
    if key in cache:
        return cache[key]
    data = llm_json(ERA_SYSTEM, user)
    felt = data.get("felt_like") if isinstance(data.get("felt_like"), dict) else {}
    card = {
        "chapter": chapter, "title": book["chapters"][chapter]["title"], "subject": subject,
        "years": period["years"], "years_approx": period["approx"],
        "headline": data.get("headline") or "",
        "happening": _world_items(data.get("happening"), subject),
        "felt_like": {k: str(felt.get(k, "")) for k in ("sights_and_sounds", "everyday_life", "worries", "hopes_and_beliefs", "how_news_travelled")},
        "climate": data.get("climate") or "",
        "contrast": data.get("contrast") or "",
        "book_side": {"state": mind["state"], "evidence": mind["evidence"]} if mind else None,
        "confidence": data.get("confidence") if data.get("confidence") in ("high", "medium", "low") else "low",
        "outside_label": OUTSIDE_LABEL,
    }
    update(book_id, lambda d: d.setdefault("era", {}).__setitem__(key, card))
    return card


# ---------- B4 decision points + agreement ledger ----------

def decisions(book_id: str, position: int) -> dict:
    book, ex = bio_extracts(book_id, position, lookahead=1)
    choices = load(book_id).get("choices", {})
    subject = _subject(ex)
    open_, sealed, revealed, passed = [], [], [], 0
    for k in sorted(ex, key=int):
        for d in ex[k]["decisions"]:
            mine = choices.get(d["id"])
            public = {"id": d["id"], "chapter": d["chapter"], "situation": d["situation"], "options": d["options"],
                      "setup": d["setup"] if d["setup"] and d["setup"]["position"] <= position else None}
            if position >= d["outcome_pos"]:
                if mine is None:
                    passed += 1
                    continue
                revealed.append({**public, "your_choice": mine["choice"], "your_reason": mine.get("reason", ""),
                                 "chosen": d["chosen"], "what_they_did": d["what_they_did"], "why": d["why"],
                                 "outcome": d["outcome"], "agree": mine["choice"] == d["chosen"]})
            elif position >= d["offer_pos"]:
                if mine is None:
                    open_.append(public)
                else:
                    sealed.append({**public, "your_choice": mine["choice"], "your_reason": mine.get("reason", "")})
    alike = sum(1 for r in revealed if r["agree"])
    short = subject.split()[-1] if subject and subject != "the author" else "the author"
    line = f"You and {short} chose alike {alike} of {len(revealed)}" if revealed else None
    return {"subject": subject, "open": open_, "sealed": sealed, "revealed": revealed,
            "ledger": {"alike": alike, "total": len(revealed), "passed": passed, "line": line}}


def choose(book_id: str, decision_id: str, choice: int, position: int, reason: str = "") -> dict:
    book, ex = bio_extracts(book_id, position, lookahead=1)
    d = next((d for e in ex.values() for d in e["decisions"] if d["id"] == decision_id), None)
    if d is None:
        raise LookupError("Decision not found.")
    if not 0 <= choice < len(d["options"]):
        raise ValueError("Pick one of the options.")
    if position >= d["outcome_pos"]:
        raise PermissionError("You've already read what happened, so this one can't be guessed any more.")
    if position < d["offer_pos"]:
        raise PermissionError("You haven't reached this decision yet.")
    entry = {"choice": choice, "reason": reason[:500], "position": position,
             "at": _dt.datetime.now().isoformat(timespec="seconds")}

    def save(data):
        if decision_id in data.setdefault("choices", {}):
            raise PermissionError("You already chose. Read on to see what happened.")
        data["choices"][decision_id] = entry

    update(book_id, save)
    return {"id": decision_id, "your_choice": choice, "sealed": True,
            "message": "Sealed. Read on to see what they did."}


# ---------- B5 interview them at that age ----------

INTERVIEW_SYSTEM = """You ARE {subject}, the real person this book is about, speaking as you were at this point in the book: {as_of}.
Speak in the first person, in your own manner and the language of your time, warmly and briefly (2-4 sentences).
You only know your life up to the reader's page: use the tools to check what the book says before answering. Never use outside knowledge of your own later life.
If asked about anything that has not happened yet in the book (your future, how things turn out), decline IN CHARACTER (e.g. "That lies ahead of me, and I cannot see it yet") and set refused_spoiler true.
If the book doesn't say, say you'd rather not guess. Never invent events, dates or quotations.
Reply in the language with code {language}.
Reply ONLY with JSON: {{"reply": str, "refused_spoiler": bool, "source_positions": [int]}}"""


def _as_of(book: dict, ex: dict, position: int) -> tuple[str, list[str]]:
    birth = _birth_year(ex, position, book)
    evs = [e for k in sorted(ex, key=int) for e in ex[k]["events"] if e["position"] <= position]
    year = next((e["year"] for e in reversed(evs) if e["year"] and e.get("kind", "life") == "life"), None)
    parts = []
    if year:
        parts.append(f"around {year}")
        if birth and year >= birth:
            parts.append(f"about {year - birth} years old")
    ch = book["chapters"][chapter_of(book, position)]
    parts.append(f"the part of the book called \"{ch['title']}\"")
    return ", ".join(parts), [e["summary"] for e in evs[-6:]]


LATER_Q = ("The reader has read this person's life story only up to the point in 'reader_is_at'. Does the answer "
           "mention or hint at anything that happens to this person AFTER that point (later events, later fame, how "
           "their life turns out)? Answering about earlier events is fine.")


def _later_than_reader(subject: str, as_of: str, recent: list[str], reply: str) -> bool:
    leaked, _ = sarvam.is_yes({"person": subject, "reader_is_at": as_of, "latest_events_read": recent, "answer": reply},
                              LATER_Q, threshold=0.7)
    return leaked


def interview(book_id: str, message: str, position: int, history: list[dict], language: str = "en-IN",
              voice: bool = False) -> dict:
    book, ex = bio_extracts(book_id, position)
    subject = _subject(ex)
    as_of, recent = _as_of(book, ex, position)
    st = load(book_id).get("interviews", [])[-6:]
    system = INTERVIEW_SYSTEM.format(subject=subject, as_of=as_of, language=language)
    if recent:
        system += "\nWhat has happened to you lately in the book: " + "; ".join(recent)
    if st:
        system += "\nThis reader asked you before: " + "; ".join(t["q"] for t in st)
    system += reader_model.talk_context(book_id)
    reader_model.record(book_id, "talk", position, text=message)
    convo = "\n".join(f"{h.get('role')}: {h.get('content')}" for h in history[-8:])
    result = companion._agent(book, position, system, f"{convo}\nreader: {message}" if convo else message)
    if not result:
        raise sarvam.SarvamError("No reply came back.")
    reply = (result.get("reply") or result.get("text") or "").strip()
    refused = bool(result.get("refused_spoiler"))
    from app import search
    docs = {d["position"]: d for d in search.passages_upto(book, position)}
    srcs = [docs[p] for p in result.get("source_positions", []) if isinstance(p, int) and p in docs][:3]
    # Spoiler wall layer 4 with Prism, phrased for a life story: is anything in the reply later than
    # the reader's point? (The generic "unsupported by excerpts" check flagged grounded replies.)
    if reply and not refused and _later_than_reader(subject, as_of, recent, reply):
        reply, refused = "That lies ahead of me, and I cannot see it yet. Ask me about what I've lived so far.", True
    update(book_id, lambda d: d.setdefault("interviews", []).append({"q": message[:300], "a": reply[:600], "position": position}))
    audios: list[str] = []
    if voice and reply:
        try:
            audios = sarvam.speak(reply, language)
        except sarvam.SarvamError:
            audios = []
    return {"reply": reply, "refused_spoiler": refused, "as_of": as_of, "subject": subject, "audios": audios,
            "sources": [{"position": s["position"], "chapter": s["chapter"], "text": s["text"][:300]} for s in srcs]}


# ---------- B6 letters across time ----------

LETTER_SYSTEM = """You ARE {subject}, the real person this book is about, at the end of your story as this book tells it.
Months ago, at the moment in the book called "{moment}", a reader wrote you the letter below. Write back.
- A letter of 120-200 words, first person, in your own manner. Begin "Dear reader," and sign with your name.
- Answer what they actually wrote, quoting a few of their words back to them.
- Speak about your life only as the book tells it: use the tools to check. Never invent events, dates or quotations.
- Reply in the language with code {language}.
Reply ONLY with JSON: {{"reply": str, "source_positions": [int]}}"""


def write_letter(book_id: str, text: str, position: int, decision_id: str | None = None) -> dict:
    book = get_book(book_id)
    ch = book["chapters"][chapter_of(book, position)]
    letter = {"id": new_id(), "text": text.strip()[:3000], "position": position, "chapter": ch["index"],
              "moment": ch["title"], "decision_id": decision_id, "reply": None,
              "at": _dt.datetime.now().isoformat(timespec="seconds")}
    update(book_id, lambda d: d.setdefault("letters", []).append(letter))
    return _letter_view(letter, book, position)


def _letter_view(letter: dict, book: dict, position: int) -> dict:
    opens = last_page_start(book)
    return {**letter, "opens_at": opens, "status": "replied" if letter.get("reply") else ("ready" if position >= opens else "sealed")}


def letters(book_id: str, position: int) -> list[dict]:
    book = get_book(book_id)
    return [_letter_view(l, book, position) for l in load(book_id).get("letters", [])]


def reply_letter(book_id: str, letter_id: str, position: int, language: str = "en-IN") -> dict:
    book = get_book(book_id)
    letter = next((l for l in load(book_id).get("letters", []) if l["id"] == letter_id), None)
    if letter is None:
        raise LookupError("Letter not found.")
    if letter.get("reply"):
        return _letter_view(letter, book, position)
    if position < last_page_start(book):
        raise PermissionError("The reply arrives on the last page. Keep reading.")
    end = book["total_positions"] - 1
    ex = load(book_id).get("extract_bio") or bio_extracts(book_id, letter["position"])[1]  # the name is all we need
    system = LETTER_SYSTEM.format(subject=_subject(ex), moment=letter["moment"], language=language)
    facts = [e["summary"] for k in sorted(ex, key=int) for e in ex[k]["events"] if e.get("kind", "life") == "life"]
    if facts:  # the book's own record of their life, so the reply doesn't misremember it
        system += "\nYour life as this book records it (from the text, in order; trust these over memory): " + " | ".join(facts[-40:])
    result = companion._agent(book, end, system, f"The reader's letter:\n{letter['text']}") or {}
    reply = (result.get("reply") or result.get("text") or "").strip()
    if not reply:
        raise sarvam.SarvamError("No reply came back. Try again.")

    def save(d):
        for l in d.get("letters", []):
            if l["id"] == letter_id:
                l["reply"] = reply
                l["reply_language"] = language
                return l

    saved = update(book_id, save)
    return _letter_view(saved, book, position)


# ---------- B7 where it happened ----------

GEO_SYSTEM = """You are a historical geographer. For each place name from a book about {person} ({years}), give where it is today.
Example output for ["Bombay", "Fort William"]: {{"places": [{{"name": "Bombay", "modern_name": "Mumbai", "country": "India", "lat": 19.08, "lon": 72.88, "kind": "city", "confidence": "high", "note": "Renamed Mumbai in 1995."}}, {{"name": "Fort William", "modern_name": "Kolkata", "country": "India", "lat": 22.56, "lon": 88.34, "kind": "building", "confidence": "medium", "note": "Several forts had this name; placed at the one in Kolkata."}}]}}
- kind: city, town, village, region, country, street, building, river, sea or not_a_place (for newspapers, ships, people).
- confidence: high only when the name clearly means one place; medium or low when several places share the name or it has changed; then say so in note.
- For streets and buildings use the town's coordinates.
Reply with JSON only, same shape, one entry per name, in the same order."""


def _geo_entry(g: dict) -> dict:
    lat, lon = g.get("lat"), g.get("lon")
    ok = isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and -90 <= lat <= 90 and -180 <= lon <= 180
    note = str(g.get("note") or "")
    conf = g.get("confidence") if g.get("confidence") in ("high", "medium", "low") else "low"
    if not ok:
        conf = "low"
    elif conf == "high" and any(w in note.lower() for w in ("several", "likely", "possibly", "misspel", "ambiguous", "unclear")):
        conf = "medium"  # the model's own note admits doubt
    return {"modern_name": g.get("modern_name") or None, "country": g.get("country") or None,
            "lat": float(lat) if ok else None, "lon": float(lon) if ok else None,
            "kind": g.get("kind") or "other", "confidence": conf,
            "note": "" if note.lower() in ("no change.", "no change") else (note or ("" if ok else "Couldn't place this one."))}


def places(book_id: str, position: int) -> dict:
    book, ex = bio_extracts(book_id, position)
    subject = _subject(ex)
    seen: dict[str, dict] = {}
    for k in sorted(ex, key=int):
        for p in ex[k]["places"]:
            if p["position"] <= position and _norm(p["name"]) not in seen:
                seen[_norm(p["name"])] = p
    geo = load(book_id).get("geo", {})
    missing = [p["name"] for key, p in seen.items() if key not in geo]
    if missing:
        periods = [p["years"] for p in _periods(book, ex, position) if p["years"]]
        era_txt = f"{periods[0][0]}-{periods[-1][1]}" if periods else "unknown"
        system = GEO_SYSTEM.format(person=subject, years=era_txt)
        new = {}
        todo = list(missing)
        for size in (8, 4):  # second pass, in smaller batches, for names the first pass couldn't place
            for i in range(0, len(todo), size):
                batch = todo[i : i + size]
                got = items(llm_json(system, json.dumps(batch, ensure_ascii=False), max_tokens=4000), "places")
                for j, name in enumerate(batch):
                    g = next((x for x in got if _norm(str(x.get("name", ""))) == _norm(name)), None)
                    if g is None and len(got) == len(batch):
                        g = got[j]  # the model mangled the name: fall back to order
                    if g:
                        new[_norm(name)] = _geo_entry(g)
            todo = [n for n in missing if not new.get(_norm(n), {}).get("lat") and new.get(_norm(n), {}).get("kind") != "not_a_place"]
            if not todo:
                break
        for name in missing:
            new.setdefault(_norm(name), _geo_entry({}))
        update(book_id, lambda d: d.setdefault("geo", {}).update(new))
        geo.update(new)
    out = []
    for key, p in sorted(seen.items(), key=lambda kv: kv[1]["position"]):
        if geo.get(key, {}).get("kind") == "not_a_place":
            continue
        out.append({"order": len(out), "name": p["name"], "chapter": p["chapter"], "position": p["position"],
                    "evidence": p["evidence"], **geo.get(key, {})})
    return {"subject": subject, "places": out, "outside_label":
            "Present-day names and coordinates are outside the book: approximate, from the model's knowledge."}
