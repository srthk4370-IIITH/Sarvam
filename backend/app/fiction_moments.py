"""Fiction moments, lenses and voices (PRD 7.3): F3 F4 F6 F7 F8 F9 F11 T4 T5 T6 FS3 M1 M2 M4.

Every feature reads the book only up to the reader's position (spoiler wall) and keeps the
reader's own things (names, rules, clues, suspicion) in the fiction sidecar.
"""

from __future__ import annotations

import time

from app import fiction_core as fc
from app import fiction_world as world
from app import reader_model, search, state
from app.sarvam import client as sarvam
from app.sarvam import models

# ---------- F3: ambient soundscape cues ----------

LAYERS = {
    "rain": "rain, a storm, wet weather or water dripping is happening or described in the scene",
    "crowd": "the scene is set among many people: a ball, a party, a market, a church, a busy street or a crowd",
    "bells": "bells, a church, chimes or a clock striking are part of the scene",
    "wind": "wind, open country, moors, a gale or a windy walk outdoors is part of the scene",
    "fire": "a fire, fireplace, hearth, candles or something burning is part of the scene",
    "sea": "the sea, a shore, a ship, a river or waves are part of the scene",
    "night": "the scene happens at night or in the dark (evening outdoors, moonlight, late at night)",
}


def soundscape(book_id: str, ch: int, page: int) -> dict:
    """Prism decides which ambient layers fit this page; the browser synthesises them."""
    b = fc.book(book_id)
    text = fc.page_text(b, ch, page)[:8000]
    key = f"{ch}:{page}"
    cached = fc.side_load(book_id).get("soundscape", {}).get(key)
    if cached:
        return cached
    ans = sarvam.decide(text, {k: {"type": "noul", "instructions": f"Is this true of this passage: {v}?"} for k, v in LAYERS.items()})
    probs = {k: round(float(ans.get(k, {}).get("noul", 0.0)), 3) for k in LAYERS}
    layers = sorted(({"layer": k, "intensity": round(min(1.0, (p - 0.5) * 2 + 0.3), 2)} for k, p in probs.items() if p >= 0.5),
                    key=lambda x: -x["intensity"])[:3]  # at most three layers, the text comes first
    result = {"chapter": ch, "page": page, "layers": layers, "probabilities": probs, "source": "sarvam-prism"}
    fc.side_update(book_id, lambda s: s.setdefault("soundscape", {}).__setitem__(key, result))
    return result


# ---------- F4: scene light ----------

TINTS = {  # mood -> (hex colour, strength 0..1); dim on purpose, it is a background
    "calm": ("#7c93c9", 0.10),
    "tense": ("#b5473a", 0.16),
    "sad": ("#5b6b8c", 0.14),
    "joyful": ("#e8c88f", 0.14),
    "mysterious": ("#7a5fa8", 0.15),
}


def _hex(c: str) -> tuple[int, int, int]:
    return int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)


def scene_light(book_id: str, ch: int, page: int) -> dict:
    """Prism mood (shared with F2 music) -> a background tint blended by the mood probabilities."""
    from app import moments
    fc.page_passages(fc.book(book_id), ch, page)  # 404 for a chapter/page that doesn't exist
    m = moments.mood(book_id, ch, page)
    probs = {k: float(v) for k, v in (m.get("probabilities") or {}).items() if k in TINTS} or {m["mood"]: 1.0}
    total = sum(probs.values()) or 1.0
    r = g = bl = strength = 0.0
    for k, p in probs.items():
        cr, cg, cb = _hex(TINTS[k][0])
        w = p / total
        r, g, bl, strength = r + cr * w, g + cg * w, bl + cb * w, strength + TINTS[k][1] * w
    colour = f"#{int(r):02x}{int(g):02x}{int(bl):02x}"
    top = TINTS[m["mood"]][0] if m["mood"] in TINTS else colour
    return {"chapter": ch, "page": page, "mood": m["mood"], "color": colour, "accent": top,
            "strength": round(strength, 3), "probabilities": {k: round(v, 3) for k, v in probs.items()},
            "gradient": f"radial-gradient(1100px 700px at 50% 0%, {colour}{int(strength * 255):02x}, transparent 70%)"}


# ---------- F6: cliff bookmark ----------

def cliff_save(book_id: str, position: int) -> dict:
    """Remember where the audio stopped and compute the resume point one beat earlier."""
    b = fc.book(book_id)
    ch = b["chapters"][fc.chapter_of(b, position)]
    resume = position
    for p in ch["passages"]:
        if p["start"] <= position < p["start"] + len(p["sentences"]):
            into = position - p["start"]
            # one beat: the start of this paragraph if close, else two sentences back; at a paragraph start,
            # the last sentence of the paragraph before (so the listener re-enters mid-thought)
            resume = p["start"] if into <= 3 else position - 2
            if into == 0:
                resume = max(ch["start"], position - 1)
            break
    loc = search.locate(b, resume)
    lead = [s for pos, s in fc.sentences(ch) if resume <= pos <= position]
    rec = {"stopped_at": position, "resume_at": resume, "chapter": loc["chapter"], "page": loc["page"],
           "lead_in": " ".join(lead)[:600], "saved_at": time.time()}
    fc.side_update(book_id, lambda s: s.__setitem__("cliff", rec))
    return rec


def cliff_get(book_id: str) -> dict:
    fc.book(book_id)
    return fc.side_load(book_id).get("cliff") or {"stopped_at": None}


# ---------- F7: who's in this scene ----------

SCENE_SYSTEM = """You list who takes part in the scene on one page of a novel. Use ONLY the page text and the people list.
Count anyone who speaks, acts, is spoken to, or is described as being there. People only talked about (absent) do not count.
In a conversation, both speakers count (speech tags like "replied Charlotte", "said Elizabeth" name them).
Return JSON: {"present": [{"name": name exactly as in the people list, "doing": what they do on this page in 3-8 words}]} 1-5 people."""


def scene_people(book_id: str, ch: int, page: int) -> dict:
    b = fc.book(book_id)
    key = f"{ch}:{page}"
    cached = fc.side_load(book_id).get("scene_people", {}).get(key)
    if cached:
        return cached
    end = fc.page_end(b, ch, page)
    people = fc.people_at(book_id, end)
    text = fc.page_text(b, ch, page)
    low = text.lower()
    mentioned = [p for p in people if any(n.lower() in low for n in [p["name"], *(p.get("aliases") or [])] if n and len(n) > 2)
                 or p["name"].split()[-1].lower() in low]
    present = []
    try:  # speakers the full cast already attributed on this page (free, no extra call)
        from app import cast
        att = cast._load(book_id)["pages"].get(key) or {}
        about_ = {p["name"]: p.get("about", "") for p in people}
        for seg in att.get("segments", []):
            sp = seg.get("speaker")
            if sp and sp != cast.NARRATOR and sp in about_ and sp not in [x["name"] for x in present]:
                present.append({"name": sp, "doing": "speaks on this page", "about": about_[sp]})
    except Exception:
        pass
    if people:
        listing = "\n".join(f"- {p['name']}: {p.get('about', '')}" for p in people)
        data = sarvam.chat_json(SCENE_SYSTEM, f"People met so far:\n{listing}\n\nPage:\n{text[:8000]}", max_tokens=3000)
        about = {p["name"]: p.get("about", "") for p in people}
        for x in data.get("present") or []:
            if not isinstance(x, dict):
                continue
            name = fc.canonical(x.get("name", ""), people)
            doing = str(x.get("doing") or "")[:80]
            hit = next((p for p in present if p["name"] == name), None)
            if hit and doing:
                hit["doing"] = doing
            elif name and not hit:
                present.append({"name": name, "doing": doing, "about": about.get(name, "")})
    merge = world.fold_people({p["name"] for p in present} | {p["name"] for p in people})
    seen: set[str] = set()
    folded = []
    for p in present:
        n = merge.get(p["name"], p["name"])
        if n not in seen:
            seen.add(n)
            folded.append({**p, "name": n, "about": p["about"] or next((x.get("about", "") for x in people if x["name"] == n), "")})
    present = folded
    result = {"chapter": ch, "page": page, "present": present[:4],
              "also_mentioned": [n for n in dict.fromkeys(merge.get(p["name"], p["name"]) for p in mentioned) if n not in seen][:6]}
    if present:  # an empty answer is retried next time rather than kept
        fc.side_update(book_id, lambda s: s.setdefault("scene_people", {}).__setitem__(key, result))
    return result


# ---------- F8: name your chapter ----------

def name_chapter(book_id: str, ch: int, title: str, position: int) -> dict:
    b = fc.book(book_id)
    c = fc.chapter(b, ch)
    if c["start"] > position:
        raise ValueError("You can name a chapter once you've reached it.")
    title = title.strip()[:80]
    fc.side_update(book_id, lambda s: s.setdefault("chapter_names", {}).__setitem__(str(ch), {"title": title, "at": time.time()}) if title
                   else s.setdefault("chapter_names", {}).pop(str(ch), None))
    return {"chapter": ch, "title": title or None}


def contents(book_id: str, position: int) -> dict:
    """The reader's own contents page: their titles for chapters they've reached."""
    b = fc.book(book_id)
    names = fc.side_load(book_id).get("chapter_names", {})
    rows = []
    for c in b["chapters"]:
        reached = c["start"] <= position
        finished = position >= c["end"] - 1
        n = names.get(str(c["index"]))
        rows.append({"index": c["index"], "original": c["title"], "start": c["start"], "reached": reached, "finished": finished,
                     "yours": n["title"] if n and reached else None})
    named = sum(1 for r in rows if r["yours"])
    return {"chapters": rows, "named": named, "reached": sum(r["reached"] for r in rows)}


# ---------- F9: open threads board ----------

def _same(a: str, b: str) -> bool:
    return a.strip().lower() == b.strip().lower()


def threads_board(book_id: str, position: int) -> dict:
    """Open questions at the reader's page (Brain), their pins and sealed envelopes, with "yours" marks."""
    from app import brain as brain_mod
    from app import moments
    b = fc.book(book_id)
    brain_mod.build(book_id, fc.chapter_of(b, position))
    v = brain_mod.view(book_id, position)
    pins = moments.list_pins(book_id, position)
    envs = [e for e in state.load(book_id).get("envelopes", []) if e["position"] <= position]
    raw = {t["question"]: t for t in (fc.book(book_id).get("brain") or {}).get("threads", [])}
    items = []
    for i, t in enumerate(v["threads"]):
        env = next((e for e in envs if _same(e["question"], t["question"])), None)
        src = raw.get(t["question"], {})
        items.append({"id": f"t{i}", "kind": "thread", "question": t["question"], "chapter": t["chapter"],
                      "opened_pos": min(src.get("pos", position), position), "status": "resolved" if t["resolved"] else "open",
                      "yours": env is not None, "envelope": env and {"id": env["id"], "status": env["status"], "confidence": env["confidence"]}})
    for p in pins:
        items.append({"id": p["id"], "kind": "pin", "question": p["question"], "chapter": fc.chapter_of(b, p["position"]),
                      "opened_pos": p["position"], "status": "resolved" if p["answered"] else "open", "yours": True, "envelope": None})
    for e in envs:
        if not any(_same(e["question"], t["question"]) for t in v["threads"]):
            items.append({"id": e["id"], "kind": "envelope", "question": e["question"], "chapter": fc.chapter_of(b, e["position"]),
                          "opened_pos": e["position"], "status": "resolved" if e["status"] == "opened" else "open", "yours": True,
                          "envelope": {"id": e["id"], "status": e["status"], "confidence": e["confidence"]}})
    items.sort(key=lambda x: x["opened_pos"])
    return {"position": position, "chapter": fc.chapter_of(b, position), "items": items,
            "counts": {"open": sum(i["status"] == "open" for i in items), "resolved": sum(i["status"] == "resolved" for i in items),
                       "yours": sum(i["yours"] for i in items)}}


# ---------- F11: AI book club ----------

CLUB_VOICES = {"fan": "female", "critic": "male", "theorist": "female"}
THEORIST_FALLBACK = {"en-IN": "I won't guess past what we've read. What do you bet happens next?"}

CLUB_SYSTEM = """You write a short book-club conversation about the part of "{title}" the reader just finished ({chapter_title}).
Three members: "fan" (loves it, notices feelings and great lines), "critic" (questions choices, style, characters' behaviour, fair but sharp),
"theorist" (makes guesses about what MIGHT happen, always phrased as a guess: "I bet...", "What if..."; never states the future as fact).
STRICT: ground every remark in the chapter text and earlier events given. Never use outside knowledge of this book, even if it is famous;
nobody knows anything after the end of this part. Quote only words that appear in the chapter text.
{reader_line}Write 6-8 short turns (1-3 sentences each), lively and natural, ending with a question to the reader.
Write it in the language with code {language}.
Reply JSON: {{"turns": [{{"who": "fan"|"critic"|"theorist", "text": str}}], "question_for_you": str}}"""


def book_club(book_id: str, ch: int, position: int, language: str = "en-IN", reader_says: str | None = None) -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    c = fc.chapter(b, ch)
    if c["start"] > position:
        raise ValueError("The club only discusses parts you've read.")
    upto = min(position, c["end"] - 1)
    text = fc.chapter_text(c, upto=upto, limit=14000)
    from app import brain as brain_mod
    events = [e["summary"] for e in brain_mod.view(book_id, upto)["events"] if e["chapter"] < ch][-10:]
    reader_line = (f'The reader joined in and said: "{reader_says.strip()[:500]}". The members respond to it directly.\n'
                   if reader_says else "")
    reader_line += reader_model.club_hint(book_id, upto)
    system = CLUB_SYSTEM.format(title=b["title"], chapter_title=c["title"], language=language, reader_line=reader_line)
    user = f"Earlier events:\n" + ("\n".join(events) or "(this is the beginning)") + f"\n\nThe part just finished:\n{text}"
    excerpts = [text, "Earlier events: " + " ".join(events)]
    data: dict = {}
    turns: list[dict] = []
    safe: list[dict] = []  # a good talk that only lacked the theorist
    for attempt in range(2):
        data = sarvam.chat_json(system, user, max_tokens=6000, cache=not reader_says and attempt == 0)
        turns = [t for t in (data.get("turns") or []) if isinstance(t, dict) and t.get("who") in CLUB_VOICES and t.get("text")]
        theory = " ".join(t["text"] for t in turns if t["who"] == "theorist")
        if theory:
            # A famous book's later plot can hide inside a "guess": keep theories only if the read text motivates them.
            grounded, _ = sarvam.is_yes({"passages_read_excerpts": [e[:9000] for e in excerpts], "theorist_guesses": theory},
                                        "Is every guess in theorist_guesses clearly motivated by details in the passages read excerpts "
                                        "(rather than knowledge of how the book actually continues)?", threshold=0.5)
            if not grounded:
                turns = [t for t in turns if t["who"] != "theorist"]
        if not fc.leaks(excerpts, " ".join(t["text"] for t in turns if t["who"] != "theorist"), b["title"]):
            if attempt == 1 or any(t["who"] == "theorist" for t in turns):
                break
            safe = turns
            system += "\nThe theorist MUST speak at least once, guessing only from details quoted above."
            continue
        turns = []
    turns = turns or safe
    if not turns:
        raise sarvam.SarvamError("The club kept straying past your page; try again in a moment.")
    if not any(t["who"] == "theorist" for t in turns):  # all three always speak
        turns.append({"who": "theorist", "text": THEORIST_FALLBACK.get(language) or
                      sarvam.translate(THEORIST_FALLBACK["en-IN"], language)})
    pools = fc.pool_voices(language, ("stories", "conversation", "narration"))
    voices = {}
    used: set[str] = set()
    for who, kind in CLUB_VOICES.items():
        pool = [v for v in pools.get(kind) or pools.get("male") or pools.get("female") or [] if v not in used] or [models.NARRATOR_VOICES[language]]
        voices[who] = pool[0]
        used.add(pool[0])
    for t in turns:
        t["text"] = fc.unquote_invented(b, t["text"], upto)
    out_turns = [{"who": t["who"], "text": t["text"], "voice": voices[t["who"]], "audios": fc.safe_tts(t["text"], language, voices[t["who"]])}
                 for t in turns]
    return {"chapter": ch, "chapter_title": c["title"], "language": language, "turns": out_turns,
            "question_for_you": data.get("question_for_you") or "", "voices": voices}


# ---------- T4: two-character hot seat ----------

HOT_SYSTEM = """You ARE {name} from "{title}", in a "hot seat" where the reader asks you and {other} the same question.
Speak in first person, in character, 2-3 sentences. You only know what has happened up to the reader's page: the notes below.
Never use outside knowledge of the book. If the question is about the future or secrets not yet revealed, refuse IN CHARACTER.
{reply_rule}Reply in the language with code {language}. Reply ONLY with JSON: {{"reply": str, "refused_spoiler": bool}}"""


def hot_seat(book_id: str, characters: list[str], question: str, position: int, language: str = "en-IN") -> dict:
    fc.check_language(language)
    b = fc.book(book_id)
    people = fc.people_at(book_id, position)
    names = [fc.canonical(c, people) for c in characters[:2]]
    if len(names) < 2 or None in names or names[0] == names[1]:
        raise ValueError("Pick two different characters you've met.")
    about = {p["name"]: p.get("about", "") for p in people}
    hits = search.search(b, position, " ".join([question, *names]), k=4)
    evidence = "\n".join(f"- {h['text'][:500]}" for h in hits)
    out = []
    for i, name in enumerate(names):
        other = names[1 - i]
        rule = (f'{other} answered first: "{out[0]["reply"]}". You see it differently: respond to them and disagree where your character honestly would.\n'
                if out else "")
        system = HOT_SYSTEM.format(name=name, other=other, title=b["title"], language=language, reply_rule=rule)
        user = f"Who you are so far: {about.get(name, '')}\nWho {other} is: {about.get(other, '')}\nPassages read so far:\n{evidence}\n\nReader asks: {question}"
        data = sarvam.chat_json(system, user, max_tokens=3000, cache=False)
        reply = fc.unquote_invented(b, str(data.get("reply") or "").strip(), position)
        voice = fc.character_voice(book_id, name, language, about.get(name, ""))
        out.append({"character": name, "reply": reply, "refused_spoiler": bool(data.get("refused_spoiler")),
                    "voice": voice, "audios": fc.safe_tts(reply, language, voice)})
    return {"question": question, "answers": out}


# ---------- T5: reveal reactions ----------

REACT_SYSTEM = """You ARE {name} from "{title}". A reader predicted something about you before it happened, and the book has now shown what happened.
React to the reader in character, in 2-3 sentences: surprised, amused, defensive or touched, as you would be. Mention their guess.
Use ONLY what happened (given). Never reveal anything beyond it. Reply in the language with code {language}.
Reply ONLY with JSON: {{"reaction": str}}"""


def reveal_reactions(book_id: str, position: int, language: str = "en-IN") -> dict:
    """When an envelope about a character opens, that character reacts. Only if the reader predicted it."""
    from app import moments
    fc.check_language(language)
    envs = moments.list_envelopes(book_id, position)  # opens any envelope the book has resolved by now
    people = fc.people_at(book_id, position, build=False)
    side = fc.side_load(book_id).get("reactions", {})
    b = fc.book(book_id)
    out, new = [], {}
    for e in envs:
        if e.get("status") != "opened" or (e.get("opened_at") or 0) > position:
            continue
        key = f"{e['id']}:{language}"
        if key in side:
            out.append(side[key])
            continue
        text = f"{e['question']} {e['guess']} {e.get('outcome', '')}".lower()
        who = None
        for p in sorted(people, key=lambda p: -len(p["name"])):
            names = [p["name"], *(p.get("aliases") or [])]
            if any(n and len(n) > 2 and n.lower() in text for n in names):
                who = p
                break
        if who is None:
            continue
        data = sarvam.chat_json(REACT_SYSTEM.format(name=who["name"], title=b["title"], language=language),
                                f"Who you are: {who.get('about', '')}\nQuestion: {e['question']}\nReader's guess (confidence {round(e['confidence'] * 100)}%): {e['guess']}\nWhat happened: {e.get('outcome', '')}")
        reaction = fc.unquote_invented(b, str(data.get("reaction") or "").strip(), position)
        if not reaction:
            continue
        voice = fc.character_voice(book_id, who["name"], language, who.get("about", ""))
        rec = {"envelope_id": e["id"], "character": who["name"], "question": e["question"], "guess": e["guess"],
               "outcome": e.get("outcome", ""), "correct": e.get("correct"), "reaction": reaction, "voice": voice,
               "audios": fc.safe_tts(reaction, language, voice), "language": language}
        new[key] = rec
        out.append(rec)
    if new:
        fc.side_update(book_id, lambda s: s.setdefault("reactions", {}).update(new))
    return {"reactions": out}


# ---------- T6: farewell card ----------

def farewells(book_id: str, position: int) -> dict:
    """Characters the reader talked to who have left the story by now: their last line and your chats."""
    chats = state.load(book_id).get("chats", {})
    if not chats:
        return {"cards": []}
    deps = world.items(book_id, position, "departures")
    cards = []
    for d in deps:
        talked = chats.get(d["name"].lower())
        if not talked:
            continue
        cards.append({"character": d["name"], "how": d["how"], "chapter": d["chapter"], "position": d["pos"],
                      "last_line": d["last_words"] or None,
                      "your_chats": [{"role": m["role"], "content": m["content"]} for m in talked][-6:],
                      "note": "Left the story's main setting here; they may return."})
    return {"cards": cards}


# ---------- FS3: world rules notebook ----------

def rules_list(book_id: str, position: int) -> list[dict]:
    fc.book(book_id)
    return [r for r in fc.side_load(book_id).get("rules", []) if r["position"] <= position]


def rule_add(book_id: str, text: str, position: int) -> dict:
    fc.book(book_id)
    rule = {"id": fc.new_id(), "text": text.strip()[:300], "position": position, "created": time.time(), "breaks": []}
    fc.side_update(book_id, lambda s: s.setdefault("rules", []).append(rule))
    return rule


def rule_delete(book_id: str, rule_id: str) -> dict:
    fc.side_update(book_id, lambda s: s.__setitem__("rules", [r for r in s.get("rules", []) if r["id"] != rule_id]))
    return {"deleted": rule_id}


def rules_check(book_id: str, ch: int, page: int) -> dict:
    """Prism: does this page bend or break any rule the reader wrote? ("did that break a rule you wrote?")"""
    b = fc.book(book_id)
    end = fc.page_end(b, ch, page)
    rules = rules_list(book_id, end)
    if not rules:
        return {"flags": [], "checked": 0}
    text = fc.page_text(b, ch, page)[:12000]
    ans = sarvam.decide(text, {r["id"]: {"type": "noul", "instructions": f"The reader believes this rule of the story's world: \"{r['text']}\". "
                                          "Does something in this passage break, contradict or bend that rule?"} for r in rules})
    flags = []
    for r in rules:
        p = float((ans.get(r["id"]) or {}).get("noul", 0.0))
        if p >= 0.6:
            flags.append({"rule_id": r["id"], "rule": r["text"], "probability": round(p, 3), "chapter": ch, "page": page,
                          "prompt": "Did that break a rule you wrote?"})
    if flags:
        def save(s: dict) -> None:
            for r in s.get("rules", []):
                for f in flags:
                    if r["id"] == f["rule_id"] and {"chapter": ch, "page": page} not in [{"chapter": x["chapter"], "page": x["page"]} for x in r["breaks"]]:
                        r["breaks"].append({"chapter": ch, "page": page, "position": end, "probability": f["probability"]})
        fc.side_update(book_id, save)
    return {"flags": flags, "checked": len(rules)}


# ---------- M1: clue tracker ----------

def clues_list(book_id: str, position: int) -> list[dict]:
    fc.book(book_id)
    return [c for c in fc.side_load(book_id).get("clues", []) if c["position"] <= position]


def clue_add(book_id: str, text: str, position: int, quote: str | None = None, suspect: str | None = None) -> dict:
    b = fc.book(book_id)
    ch = fc.chapter_of(b, position)
    clue = {"id": fc.new_id(), "text": text.strip()[:400], "quote": (quote or "").strip()[:400] or None, "suspect": suspect,
            "position": position, "chapter": ch, "created": time.time()}
    if clue["quote"]:
        pos = fc.locate(b["chapters"][ch], clue["quote"], upto=position)
        if pos is not None:
            clue["position"] = pos
    fc.side_update(book_id, lambda s: s.setdefault("clues", []).append(clue))
    return clue


def clue_delete(book_id: str, clue_id: str) -> dict:
    fc.side_update(book_id, lambda s: s.__setitem__("clues", [c for c in s.get("clues", []) if c["id"] != clue_id]))
    return {"deleted": clue_id}


# ---------- M2: suspect board + suspicion replay ----------

def suspects(book_id: str, position: int) -> dict:
    people = fc.people_at(book_id, position)
    hist = fc.side_load(book_id).get("suspicion", {})
    out = []
    for p in people:
        h = [x for x in hist.get(p["name"], []) if x["position"] <= position]
        out.append({"name": p["name"], "about": p.get("about", ""), "first_chapter": p.get("first_chapter"),
                    "suspicion": h[-1]["value"] if h else 0.0, "history": h})
    return {"position": position, "suspects": out}


def set_suspicion(book_id: str, name: str, value: float, position: int, note: str | None = None) -> dict:
    b = fc.book(book_id)
    snap = {"value": round(max(0.0, min(1.0, value)), 3), "position": position, "chapter": fc.chapter_of(b, position),
            "note": (note or "")[:200] or None, "at": time.time()}

    def save(s: dict) -> None:
        h = s.setdefault("suspicion", {}).setdefault(name, [])
        if h and h[-1]["position"] == position:
            h[-1] = snap  # slider dragged again on the same page: keep one point
        else:
            h.append(snap)
    fc.side_update(book_id, save)
    return {"name": name, **snap}


def suspicion_replay(book_id: str, position: int) -> dict:
    """At the reveal: how your suspicion moved, and who the opened whodunit envelope points to (Prism)."""
    from app import moments
    board = suspects(book_id, position)
    tracked = [s for s in board["suspects"] if s["history"]]
    envs = [e for e in moments.list_envelopes(book_id, position) if e.get("status") == "opened" and e.get("outcome")]
    culprit = None
    reveal = None
    if envs and tracked:
        reveal = envs[-1]
        options = {s["name"]: f"{s['name']}: {s['about'][:120]}" for s in tracked}
        options["none"] = "None of these people"
        choice, ans = sarvam.choose({"question": reveal["question"], "what_happened": reveal["outcome"]},
                                    "Which of these people does what happened point to as the answer (the culprit or the one responsible)?", options)
        conf = float((ans.get("probabilities") or {}).get(choice, 0.0))
        culprit = choice if choice in options and choice != "none" and conf >= 0.5 else None
    b = fc.book(book_id)
    return {"position": position, "reveal": reveal and {"question": reveal["question"], "outcome": reveal["outcome"],
                                                          "chapter": fc.chapter_of(b, reveal.get("opened_at") or position)},
            "culprit": culprit,
            "tracks": [{"name": s["name"], "history": s["history"], "final": s["suspicion"], "is_culprit": s["name"] == culprit} for s in tracked]}


# ---------- M4: fair-play check ----------

FAIR_SYSTEM = """A mystery has just been answered. From the PASSAGES the reader read BEFORE the answer, pick the clues that fairly pointed to it.
Use only these passages. For each clue copy the exact words (6-20 words) from a passage and say in a few words why it pointed there.
Return JSON: {"clues": [{"passage": int (passage number), "quote": str, "why": str}]} at most 6, only real clues."""


def fair_play(book_id: str, position: int, envelope_id: str | None = None, question: str | None = None) -> dict:
    from app import moments
    b = fc.book(book_id)
    envs = moments.list_envelopes(book_id, position)
    env = next((e for e in envs if e["id"] == envelope_id), None) if envelope_id else None
    if env is None and not question:
        opened = [e for e in envs if e.get("status") == "opened" and e.get("outcome")]
        env = opened[-1] if opened else None
    if env is not None and env.get("status") != "opened":
        raise ValueError("That envelope hasn't opened yet: the book hasn't answered it.")
    if env is None and not question:
        raise ValueError("No mystery has been answered yet. Fair-play opens after a reveal.")
    q = env["question"] if env else question or ""
    outcome = env.get("outcome", "") if env else ""
    reveal_pos = (env.get("opened_at") if env else None) or position
    reveal_ch = fc.chapter_of(b, min(reveal_pos, position))
    before = b["chapters"][reveal_ch]["start"] - 1
    if before < 0:
        return {"question": q, "pointed": 0, "you_pinned": 0, "clues": [], "message": "The answer came before any clues could be laid."}
    hits = search.search(b, before, f"{q} {outcome}", k=12)
    hits.sort(key=lambda h: h["position"])
    listing = "\n\n".join(f"[{i}] {h['text'][:900]}" for i, h in enumerate(hits))
    data = sarvam.chat_json(FAIR_SYSTEM, f"Question: {q}\nThe answer: {outcome or '(see question)'}\n\nPASSAGES:\n{listing}", max_tokens=4000)
    pins = clues_list(book_id, position)
    clues = []
    for c in data.get("clues") or []:
        if not isinstance(c, dict) or not isinstance(c.get("passage"), int) or not 0 <= c["passage"] < len(hits):
            continue
        h = hits[c["passage"]]
        ch = b["chapters"][h["chapter"]]
        pos = fc.locate(ch, c.get("quote"), upto=before)
        if pos is None or not fc.verbatim(ch, c.get("quote", ""), upto=before):
            continue  # never show a quote that isn't in the text
        pinned = next((p for p in pins if abs(p["position"] - pos) <= 3 or
                       (p.get("quote") and fc._norm(c["quote"])[:30] in fc._norm(p["quote"]))), None)
        clues.append({"quote": c["quote"], "why": str(c.get("why") or "")[:160], "position": pos, "chapter": h["chapter"],
                      "chapter_title": h["chapter_title"], "pinned": pinned is not None, "your_clue_id": pinned and pinned["id"]})
    n, m = len(clues), sum(c["pinned"] for c in clues)
    msg = (f"{n} clue{'s' if n != 1 else ''} pointed here, you pinned {m}." if n else
           "The book didn't leave clear clues for this one. It wasn't a fair fight.")
    return {"question": q, "outcome": outcome, "pointed": n, "you_pinned": m, "clues": clues, "message": msg}
