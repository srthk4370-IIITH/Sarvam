"""Session tools (PRD 5.4 and 7.1/7.2/7.9): bite sessions and breath marks (1.12), pick up where you
stopped with a depth choice (1.14), head-start progress (2.3), session wrap-up (2.21), stop at a cliff
(2.22), session heartbeat (2.23) and dynamic moments (D4) with the 4.2a "one prompt per breath mark" rule.
"""

from __future__ import annotations

import re
import time

from app import brain as brain_mod
from app import reading as rd
from app import reader_model, search
from app.sarvam import client as sarvam

# ---------- Sessions (shared by progress, wrap-up, heartbeat) ----------

SESSION_GAP_S = 30 * 60  # a pause longer than this starts a new session


def log_session(book_id: str, position: int, event: str = "progress") -> dict:
    """The reader UI reports the position on open, page turn and close."""
    rd.book(book_id)
    now = time.time()

    def fn(s: dict) -> dict:
        sessions = s.setdefault("sessions", [])
        cur = sessions[-1] if sessions else None
        if event == "start" or cur is None or cur.get("ended") or now - cur["updated_at"] > SESSION_GAP_S:
            cur = {"start_pos": position, "end_pos": position, "max_pos": position, "started_at": now, "updated_at": now}
            sessions.append(cur)
        cur["end_pos"] = position
        cur["max_pos"] = max(cur.get("max_pos", position), position)
        cur["updated_at"] = now
        if event == "end":
            cur["ended"] = True
        del sessions[:-200]
        s["last_position"] = max(s.get("last_position", 0), position)
        return dict(cur)

    cur = rd.update(book_id, fn)
    cur["minutes"] = round((cur["updated_at"] - cur["started_at"]) / 60, 1)
    return cur


def current_session(book_id: str) -> dict | None:
    sessions = rd.load(book_id).get("sessions", [])
    return sessions[-1] if sessions else None


def todays_range(book_id: str) -> tuple[int, int] | None:
    day = time.strftime("%Y-%m-%d")
    ss = [s for s in rd.load(book_id).get("sessions", []) if time.strftime("%Y-%m-%d", time.localtime(s["started_at"])) == day]
    if not ss:
        return None
    return min(s["start_pos"] for s in ss), max(s.get("max_pos", s["end_pos"]) for s in ss)


# ---------- 1.12 Breath marks and bite sessions ----------

SEPARATOR_RE = re.compile(r"^[\s*•·#~_\-–—◆◇❖⁂§.]{1,20}$")


def breath_marks(b: dict, chapter: int) -> list[dict]:
    """Where prompts may appear (P5): scene separators and the chapter end. Position = last sentence before the break."""
    ch = rd.chapter(b, chapter)
    marks = []
    for i, p in enumerate(ch["passages"]):
        if i and SEPARATOR_RE.match(rd.passage_text(p)):
            prev = ch["passages"][i - 1]
            marks.append({"position": prev["start"] + len(prev["sentences"]) - 1, "kind": "scene_break", "chapter": chapter})
    if ch["passages"]:
        marks.append({"position": max(ch["end"] - 1, ch["start"]), "kind": "chapter_end", "chapter": chapter})
    return marks


def bites(book_id: str, position: int, minutes: float = 15, count: int = 4) -> dict:
    """PRD 1.12: ~10-20 minute stretches ending at natural breaks (chapter end > scene break > paragraph end)."""
    b = rd.book(book_id)
    target = max(5.0, min(minutes, 40.0))
    lo, hi = target * 0.66, target * 1.33
    out = []
    start = position
    loc = rd.locate(b, position)
    ci = loc["chapter"]
    acc = 0.0
    candidates: list[tuple[float, int, str, int]] = []  # (minutes, position, kind, chapter)
    seps = {m["position"]: m["kind"] for c in range(ci, len(b["chapters"])) for m in breath_marks(b, c)} if b["chapters"] else {}
    for ch in b["chapters"][ci:]:
        for p in ch["passages"]:
            end_pos = p["start"] + len(p["sentences"]) - 1
            if end_pos < start:
                continue
            text = rd.passage_text(p) if p["start"] >= start else " ".join(p["sentences"][start - p["start"]:])
            acc += rd.minutes_for(text)
            kind = seps.get(end_pos, "paragraph")
            if acc >= lo:
                candidates.append((acc, end_pos, kind, ch["index"]))
                if kind != "paragraph" or acc >= hi:
                    strong = [c for c in candidates if c[2] != "paragraph"]
                    pick = strong[-1] if strong else min(candidates, key=lambda c: abs(c[0] - target))
                    loc_end = search.locate(b, pick[1])
                    out.append({"index": len(out), "start": start, "end": pick[1], "minutes": round(pick[0], 1),
                                "ends_at": pick[2], "end_chapter": loc_end["chapter"], "end_page": loc_end["page"],
                                "end_chapter_title": b["chapters"][loc_end["chapter"]]["title"]})
                    start = pick[1] + 1
                    acc = acc - pick[0]
                    candidates = []
                    if len(out) >= count:
                        break
        if len(out) >= count:
            break
    return {"position": position, "target_minutes": target, "bites": out,
            "next_break": out[0] if out else None}


# ---------- 1.14 Pick up where you stopped ----------

DEPTHS = {
    "short": (6, "2 sentences", "Just enough to step back in: who and where, and the last thing that happened."),
    "medium": (20, "4-6 sentences", "Like a TV 'previously on' recap."),
    "full": (60, "one short paragraph per chapter, oldest first, 2-3 sentences each", "A fuller refresher of everything so far."),
}


def recap_depth(book_id: str, position: int, depth: str = "medium", language: str = "en-IN", audio: bool = False) -> dict:
    if depth not in DEPTHS:
        raise ValueError("depth must be short, medium or full")
    b = rd.book(book_id)
    brain_mod.build(book_id, rd.locate(b, position)["chapter"])
    v = brain_mod.view(book_id, position)
    n, shape, _ = DEPTHS[depth]
    events = v["events"][-n:]
    last_line = rd.sentence_at(b, position)
    if not events:
        return {"depth": depth, "recap": "You're just getting started.", "last_line": last_line, "audios": [], "chapters": []}
    by_ch: dict[int, list[str]] = {}
    for e in events:
        by_ch.setdefault(e["chapter"], []).append(e["summary"])
    listing = "\n".join(f"[{b['chapters'][c]['title']}]\n" + "\n".join(f"- {s}" for s in ss) for c, ss in by_ch.items())
    data = sarvam.chat_json(
        f"Write a 'Previously in {b['title']}' recap for a returning reader: {shape}. Use ONLY these notes of what the reader "
        f"has read; add no facts, names or quotes that are not in them. End on the most recent moment. "
        f"Write it in the language with code {language}. Reply JSON: {{\"recap\": str"
        + (", \"chapters\": [{\"title\": str, \"recap\": str}]" if depth == "full" else "") + "}"
        + reader_model.focus_hint(book_id, position),
        listing, max_tokens=6000,
    )
    text = data.get("recap") or "\n\n".join(c.get("recap", "") for c in data.get("chapters", []) if isinstance(c, dict))
    audios: list[str] = []
    if audio and text:
        try:
            audios = sarvam.speak(text[:2400], language)
        except sarvam.SarvamError:
            audios = []
    return {"depth": depth, "recap": text, "chapters": data.get("chapters", []) if depth == "full" else [],
            "last_line": last_line, "audios": audios,
            "people_so_far": len(v["people"]), "open_questions": sum(1 for t in v["threads"] if not t["resolved"])}


# ---------- 2.3 Head-start progress ----------

def progress(book_id: str, position: int) -> dict:
    """Never 0%: the opening pages and the people already met count; goals are chapter-sized."""
    b = rd.book(book_id)
    first = rd.story_start_chapter(b)
    story_start = b["chapters"][first]["start"]
    total = max(b["total_positions"] - story_start, 1)
    read = max(0, position - story_start + 1)
    head_start = max(1, round(total * 0.03))  # the opening card and front matter: you've started
    pct = round(100 * (read + head_start) / (total + head_start), 1)
    loc = rd.locate(b, position)
    ch = b["chapters"][loc["chapter"]]
    ch_len = max(ch["end"] - ch["start"], 1)
    ch_read = max(0, position - ch["start"] + 1)
    ch_text_left = " ".join(" ".join(p["sentences"][max(0, position + 1 - p["start"]):]) for p in ch["passages"]
                            if p["start"] + len(p["sentences"]) > position + 1)
    goals = []
    for nxt in b["chapters"][loc["chapter"] + 1: loc["chapter"] + 4]:
        goals.append({"chapter": nxt["index"], "title": nxt["title"],
                      "minutes": round(rd.minutes_for(" ".join(rd.passage_text(p) for p in nxt["passages"])), 1)})
    left_min = round(rd.minutes_for(ch_text_left), 1)
    v = brain_mod.view(book_id, position) if b.get("brain") else {"people": [], "threads": []}
    s = rd.load(book_id)
    goal = s.get("goal", {"chapters_per_day": 1})
    done_today = 0
    rng = todays_range(book_id)
    if rng:
        done_today = sum(1 for c in b["chapters"] if rng[0] <= c["end"] - 1 <= rng[1])
    return {
        "book_percent": max(pct, 1.0),
        "chapter": {"index": ch["index"], "title": ch["title"], "percent": round(100 * min(ch_read, ch_len) / ch_len, 1),
                    "minutes_left": left_min, "page": loc["page"], "pages": len(ch["pages"])},
        "next_goal": f"Finish {rd.nice_title(ch['title'])}: about {max(1, round(left_min))} min left" if left_min > 0.3
        else (f"Next: {rd.nice_title(goals[0]['title'])}, about {max(1, round(goals[0]['minutes']))} min" if goals else "You've reached the end."),
        "goals": goals,
        "chapters_done": max(0, loc["chapter"] - first),
        "chapters_total": len(b["chapters"]) - first,
        "endowed": {"people_met": len(v["people"]), "questions_open": sum(1 for t in v["threads"] if not t.get("resolved"))},
        "daily": {"chapters_per_day": goal.get("chapters_per_day", 1), "done_today": done_today},
    }


def set_goal(book_id: str, chapters_per_day: int) -> dict:
    rd.book(book_id)
    rd.update(book_id, lambda s: s.__setitem__("goal", {"chapters_per_day": max(1, min(chapters_per_day, 20))}))
    return rd.load(book_id)["goal"]


# ---------- 2.22 / 2.23 Tension (Prism) ----------

TENSION_LEVELS = ["calm", "slight", "rising", "high", "cliffhanger"]


def _norm(ans: dict, n: int = len(TENSION_LEVELS)) -> float:
    v = ans.get("score")
    if v is None:
        probs = ans.get("probabilities") or {}
        if probs:
            v = sum(i * float(probs.get(k, 0)) for i, k in enumerate(TENSION_LEVELS))
        else:
            v = 0
    v = float(v)
    return round(min(max(v / (n - 1), 0.0), 1.0), 3)  # Prism scores run 0..len(criteria)-1 (see its legend)


def tensions(book_id: str, pages: list[tuple[int, int]]) -> dict[str, float]:
    """Prism tension score (0..1) per (chapter, page), cached in the sidecar."""
    b = rd.book(book_id)
    cache = rd.load(book_id).get("tension", {})
    need = [(c, p) for c, p in pages if f"{c}:{p}" not in cache]
    for i in range(0, len(need), 8):
        batch = need[i:i + 8]
        texts = {f"p{j}": rd.page_text(rd.chapter(b, c), p)[:1600] for j, (c, p) in enumerate(batch)}
        ans = sarvam.decide({"book": b["title"], "pages": texts}, {
            f"p{j}": {"type": "score", "criteria": TENSION_LEVELS,
                      "instructions": f"How much suspense, tension or emotional pull does page p{j} carry at its end?"}
            for j in range(len(batch))})
        fresh = {f"{c}:{p}": _norm(ans.get(f"p{j}", {})) for j, (c, p) in enumerate(batch)}
        rd.update(book_id, lambda s: s.setdefault("tension", {}).update(fresh))
        cache.update(fresh)
    return {f"{c}:{p}": cache[f"{c}:{p}"] for c, p in pages}


def _next_page(b: dict, chapter: int, page: int) -> tuple[int, int] | None:
    if page + 1 < len(b["chapters"][chapter]["pages"]):
        return chapter, page + 1
    if chapter + 1 < len(b["chapters"]) and b["chapters"][chapter + 1]["pages"]:
        return chapter + 1, 0
    return None


def cliff(book_id: str, position: int) -> dict:
    """PRD 2.22: at a natural stop, offer 'stop here' or 'one more scene'. Never reveals what comes next."""
    b = rd.book(book_id)
    loc = rd.locate(b, position)
    here = (loc["chapter"], loc["page"])
    nxt = _next_page(b, *here)
    t = tensions(book_id, [here] + ([nxt] if nxt else []))
    now = t[f"{here[0]}:{here[1]}"]
    later = t.get(f"{nxt[0]}:{nxt[1]}") if nxt else None
    nb = bites(book_id, position + 1, minutes=6, count=1)["next_break"]
    scene_min = nb["minutes"] if nb else None
    if now >= 0.6:
        suggest, msg = "stop", "You're on a cliff. Stopping here makes it easy to come back tomorrow."
    elif later is not None and later >= 0.6 and scene_min is not None:
        suggest, msg = "one_more", f"The next scene picks up. One more is about {max(1, round(scene_min))} min, if you like."
    else:
        suggest, msg = "stop", "A calm place to pause. Your place is saved."
    return {"tension_now": now, "tension_next": later, "suggest": suggest, "message": msg,
            "one_more": {"minutes": scene_min, "end_position": nb["end"] if nb else None},
            "choices": ["stop", "one_more"]}


def heartbeat(book_id: str, from_position: int | None = None, to_position: int | None = None) -> dict:
    """PRD 2.23: the tension line of today's pages (optional), with the peak page to replay."""
    b = rd.book(book_id)
    if from_position is None or to_position is None:
        rng = todays_range(book_id)
        if not rng and to_position is not None:  # no sitting logged yet: the open chapter, up to the reader's line
            rng = (b["chapters"][rd.locate(b, to_position)["chapter"]]["start"], to_position)
        if not rng:
            return {"points": [], "peak": None, "message": "No reading logged today yet."}
        from_position, to_position = rng
    a, z = rd.locate(b, from_position), rd.locate(b, to_position)
    pages = []
    c, p = a["chapter"], a["page"]
    while True:
        pages.append((c, p))
        if (c, p) == (z["chapter"], z["page"]) or len(pages) >= 24:
            break
        n = _next_page(b, c, p)
        if n is None:
            break
        c, p = n
    t = tensions(book_id, pages)
    points = []
    for c, p in pages:
        start, end = rd.page_range(b["chapters"][c], p)
        points.append({"chapter": c, "page": p, "position": start, "end_position": end, "tension": t[f"{c}:{p}"]})
    peak = max(points, key=lambda x: x["tension"]) if points else None
    if peak:
        peak = {**peak, "chapter_title": b["chapters"][peak["chapter"]]["title"],
                "line": rd.sentence_at(b, peak["end_position"])}
    return {"from": from_position, "to": to_position, "points": points, "peak": peak}


# ---------- 2.21 Session wrap-up ----------

WRAPUP_BY_GENRE = {
    "fiction": "name_chapter", "children": "name_chapter", "poetry_plays": "line_that_stayed",
    "life_history": "decision", "self_help": "experiment", "academic": "quiz", "ideas": "mind_shift",
}


def _genre(book_id: str) -> str:
    b = rd.book(book_id)
    g = b.get("genre")
    if not g:
        try:
            from app import traits
            g = traits.genre_blend(book_id)
        except Exception:
            g = {"primary": "fiction"}
    return g.get("primary") or "fiction"


def _session_text(b: dict, start: int, end: int, limit: int = 9000) -> tuple[str, list[str]]:
    sents: list[str] = []
    for ch in b["chapters"]:
        if ch["end"] <= start or ch["start"] > end:
            continue
        for p in ch["passages"]:
            for i, s in enumerate(p["sentences"]):
                if start <= p["start"] + i <= end:
                    sents.append(s)
    text = " ".join(sents)
    return (text[-limit:] if len(text) > limit else text), sents


def wrapup(book_id: str, position: int, session_start: int | None = None, language: str = "en-IN") -> dict:
    """One 60-90 s skippable genre moment for the end of a session, from the pages just read."""
    b = rd.book(book_id)
    if session_start is None:
        cur = current_session(book_id)
        session_start = cur["start_pos"] if cur else max(0, position - 120)
    session_start = min(session_start, position)
    text, sents = _session_text(b, session_start, position)
    if len(text) < 300:
        return {"kind": None, "message": "Read a little more and a wrap-up will be ready."}
    genre = _genre(book_id)
    kind = WRAPUP_BY_GENRE.get(genre, "line_that_stayed")
    loc = rd.locate(b, position)
    finished = [c for c in b["chapters"] if session_start <= c["end"] - 1 <= position]
    if kind == "name_chapter" and not finished:
        kind = "line_that_stayed"
    base = {"kind": kind, "skippable": True, "seconds": 75, "genre": genre, "position": position,
            "stop_or_more": cliff(book_id, position)}
    lang = f"Write in the language with code {language}."

    if kind == "name_chapter":
        ch = finished[-1]
        return {**base, "chapter": ch["index"], "chapter_title": ch["title"],
                "prompt": "You just finished a chapter. What would you call it? Your titles become your contents page."}
    if kind == "line_that_stayed":
        cands = [s for s in sents if 40 <= len(s) <= 220][-60:]
        if not cands:
            return {**base, "kind": None}
        listing = "\n".join(f"{i}. {s}" for i, s in enumerate(cands))
        data = sarvam.chat_json("From these sentences a reader just read, pick the 3 most memorable lines (vivid, witty or moving). "
                                "Reply JSON: {\"indexes\": [int, int, int]}", listing, max_tokens=800)
        idx = [i for i in data.get("indexes", []) if isinstance(i, int) and 0 <= i < len(cands)][:3]
        return {**base, "prompt": "Which line stayed with you? Pick one, or skip.", "options": [rd.clean(cands[i]) for i in idx]}
    if kind == "decision":
        data = sarvam.chat_json(
            "From this passage of a life story, find ONE real decision the person made. Use only the passage. " + lang +
            " Reply JSON: {\"situation\": str (the dilemma, without saying what they chose), \"choice\": str (what they chose, from the passage)}",
            text, max_tokens=1500)
        if not data.get("situation"):
            return {**base, "kind": None}
        rd.update(book_id, lambda s: s.setdefault("wrapup_keys", {}).__setitem__(f"decision:{position}", data.get("choice", "")))
        return {**base, "prompt": f"{data['situation']} What would you have done?", "situation": data["situation"]}
    if kind == "experiment":
        data = sarvam.chat_json(
            "From this self-help passage, extract up to 3 small one-day experiments a reader could try tomorrow, each grounded in "
            "the author's advice in the passage. " + lang + " Reply JSON: {\"experiments\": [str]}", text, max_tokens=1500)
        ex = [e for e in data.get("experiments", []) if isinstance(e, str)][:3]
        return {**base, "prompt": "Pick one thing to try tomorrow, or skip.", "options": ex} if ex else {**base, "kind": None}
    if kind == "quiz":
        data = sarvam.chat_json(
            "Write ONE 'why' or 'what does it mean' question about the main idea of this passage (meaning, not names or dates), "
            "and a model answer from the passage. " + lang + " Reply JSON: {\"question\": str, \"answer\": str}", text, max_tokens=1500)
        if not data.get("question"):
            return {**base, "kind": None}
        rd.update(book_id, lambda s: s.setdefault("wrapup_keys", {}).__setitem__(f"quiz:{position}", data.get("answer", "")))
        return {**base, "prompt": data["question"], "graded": False}
    if kind == "mind_shift":
        data = sarvam.chat_json(
            "State the author's main claim in this passage in one plain sentence, using only the passage. " + lang +
            " Reply JSON: {\"claim\": str}", text, max_tokens=800)
        if not data.get("claim"):
            return {**base, "kind": None}
        return {**base, "prompt": f"How much do you agree, 0 to 10? “{data['claim']}”", "claim": data["claim"], "scale": [0, 10]}
    return {**base, "kind": None}


def wrapup_answer(book_id: str, kind: str, answer: str, position: int, chapter: int | None = None) -> dict:
    """Keep the reader's wrap-up answer; some kinds give a short reply grounded in what was read."""
    rd.book(book_id)
    entry = {"kind": kind, "answer": answer, "position": position, "chapter": chapter, "at": time.time()}
    rd.update(book_id, lambda s: s.setdefault("wrapups", []).append(entry))
    keys = rd.load(book_id).get("wrapup_keys", {})
    if kind == "name_chapter" and chapter is not None:
        rd.update(book_id, lambda s: s.setdefault("chapter_names", {}).__setitem__(str(chapter), answer.strip()[:80]))
        return {"saved": True, "message": "Added to your contents page."}
    if kind == "decision":
        choice = keys.get(f"decision:{position}")
        return {"saved": True, "message": f"What they did: {choice}" if choice else "Saved."}
    if kind == "quiz":
        model = keys.get(f"quiz:{position}")
        if not model:
            return {"saved": True, "message": "Saved."}
        ans = sarvam.decide({"model_answer": model, "reader_answer": answer},
                            {"q": {"type": "noul", "instructions": "Does the reader's answer capture the main point of the model answer?"}})["q"]
        ok = float(ans.get("noul", 0)) >= 0.5
        return {"saved": True, "message": ("You've got it. " if ok else "Here's the key idea: ") + model}
    return {"saved": True, "message": "Saved."}


def chapter_names(book_id: str) -> dict:
    b = rd.book(book_id)
    names = rd.load(book_id).get("chapter_names", {})
    return {"contents": [{"chapter": c["index"], "title": c["title"], "your_title": names.get(str(c["index"]))}
                         for c in b["chapters"]]}


# ---------- D4 Dynamic moments ----------

PRIORITY = ["why_line", "envelope_reveal", "pin_chime", "echo", "prediction", "wrapup"]


def moment(book_id: str, position: int, event: str = "chapter_end", chapter: int | None = None,
           language: str = "en-IN", peek: bool = False, allow_prompts: bool = True) -> dict:
    """At most ONE moment (PRD 4.2a): envelope reveal > echo > prediction > wrap-up.

    Reactions to the reader's own actions (envelope reveals, pin chimes) may fire on any page turn;
    prompts (echo, prediction, wrap-up) only at breath marks (chapter_end / scene_break). At the
    last page the reader's own "why I started" line plays first (G10). Returned moments are marked
    seen unless peek=true; the lower-priority kinds wait (listed in `waiting`).
    """
    from app import moments as moments_mod

    if event not in ("chapter_end", "scene_break", "page_turn", "book_end"):
        raise ValueError("event must be chapter_end, scene_break, page_turn or book_end")
    b = rd.book(book_id)
    position = min(position, b["total_positions"] - 1)
    if chapter is None:
        chapter = rd.locate(b, position)["chapter"]
    s = rd.load(book_id)
    seen = set(s.get("moments_seen", []))

    def done(kind: str, key: str, payload: dict) -> dict:
        if not peek:
            rd.update(book_id, lambda st: st.setdefault("moments_seen", []).append(key))
        rest = PRIORITY[PRIORITY.index(kind) + 1:]
        return {"moment": {"kind": kind, "key": key, **payload}, "waiting": rest, "event": event}

    if event == "book_end" or position >= b["total_positions"] - 1:
        why = s.get("why")
        if why and "why" not in seen:
            return done("why_line", "why", {"text": why.get("text"), "has_audio": bool(why.get("audio")),
                                            "message": "On the first page you said why you started:"})
    for e in moments_mod.list_envelopes(book_id, position):
        if e.get("status") == "opened" and f"env:{e['id']}" not in seen:
            return done("envelope_reveal", f"env:{e['id']}", {"envelope": e})
    for p in moments_mod.list_pins(book_id, position):
        if p.get("answered") and f"pin:{p['id']}" not in seen:
            return done("pin_chime", f"pin:{p['id']}", {"pin": p, "message": "The book just answered your question."})
    if event == "page_turn" or not allow_prompts:
        return {"moment": None, "waiting": [], "event": event}
    if event == "chapter_end":
        if f"echo:{chapter}" not in seen:
            e = moments_mod.echo(book_id, chapter)
            if e.get("prompt"):
                return done("echo", f"echo:{chapter}", {"prompt": e["prompt"], "about_chapter": e.get("about_chapter"), "chapter": chapter})
        if f"pred:{chapter}" not in seen and _genre(book_id) in ("fiction", "children"):
            sealed_here = any(env.get("position", -1) >= b["chapters"][chapter]["start"] and env.get("position", -1) <= position
                              for env in moments_mod.list_envelopes(book_id, position))
            if not sealed_here:
                q = moments_mod.suggest_prediction(book_id, chapter).get("question")
                if q:
                    return done("prediction", f"pred:{chapter}", {"question": q, "chapter": chapter})
    cur = current_session(book_id)
    if cur and f"wrap:{position}" not in seen and (cur["updated_at"] - cur["started_at"]) >= 5 * 60:
        w = wrapup(book_id, position, cur["start_pos"], language)
        if w.get("kind"):
            return done("wrapup", f"wrap:{position}", {"wrapup": w})
    return {"moment": None, "waiting": [], "event": event}


# ---------- Your next sitting (PRD 6.2 Today, built on 1.12 bite sessions) ----------

SITTING_WPM = {"read": 230, "listen": 150}


def _plan_range(b: dict, position: int, minutes: int, wpm: int) -> dict:
    """Pages from just after `position` to the nearest breath mark that fits `minutes`."""
    start = min(position + 1, b["total_positions"] - 1)
    budget = minutes * wpm
    loc = rd.locate(b, start)
    acc = 0
    strong: list[tuple[int, int, str]] = []  # (words, end position, kind)
    paras: list[tuple[int, int]] = []
    for ch in b["chapters"][loc["chapter"]:]:
        marks = {m["position"]: m["kind"] for m in breath_marks(b, ch["index"])}
        for p in ch["passages"]:
            end_pos = p["start"] + len(p["sentences"]) - 1
            if end_pos < start:
                continue
            acc += rd.words(" ".join(p["sentences"][max(0, start - p["start"]):]))
            if end_pos in marks:
                strong.append((acc, end_pos, marks[end_pos]))
            else:
                paras.append((acc, end_pos))
            if acc > budget * 1.6:
                break
        if acc > budget * 1.6:
            break
    fits = [s for s in strong if budget * 0.4 <= s[0] <= budget * 1.15]  # skip a break two lines away
    later = [s for s in strong if budget * 0.4 <= s[0] <= budget * 1.6]
    if fits:
        words, end, kind = fits[-1]
    elif later:
        words, end, kind = later[0]
    elif paras:
        words, end = min(paras, key=lambda x: abs(x[0] - budget))
        kind = "paragraph"
    else:
        words, end, kind = acc, b["total_positions"] - 1, "chapter_end"
    a, z = rd.locate(b, start), rd.locate(b, end)
    pages, c, pg = 1, a["chapter"], a["page"]
    while (c, pg) != (z["chapter"], z["page"]) and pages < 500:
        n = _next_page(b, c, pg)
        if n is None:
            break
        c, pg = n
        pages += 1
    return {"from_position": start, "to_position": end, "from_chapter": a["chapter"], "from_page": a["page"],
            "to_chapter": z["chapter"], "to_page": z["page"], "to_chapter_title": b["chapters"][z["chapter"]]["title"],
            "pages": pages, "words": words, "est_minutes": round(words / wpm, 1), "ends_at": kind}


def sitting(book_id: str, position: int, minutes: int = 15, mode: str = "read", days_away: float = 0,
            language: str = "en-IN") -> dict:
    """Today as 'your next sitting': warm-up (only after 2+ days away) → one recall → the pages → a designed end."""
    from app import moments as moments_mod
    from app import today as today_mod

    if minutes not in (5, 15, 30):
        raise ValueError("minutes must be 5, 15 or 30")
    if mode not in SITTING_WPM:
        raise ValueError("mode must be read or listen")
    b = rd.book(book_id)
    read = _plan_range(b, position, minutes, SITTING_WPM[mode])
    steps: list[dict] = []
    if days_away >= 2 and position > b["chapters"][rd.story_start_chapter(b)]["start"]:
        r = recap_depth(book_id, position, "short", language)
        steps.append({"kind": "warmup", "recap": r["recap"], "last_line": r["last_line"], "seconds": 30,
                      "why": f"{int(days_away)} days away: a 30-second warm-up first"})
    try:
        item = today_mod._due_item(book_id, position) if b.get("brain") else None
    except sarvam.CreditsExhausted:
        raise
    except Exception:
        item = None
    if item and item.get("question"):
        steps.append({"kind": "recall", "item_id": item["id"], "question": item["question"], "chapter": item["chapter"],
                      "answer_with": "POST /today/answer"})
    steps.append({"kind": "read", "mode": mode, **read})

    # End: an envelope that opens inside this sitting (a knot tied), else the cliff the range stops on.
    end: dict | None = None
    book_now = rd.book(book_id)
    for e in rd_state_envelopes(book_id):
        if e.get("status") != "sealed":
            continue
        r = moments_mod._resolved_at(book_now, e["question"])
        if r is not None and read["from_position"] <= r <= read["to_position"]:
            end = {"kind": "knot", "envelope_id": e["id"], "question": e["question"],
                   "message": "A sealed envelope of yours opens in this sitting."}
            break
    if end is None:
        t = tensions(book_id, [(read["to_chapter"], read["to_page"])])[f"{read['to_chapter']}:{read['to_page']}"]
        end = {"kind": "cliff", "tension": t,
               "message": "It stops on a cliff: tomorrow will be easy to start." if t >= 0.6 else
               f"It stops at a calm {'chapter end' if read['ends_at'] == 'chapter_end' else 'break'}."}
    steps.append({**end, "kind": "end", "end": end["kind"]})
    return {"book_id": book_id, "minutes": minutes, "mode": mode, "steps": steps, "read": read, "end": end}


def rd_state_envelopes(book_id: str) -> list[dict]:
    from app import state
    return state.load(book_id).get("envelopes", [])
