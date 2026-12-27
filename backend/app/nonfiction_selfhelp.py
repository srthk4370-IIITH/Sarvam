"""Self-help (PRD 7.5, S1-S4).

S1 takeaways, checklist, worked examples with the reader's own numbers, reflection questions.
S2 research behind it: general evidence statements with a confidence label, explicitly the
   model's general knowledge and never a citation (PRD 14 open question; honest version).
S3 try-it experiments + when-then plans, quoted back word for word in at most one nudge a day.
S4 my rulebook -> my edition: the reader's verdicts and wording become a one-page edition.

Everything is extracted per chapter with sarvam-105b, quotes are checked against the text, and
only chapters the reader has reached are used.
"""

from __future__ import annotations

import ast
import datetime as _dt
import operator
import re

from app import reader_model
from app.nonfiction_core import (
    ChapterIndex, llm_json, chapter_chunks, chapter_of, extract_chapters, get_book, items, load, new_id,
    strip_citations, update,
)
from app.sarvam import client as sarvam

SELF_SYSTEM = """You take notes on one part of a self-help, advice or personal-development book, for a reader.
Use ONLY the text given. Never use outside knowledge of this book. Every "quote" must be copied WORD FOR WORD from the text (8-20 words; never longer).
Return JSON with these keys:
"takeaways": [{"text": one idea in plain modern words (max 20 words), "quote": str}] (up to 5),
"rules": [{"rule": an instruction the author gives, as a short imperative (max 14 words), "quote": str}] (up to 5),
"checklist": [{"item": a concrete action a reader could do this week and tick off (max 14 words)}] (up to 5),
"claims": [{"claim": a factual claim about how minds, bodies, habits or success work that research could test (not a moral or spiritual teaching), "quote": str}] (up to 3, or []),
"experiments": [{"title": short name, "steps": [2-4 steps doable within one day], "notice": what to notice by evening, "quote": the passage it comes from}] (up to 2),
"worked_examples": [{"title": str, "setup": one sentence, "inputs": [{"key": snake_case, "label": str, "default": number, "unit": str}], "formula": an arithmetic expression using only the input keys, numbers, + - * / and parentheses, "result_label": str, "result_unit": str, "template": a sentence using {key} placeholders and {result}, "quote": str}] (up to 2; ONLY if this text itself contains numbers, quantities, schedules or money, else []),
"reflection": [2-3 questions asking the reader to connect the idea to their own life]"""

EVIDENCE_SYSTEM = """You are a careful science explainer. For each claim from a self-help book, write one or two plain sentences on what research in psychology, medicine or behavioural science generally suggests about it, and give a verdict.
Write general statements only, like "Studies of stress generally find...". Do not name any study, researcher, journal, institution or year, and do not invent statistics.
verdict: supports, mixed, contradicts, or untested (for spiritual or moral teachings research hasn't really tested). confidence: high, medium or low.
Example input: - id x1: Sleeping well helps memory.
Example output: {"claims": [{"id": "x1", "statement": "Research on sleep generally finds that sleep after learning helps people remember it.", "verdict": "supports", "confidence": "high"}]}
Reply with JSON only, one entry per claim id."""

EVIDENCE_NOTE = ("General evidence statement from the model's knowledge, not a cited source. "
                 "No study is being quoted; check before relying on it.")
VERDICTS = {
    "supports": "General research knowledge broadly supports this claim",
    "mixed": "Research on this is mixed, or supports only part of the claim",
    "contradicts": "General research knowledge mostly goes against this claim",
    "untested": "This is a belief or teaching that research has not really tested",
}

# ---------- safe arithmetic for worked examples ----------
_OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv,
        ast.USub: operator.neg, ast.UAdd: operator.pos}


def safe_eval(expr: str, values: dict[str, float]) -> float:
    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name) and node.id in values:
            return float(values[node.id])
        if isinstance(node, ast.BinOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](ev(node.left), ev(node.right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _OPS:
            return _OPS[type(node.op)](ev(node.operand))
        raise ValueError("Unsupported expression")

    if len(expr) > 200:
        raise ValueError("Expression too long")
    return ev(ast.parse(expr, mode="eval"))


def _fmt(x: float) -> str:
    return f"{x:,.0f}" if abs(x - round(x)) < 1e-9 or abs(x) >= 100 else f"{x:,.2f}"


# ---------- extraction ----------

def _extract_self(book: dict, ch: dict) -> dict:
    idx = ChapterIndex(ch)
    end_pos = max(ch["end"] - 1, ch["start"])
    c = ch["index"]
    out = {k: [] for k in ("takeaways", "rules", "checklist", "claims", "experiments", "worked_examples", "reflection")}
    for n, chunk in enumerate(chapter_chunks(ch)):
        data = llm_json(SELF_SYSTEM, f"Book: {book['title']}\nChapter: {ch['title']} (part {n + 1})\n\nText:\n{chunk}")
        for t in items(data, "takeaways"):
            ev = idx.evidence(t.get("quote"))
            if t.get("text") and ev:  # a takeaway must point at real text
                out["takeaways"].append({"id": f"t{c}_{len(out['takeaways'])}", "text": t["text"], "evidence": ev, "chapter": c})
        for r in items(data, "rules"):
            ev = idx.evidence(r.get("quote"))
            if r.get("rule") and ev:
                out["rules"].append({"id": f"r{c}_{len(out['rules'])}", "rule": r["rule"], "evidence": ev, "chapter": c})
        for it in items(data, "checklist"):
            if it.get("item"):
                out["checklist"].append({"id": f"c{c}_{len(out['checklist'])}", "item": it["item"], "chapter": c})
        for cl in items(data, "claims"):
            ev = idx.evidence(cl.get("quote"))
            if cl.get("claim") and ev:
                out["claims"].append({"id": f"k{c}_{len(out['claims'])}", "claim": cl["claim"], "evidence": ev, "chapter": c})
        for e in items(data, "experiments"):
            steps = [str(s) for s in (e.get("steps") or []) if str(s).strip()][:4]
            if e.get("title") and steps:
                out["experiments"].append({"id": f"e{c}_{len(out['experiments'])}", "title": e["title"], "steps": steps,
                                           "notice": e.get("notice") or "", "evidence": idx.evidence(e.get("quote")), "chapter": c})
        for w in items(data, "worked_examples"):
            ex = _valid_example(w, idx, c, len(out["worked_examples"]))
            if ex:
                out["worked_examples"].append(ex)
        out["reflection"] += [str(q) for q in (data.get("reflection") or []) if isinstance(q, str) and q.strip()][:3]
    out["reflection"] = out["reflection"][:3]
    out["position"] = end_pos
    return out


def _valid_example(w: dict, idx: ChapterIndex, c: int, i: int) -> dict | None:
    inputs = []
    for inp in w.get("inputs") or []:
        if not isinstance(inp, dict):
            continue
        key = str(inp.get("key") or "")
        if not re.fullmatch(r"[a-z_][a-z0-9_]{0,30}", key) or not isinstance(inp.get("default"), (int, float)):
            continue
        inputs.append({"key": key, "label": str(inp.get("label") or key), "default": float(inp["default"]), "unit": str(inp.get("unit") or "")})
    formula, template = str(w.get("formula") or ""), str(w.get("template") or "")
    if not inputs or not formula or "{result}" not in template:
        return None
    try:
        safe_eval(formula, {x["key"]: x["default"] for x in inputs})
    except (ValueError, SyntaxError, ZeroDivisionError):
        return None
    return {"id": f"w{c}_{i}", "title": w.get("title") or "Worked example", "setup": w.get("setup") or "", "inputs": inputs,
            "formula": formula, "result_label": w.get("result_label") or "Result", "result_unit": w.get("result_unit") or "",
            "template": template, "evidence": idx.evidence(w.get("quote")), "chapter": c}


def self_extracts(book_id: str, position: int, chapter: int | None = None) -> tuple[dict, dict]:
    """Chapters up to the one the reader is in (never beyond). With `chapter`, only that chapter
    is extracted: useful in mixed books (a self-help chapter inside a memoir)."""
    book = get_book(book_id)
    cur = chapter_of(book, position)
    if chapter is not None:
        if not 0 <= chapter < len(book["chapters"]):
            raise IndexError(chapter)
        if chapter > cur:
            raise PermissionError("You haven't reached this chapter yet.")
    ex = extract_chapters(book_id, "self", cur, _extract_self, only=chapter)
    if chapter is not None:
        ex = {k: v for k, v in ex.items() if int(k) == chapter}
    return book, ex


def _chapter_of_id(item_id: str) -> int | None:
    m = re.fullmatch(r"[a-z](\d+)_\d+", item_id or "")
    return int(m.group(1)) if m else None


def _reached(book: dict, ex: dict, position: int):
    for k in sorted(ex, key=int):
        if book["chapters"][int(k)]["start"] <= position:
            yield int(k), ex[k]


# ---------- S1 takeaways, checklist, worked examples, reflection ----------

def takeaways(book_id: str, position: int, chapter: int | None = None) -> dict:
    book, ex = self_extracts(book_id, position, chapter)
    st = load(book_id)
    ticks, reflections = st.get("checklist", {}), st.get("reflections", {})
    chapters = []
    for c, e in _reached(book, ex, position):
        chapters.append({
            "chapter": c, "title": book["chapters"][c]["title"],
            "takeaways": reader_model.by_interest(book_id, position,
                                                  [t for t in e["takeaways"] if t["evidence"]["position"] <= position], str),
            "checklist": [{**i, "done": bool(ticks.get(i["id"]))} for i in e["checklist"]],
            "worked_examples": e["worked_examples"],
            "reflection": [{"question": q, "answer": reflections.get(f"{c}:{q}", "")} for q in e["reflection"]],
        })
    return {"chapters": chapters}


def tick(book_id: str, item_id: str, done: bool) -> dict:
    update(book_id, lambda d: d.setdefault("checklist", {}).__setitem__(item_id, done))
    return {"id": item_id, "done": done}


def reflect(book_id: str, chapter: int, question: str, answer: str) -> dict:
    update(book_id, lambda d: d.setdefault("reflections", {}).__setitem__(f"{chapter}:{question}", answer[:2000]))
    return {"chapter": chapter, "question": question, "answer": answer[:2000]}


def compute_example(book_id: str, example_id: str, values: dict[str, float], position: int) -> dict:
    book, ex = self_extracts(book_id, position, _chapter_of_id(example_id))
    w = next((w for _, e in _reached(book, ex, position) for w in e["worked_examples"] if w["id"] == example_id), None)
    if w is None:
        raise LookupError("Worked example not found.")
    vals = {i["key"]: float(values.get(i["key"], i["default"])) for i in w["inputs"]}
    try:
        result = safe_eval(w["formula"], vals)
    except ZeroDivisionError:
        raise ValueError("One of your numbers makes this divide by zero.")
    fill = {k: _fmt(v) for k, v in vals.items()} | {"result": _fmt(result), "result_unit": w["result_unit"],
                                                   "result_label": w["result_label"]}
    try:
        sentence = w["template"].format(**fill)
    except (KeyError, IndexError, ValueError):
        sentence = f"{w['result_label']}: {_fmt(result)} {w['result_unit']}".strip()
    return {"id": example_id, "values": vals, "result": result, "result_text": f"{_fmt(result)} {w['result_unit']}".strip(),
            "sentence": sentence}


# ---------- S2 research behind it ----------

def research(book_id: str, position: int, chapter: int | None = None) -> dict:
    book, ex = self_extracts(book_id, position, chapter)
    claims = [cl for _, e in _reached(book, ex, position) for cl in e["claims"] if cl["evidence"]["position"] <= position]
    cache = load(book_id).get("evidence", {})
    todo = [cl for cl in claims if cl["id"] not in cache]
    if todo:
        listing = "\n".join(f"- id {cl['id']}: {cl['claim']}" for cl in todo)
        data = llm_json(EVIDENCE_SYSTEM, f"Book: {book['title']}\nClaims:\n{listing}")
        got = {str(x.get("id")): x for x in items(data, "claims")}
        # Sarvam Prism gives calibrated probabilities for the verdict, independently of the wording.
        try:
            prism = sarvam.decide(
                {"book": book["title"], "claims": {cl["id"]: cl["claim"] for cl in todo}},
                {cl["id"]: {"type": "choice", "instructions": f"Based on general scientific knowledge, how does research bear on this claim: \"{cl['claim']}\"?",
                            "criteria": VERDICTS} for cl in todo},
            )
        except sarvam.CreditsExhausted:
            raise
        except sarvam.SarvamError:
            prism = {}
        new = {}
        for cl in todo:
            g = got.get(cl["id"], {})
            p = prism.get(cl["id"], {}) or {}
            probs = {k: round(float(v), 3) for k, v in (p.get("probabilities") or {}).items() if k in VERDICTS}
            llm_verdict = g.get("verdict") if g.get("verdict") in VERDICTS else "untested"
            verdict = p.get("choice") if p.get("choice") in VERDICTS else (max(probs, key=probs.get) if probs else llm_verdict)
            conf = g.get("confidence") if g.get("confidence") in ("high", "medium", "low") else "low"
            top = probs.get(verdict, 0.0)
            if probs and (verdict != llm_verdict or top < 0.5):
                conf = "low"  # the two judgements disagree or Prism is unsure: say so
            elif probs and top >= 0.8 and conf != "low":
                conf = "high"
            new[cl["id"]] = {"statement": strip_citations(str(g.get("statement") or "No general statement available.")),
                             "verdict": verdict, "confidence": conf, "probabilities": probs}
        update(book_id, lambda d: d.setdefault("evidence", {}).update(new))
        cache.update(new)
    return {"note": EVIDENCE_NOTE, "source_method": "general evidence statements (model knowledge, no citations)",
            "claims": [{**cl, **cache.get(cl["id"], {})} for cl in claims]}


# ---------- S3 try-it experiments + when-then ----------

def experiments(book_id: str, position: int, chapter: int | None = None) -> dict:
    book, ex = self_extracts(book_id, position, chapter)
    plans = load(book_id).get("plans", [])
    exps = [x for _, e in _reached(book, ex, position) for x in e["experiments"]]
    return {"experiments": reader_model.by_interest(book_id, position, exps, str), "plans": plans}


def make_plan(book_id: str, experiment_id: str | None, when: str, then: str, position: int, title: str = "") -> dict:
    when, then = when.strip().rstrip("."), then.strip().rstrip(".")
    when = re.sub(r"^(when|if)\s+", "", when, flags=re.I)
    then = re.sub(r"^(then\s+)?(i will|i'll)\s+", "", then, flags=re.I)
    if not when or not then:
        raise ValueError("Fill in both parts: when … then I will …")
    if experiment_id and not title:
        book, ex = self_extracts(book_id, position, _chapter_of_id(experiment_id))
        title = next((x["title"] for _, e in _reached(book, ex, position) for x in e["experiments"] if x["id"] == experiment_id), "")
    plan = {"id": new_id(), "experiment_id": experiment_id, "title": title or "My plan", "when": when, "then": then,
            "sentence": f"When {when}, then I will {then}.", "position": position,
            "created": _dt.date.today().isoformat(), "checkins": [], "active": True}
    update(book_id, lambda d: d.setdefault("plans", []).append(plan))
    return plan


def checkin(book_id: str, plan_id: str, status: str, note: str = "") -> dict:
    if status not in ("done", "skipped", "tweaked"):
        raise ValueError("Status must be done, skipped or tweaked.")

    def save(d):
        for p in d.get("plans", []):
            if p["id"] == plan_id:
                p["checkins"].append({"day": _dt.date.today().isoformat(), "status": status, "note": note[:500]})
                return p
        raise LookupError("Plan not found.")

    return update(book_id, save)


def set_plan_active(book_id: str, plan_id: str, active: bool) -> dict:
    def save(d):
        for p in d.get("plans", []):
            if p["id"] == plan_id:
                p["active"] = active
                return p
        raise LookupError("Plan not found.")

    return update(book_id, save)


def nudge(book_id: str, peek: bool = False, language: str = "en-IN") -> dict:
    """At most one nudge a day (PRD 4.2a), quoting the reader's own plan word for word."""
    today = _dt.date.today().isoformat()
    st = load(book_id)
    if st.get("last_nudge") == today and not peek:
        return {"nudge": None, "reason": "Already nudged today."}
    plans = [p for p in st.get("plans", []) if p.get("active") and not any(c["day"] == today for c in p["checkins"])]
    if not plans:
        return {"nudge": None, "reason": "No open plans for today."}
    plan = sorted(plans, key=lambda p: len(p["checkins"]))[0]
    done = sum(1 for c in plan["checkins"] if c["status"] == "done")
    lead = f"Day {len(plan['checkins']) + 1} of \"{plan['title']}\"."
    text = f"{lead} You said: \"{plan['sentence']}\"" + (f" You've done it {done} time{'s' if done != 1 else ''} so far." if done else "")
    if language != "en-IN":
        try:
            text = sarvam.translate(text, language)
        except sarvam.SarvamError:
            pass
    if not peek:
        update(book_id, lambda d: d.__setitem__("last_nudge", today))
    return {"nudge": {"plan_id": plan["id"], "text": text, "quote": plan["sentence"]}}


# ---------- S4 my rulebook -> my edition ----------

VERDICT_OPTIONS = ("keep", "tweak", "drop", "undecided")


def rulebook(book_id: str, position: int, chapter: int | None = None, existing_only: bool = False) -> dict:
    if existing_only:  # the edition uses chapters already noted, without extracting new ones
        book, ex = get_book(book_id), load(book_id).get("extract_self", {})
    else:
        book, ex = self_extracts(book_id, position, chapter)
    mine = load(book_id).get("rulebook", {})
    rules = []
    for c, e in _reached(book, ex, position):
        for r in e["rules"]:
            if r["evidence"]["position"] <= position:
                v = mine.get(r["id"], {})
                rules.append({**r, "verdict": v.get("verdict", "undecided"), "my_words": v.get("my_words", ""),
                              "chapter_title": book["chapters"][c]["title"]})
    own = [r for r in mine.values() if r.get("own")]
    counts = {k: sum(1 for r in rules + own if r.get("verdict") == k) for k in VERDICT_OPTIONS}
    return {"rules": rules, "own": own, "counts": counts}


def set_verdict(book_id: str, rule_id: str, verdict: str, my_words: str = "") -> dict:
    if verdict not in VERDICT_OPTIONS:
        raise ValueError(f"Verdict must be one of: {', '.join(VERDICT_OPTIONS)}")
    if verdict == "tweak" and not my_words.strip():
        raise ValueError("Write the rule in your own words to tweak it.")

    def save(d):
        rb = d.setdefault("rulebook", {})
        cur = rb.get(rule_id, {})
        cur.update({"verdict": verdict, "my_words": my_words.strip()[:300]})
        rb[rule_id] = cur
        return {"id": rule_id, **cur}

    return update(book_id, save)


def add_own_rule(book_id: str, my_words: str, position: int) -> dict:
    if not my_words.strip():
        raise ValueError("Write your rule first.")
    rid = f"own_{new_id()}"
    rule = {"id": rid, "own": True, "verdict": "keep", "my_words": my_words.strip()[:300], "position": position}
    update(book_id, lambda d: d.setdefault("rulebook", {}).__setitem__(rid, rule))
    return rule


EDITION_SYSTEM = """You arrange a reader's personal rulebook into a one-page "My edition" of a book.
You receive the reader's rules, each with an id and the reader's wording. You must NOT rewrite, add or remove rules.
Group them under 2-4 short headings and order them. Give the edition a short title (max 7 words) built from the reader's own words.
Return JSON: {"title": str, "groups": [{"heading": str (max 5 words), "rule_ids": [ids]}]}"""


def edition(book_id: str, position: int, reader_name: str = "") -> dict:
    book = get_book(book_id)
    rb = rulebook(book_id, position, existing_only=True)
    kept = []
    for r in rb["rules"]:
        if r["verdict"] == "keep":
            kept.append({"id": r["id"], "text": r["my_words"] or r["rule"], "source": "book", "chapter": r["chapter"]})
        elif r["verdict"] == "tweak":
            kept.append({"id": r["id"], "text": r["my_words"], "source": "tweaked", "chapter": r["chapter"]})
    kept += [{"id": r["id"], "text": r["my_words"], "source": "mine", "chapter": None} for r in rb["own"]]
    if not kept:
        raise ValueError("Keep, tweak or write at least one rule first.")
    dropped = [r["rule"] for r in rb["rules"] if r["verdict"] == "drop"]
    data = llm_json(EDITION_SYSTEM, "\n".join(f"- id {k['id']}: {k['text']}" for k in kept))
    by_id = {k["id"]: k for k in kept}
    groups, used = [], set()
    for g in items(data, "groups"):
        ids = [i for i in (g.get("rule_ids") or []) if i in by_id and i not in used]
        used.update(ids)
        if ids:
            groups.append({"heading": str(g.get("heading") or "Rules"), "rules": [by_id[i] for i in ids]})
    rest = [k for k in kept if k["id"] not in used]
    if rest:
        groups.append({"heading": "Also", "rules": rest})
    title = str(data.get("title") or f"My {book['title']}")
    ed = {"title": title, "book": book["title"], "author": book.get("author"), "reader": reader_name.strip()[:60],
          "groups": groups, "dropped": dropped, "made": _dt.date.today().isoformat()}
    ed["text"] = edition_text(ed)
    update(book_id, lambda d: d.__setitem__("edition", ed))
    return ed


def edition_text(ed: dict) -> str:
    lines = [ed["title"].upper(), f"My edition of {ed['book']}" + (f" by {ed['author']}" if ed.get("author") else ""),
             (f"Kept and rewritten by {ed['reader']}, " if ed.get("reader") else "Made ") + ed["made"], ""]
    n = 1
    for g in ed["groups"]:
        lines.append(g["heading"])
        for r in g["rules"]:
            tag = {"book": "", "tweaked": "  (my version)", "mine": "  (my own)"}[r["source"]]
            lines.append(f"  {n}. {r['text']}{tag}")
            n += 1
        lines.append("")
    if ed.get("dropped"):
        lines.append("Left out on purpose")
        lines += [f"  - {d}" for d in ed["dropped"]]
        lines.append("")
    lines.append("Rules in my words. Book rules I kept are the author's ideas, rephrased.")
    return "\n".join(lines)


def get_edition(book_id: str) -> dict | None:
    return load(book_id).get("edition")
