"""Today (PRD G1, G2): the daily 3-5 minute audio episode and the spaced-repetition queue.

Episode = cold open on the last line read (cast voice later) → the reader's own words
("Yesterday you said…") → one recall question → one opened envelope → a tease of an open question.
Memory items come from Brain events the reader has passed; intervals grow 1 → 3 → 7 → 14 days.
"""

from __future__ import annotations

import time

from app import brain as brain_mod
from app import reader_model, search, state, store, you
from app.sarvam import client as sarvam

DAY = 86400
INTERVALS = [1, 3, 7, 14, 30]


def _due_item(book_id: str, position: int) -> dict | None:
    v = brain_mod.view(book_id, position)
    events = [e for e in v["events"] if not e.get("partial")]  # ids index the finished-chapter events
    if not events:
        return None
    mem = state.load(book_id).setdefault("memory", {})
    now = time.time()
    due = []
    for i, e in enumerate(events[:-3] or events):  # prefer older events: spacing
        key = f"event:{i}"
        m = mem.get(key, {"level": 0, "due": 0})
        if m["due"] <= now:
            due.append((key, m, e))
    if not due:
        return None
    due.sort(key=lambda d: d[1]["due"])
    # Among due memories, ask first about what this reader asked, pinned or follows.
    oldest = [d for d in due if d[1]["due"] == due[0][1]["due"]]  # never-reviewed items tie at 0
    pick, why = reader_model.best_match(book_id, position, [d[2]["summary"] for d in oldest])
    key, _, e = oldest[pick or 0]
    q = sarvam.chat_json(
        "Turn this story event into ONE short recall question about its meaning: why it happened, what it showed about "
        "someone, or what it changed. Never ask for a name, a place, a date or a number (no 'who', 'where', 'when', 'how many'). "
        "Do not include the answer. Example: event 'Darcy refuses to dance with Elizabeth, calling her tolerable' → "
        "'What did Darcy's remark at the ball show about him, and how did Elizabeth take it?'. Reply JSON: {\"question\": str}",
        e["summary"],
    ).get("question")
    return {"id": key, "question": q, "answer": e["summary"], "chapter": e["chapter"], "why": why}


def episode(books: list[dict], language: str = "en-IN") -> dict:
    """books: [{book_id, position}] the reader is reading."""
    parts: list[dict] = []
    items: list[dict] = []
    for b in books[:3]:
        book = store.get_book(b["book_id"])
        if book is None:
            continue
        pos = int(b["position"])
        brain_mod.build(book["id"], search.locate(book, pos)["chapter"])
        docs = search.passages_upto(book, pos)
        from app.ingest import split_sentences
        last_line = split_sentences(docs[-1]["text"])[-1][:300] if docs else ""
        st = state.load(book["id"])
        your_words = None
        for e in reversed(st.get("envelopes", [])):
            your_words = f"You predicted: \"{e['guess']}\""
            if e.get("status") == "opened":
                break
        opened = [e for e in st.get("envelopes", []) if e.get("status") == "opened"]
        reveal = opened[-1] if opened else None
        v = brain_mod.view(book["id"], pos)
        tease = next((t["question"] for t in reversed(v["threads"]) if not t["resolved"]), None)
        item = _due_item(book["id"], pos)
        if item:
            items.append({"book_id": book["id"], **{k: item[k] for k in ("id", "question", "chapter", "why")}})
        parts.append({"title": book["title"], "last_line": last_line, "your_words": your_words,
                      "reveal": reveal and {"question": reveal["question"], "guess": reveal["guess"], "outcome": reveal.get("outcome"), "correct": reveal.get("correct")},
                      "recall_question": item and item["question"], "tease": tease})
    if not parts:
        return {"script": "Pick a book to start your first episode.", "audios": [], "items": []}
    data = sarvam.chat_json(
        "Write a warm 'Today' audio episode script (150-250 words) for a reader, like a short podcast host. Structure: "
        "1) cold open quoting the last line they read; 2) their own words back to them if given; 3) if a prediction opened, "
        "reveal whether they called it; 4) ask the recall question and say 'answer when you're ready'; 5) end on a curious tease "
        "of the open question, without answering it. Never invent plot facts beyond what is given. "
        f"Write in the language with code {language}. Reply JSON: {{\"script\": str}}",
        str(parts),
        cache=False,
    )
    script = data.get("script", "")
    if script:  # kept (text only) so the For-you feed can show today's episode
        made = {b["book_id"]: int(b["position"]) for b in books[:3] if store.get_book(b["book_id"])}
        ep = {"id": state.new_id(), "day": you.today_ist(), "at": time.time(), "script": script, "books": made}
        for book_id in made:
            state.update(book_id, lambda s: s.__setitem__("episode", ep))
    try:
        audios = sarvam.speak(script, language) if script else []
    except sarvam.SarvamError:
        audios = []
    return {"script": script, "audios": audios, "items": items, "parts": parts}


def answer(book_id: str, item_id: str, reply: str) -> dict:
    """Grade a spoken/typed recall answer with Prism and reschedule the item."""
    st = state.load(book_id)
    idx = int(item_id.split(":")[1])
    book = store.get_book(book_id)
    events = (book or {}).get("brain", {}).get("events", [])
    if not 0 <= idx < len(events):
        return {"feedback": "Couldn't find that question.", "correct": False}
    truth = events[idx]["summary"]
    score = sarvam.decide({"event": truth, "reader_answer": reply},
                          {"q": {"type": "score", "instructions": "How well does the reader's answer recall the event?",
                                 "criteria": ["not at all", "a little", "partly", "mostly", "fully"]}})["q"]
    level_score = float(score.get("score", 0))
    correct = level_score >= 2.5
    mem = st.setdefault("memory", {})
    m = mem.get(item_id, {"level": 0, "due": 0})
    m["level"] = min(m["level"] + 1, len(INTERVALS) - 1) if correct else 0
    m["due"] = time.time() + INTERVALS[m["level"]] * DAY
    state.update(book_id, lambda s: s.setdefault("memory", {}).__setitem__(item_id, m))
    return {"correct": correct, "feedback": ("You remembered it. " if correct else "Here's what happened: ") + truth,
            "next_in_days": INTERVALS[m["level"]]}
