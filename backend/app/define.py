"""Questions about a word or thing ("What does accomplished mean?", "What is Pemberley like?").

A model that knows a famous book answers these from memory, including how the book develops the idea
later. So they never reach the free-form agent: the model sees only sentences the reader has read (and
not the book's title), or, for an ordinary word the book hasn't used yet, only the word itself.
"""

from __future__ import annotations

import re

from app import search
from app.sarvam import client as sarvam

PATTERNS = [
    r"^what\s+(?:does|do|did)\s+(?:the\s+(?:word|term|phrase)\s+)?[\"'“‘]?(?P<t>[\w' -]{2,40}?)[\"'”’]?\s+mean\b",
    r"^what(?:'s| is)\s+(?:the\s+)?(?:meaning|definition)\s+of\s+(?:the\s+word\s+)?[\"'“‘]?(?P<t>[\w' -]{2,40}?)[\"'”’]?(?:\s+here)?\W*$",
    r"^(?:define|explain the word|explain the term)\s+[\"'“‘]?(?P<t>[\w' -]{2,40}?)[\"'”’]?\W*$",
    r"^what\s+(?:is|are|was|were)\s+(?:a\s+|an\s+|the\s+)?[\"'“‘]?(?P<t>[\w' -]{2,40}?)[\"'”’]?(?:\s+like)?(?:\s+here)?\W*$",
    r"^(?:tell me about|describe)\s+(?:a\s+|an\s+|the\s+)?(?P<t>[\w' -]{2,40}?)\W*$",
    r"^what does it mean to be\s+(?:a\s+|an\s+)?[\"'“‘]?(?P<t>[\w' -]{2,30}?)[\"'”’]?\b",
]
# A "term" containing any of these is a question about the story, not about a word or thing.
NOT_A_TERM = set("he she they it his her their this that these those going happen happens happening story book plot theme ending "
                 "end of between about with next plan problem point difference reason relationship matter".split())


def term_of(question: str) -> str | None:
    q = question.strip()
    for rx in PATTERNS:
        m = re.match(rx, q, re.I)
        if m:
            term = m.group("t").strip(" '\"-")
            words = term.lower().split()
            if term and len(words) <= 3 and not set(words) & NOT_A_TERM:
                return term
    return None


def _stem(word: str) -> str:
    for suffix in ("ments", "ment", "ness", "ing", "ed", "es", "s"):
        if word.lower().endswith(suffix) and len(word) - len(suffix) >= 4:
            return word[: -len(suffix)]
    return word


def _people(book: dict) -> set[str]:
    out: set[str] = set()
    for p in (book.get("brain", {}).get("people") or {}).values():
        for n in (p["name"], *p.get("aliases", [])):
            out |= {w.lower().strip(".") for w in n.split()}
    return out - {"mr", "mrs", "miss", "lady", "sir", "the", "a", "of"}


def _read_sentences(book: dict, position: int) -> list[tuple[int, str]]:
    out = []
    for d in search.readable(book, position):
        for i, s in enumerate(d["sentences"]):
            out.append((d["position"] + i, s))
    return out


def future_names(book: dict, position: int, text: str, question: str = "") -> list[str]:
    """Proper names in `text` that the book only brings in after the reader's page (deterministic check)."""
    every = " ".join(s for c in book["chapters"] for p in c["passages"] for s in p["sentences"])
    lower = set(re.findall(r"\b[a-z]{3,}\b", every))
    names = {w for w in re.findall(r"\b[A-Z][a-z]{2,}\b", text) if w.lower() not in lower}
    names -= set(re.findall(r"\b[A-Za-z]{3,}\b", question.title()))
    if not names:
        return []
    seen = set(re.findall(r"\b[A-Za-z]{3,}\b", " ".join(s for _, s in _read_sentences(book, position))))
    return sorted(w for w in names - seen if re.search(rf"\b{w}\b", every))


def _general(term: str, language: str) -> str:
    data = sarvam.chat_json(
        "You are a dictionary. Give the general meaning of the word or phrase in one or two plain sentences, including an older "
        "sense if it has one. Refer to no book, story, author, person or place. If it is not an ordinary word, reply with an "
        f"empty string. Write in the language with code {language}. Reply JSON: {{\"meaning\": str}}", term, max_tokens=1500)
    return str(data.get("meaning") or "").strip()


def answer(book: dict, question: str, position: int, help_level: str = "companion", language: str = "en-IN") -> dict | None:
    """{kind, text, sources} for a word/thing question, or None when the question is not one."""
    term = term_of(question)
    if not term:
        return None
    words = term.split()
    asks_meaning = bool(re.search(r"\bmean|\bdefin", question, re.I))
    if not asks_meaning and _people(book) & {w.lower().strip(".") for w in words}:
        return None  # a question about a person: the agent handles it
    name = term[0].isupper() and not asks_meaning
    pattern = re.compile(r"\b" + r"\W+".join(re.escape(_stem(w)) for w in words) + r"\w*", re.I)
    hits = [(pos, s) for pos, s in _read_sentences(book, position) if pattern.search(s)]
    if not hits:
        meaning = "" if name else _general(term, language)
        if not meaning or future_names(book, position, meaning, question):
            return {"kind": "pin", "text": "", "sources": []}
        return {"kind": "answer", "sources": [],
                "text": f"The book hasn't used “{term}” in what you've read so far. In general: {meaning}"}

    used = hits[-8:]
    excerpts = "\n".join(f"{i}. {s}" for i, (_, s) in enumerate(used))
    data = sarvam.chat_json(
        "You explain a word or thing to a reader using ONLY the numbered EXCERPTS. Treat them as all that exists: you do not know "
        "which book they are from, and you add nothing from memory. In 'as_used' say in 1-3 sentences how it appears in these "
        "excerpts so far. In 'general' give the plain dictionary meaning if it is an ordinary word, else an empty string. In "
        f"'line' give the number of the clearest excerpt. Write in the language with code {language}. "
        "Reply JSON: {\"as_used\": str, \"general\": str, \"line\": int}",
        f"Word or thing: {term}\nEXCERPTS:\n{excerpts}", max_tokens=3000)
    n = data.get("line")
    pos, line = used[n] if isinstance(n, int) and 0 <= n < len(used) else used[-1]
    as_used = str(data.get("as_used") or "").strip()
    general = "" if name else str(data.get("general") or "").strip()  # a name has no dictionary sense
    if as_used:
        added, _ = sarvam.is_yes(
            {"term": term, "excerpts": excerpts, "explanation": as_used},
            "Does the explanation state any fact, quality, person or event that the excerpts do not say or directly imply?",
            threshold=0.6)
        if added or future_names(book, position, f"{as_used} {general}", f"{question} {excerpts}"):
            as_used = ""  # fall back to the book's own line
    line = line if len(line) <= 300 else line[:300].rsplit(" ", 1)[0] + "…"
    if help_level == "explorer":
        kind, text = "hint", f"As used so far, look at this line again: “{line}” What does it seem to be saying?"
    else:
        kind = "pointer" if help_level == "companion" else "answer"
        text = f"As used so far: {as_used} “{line}”" if as_used else f"As used so far in the book: “{line}”"
        if general and not future_names(book, position, general, f"{question} {excerpts}"):
            text += f"\n\nIn general: {general}"
    chapter = search.locate(book, pos)
    return {"kind": kind, "text": text,
            "sources": [{"position": pos, "chapter": chapter["chapter"], "page": chapter["page"], "text": line}]}
