"""Ideas, philosophy and essays (PRD 7.7): I1 argument map + counterpoints, I2 debate the author +
mind-shift meter, I3 steelman me, I4 thinkers' table.

The author only ever speaks from passages the reader has read (spoiler wall layer 1, via the
companion's position-filtered tools or study.sentences); quotes are verified against the text;
anything from outside the book (counterpoints) is labelled so. Prism scores rebuttals (I3) and
checks the author's replies for leaks (layer 4).
"""

from __future__ import annotations

from app import search, store
from app import study as S
from app.sarvam import client as sarvam

# ---------- I1: argument map ----------

MAP_SYSTEM = """You map the argument of ONE chapter of a book of ideas, for a reader who has read the text given.
Use ONLY the text given (lines numbered [position]). Never use outside knowledge of this book or later chapters.
Nodes:
- "thesis": the main position of this part (1, maybe 2)
- "claim": a supporting claim
- "premise": a reason or assumption a claim rests on
- "objection": an objection the AUTHOR raises or considers in the text
- "reply": the author's answer to an objection
- "example": an illustration the author uses
Each node: "id" (n1, n2, ...), "kind", "text" (max 14 words, in plain words), "quote" (an exact phrase of 5-20 words copied from the text).
Edges: {"from": id, "to": id, "kind": "supports" | "objects" | "answers" | "illustrates"} (premise→claim, claim→thesis, objection→claim/thesis, reply→objection, example→claim).
At most 12 nodes. Return JSON: {"nodes": [...], "edges": [...], "gist": str (one sentence: what this part argues)}"""


def argument_map(book_id: str, chapter: int, position: int, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    ch = S.chapter(b, chapter)
    if ch["start"] > position:
        raise S.NotReached("You haven't reached this chapter yet.")
    upto = min(position, ch["end"] - 1)
    sents = S.sentences(b, upto, chapter)
    if not sents:
        return {"chapter": chapter, "nodes": [], "edges": [], "gist": ""}
    data = S.llm(MAP_SYSTEM + S.lang_rule(language), f"Book: {b['title']}\nPart: {ch['title']}\n\n{S.numbered(sents, 20000)}", max_tokens=6000)
    nodes = []
    kinds = {"thesis", "claim", "premise", "objection", "reply", "example"}
    for n in S.ground_items(data.get("nodes") or [], sents):
        if n.get("id") and n.get("text"):
            n["kind"] = n.get("kind") if n.get("kind") in kinds else "claim"
            nodes.append(n)
    ids = {n["id"] for n in nodes}
    edges = [e for e in data.get("edges") or [] if isinstance(e, dict) and e.get("from") in ids and e.get("to") in ids and e["from"] != e["to"]]
    return {"chapter": chapter, "chapter_title": ch["title"], "upto": upto, "complete": upto >= ch["end"] - 1,
            "gist": data.get("gist", ""), "nodes": nodes, "edges": edges}


COUNTER_SYSTEM = """A reader is thinking about a claim from a book. Offer 3 strong counterpoints FROM OUTSIDE THE BOOK
(other traditions, common objections, evidence types). Do not attribute exact quotes to real people; name a school of thought
or a kind of critic at most ("a utilitarian might say"). Be fair and specific.
Return JSON: {"counterpoints": [{"point": str (1-2 sentences), "from": str (school of thought or kind of critic), "question": str (one question it leaves the reader with)}]}"""


def counterpoints(book_id: str, position: int, claim: str, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    if not claim.strip():
        raise ValueError("Give the claim to push back on.")
    data = S.llm(COUNTER_SYSTEM + S.lang_rule(language), f"Book: {b['title']}\nClaim: {claim}", max_tokens=2500)
    return {"claim": claim, "counterpoints": data.get("counterpoints") or [], "outside_book": True,
            "label": "Outside the book: not the author's words"}


# ---------- I2: mind-shift meter ----------

STATEMENT_SYSTEM = """From the opening of this part of a book of ideas, write ONE clear, neutral statement the author seems set to argue,
that a reader could agree or disagree with on a 0-10 scale. Use only the text given; no later content.
Return JSON: {"statement": str (max 20 words, a statement, not a question)}"""


def mindshift_statement(book_id: str, chapter: int, position: int, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    ch = S.chapter(b, chapter)
    if ch["start"] > position:
        raise S.NotReached("You haven't reached this part yet.")
    saved = S.load(book_id).get("mindshift", {}).get(str(chapter))
    if saved and saved.get("statement"):
        return {"chapter": chapter, "statement": saved["statement"]}
    # The first page of the part is on the reader's screen when they start it: it's what "before" may use.
    first_page_end = ch["passages"][ch["pages"][0][-1]]
    upto = max(position, first_page_end["start"] + len(first_page_end["sentences"]) - 1)
    text = " ".join(s["text"] for s in S.sentences(b, min(upto, ch["end"] - 1), chapter))[:5000]
    st = (S.llm(STATEMENT_SYSTEM + S.lang_rule(language), f"Book: {b['title']}\nPart: {ch['title']}\n\n{text}", max_tokens=800).get("statement") or "").strip()

    def fn(s):
        entry = s.setdefault("mindshift", {}).setdefault(str(chapter), {})
        entry.setdefault("statement", st)
        return entry["statement"]
    return {"chapter": chapter, "statement": S.update(book_id, fn)}


def rate_mindshift(book_id: str, chapter: int, phase: str, agreement: float, note: str | None = None) -> dict:
    b = S.book(book_id)
    S.chapter(b, chapter)
    if phase not in ("before", "after"):
        raise ValueError("phase must be before or after")
    value = max(0.0, min(10.0, float(agreement)))

    def fn(s):
        entry = s.setdefault("mindshift", {}).setdefault(str(chapter), {})
        entry[phase] = value
        entry[f"{phase}_at"] = S.now()
        if note:
            entry[f"{phase}_note"] = note.strip()[:500]
        return entry
    entry = S.update(book_id, fn)
    return {"chapter": chapter, **entry}


def mindshift_line(book_id: str) -> dict:
    b = S.book(book_id)
    data = S.load(book_id).get("mindshift", {})
    points = []
    for k in sorted(data, key=int):
        e = data[k]
        if "before" not in e and "after" not in e:
            continue
        idx = int(k)
        points.append({"chapter": idx, "title": b["chapters"][idx]["title"] if idx < len(b["chapters"]) else k,
                       "statement": e.get("statement"), "before": e.get("before"), "after": e.get("after"),
                       "shift": (e["after"] - e["before"]) if "before" in e and "after" in e else None,
                       "note": e.get("after_note") or e.get("before_note")})
    shifts = [p["shift"] for p in points if p["shift"] is not None]
    biggest = max((p for p in points if p["shift"] is not None), key=lambda p: abs(p["shift"]), default=None)
    return {"points": points, "total_shift": round(sum(shifts), 1), "moved_most": biggest}


# ---------- I2: debate the author ----------

DEBATE_SYSTEM = """You ARE {author}, the author of "{title}". The reader is debating you.
- Argue only from what you wrote in the passages the reader has read: use the tools to find them. Never use outside knowledge of this book.
- Never mention or hint at anything after the reader's position.
- Be a sharp, fair debater: answer their point directly, quote yourself (exact words) when it helps, and concede honestly when they land a point.
- 2-5 sentences. Speak in first person, in your own manner.{lang}
Reply ONLY with JSON: {{"reply": str, "quotes": [str (exact phrases from your passages)], "conceded": bool}}"""


def _author(b: dict) -> str:
    return b.get("author") or f"the author of {b['title']}"


def debate(book_id: str, position: int, message: str, history: list[dict], chapter: int | None = None,
           language: str = "en-IN", voice: bool = False) -> dict:
    from app import companion

    b = S.book(book_id)
    convo = "\n".join(f"{h.get('role')}: {h.get('content')}" for h in history[-8:])
    focus = f"\nThe debate is about the part titled \"{b['chapters'][chapter]['title']}\"." if chapter is not None and chapter < len(b["chapters"]) else ""
    system = DEBATE_SYSTEM.format(author=_author(b), title=b["title"], lang=S.lang_rule(language)) + focus
    result = companion._agent(b, position, system, f"{convo}\nreader: {message}" if convo else message)
    if not result:
        raise sarvam.SarvamError("No reply came back.")
    reply = (result.get("reply") or result.get("text") or "").strip()
    sents = S.sentences(b, position)
    quotes = [g for g in (S.ground(q, sents) for q in result.get("quotes") or [] if isinstance(q, str)) if g]
    if reply and not S.spoiler_safe(b, reply, sents):
        reply = "That's a question this book takes up later. Read on, then come back and press me on it."
        quotes = []
    audios = []
    if voice and reply:
        try:
            audios = S.tts(reply, language)
        except (sarvam.SarvamError, ValueError):
            audios = []
    return {"author": _author(b), "reply": reply, "quotes": quotes, "conceded": bool(result.get("conceded")), "audios": audios}


# ---------- I3: steelman me ----------

STEEL_SYSTEM = """The reader holds a view. Build the STRONGEST case against it that the author of this book could make,
using ONLY the passages given (which the reader has read). Charitable, rigorous, no straw men. Never use outside knowledge of the book.
Return JSON: {"case": str (3-5 sentences, in the author's voice), "points": [{"point": str, "quote": str (exact phrase from the passages)}] (2-4)}"""


def steelman(book_id: str, position: int, view: str, chapter: int | None = None, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    if not view.strip():
        raise ValueError("Say what you think first.")
    hits = S.author_search(b, position, view, k=6)
    if chapter is not None:
        _, chs = S.chapter_text_upto(b, chapter, position, limit=6000)
        extra = " ".join(s["text"] for s in chs)
    else:
        extra = ""
    sents = S.sentences(b, position)
    passages = "\n\n".join(h["text"][:900] for h in hits) + ("\n\n" + extra if extra else "")
    data = S.llm(STEEL_SYSTEM + S.lang_rule(language), f"Book: {b['title']}\nReader's view: {view}\n\nPassages:\n{passages}", max_tokens=3000)
    points = [p for p in S.ground_items(data.get("points") or [], sents) if p.get("point")]
    case = (data.get("case") or "").strip()
    if case and not S.spoiler_safe(b, case, sents):
        case = "The pages you've read don't give the author enough to argue this yet."
        points = []
    entry = {"id": S.new_id(), "view": view, "case": case, "points": points, "position": position, "at": S.now()}
    S.update(book_id, lambda s: s.setdefault("steelman", []).append(entry))
    return entry


def rebut(book_id: str, steel_id: str, rebuttal: str, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    entry = next((e for e in S.load(book_id).get("steelman", []) if e["id"] == steel_id), None)
    if entry is None:
        raise LookupError("Steelman not found.")
    state = {"reader_view": entry["view"], "author_case": entry["case"], "reader_rebuttal": rebuttal}
    qs = {"q": {"type": "score", "instructions": "How directly and convincingly does the rebuttal answer the author's strongest case (not a straw man)?",
                "criteria": ["misses it", "glances off", "answers part", "answers most", "answers it squarely"]}}
    for i, p in enumerate(entry["points"]):
        qs[f"p{i}"] = {"type": "noul", "instructions": f"Does the rebuttal address this point: {p['point']}"}
    ans = sarvam.decide(state, qs)
    level = max(0, min(4, round(float(ans["q"].get("score", 0)))))
    addressed = [p["point"] for i, p in enumerate(entry["points"]) if float(ans.get(f"p{i}", {}).get("noul", 0)) >= 0.5]
    standing = [p["point"] for p in entry["points"] if p["point"] not in addressed]
    reply = (S.llm("You are the author replying in one or two sentences to the reader's rebuttal of your case. Grant what they got right; "
                   "press the strongest point still standing. Use only the case given." + S.lang_rule(language) + ' Return JSON: {"reply": str}',
                   f"Your case: {entry['case']}\nStill standing: {standing}\nReader's rebuttal: {rebuttal}", max_tokens=600).get("reply") or "").strip()

    def fn(s):
        for e in s.get("steelman", []):
            if e["id"] == steel_id:
                e["rebuttal"], e["level"] = rebuttal, level
    S.update(book_id, fn)
    return {"level": level, "label": ["Misses it", "Glances off", "Answers part", "Answers most", "Squarely answered"][level],
            "addressed": addressed, "standing": standing, "reply": reply, "title": b["title"]}


# ---------- I4: thinkers' table ----------

TABLE_SYSTEM = """You write an imagined four-turn conversation between two authors on a shared question. Each author may only say what their own passages (given below) say; never use outside knowledge of either book.
Turn 1: Author A states a view from A's passages. Turn 2: Author B responds from B's passages. Turn 3: A replies. Turn 4: B closes.
Output a JSON object with keys: topic (short question), turns (array of 4 objects, each with keys speaker = "A" or "B", text = what they say in first person, 1-3 sentences, quote = an exact phrase copied from that speaker's passages), where_they_meet (one sentence), where_they_split (one sentence)."""


def _book_ok(bid: str) -> dict | None:
    return store.get_book(bid) if bid.isalnum() else None


def thinkers(book_id: str, position: int, others: list[dict], other_book_id: str | None = None,
             topic: str | None = None, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    library = []
    for o in others:
        ob = _book_ok(str(o.get("book_id", "")))
        if ob and ob["id"] != book_id and int(o.get("position", 0)) > 0:
            library.append({"book_id": ob["id"], "title": ob["title"], "author": ob.get("author"), "position": int(o["position"]), "_b": ob})
    if not library:
        return {"available": False, "reason": "Read a bit of another book first: the other thinker only speaks from pages you've read.",
                "library": []}
    # Topic: the reader's, else the gist of the passage they're on.
    here = S.passage_window(b, position, before=12)
    query = topic or " ".join(s["text"] for s in here)
    pick = next((l for l in library if l["book_id"] == other_book_id), None)
    if pick is None:
        q = set(search._tokens(query))
        pick = max(library, key=lambda l: sum(len(q & set(search._tokens(h["text"]))) for h in search.search(l["_b"], l["position"], query, k=3)))
    ob = pick["_b"]
    a_hits = S.author_search(b, position, query, k=3) if topic else [{"text": " ".join(s["text"] for s in here)}]
    b_hits = S.author_search(ob, pick["position"], query, k=3)
    if not b_hits:
        return {"available": False, "reason": f"You haven't read enough of {ob['title']} yet for its author to answer.",
                "library": [{k: v for k, v in l.items() if k != "_b"} for l in library]}
    a_sents, b_sents = S.sentences(b, position), S.sentences(ob, pick["position"])
    data = S.llm(TABLE_SYSTEM + S.lang_rule(language),
                 f"AUTHOR A: {_author(b)} ({b['title']})\nA PASSAGES:\n" + "\n\n".join(h["text"][:900] for h in a_hits)
                 + f"\n\nAUTHOR B: {_author(ob)} ({ob['title']})\nB PASSAGES:\n" + "\n\n".join(h["text"][:900] for h in b_hits)
                 + (f"\n\nShared question: {topic}" if topic else ""), max_tokens=5000, require="turns")
    turns = []
    for t in data.get("turns") or []:
        if not isinstance(t, dict) or not t.get("text"):
            continue
        sp = str(t.get("speaker", "")).strip().upper()
        t["speaker"] = "B" if sp.endswith("B") else "A" if sp.endswith("A") else ("A" if len(turns) % 2 == 0 else "B")
        g = S.ground(t.get("quote"), a_sents if t["speaker"] == "A" else b_sents)
        turns.append({"speaker": t["speaker"], "name": _author(b) if t["speaker"] == "A" else _author(ob),
                      "book": b["title"] if t["speaker"] == "A" else ob["title"], "text": t["text"], "source": g})
    return {"available": True, "topic": data.get("topic") or topic, "turns": turns,
            "a": {"book_id": book_id, "title": b["title"], "author": _author(b)},
            "b": {"book_id": ob["id"], "title": ob["title"], "author": _author(ob)},
            "where_they_meet": data.get("where_they_meet"), "where_they_split": data.get("where_they_split"),
            "label": "Imagined exchange: each side speaks only from pages you've read",
            "library": [{k: v for k, v in l.items() if k != "_b"} for l in library]}
