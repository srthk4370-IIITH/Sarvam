"""Academic blocks (PRD 7.6): A1 study pack + explainers, A2 guess the next step,
A3 teach the curious kid, A4 confusion pins, A5 exam mode.

Spoiler wall: every generator reads only text at or before the reader's position (study.sentences).
Prism (sarvam-prism) scores closeness (A2), coverage (A3), practice answers (A1) and decides when a
later passage resolves a confusion (A4). sarvam-105b writes; Bulbul voices the kid.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import re

from app import reader_model, search
from app import study as S
from app.sarvam import client as sarvam
from app.sarvam import models

INTERVALS = [1, 3, 7, 14, 30]  # days, same ladder as Today (G2)
CLOSENESS = ["unrelated", "a different idea", "on the right track", "nearly the same step", "the same step"]
CLOSENESS_LABEL = ["Different route", "A different idea", "On the right track", "Nearly there", "You called it"]


def _upto_for_chapter(b: dict, chapter: int, position: int) -> int:
    """Stable cut-off: the whole chapter once it's finished, else the reader's position (cache-friendly)."""
    ch = S.chapter(b, chapter)
    if ch["start"] > position:
        raise S.NotReached("You haven't reached this chapter yet.")
    return min(position, ch["end"] - 1)


# ---------- A1: study pack (formula sheet, concepts, flashcards, practice, quiz) ----------

PACK_SYSTEM = """You make a study pack for ONE chapter of a textbook, for a reader who has read the text given.
Use ONLY the text given (lines are numbered [position]). Never add facts the text does not contain, and never refer to later chapters.
Prefer meaning over trivia: ask why and how, not names and dates.
Every item must carry "quote": a short exact phrase (5-25 words) copied from the text that supports it.
Return JSON:
{"formulas": [{"name": str, "expression": str (as written, plain text), "meaning": str (what each part means, 1-2 sentences), "quote": str}],
 "concepts": [{"term": str, "definition": str (in the text's own sense), "quote": str}],
 "flashcards": [{"front": str (a question), "back": str (a short answer), "quote": str}],
 "practice": [{"task": str (a small task the reader can do with this chapter's method), "hint": str, "answer": str, "quote": str}],
 "quiz": [{"question": str, "options": [str, str, str, str], "answer": int (0-3), "why": str, "quote": str}]}
At most: 6 formulas (empty list if the chapter has none: rules, methods and identities count), 6 concepts, 8 flashcards, 3 practice tasks, 5 quiz questions."""


def study_pack(book_id: str, chapter: int, position: int, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    upto = _upto_for_chapter(b, chapter, position)
    sents = S.sentences(b, upto, chapter)
    if not sents:
        return {"chapter": chapter, "formulas": [], "concepts": [], "flashcards": [], "practice": [], "quiz": [], "upto": upto}
    data = S.llm(PACK_SYSTEM + S.lang_rule(language),
                 f"Book: {b['title']}\nChapter: {S.chapter(b, chapter)['title']}\n\n{S.numbered(sents)}", max_tokens=9000)
    out: dict = {"chapter": chapter, "chapter_title": S.chapter(b, chapter)["title"], "upto": upto,
                 "complete": upto >= S.chapter(b, chapter)["end"] - 1}
    for key in ("formulas", "concepts", "flashcards", "practice", "quiz"):
        out[key] = S.ground_items(data.get(key) or [], sents)
    for c in out["flashcards"]:
        c["id"] = _card_id(chapter, c.get("front", ""))
    out["quiz"] = [q for q in out["quiz"] if isinstance(q.get("options"), list) and len(q["options"]) >= 2
                   and isinstance(q.get("answer"), int) and 0 <= q["answer"] < len(q["options"])]
    kept = set(S.load(book_id).get("cards", {}))
    for c in out["flashcards"]:
        c["kept"] = c["id"] in kept
    return out


def check_practice(task: str, expected: str, attempt: str) -> dict:
    """Prism grades a practice attempt against the pack's answer. Feedback, not a score to chase (PRD 4.2a)."""
    ans = sarvam.decide({"task": task, "expected_answer": expected, "reader_attempt": attempt},
                        {"q": {"type": "score", "instructions": "How well does the reader's attempt solve the task, compared with the expected answer? Ignore wording and formatting.",
                               "criteria": ["off track", "started", "partly", "mostly", "fully"]}})["q"]
    score = float(ans.get("score", 0))
    level = max(0, min(4, round(score)))
    label = ["Not yet: try the hint", "A start", "Partly there", "Mostly right", "Solved"][level]
    return {"level": level, "label": label, "solved": level >= 3, "expected": expected}


# ---------- A1 + I1: explainers (steps, code, compare, analogy, jargon) ----------

EXPLAIN = {
    "steps": ("Explain the passage step by step for a learner: break its reasoning or method into 3-6 concrete steps, each with what is done and why. "
              "Use only the passage and the earlier text. Write real content, never placeholders. "
              'Return JSON: {"steps": [{"step": "<what is done, one sentence>", "why": "<why it works, one sentence>"}], '
              '"summary": "<the whole idea in one sentence>", "quote": "<an exact phrase copied from the passage>"}'),
    "code": ("The passage contains code, a calculation or a procedure. Explain it line by line in plain words. "
             "Write real content, never placeholders. "
             'Return JSON: {"lines": [{"code": "<the line or expression, copied>", "explanation": "<plain words>"}], "summary": "<one sentence>"}'),
    "analogy": ("Give two everyday analogies that make the passage's idea click. They are OUR analogies, not the author's: never present them as the book's. "
                "Write real content, never placeholders. "
                'Return JSON: {"analogies": [{"analogy": "<the analogy, 1-2 sentences>", "maps": "<which part maps to which>"}], "idea": "<the idea in one plain sentence>"}'),
}


def explain(book_id: str, position: int, mode: str, text: str | None = None, term: str | None = None,
            other: str | None = None, chapter: int | None = None, language: str = "en-IN") -> dict:
    b = S.book(book_id)
    if mode == "compare":
        return _compare(b, position, term or "", other or "", language)
    if mode == "jargon":
        return _jargon(b, position, term, chapter, language)
    if mode not in EXPLAIN:
        raise ValueError("mode must be one of steps, code, compare, analogy, jargon")
    window = S.passage_window(b, position, before=12)
    here = S.sentence_at(b, position)
    if text and text.strip():
        passage = text.strip()
    elif here:  # the paragraph the reader is on (up to their position) and the one before it
        prev = S.sentences(b, here["passage_start"] - 1, start=max(0, here["passage_start"] - 6)) if here["passage_start"] else []
        passage = " ".join([x["text"] for x in prev[-3:]] + here["passage"][: position - here["passage_start"] + 1])
    else:
        passage = " ".join(x["text"] for x in window[-5:])
    if text and S.ground(text[:200], S.sentences(b, position)) is None:
        raise ValueError("Select text from the pages you've read.")
    earlier = " ".join(s["text"] for s in window[:-5])[-3000:]
    depth = reader_model.profile(book_id)["depth"]
    detail = {"light": "\nKeep it short and simple.", "deep": "\nThis reader likes depth: also say why it works."}.get(depth, "")
    data = S.llm(EXPLAIN[mode] + "\nNever use facts from later in the book." + detail + S.lang_rule(language),
                 f"Book: {b['title']}\nEarlier text (context): {earlier}\n\nPassage to explain:\n{passage}", max_tokens=4000)
    out = {"mode": mode, "passage": passage, **{k: v for k, v in data.items() if k != "quote"}}
    if mode == "steps":
        out["source"] = S.ground(data.get("quote"), window)
    if mode == "analogy":
        out["label"] = "Our analogies, not the author's"
        out["outside_book"] = True
    return out


def _compare(b: dict, position: int, a: str, c: str, language: str) -> dict:
    if not a.strip() or not c.strip():
        raise ValueError("Give two concepts to compare.")
    hits = {x["position"]: x for x in search.search(b, position, a, k=4) + search.search(b, position, c, k=4)}
    docs = sorted(hits.values(), key=lambda d: d["position"])
    sents = [s for d in docs for s in S.sentences(b, position, start=d["position"])[:len(d["text"]) // 40 + 4]]
    text = "\n\n".join(f"[{d['position']}] {d['text'][:900]}" for d in docs)
    data = S.llm(
        "Compare two concepts using ONLY the passages given from the book the reader has read. "
        "If the passages don't cover an aspect for a concept, write \"not covered in what you've read\". "
        'Return JSON: {"rows": [{"aspect": str, "a": str, "b": str}], "alike": str, "differ": str, '
        '"quotes": [str (exact short phrases from the passages)]}' + S.lang_rule(language),
        f"Concept A: {a}\nConcept B: {c}\n\nPassages:\n{text}", max_tokens=4000)
    quotes = [g for g in (S.ground(q, sents) for q in data.get("quotes") or []) if g]
    return {"mode": "compare", "a": a, "b": c, "rows": data.get("rows") or [], "alike": data.get("alike", ""),
            "differ": data.get("differ", ""), "sources": quotes}


JARGON_SYSTEM = """You explain specialised terms for a reader. For each term:
- "in_book": how THIS text defines or uses it, ONLY if the given text does; with "quote": an exact short phrase from the text. Otherwise null.
- "general": a plain general meaning (this is outside the book and will be labelled so), 1-2 sentences.
Return JSON: {"terms": [{"term": str, "in_book": str | null, "quote": str | null, "general": str}]}"""


def _jargon(b: dict, position: int, term: str | None, chapter: int | None, language: str) -> dict:
    if term:
        hits = search.search(b, position, term, k=4)
        sents = [s for h in hits for s in S.sentences(b, position, start=h["position"])[:6]]
        user = f"Term: {term}\n\nText (passages the reader has read that mention it):\n" + "\n".join(s["text"] for s in sents)
    else:
        ch = S.chapter_at(b, position) if chapter is None else chapter
        text, sents = S.chapter_text_upto(b, ch, position, limit=14000)
        user = f"Pick up to 8 terms in this text a newcomer would stumble on, then explain them.\n\nText:\n{text}"
    data = S.llm(JARGON_SYSTEM + S.lang_rule(language), user, max_tokens=4000)
    terms = []
    for t in data.get("terms") or []:
        if not isinstance(t, dict) or not t.get("term"):
            continue
        src = S.ground(t.get("quote"), sents) if t.get("in_book") else None
        terms.append({"term": t["term"], "in_book": t.get("in_book") if src else None, "source": src,
                      "general": t.get("general"), "general_label": "General meaning, outside the book"})
    return {"mode": "jargon", "terms": terms}


# ---------- Flashcards with spacing (feeds Today and exam mode) ----------

def _card_id(chapter: int, front: str) -> str:
    return "c" + hashlib.sha1(f"{chapter}:{front.strip().lower()}".encode()).hexdigest()[:10]


def keep_cards(book_id: str, cards: list[dict]) -> dict:
    """The reader keeps cards (they choose which). New cards are due tomorrow."""
    def fn(s):
        bank = s.setdefault("cards", {})
        for c in cards:
            front, back = (c.get("front") or "").strip(), (c.get("back") or "").strip()
            if not front or not back:
                continue
            cid = c.get("id") or _card_id(int(c.get("chapter", 0)), front)
            bank.setdefault(cid, {"id": cid, "front": front, "back": back, "chapter": int(c.get("chapter", 0)),
                                  "source": c.get("source"), "level": 0, "due": S.now() + S.DAY, "added": S.now(),
                                  "mine": bool(c.get("mine"))})
        return len(bank)
    total = S.update(book_id, fn)
    return {"kept": total}


def _exam_cap(s: dict) -> float | None:
    exam = s.get("exam")
    if not exam:
        return None
    days = (dt.date.fromisoformat(exam["date"]) - dt.date.today()).days
    return max(1, days // 2) if days > 0 else None


def list_cards(book_id: str, position: int, due_only: bool = False) -> dict:
    b = S.book(book_id)
    reader_ch = S.chapter_at(b, position)
    s = S.load(book_id)
    cards = [c for c in s.get("cards", {}).values() if c["chapter"] <= reader_ch]
    end_of_today = dt.datetime.combine(dt.date.today(), dt.time.max).timestamp()
    for c in cards:
        c["is_due"] = c["due"] <= end_of_today
    if due_only:
        cards = [c for c in cards if c["is_due"]]
    cards.sort(key=lambda c: c["due"])
    return {"cards": cards, "due": sum(1 for c in cards if c["is_due"])}


def review_card(book_id: str, card_id: str, remembered: bool) -> dict:
    def fn(s):
        c = s.get("cards", {}).get(card_id)
        if c is None:
            raise LookupError("Card not found.")
        c["level"] = min(c["level"] + 1, len(INTERVALS) - 1) if remembered else 0
        days = INTERVALS[c["level"]]
        cap = _exam_cap(s)
        if cap:
            days = min(days, cap)  # exam mode compresses spacing so every card comes back before the test
        c["due"] = S.now() + days * S.DAY
        c["reviews"] = c.get("reviews", 0) + 1
        return {"id": card_id, "next_in_days": days, "level": c["level"]}
    return S.update(book_id, fn)


# ---------- A2: guess the next step ----------

STEP_RE = re.compile(r"\d|=|\b(therefore|hence|thus|so that|we get|we have|gives|multipl|divid|subtract|add|equal|remainder|answer|result|follows)\b", re.I)


def next_step(book_id: str, position: int) -> dict:
    """Pick the next step-like line just after the reader's position; return the lead-up, keep the line hidden."""
    b = S.book(book_id)
    ch = S.chapter(b, S.chapter_at(b, position))
    ahead = S.sentences(b, min(position + 40, ch["end"] - 1), ch["index"], start=position + 1)
    blank = next((s for s in ahead if 25 <= len(s["text"]) <= 350 and STEP_RE.search(s["text"])), None)
    if blank is None:
        return {"available": False, "reason": "No worked step coming up on this page."}
    lead = S.sentences(b, blank["pos"] - 1, ch["index"], start=max(ch["start"], blank["pos"] - 4))
    return {"available": True, "chapter": ch["index"], "blank_position": blank["pos"],
            "lead": [{"position": s["pos"], "text": s["text"]} for s in lead],
            "blank_words": len(blank["text"].split())}


def check_step(book_id: str, blank_position: int, guess: str) -> dict:
    b = S.book(book_id)
    s = S.sentence_at(b, blank_position)
    if s is None:
        raise LookupError("Line not found.")
    lead = " ".join(x["text"] for x in S.sentences(b, blank_position - 1, s["chapter"], start=max(0, blank_position - 4)))
    ans = sarvam.decide({"text_so_far": lead, "actual_next_line": s["text"], "reader_prediction": guess},
                        {"q": {"type": "score", "instructions": "How close is the reader's prediction to the actual next line, in meaning and in the step it takes (not wording)?",
                               "criteria": CLOSENESS}})["q"]
    score = float(ans.get("score", 0))
    level = max(0, min(4, round(score)))

    def log(st):
        st.setdefault("step_guesses", []).append({"position": blank_position, "guess": guess, "level": level, "at": S.now()})
        recent = st["step_guesses"][-10:]
        return sum(1 for g in recent if g["level"] >= 3), len(recent)
    hits, n = S.update(book_id, log)
    return {"actual": s["text"], "position": blank_position, "closeness": round(score / 4, 2), "level": level,
            "label": CLOSENESS_LABEL[level], "recent": {"close": hits, "of": n},
            "note": "Guessing first helps you remember the step, even when the guess is off."}


# ---------- A3: teach the curious kid ----------

KID_NAME = "Mini"
POINTS_SYSTEM = """From the passages given (from a book the reader has read), list the 2-4 key points someone must get across to explain the concept.
Use ONLY the passages. Each point: one short plain sentence, plus "quote": an exact short phrase from the passages.
Return JSON: {"points": [{"point": str, "quote": str}]}"""

KID_SYSTEM = ("You are " + KID_NAME + ", a bright, curious 10-year-old. The reader is teaching you a concept from a book.\n"
              "Speak like a real kid: short, warm, simple words, one or two sentences.\n{task}\n"
              'Return JSON: {"reply": str}')


def _key_points(b: dict, chapter: int | None, position: int, concept: str) -> tuple[list[dict], list[dict]]:
    hits = search.search(b, position, concept, k=5)
    if chapter is not None:
        hits = [h for h in hits if h["chapter"] == chapter] or hits
    sents = [s for h in hits for s in S.sentences(b, position, start=h["position"])[:8]]
    if not sents:
        return [], []
    data = S.llm(POINTS_SYSTEM, f"Concept: {concept}\n\nPassages:\n" + "\n".join(s["text"] for s in sents), max_tokens=2500)
    pts = [p for p in S.ground_items(data.get("points") or [], sents) if p.get("point")]
    return pts[:4], sents


def teach(book_id: str, chapter: int | None, position: int, concept: str, explanation: str,
          followup_answer: str | None = None, language: str = "en-IN", voice: bool = True) -> dict:
    b = S.book(book_id)
    points, _ = _key_points(b, chapter, position, concept)
    if not points:
        return {"reply": f"Hmm, I can't find \"{concept}\" in the pages you've read. Pick something from them?", "done": True,
                "covered": [], "missed": [], "audios": []}
    said = explanation + ("\n\nWhen asked a follow-up, the reader added: " + followup_answer if followup_answer else "")
    qs = {f"p{i}": {"type": "noul", "instructions": f"Does the reader's explanation get this idea across (in any words)? Idea: {p['point']}"}
          for i, p in enumerate(points)}
    ans = sarvam.decide({"concept": concept, "reader_explanation": said}, qs)
    covered = [p for i, p in enumerate(points) if float(ans.get(f"p{i}", {}).get("noul", 0)) >= 0.5]
    missed = [p for p in points if p not in covered]

    if followup_answer is None and missed:
        task = (f"They explained \"{concept}\". Ask exactly ONE curious follow-up question that would make them explain this missing idea, "
                f"WITHOUT stating the idea yourself: \"{missed[0]['point']}\". Start by saying one thing you liked about their explanation.")
        done = False
    else:
        got = "; ".join(p["point"] for p in covered) or "a little"
        task = (f"They finished teaching you \"{concept}\". Thank them, and say back in kid words what you learned: {got}. "
                + ("End with a cheerful 'I think I get it!'" if not missed else "Admit one bit is still fuzzy for you, kindly."))
        done = True
    reply = (S.llm(KID_SYSTEM.replace("{task}", task) + S.lang_rule(language),
                   f"Reader's explanation: {said}", max_tokens=800, cache=True).get("reply") or "").strip()
    audios: list[str] = []
    if voice and reply:
        from app.cast import VOICE_POOLS
        kid = (VOICE_POOLS.get(language, {}).get("child") or [None])[0]
        try:
            audios = S.tts(reply, language, kid, pace=1.05)
        except (sarvam.SarvamError, ValueError):
            audios = []
    out = {"kid": KID_NAME, "reply": reply, "done": done, "audios": audios,
           "covered": [p["point"] for p in covered], "points_total": len(points)}
    if done:  # guide, don't tell: the missed points are shown only after the reader has had their go
        out["missed"] = [{"point": p["point"], "source": p["source"]} for p in missed]
    return out


# ---------- A4: confusion pins ----------

def add_confusion(book_id: str, position: int, note: str | None = None) -> dict:
    b = S.book(book_id)
    s = S.sentence_at(b, position)
    if s is None:
        raise LookupError("Passage not found.")
    pin = {"id": S.new_id(), "position": s["passage_start"], "chapter": s["chapter"], "text": " ".join(s["passage"])[:1200],
           "note": (note or "").strip()[:500], "created": S.now(), "status": "open", "checked_upto": s["passage_start"] + len(s["passage"]),
           "resolved_by": None, "seen_resolution": False, "last_surfaced": S.now()}
    S.update(book_id, lambda st: st.setdefault("confusions", []).append(pin))
    return pin


def _tokens(t: str) -> set[str]:
    return set(search._tokens(t))


def _try_resolve(b: dict, pin: dict, position: int) -> dict | None:
    """Look for a later passage (already read) that explains the pinned one; Prism decides."""
    docs = [d for d in search.passages_upto(b, position) if d["position"] >= pin["checked_upto"]]
    if not docs:
        return None
    want = _tokens(pin["text"] + " " + pin["note"])
    ranked = sorted(docs, key=lambda d: -len(want & _tokens(d["text"])))[:2]
    ranked = [d for d in ranked if len(want & _tokens(d["text"])) >= 3]
    if not ranked:
        return None
    st = {"confusing_passage": pin["text"], "what_confused_the_reader": pin["note"] or "(not said)"}
    qs = {}
    for i, d in enumerate(ranked):
        st[f"later_passage_{i}"] = d["text"][:1500]
        qs[f"c{i}"] = {"type": "noul", "instructions": f"Does later_passage_{i} explain or clear up what is confusing in the confusing passage?"}
    ans = sarvam.decide(st, qs)
    best = max(range(len(ranked)), key=lambda i: float(ans.get(f"c{i}", {}).get("noul", 0)))
    p = float(ans.get(f"c{best}", {}).get("noul", 0))
    if p < 0.6:
        return None
    d = ranked[best]
    return {"position": d["position"], "chapter": d["chapter"], "page": d["page"], "text": d["text"][:600], "confidence": round(p, 2)}


def list_confusions(book_id: str, position: int) -> dict:
    b = S.book(book_id)
    pins = [p for p in S.load(book_id).get("confusions", []) if p["position"] <= position]
    changed = {}
    for p in pins:
        if p["status"] == "open" and position - p["checked_upto"] >= 15:
            found = _try_resolve(b, p, position)
            changed[p["id"]] = {"checked_upto": position + 1, **({"status": "resolved", "resolved_by": found} if found else {})}
    t = S.now()
    for p in pins:
        p.update(changed.get(p["id"], {}))
        p["resurface"] = (p["status"] == "resolved" and not p["seen_resolution"]) or \
                         (p["status"] == "open" and t - p["last_surfaced"] > S.DAY)
    if changed:
        def fn(st):
            for p in st.get("confusions", []):
                p.update(changed.get(p["id"], {}))
        S.update(book_id, fn)
    return {"pins": pins, "open": sum(1 for p in pins if p["status"] == "open"),
            "resolved": sum(1 for p in pins if p["status"] == "resolved"), "resurface": [p["id"] for p in pins if p["resurface"]]}


def act_confusion(book_id: str, pin_id: str, action: str) -> dict:
    def fn(st):
        pins = st.get("confusions", [])
        for i, p in enumerate(pins):
            if p["id"] == pin_id:
                if action == "delete":
                    pins.pop(i)
                    return {"deleted": True}
                if action == "seen":
                    p["seen_resolution"] = True
                    p["last_surfaced"] = S.now()
                elif action == "resolve":  # "got it now": the reader's own call
                    p["status"], p["seen_resolution"] = "resolved", True
                    p["resolved_by"] = p.get("resolved_by") or {"by_reader": True}
                elif action == "reopen":
                    p["status"], p["resolved_by"], p["seen_resolution"] = "open", None, False
                else:
                    raise ValueError("action must be seen, resolve, reopen or delete")
                return p
        raise LookupError("Pin not found.")
    return S.update(book_id, fn)


# ---------- A5: exam mode ----------

def plan_exam(book_id: str, date: str, position: int, chapters: list[int] | None = None) -> dict:
    b = S.book(book_id)
    try:
        exam = dt.date.fromisoformat(date)
    except ValueError:
        raise ValueError("Date must be YYYY-MM-DD.")
    today = dt.date.today()
    days = (exam - today).days
    if days < 1:
        raise ValueError("Pick a test date after today.")
    real = [c for c in b["chapters"] if c["passages"] and c["title"].strip().lower() != b["title"].strip().lower()]
    chs = [c for c in real if chapters is None or c["index"] in chapters] or real
    read = [c["index"] for c in chs if c["end"] - 1 <= position]
    unread = [c["index"] for c in chs if c["index"] not in read]

    sessions: dict[dt.date, dict] = {}

    def add(day: dt.date, kind: str, idx: list[int]):
        if not idx:
            return
        s = sessions.setdefault(day, {"date": day.isoformat(), "kinds": [], "chapters": []})
        if kind not in s["kinds"]:
            s["kinds"].append(kind)
        s["chapters"] = sorted(set(s["chapters"]) | set(idx))

    # 1) New reading spread over the first ~60% of the time, leaving room for spaced reviews.
    learn_days = max(1, int(days * 0.6)) if unread else 0
    learned_on: dict[int, dt.date] = {i: today for i in read}
    for n, idx in enumerate(unread):
        day = today + dt.timedelta(days=min(learn_days - 1, n * learn_days // max(1, len(unread))))
        add(day, "read", [idx])
        learned_on[idx] = day
    # 2) Spaced reviews counted back from the exam (30, 14, 7, 3, 1 days before), plus 1 day after learning.
    for back in (30, 14, 7, 3, 1):
        day = exam - dt.timedelta(days=back)
        if day < today:
            continue
        add(day, "review", [i for i, d in learned_on.items() if d < day])
    for i, d in learned_on.items():
        nxt = d + dt.timedelta(days=1)
        if nxt < exam:
            add(nxt, "review", [i])
    add(exam - dt.timedelta(days=1) if days > 1 else today, "mock test", list(learned_on))
    plan = sorted(sessions.values(), key=lambda s: s["date"])
    titles = {c["index"]: c["title"] for c in b["chapters"]}
    for s in plan:
        s["chapter_titles"] = [titles[i] for i in s["chapters"]]
    exam_doc = {"date": exam.isoformat(), "chapters": [c["index"] for c in chs], "created": S.now(), "sessions": plan}
    S.update(book_id, lambda st: st.__setitem__("exam", exam_doc))
    return get_exam(book_id, position)


def get_exam(book_id: str, position: int) -> dict:
    st = S.load(book_id)
    exam = st.get("exam")
    if not exam:
        return {"exam": None}
    today = dt.date.today().isoformat()
    days_left = (dt.date.fromisoformat(exam["date"]) - dt.date.today()).days
    session = next((s for s in exam["sessions"] if s["date"] == today), None)
    upcoming = [s for s in exam["sessions"] if s["date"] > today][:3]
    cards = list_cards(book_id, position, due_only=True)
    if session:
        cards["cards"] = [c for c in cards["cards"] if c["chapter"] in session["chapters"]] or cards["cards"]
    # Exam mode aims at what the reader marked as confusing: those pins, and their chapters' cards first.
    stuck = [p for p in st.get("confusions", [])
             if p["status"] == "open" and p["position"] <= position and p["chapter"] in exam["chapters"]]
    weak = {p["chapter"] for p in stuck}
    cards["cards"] = sorted(cards["cards"], key=lambda c: c["chapter"] not in weak)
    return {"confusions": stuck, "exam": {"date": exam["date"], "chapters": exam["chapters"]}, "days_left": days_left, "sessions": exam["sessions"],
            "today": session, "upcoming": upcoming, "due_cards": cards["cards"][:20],
            "missed": [s for s in exam["sessions"] if s["date"] < today][-3:]}


def clear_exam(book_id: str) -> dict:
    S.update(book_id, lambda st: st.pop("exam", None))
    return {"exam": None}
