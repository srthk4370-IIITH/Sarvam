"""Follow and Pull tools (PRD 7.2, 7.9): opening card + "why this book" (2.1), rewind to the moment (2.14),
spoilers by choice (2.15), reader-signed cards with nicknames (2.16), fold / filter (2.18),
library brain (2.24) and the guess-first fork (D3).

Everything reads the book through the spoiler wall (positions at or before the reader's), except
the explicit, logged spoiler unlock.
"""

from __future__ import annotations

import re
import time

from app import brain as brain_mod, user_state
from app import reading as rd
from app import search, store
from app.sarvam import client as sarvam

# ---------- 2.1 Opening card ----------

OPENING_SYSTEM = """You make an opening card for a reader about to start a book: three "silhouettes" from its first chapter,
shown as shadows that light up when the reader meets them. From the CANDIDATES (notes from chapter 1 only), pick the 3 most
intriguing: ideally two people and one place or open question. For each write a short shadow hint (max 8 words) that teases
WITHOUT naming them or giving away what happens, e.g. "A father who answers questions with jokes".
Use only the notes. Reply JSON: {"picks": [{"id": str (candidate id), "hint": str}]}"""


def _odd_card(kind: str, name: str) -> bool:
    """'a savage', or a letter listed as a place: not someone or somewhere to meet."""
    if kind == "question":
        return False
    words = re.sub(r"^(a|an|the)\s+", "", name.strip(), flags=re.I).split()
    if not words or not words[0][:1].isupper():
        return True
    return kind == "place" and bool(re.search(r"\b(letter|message|note|dream|memory)\b", name, re.I))


def opening(book_id: str, position: int = 0) -> dict:
    b = rd.book(book_id)
    first = rd.story_start_chapter(b)
    saved = rd.load(book_id).get("opening")
    if not saved:
        brain_mod.build(book_id, first)
        b = rd.book(book_id)
        brain = b.get("brain") or {}
        cands = []
        for p in brain.get("people", {}).values():
            if p["first_chapter"] == first:
                cands.append({"id": f"person:{p['name']}", "kind": "person", "name": p["name"],
                              "note": p["notes"][0]["text"] if p["notes"] else "", "first_pos": p["first_pos"]})
        for p in brain.get("places", {}).values():
            if p["first_chapter"] == first:
                cands.append({"id": f"place:{p['name']}", "kind": "place", "name": p["name"], "note": p.get("description", ""),
                              "first_pos": p["first_pos"]})
        for t in brain.get("threads", []):
            if t["chapter"] == first:
                cands.append({"id": f"question:{t['question'][:60]}", "kind": "question", "name": t["question"], "note": "",
                              "first_pos": t["pos"]})
        cands = [c for c in cands if not _odd_card(c["kind"], c["name"])]
        if not cands:
            return {"silhouettes": [], "why": get_why(book_id), "message": "The Story map hasn't found anyone yet."}
        listing = "\n".join(f"{c['id']} ({c['kind']}): {c['note'] or c['name']}" for c in cands[:20])
        data = sarvam.chat_json(OPENING_SYSTEM, listing, max_tokens=1500)
        by_id = {c["id"]: c for c in cands}
        picks = []
        for pk in data.get("picks", []):
            c = by_id.get(pk.get("id") if isinstance(pk, dict) else None)
            if c and c not in picks:
                hint = str(pk.get("hint", "")).strip()
                if c["kind"] != "question" and c["name"].split()[-1].lower() in hint.lower():
                    hint = {"person": "Someone you'll meet soon", "place": "A place that matters"}[c["kind"]]
                picks.append({**c, "hint": hint or "Someone you'll meet soon"})
        for c in cands:  # top up if the model picked fewer than 3
            if len(picks) >= 3:
                break
            if c not in picks:
                picks.append({**c, "hint": {"person": "Someone you'll meet soon", "place": "A place that matters",
                                            "question": "A question the book will raise"}[c["kind"]]})
        saved = {"silhouettes": picks[:3], "chapter": first}
        rd.update(book_id, lambda s: s.__setitem__("opening", saved))
    out = []
    for i, c in enumerate(x for x in saved["silhouettes"] if not _odd_card(x["kind"], x["name"])):
        lit = position >= c["first_pos"]
        out.append({"index": i, "kind": c["kind"], "hint": c["hint"], "lit": lit, "name": c["name"] if lit else None,
                    "note": c["note"] if lit else None})
    return {"silhouettes": out, "lit": sum(1 for s in out if s["lit"]), "why": get_why(book_id)}


def set_why(book_id: str, text: str | None = None, audio: bytes | None = None, filename: str = "why.webm",
            language: str = "unknown") -> dict:
    """'Why I started this book', in the reader's own voice; it plays back on the last page (G10)."""
    rd.book(book_id)
    entry = {"at": time.time(), "audio": None, "text": (text or "").strip() or None, "language": None}
    if audio:
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "webm"
        ext = ext if ext.isalnum() else "webm"
        name = f"why-{user_state.current()}.{ext}"
        (rd.media_dir(book_id) / name).write_bytes(audio)
        entry["audio"] = name
        if not entry["text"]:
            try:
                stt = sarvam.transcribe(audio, filename, language)
                entry["text"], entry["language"] = stt.get("text"), stt.get("language")
            except sarvam.CreditsExhausted:
                raise
            except sarvam.SarvamError:
                pass
    if not entry["audio"] and not entry["text"]:
        raise ValueError("Record a line or type one.")
    rd.update(book_id, lambda s: s.__setitem__("why", entry))
    return get_why(book_id)


def get_why(book_id: str) -> dict | None:
    w = rd.load(book_id).get("why")
    if not w:
        return None
    return {"text": w.get("text"), "has_audio": bool(w.get("audio")), "language": w.get("language"), "at": w.get("at")}


def why_audio_path(book_id: str):
    w = rd.load(book_id).get("why") or {}
    if not w.get("audio"):
        return None
    p = rd.media_dir(book_id) / w["audio"]
    return p if p.exists() else None


# ---------- 2.14 Rewind to the moment ----------

REWIND_SYSTEM = """A reader wants to jump back to a moment they remember. Pick the passage from the list that best matches it.
Only choose from the list (these are all pages the reader has already read). If none fits, use -1.
Reply JSON: {"index": int, "confidence": "high"|"low"}"""


def rewind(book_id: str, query: str, position: int) -> dict:
    b = rd.book(book_id)
    query = query.strip()
    if not query:
        raise ValueError("Say the moment, like “when she found the letter”.")
    resolved, _ = resolve_nicknames(book_id, query, position)
    hits = search.search(b, position, resolved, k=8)
    if not hits:
        return {"found": False, "message": "I couldn't find that in what you've read so far."}
    listing = "\n\n".join(f"{i}. [{h['chapter_title']}] {h['text'][:600]}" for i, h in enumerate(hits))
    data = sarvam.chat_json(REWIND_SYSTEM, f"Moment: {resolved}\n\nPassages:\n{listing}", max_tokens=600)
    idx = data.get("index")
    if not isinstance(idx, int) or not 0 <= idx < len(hits):
        return {"found": False, "message": "I couldn't find that in what you've read so far. Try other words."}
    h = hits[idx]
    here = rd.locate(b, position)
    return {"found": True, "position": h["position"], "chapter": h["chapter"], "page": h["page"],
            "chapter_title": h["chapter_title"], "quote": rd.quote_at(b, h["position"]),
            "confidence": data.get("confidence", "low"),
            "back_to": {"position": position, "chapter": here["chapter"], "page": here["page"]},
            "message": f"Here: {rd.nice_title(h['chapter_title'])}."}


# ---------- 2.15 Spoilers by choice ----------

SPOILER_WARNING = ("This answer may reveal what happens after your page. Spoilers can't be unread. "
                   "Unlock just this one answer?")

UNLOCK_SYSTEM = """A reader of "{title}" has EXPLICITLY unlocked one spoiler. Use the tools to search the WHOLE book (try several
searches with different words, and read around promising passages, especially late in the book), then answer the question
briefly and plainly. Use only what the tools return; if the text doesn't answer it, say you can't tell from the text.
Never invent quotes. Answer in one to three full sentences, in the language with code {language}.
When done, reply ONLY with JSON: {{"answer": str, "source_positions": [int]}}"""


def unlock_spoiler(book_id: str, question: str, position: int, confirm: bool, language: str = "en-IN") -> dict:
    """The one deliberate hole in the spoiler wall: the agent searches the whole book, once, and it's logged."""
    from app import companion

    b = rd.book(book_id)
    if not confirm:
        return {"needs_confirm": True, "warning": SPOILER_WARNING}
    q, _ = resolve_nicknames(book_id, question, position)
    end = b["total_positions"] - 1
    data = companion._agent(b, end, UNLOCK_SYSTEM.format(title=b["title"], language=language), q)
    if not data:  # the model's reply couldn't be read: say so instead of a 500
        raise sarvam.SarvamError("No answer came back.")
    answer = str(data.get("answer") or data.get("text") or "").strip()
    docs = {d["position"]: d for d in search.passages_upto(b, end)}
    srcs = []
    for p in [x for x in data.get("source_positions", []) if isinstance(x, int)][:3]:
        d = docs.get(p) or next((docs[k] for k in sorted(docs) if k >= p), None)
        if d and d not in srcs:
            srcs.append(d)
    if len(answer.strip(". ")) < 3:
        answer, srcs = "I couldn't find the answer in the book's text. Try asking it another way.", []
    entry = {"question": question, "position": position, "at": time.time(), "source_chapters": [s["chapter"] for s in srcs]}
    rd.update(book_id, lambda s: s.setdefault("spoilers_unlocked", []).append(entry))
    return {"needs_confirm": False, "answer": answer, "logged": True,
            "sources": [{"position": s["position"], "chapter": s["chapter"], "page": s["page"],
                         "chapter_title": s["chapter_title"], "text": s["text"][:400]} for s in srcs]}


def spoiler_log(book_id: str) -> list[dict]:
    rd.book(book_id)
    return rd.load(book_id).get("spoilers_unlocked", [])


# ---------- 2.16 Reader-signed cards ----------

def cards(book_id: str, position: int) -> dict:
    v = brain_mod.view(book_id, position)
    signed = rd.load(book_id).get("cards", {})
    out = []
    for p in v["people"]:
        s = signed.get(p["name"].lower(), {})
        out.append({"name": p["name"], "about": p["about"], "aliases": p["aliases"], "first_chapter": p["first_chapter"],
                    "confirmed": s.get("confirmed", False), "nickname": s.get("nickname"), "note": s.get("note")})
    return {"cards": out, "signed": sum(1 for c in out if c["confirmed"] or c["nickname"])}


def sign_card(book_id: str, name: str, position: int, confirmed: bool = True, nickname: str | None = None,
              note: str | None = None) -> dict:
    v = brain_mod.view(book_id, position)
    hit = next((p for p in v["people"] if p["name"].lower() == name.strip().lower()), None)
    if not hit:
        raise LookupError("You haven't met this character yet.")
    nickname = (nickname or "").strip()[:40] or None
    if nickname:
        clash = [k for k, c in rd.load(book_id).get("cards", {}).items()
                 if (c.get("nickname") or "").lower() == nickname.lower() and k != hit["name"].lower()]
        if clash:
            raise ValueError(f"You already call someone else “{nickname}”.")
    card = {"confirmed": confirmed, "nickname": nickname, "note": (note or "").strip()[:500] or None, "at": time.time()}
    rd.update(book_id, lambda s: s.setdefault("cards", {}).__setitem__(hit["name"].lower(), card))
    return {"name": hit["name"], "about": hit["about"], **card}


def nicknames(book_id: str) -> dict[str, str]:
    """nickname (lowercase) → real name."""
    out = {}
    b = store.get_book(book_id) or {}
    people = (b.get("brain") or {}).get("people", {})
    for key, c in rd.load(book_id).get("cards", {}).items():
        if c.get("nickname"):
            out[c["nickname"].lower()] = people.get(key, {}).get("name", key.title())
    return out


def resolve_nicknames(book_id: str, text: str, position: int | None = None) -> tuple[str, list[dict]]:
    """Nicknames work everywhere (2.16): 'Lizzy-bear' → 'Elizabeth Bennet (Lizzy-bear)' before ask/talk/rewind."""
    used = []
    for nick, real in sorted(nicknames(book_id).items(), key=lambda kv: -len(kv[0])):
        pat = re.compile(rf"(?<!\w){re.escape(nick)}(?!\w)", re.IGNORECASE)
        if pat.search(text):
            text = pat.sub(f"{real} ({nick})", text)
            used.append({"nickname": nick, "name": real})
    return text, used


def resolve_character(book_id: str, character: str) -> str:
    return nicknames(book_id).get(character.strip().lower(), character)


# ---------- 2.18 Fold / filter ----------

FOLD_MODES = {
    # mode: (question, fold when the answer is yes?)
    "descriptions": ("Is passage {pid} mostly description (landscape, rooms, weather, appearance) with little action or dialogue?", True),
    "context": ("Is passage {pid} mostly background context (history, setting, other people's affairs) rather than the main person's own actions and thoughts?", True),
    "ideas": ("Does passage {pid} state or develop one of the author's key ideas?", False),
    "arguments": ("Does passage {pid} make or support an argument or claim?", False),
    "steps": ("Does passage {pid} give the reader a practical step, exercise or instruction?", False),
}


def fold_settings(book_id: str) -> dict:
    return rd.load(book_id).get("fold_settings", {"enabled": False, "mode": "descriptions"})


def set_fold(book_id: str, enabled: bool, mode: str = "descriptions") -> dict:
    if mode not in FOLD_MODES:
        raise ValueError(f"mode must be one of: {', '.join(FOLD_MODES)}")
    rd.book(book_id)
    rd.update(book_id, lambda s: s.__setitem__("fold_settings", {"enabled": enabled, "mode": mode}))
    return fold_settings(book_id)


def _quote_share(text: str) -> float:
    q = sum(len(m) for m in re.findall(r"[“\"][^”\"]*[”\"]", text))
    return q / max(len(text), 1)


def fold(book_id: str, chapter: int, page: int, preview: bool = False) -> dict:
    """Off by default. When on, folded passages come back with a one-line stub; the full text is always kept."""
    b = rd.book(book_id)
    settings = fold_settings(book_id)
    ps = rd.page_passages(rd.chapter(b, chapter), page)
    base = [{"start": p["start"], "fold": False, "label": None,
             "seconds": round(rd.words(rd.passage_text(p)) / (rd.WPM / 60))} for p in ps]
    if not settings["enabled"] and not preview:
        return {**settings, "passages": base}
    mode = settings["mode"]
    key = f"{mode}:{chapter}:{page}"
    cached = rd.load(book_id).get("fold", {}).get(key)
    if cached is None:
        question, fold_if_yes = FOLD_MODES[mode]
        min_len = 300 if mode == "descriptions" else 120
        cands = [p for p in ps if len(rd.passage_text(p)) >= min_len and not rd.passage_text(p).startswith("[Illustration")
                 and (mode != "descriptions" or _quote_share(rd.passage_text(p)) < 0.25)]
        folded: dict[str, str] = {}
        if cands:
            state_doc = {"passages": {f"p{p['start']}": rd.passage_text(p)[:1500] for p in cands}}
            ans = sarvam.decide(state_doc, {f"p{p['start']}": {"type": "noul", "instructions": question.format(pid=f"p{p['start']}")}
                                            for p in cands})
            for p in cands:
                yes = float(ans.get(f"p{p['start']}", {}).get("noul", 0)) >= 0.6
                if yes == fold_if_yes:
                    folded[f"p{p['start']}"] = ""
            if folded:
                listing = "\n\n".join(f"{pid}: {state_doc['passages'][pid][:900]}" for pid in folded)
                data = sarvam.chat_json("Give each passage a 3-6 word label saying what it describes, using only the passage "
                                        "(e.g. \"The valley at dawn\"). Reply JSON: {\"labels\": {\"<id>\": str}}", listing,
                                        max_tokens=1000)
                labels = data.get("labels") if isinstance(data.get("labels"), dict) else {}
                for pid in folded:
                    folded[pid] = str(labels.get(pid) or "A passage of description")[:60]
        cached = folded
        rd.update(book_id, lambda s: s.setdefault("fold", {}).__setitem__(key, cached))
    for item in base:
        label = cached.get(f"p{item['start']}")
        if label is not None:
            item.update(fold=True, label=label)
    return {**settings, "preview": preview and not settings["enabled"], "passages": base,
            "folded": sum(1 for i in base if i["fold"])}


# ---------- 2.24 Library brain ----------

LIBRARY_SYSTEM = """You find links between books a reader is reading, to help them remember by connecting ideas.
Use ONLY the notes given (each book's notes cover only the pages the reader has read). Never use outside knowledge of these books
and never mention anything not in the notes. Find up to 5 meaningful links: shared themes, contrasting situations, similar people,
places or ideas. Reply JSON: {"links": [{"books": [book_id, book_id], "kind": "theme"|"person"|"place"|"idea"|"contrast",
"label": str (max 8 words), "why": str (one sentence a reader would find thoughtful)}]}"""


def _notes(book_id: str, position: int) -> dict | None:
    b = store.get_book(book_id)
    if not b or not b.get("brain"):
        return None
    v = brain_mod.view(book_id, position)
    if not v["people"] and not v["events"]:
        return None
    return {"book_id": book_id, "title": b["title"], "author": b.get("author"),
            "genre": (b.get("genre") or {}).get("primary"),
            "read_upto_chapter": rd.locate(b, position)["chapter"],
            "people": [f"{p['name']}: {p['about']}" for p in v["people"]][:12],
            "places": [p["name"] for p in v["places"]][:8],
            "events": [e["summary"] for e in v["events"]][-12:],
            "questions": [t["question"] for t in v["threads"] if not t["resolved"]][:6]}


def library_links(books: list[dict] | None = None) -> dict:
    """Links between the reader's books, only through the parts they've read. Default: every book with a saved position."""
    if not books:
        books = []
        for summ in store.list_books():
            pos = rd.load(summ["id"]).get("last_position", 0)
            if pos > 0:
                books.append({"book_id": summ["id"], "position": pos})
    notes = [n for n in (_notes(x["book_id"], int(x.get("position", 0))) for x in books) if n]
    if len(notes) < 2:
        return {"books": [{"book_id": n["book_id"], "title": n["title"]} for n in notes], "links": [],
                "message": "Read a little of two books and they'll start to connect here."}
    links = []
    # Exact shared names first (cheap and certain).
    for i, a in enumerate(notes):
        for bnote in notes[i + 1:]:
            for kind, fa, fb in (("person", {p.split(":")[0].lower() for p in a["people"]}, {p.split(":")[0].lower() for p in bnote["people"]}),
                                 ("place", {x.lower() for x in a["places"]}, {x.lower() for x in bnote["places"]})):
                for name in sorted(fa & fb):
                    links.append({"books": [a["book_id"], bnote["book_id"]], "kind": kind, "label": f"{name.title()} in both",
                                  "why": "The same name appears in both books.", "source": "exact"})
    import json as _json
    data = sarvam.chat_json(LIBRARY_SYSTEM, _json.dumps(notes, ensure_ascii=False)[:14000], max_tokens=3000)
    ids = {n["book_id"] for n in notes}
    for l in data.get("links", []):
        if isinstance(l, dict) and len(set(l.get("books", [])) & ids) >= 2 and l.get("label"):
            links.append({"books": [x for x in l["books"] if x in ids][:2], "kind": l.get("kind", "theme"),
                          "label": l["label"], "why": l.get("why", ""), "source": "sarvam-105b"})
    return {"books": [{"book_id": n["book_id"], "title": n["title"], "read_upto_chapter": n["read_upto_chapter"]} for n in notes],
            "links": links[:8]}


def book_links(book_id: str, position: int) -> dict:
    """Library brain from one book's point of view."""
    rd.book(book_id)
    rd.update(book_id, lambda s: s.__setitem__("last_position", max(s.get("last_position", 0), position)))
    out = library_links()
    out["links"] = [l for l in out["links"] if book_id in l["books"]]
    return out


# ---------- D3 Guess-first fork ----------

WHY_RE = re.compile(r"(^|\b)(why|how come|what made|what caused|what drove|reason|kyun|kyon|kyu)\b|क्यों|ஏன்|ఎందుకు|ಏಕೆ|কেন|કેમ|का\?",
                    re.IGNORECASE)


def guess_offer(question: str) -> dict:
    offer = bool(WHY_RE.search(question))
    return {"offer": offer, "choices": ["Let me guess first", "Just tell me"] if offer else []}


def guess_check(book_id: str, question: str, guess: str, position: int, language: str = "en-IN") -> dict:
    """The reader guessed first; now the book's answer, and how close the guess was (Prism)."""
    from app.reading_voice import ask_in

    ans = ask_in(book_id, question, position, "guide", language)
    if ans.get("kind") == "pin":
        return {"verdict": "later", "message": "The book hasn't answered this yet. Make a prediction and seal it in an envelope?",
                "answer": ans.get("text"), "sources": [], "seal_suggestion": {"question": question, "guess": guess}}
    score = sarvam.decide({"question": question, "reader_guess": guess, "answer_from_the_book": ans.get("text", "")},
                          {"q": {"type": "score", "instructions": "How close is the reader's guess to the answer from the book?",
                                 "criteria": ["unrelated", "mostly off", "partly right", "mostly right", "spot on"]}})["q"]
    v = score.get("score")
    if v is None:
        probs = score.get("probabilities") or {}
        crit = ["unrelated", "mostly off", "partly right", "mostly right", "spot on"]
        v = sum(i * float(probs.get(k, 0)) for i, k in enumerate(crit)) if probs else 0
    v = float(v)
    closeness = round(min(max(v / 4, 0.0), 1.0), 2)  # Prism score runs 0..4
    verdict = "called_it" if closeness >= 0.7 else "close" if closeness >= 0.4 else "different"
    msg = {"called_it": "You called it.", "close": "Close. Here's how the book puts it.",
           "different": "Interesting guess. Here's what the book says."}[verdict]
    return {"verdict": verdict, "closeness": closeness, "message": msg, "answer": ans.get("text", ""),
            "sources": ans.get("sources", [])}
