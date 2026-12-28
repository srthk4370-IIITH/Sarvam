"""Reading progress, stats and the opt-in streak (PRD G3, G7, PE3 history).

- `record` takes a reader event {book_id, position, seconds} from the reader (POST /you/progress).
- Stats: minutes, pages, books started and finished, words learned, memory items kept (G7).
- Streak (G3, guardrail 4.2a): OPT-IN only. A day counts after 5 minutes or the daily goal,
  whichever is smaller. Every 3 days at goal earns a freeze (max 2). Missed days use freezes
  automatically; a lost streak is a fresh start, never a guilt message (PRD rule 10).
- Minors (PE4): only totals per day are kept (no per-book session log, no time of day).
"""

from __future__ import annotations

import time
from datetime import date, timedelta

from fastapi import HTTPException

from app import search, state, store
from app import you

MAX_SECONDS_PER_EVENT = 30 * 60  # the reader reports every minute or so; ignore runaway timers
FREEZE_EVERY = 3
MAX_FREEZES = 2
MIN_DAY_SECONDS = 5 * 60


def _book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    return b


def global_page(book: dict, position: int) -> int:
    """0-based page number across the whole book for a position."""
    loc = search.locate(book, position)
    return sum(len(c["pages"]) for c in book["chapters"][: loc["chapter"]]) + loc["page"]


def total_pages(book: dict) -> int:
    return sum(len(c["pages"]) for c in book["chapters"])


def _finished(book: dict, position: int) -> bool:
    return position >= book["total_positions"] - 1 or global_page(book, position) >= total_pages(book) - 1


def record(uid: str, book_id: str, position: int, seconds: float) -> dict:
    book = _book(book_id)
    position = max(0, min(int(position), book["total_positions"] - 1))
    seconds = max(0.0, min(float(seconds), MAX_SECONDS_PER_EVENT))
    day = you.today_ist()
    events: list[str] = []

    def apply(data: dict) -> dict:
        minor = you.is_minor(data["profile"])
        b = data["books"].get(book_id)
        now = time.time()
        if b is None:
            b = {"position": position, "max_position": 0, "started_at": now, "last_at": now,
                 "finished_at": None, "seconds": 0.0, "title": book["title"]}
            data["books"][book_id] = b
            events.append("book_started")
        old_max = b["max_position"]
        b["position"] = position
        b["last_at"] = now
        b["seconds"] = round(b.get("seconds", 0.0) + seconds, 1)
        new_pages = 0
        if position > old_max:
            new_pages = max(0, global_page(book, position) - global_page(book, old_max))
            b["max_position"] = position
        if b.get("finished_at") is None and _finished(book, position):
            b["finished_at"] = now
            events.append("book_finished")
        d = data["days"].setdefault(day, {"seconds": 0.0})
        before = d["seconds"]
        d["seconds"] = round(before + seconds, 1)
        if not minor:  # behavioural detail only for adults (PE4, DPDP)
            d["pages"] = d.get("pages", 0) + new_pages
            books = d.setdefault("books", [])
            if book_id not in books:
                books.append(book_id)
        goal = data["profile"].get("daily_goal_minutes", 15) * 60
        if before < goal <= d["seconds"]:
            events.append("goal_met")
        if before < min(goal, MIN_DAY_SECONDS) <= d["seconds"]:
            events.append("day_counted")
        return {"position": position, "new_pages": new_pages}

    out = you.update_user(uid, apply)
    if "book_started" in events:
        from app.forum import store as forum  # who reads what, for the communities

        forum.reader_opened(uid, book_id)
    st = streak(uid)
    if "goal_met" in events and st.get("opt_in") and st.get("freeze_earned_today"):
        events.append("freeze_earned")
    return {**out, "events": events, "today": today(uid), "streak": st}


# ---------------------------------------------------------------- today + stats

def today(uid: str) -> dict:
    data = you.load_user(uid)
    goal = data["profile"].get("daily_goal_minutes", 15)
    secs = data["days"].get(you.today_ist(), {}).get("seconds", 0.0)
    return {"minutes": round(secs / 60, 1), "goal_minutes": goal, "goal_met": secs >= goal * 60,
            "progress": round(min(1.0, secs / (goal * 60)), 3)}


def _words_learned(data: dict) -> int:
    words = {w["word"].lower() for w in data.get("words", []) if isinstance(w, dict) and w.get("word")}
    for book_id in data["books"]:
        st = state.load(book_id)
        for key in ("word_bank", "words"):
            for w in st.get(key, []) or []:
                word = w.get("word") if isinstance(w, dict) else w
                if isinstance(word, str):
                    words.add(word.lower())
    return len(words)


def _memories_kept(data: dict) -> int:
    kept = 0
    for book_id in data["books"]:
        for m in (state.load(book_id).get("memory") or {}).values():
            if isinstance(m, dict) and m.get("level", 0) >= 2:
                kept += 1
    return kept


def stats(uid: str) -> dict:
    data = you.load_user(uid)
    minor = you.is_minor(data["profile"])
    total_secs = sum(d.get("seconds", 0) for d in data["days"].values())
    pages = 0
    books_out = []
    for book_id, b in data["books"].items():
        book = store.get_book(book_id)
        if book is None:
            continue
        read = b.get("seconds", 0) >= 30 or b.get("finished_at") is not None  # opening a book isn't reading it
        reached = global_page(book, b["max_position"]) + 1 if read else 0
        pages += reached
        books_out.append({
            "book_id": book_id, "title": book["title"], "author": book.get("author"),
            "pages_read": reached, "pages_total": total_pages(book),
            "progress": round((b["max_position"] + 1) / max(1, book["total_positions"]), 4) if read else 0.0,
            "minutes": None if minor else round(b.get("seconds", 0) / 60, 1),
            "finished": b.get("finished_at") is not None, "last_at": b.get("last_at"),
            "position": b.get("position", 0),  # where they stopped, so another device can resume there
        })
    books_out.sort(key=lambda x: -(x["last_at"] or 0))
    # Last 14 days, oldest first, for a small bar chart.
    today_d = date.fromisoformat(you.today_ist())
    week = []
    for i in range(13, -1, -1):
        d = (today_d - timedelta(days=i)).isoformat()
        week.append({"day": d, "minutes": round(data["days"].get(d, {}).get("seconds", 0) / 60, 1)})
    return {
        "minutes": round(total_secs / 60, 1),
        "pages": pages,
        "books_started": len(books_out),
        "books_finished": sum(1 for b in books_out if b["finished"]),
        "words_learned": _words_learned(data),
        "memories_kept": _memories_kept(data),
        "days_read": sum(1 for d in data["days"].values() if d.get("seconds", 0) >= 60),
        "last_14_days": week,
        "books": books_out,
        "today": today(uid),
        "minor_mode": minor,
    }


def history(uid: str) -> list[dict]:
    return stats(uid)["books"]


def add_word(uid: str, word: str, book_id: str | None, meaning: str | None) -> dict:
    word = word.strip()[:60]
    if not word:
        raise HTTPException(400, "Empty word.")

    def apply(data: dict) -> int:
        if word.lower() not in {w["word"].lower() for w in data["words"]}:
            data["words"].append({"word": word, "book_id": book_id, "meaning": (meaning or "")[:300], "at": time.time()})
        return len(data["words"])
    return {"words": you.update_user(uid, apply)}


# ---------------------------------------------------------------- streak (G3)

def set_streak_opt_in(uid: str, on: bool) -> dict:
    def apply(data: dict) -> None:
        s = data["streak"]
        if on and not s.get("opt_in"):
            s["opt_in"] = True
            s["since"] = you.today_ist()
        elif not on:
            s["opt_in"] = False
            s["since"] = None
    you.update_user(uid, apply)
    return streak(uid)


def streak(uid: str) -> dict:
    """Recomputed from the day log each time, so it can never drift."""
    data = you.load_user(uid)
    s = data["streak"]
    if not s.get("opt_in"):
        return {"opt_in": False}
    goal = data["profile"].get("daily_goal_minutes", 15) * 60
    need = min(goal, MIN_DAY_SECONDS)
    start = date.fromisoformat(s["since"])
    today_d = date.fromisoformat(you.today_ist())
    cur = best = freezes = goal_days = 0
    frozen: list[str] = []
    lost: dict | None = None
    freeze_earned_today = False
    d = start
    while d <= today_d:
        key = d.isoformat()
        secs = data["days"].get(key, {}).get("seconds", 0)
        if secs >= need:
            cur += 1
            if secs >= goal:
                goal_days += 1
                if goal_days % FREEZE_EVERY == 0 and freezes < MAX_FREEZES:
                    freezes += 1
                    freeze_earned_today = d == today_d
        elif d < today_d:  # today still counts as pending
            if cur > 0 and freezes > 0:
                freezes -= 1
                frozen.append(key)
            elif cur > 0:
                lost = {"length": cur, "on": key}
                cur = 0
        best = max(best, cur)
        d += timedelta(days=1)
    today_secs = data["days"].get(today_d.isoformat(), {}).get("seconds", 0)
    fresh = None
    if lost and cur <= 1:
        fresh = (f"Fresh start. Your {lost['length']}-day run still counts as reading you did. "
                 f"Today is day one of the next one." if lost["length"] > 1 else "Fresh start. Today is day one.")
    return {
        "opt_in": True,
        "since": s["since"],
        "current": cur,
        "best": best,
        "today_done": today_secs >= need,
        "minutes_today": round(today_secs / 60, 1),
        "goal_minutes": goal // 60,
        "minutes_needed_today": round(max(0, need - today_secs) / 60, 1),
        "freezes": freezes,
        "max_freezes": MAX_FREEZES,
        "goal_days_to_next_freeze": (FREEZE_EVERY - goal_days % FREEZE_EVERY) if freezes < MAX_FREEZES else None,
        "frozen_days": frozen[-5:],
        "fresh_start": fresh,
        "freeze_earned_today": freeze_earned_today,
    }
