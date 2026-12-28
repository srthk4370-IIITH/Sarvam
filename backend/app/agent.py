"""PRD V1 voice agent: one spoken or typed request -> a short spoken reply plus a list of steps.

Client steps are only returned (the frontend runs them). Server steps (ask_book, talk_character,
who_is, rewind_to) run here through the existing spoiler-safe tools, and their results become `say`.
"""

from __future__ import annotations

import logging
import re

from app.sarvam.client import NOT_AFTER_SHORTENED
from app import reading as rd
from app import reading_voice as voice
from app.sarvam import client as sarvam
from app.sarvam import models

try:
    from app.memory import hints as memory_hints
except ImportError:  # the memory package is built separately
    def memory_hints(uid: str) -> str:
        return ""

SCREENS = ("reader", "brain", "today", "library", "you")
BRAIN_ACTS = ("web", "map", "threads", "timeline")
SERVER_TOOLS = ("ask_book", "talk_character", "who_is", "rewind_to")
NEEDS_BOOK = SERVER_TOOLS + ("next_page", "prev_page", "jump_to", "go_chapter", "brain_act", "read_aloud",
                             "open_talk", "pin", "seal_guess", "translate")
NO_ARGS = ("next_page", "prev_page", "pause", "faster", "slower", "open_settings")
MAX_STEPS = 5
SAY_CHARS = 450

# Spoken confirmations for the instant path (translated by Sarvam Translate for other languages, then cached).
ACKS = {
    "next_page": "Next page.", "prev_page": "Going back a page.", "pause": "Paused.", "read_aloud": "Reading aloud.",
    "faster": "A bit faster.", "slower": "A bit slower.", "translate": "Translating.",
}

PLAN_SYSTEM = """You are the voice agent of a reading companion app. Turn the reader's request into steps and a short spoken reply.

Tools (name{args}: what it does):
next_page{} / prev_page{}: turn the page
jump_to{position:int}: jump to a position in the book
go_chapter{chapter:int}: open a chapter, using the index from the chapter list
open_feature{id}: open a feature; id MUST be one from the feature list
open_screen{screen: reader|brain|today|library|you}
brain_act{act: web|map|threads|timeline}: show the character web, map, open threads or timeline
read_aloud{language?: code like "hi-IN", pace?: number 0.5-2.0, 0.85 is slow, 1.2 is fast}: read the current page aloud
pause{} / faster{} / slower{}: control read-aloud
translate{language: code}: show the page translated
open_talk{character}: open a chat screen with a character
open_settings{}
pin{question}: save the reader's question to be answered when the book gets there
seal_guess{question}: open a sealed prediction on this question
ask_book{question}: answer a question about the book's content, grounded in the text
talk_character{character, message}: say something to a character and get their reply
who_is{name?}: who a person is, so far; omit name for "who is this"
rewind_to{query}: find an earlier moment and go back to it; query describes the moment, e.g. "she found the letter"

Rules:
- Reply ONLY with JSON: {"say": str, "steps": [{"tool": str, "args": {}}]}
- "say" is at most 2 short sentences, in the language with code {language}.
- Several steps are allowed, in the order they should happen. "pin X" only saves X: do not also answer it.
- For ANY question about the story or its people, use ask_book or who_is. Never answer from your own knowledge, and never
  reveal or hint at anything in the story. "say" must not state facts about the book.
- To hear from a character ("ask Elizabeth what she thinks", "tell Darcy ...") use talk_character, not rewind_to.
  Use rewind_to or go_chapter only when the reader asks to move to another place in the book.
- "Who is <person>?" is always who_is, never ask_book.
- Use open_feature only when a feature in the list fits.
- Hands-free phrases: "next" is next_page, "go back" is prev_page, "who's that" is who_is, "slower", "faster", "pause".
- The brain screen (brain_act, open_screen "brain") is called "Story map" in the app; readers may also say "brain" or "book brain".
  "Seal a guess" and "make a prediction" both mean seal_guess; "hands busy" means hands-free; "heartbeat" means "Today's reading".
  In "say", use only the new names: Story map, prediction, hands-free, Today's reading.
- If the request is unclear, ask one short question in "say" with no steps.

Feature list (id: title - blurb):
{features}

Chapter list (index: title):
{chapters}"""


def _sentences(text: str) -> list[str]:
    return [s for s in re.split(NOT_AFTER_SHORTENED + r"(?<=[.!?।॥])\s+",
                                " ".join(text.split())) if s]


def _trim(text: str, sentences: int = 3, chars: int = SAY_CHARS) -> str:
    out = " ".join(_sentences(text)[:sentences])
    return out if len(out) <= chars else out[:chars].rsplit(" ", 1)[0] + "…"


def _str(value, limit: int = 500) -> str:
    return value.strip()[:limit] if isinstance(value, str) else ""


def _int(value) -> int | None:
    try:
        return None if isinstance(value, bool) else int(value)
    except (TypeError, ValueError):
        return None


def _lang(value) -> str | None:
    """A language code (any case) or name ("Hindi") -> supported code."""
    name = _str(value, 40)
    return next((c for c in models.NARRATOR_VOICES if c.lower() == name.lower()), None) or voice._lang_code(name)


# "Who is Mr. Darcy (so far)?": capitalised names only, so "who is the villain" still goes to the planner.
WHO_NAME = re.compile(r"(?:[Ww]ho(?: is|'s| was)) ((?:(?:Mr|Mrs|Ms|Dr)\.? )?[A-Z][\w'-]+(?: [A-Z][\w'-]+){0,2})(?: so far)?[ ?.!]*")


def _fix_chapter(text: str, steps: list[dict], b: dict | None) -> None:
    """"chapter 3" means the chapter titled 3 / III, not list index 3 (front matter shifts the indexes)."""
    asked = re.search(r"(?i)\bchapter (\d{1,3})\b", text)
    if not (asked and b):
        return
    n, roman = int(asked.group(1)), ""
    left = n
    for value, sym in ((100, "c"), (90, "xc"), (50, "l"), (40, "xl"), (10, "x"), (9, "ix"), (5, "v"), (4, "iv"), (1, "i")):
        roman += sym * (left // value)
        left %= value
    title = re.compile(rf"(?i)\bchapter\s+(?:{n}|{roman})(?![\w])")
    index = next((c["index"] for c in b["chapters"] if title.search(c["title"])), None)
    for s in steps:
        if s["tool"] == "go_chapter" and index is not None:
            s["args"] = {"chapter": index}


def _fast_plan(text: str) -> dict | None:
    """Simple single commands, no LLM."""
    who = WHO_NAME.fullmatch(text)
    if who:
        return {"say": "", "steps": [{"tool": "who_is", "args": {"name": who.group(1)}}]}
    parsed = voice._fast_intent(text)
    if parsed is None:
        return None
    tool, args = parsed["intent"], {k: v for k, v in parsed["args"].items() if v}
    if tool == "translate" and not _lang(args.get("language")):
        return {"say": "Which language?", "steps": []}
    if tool == "translate":
        args = {"language": _lang(args["language"])}
    return {"say": ACKS.get(tool, ""), "steps": [{"tool": tool, "args": args}]}


def _llm_plan(text: str, ctx: dict, b: dict | None, language: str) -> dict:
    features = "\n".join(f"{f.get('id')}: {f.get('title')} - {f.get('blurb')}" for f in ctx["features"]) or "(none)"
    chapters = "\n".join(f"{c['index']}: {c['title'][:60]}" for c in b["chapters"][:120]) if b else "(no book open)"
    system = PLAN_SYSTEM.replace("{language}", language).replace("{features}", features[:6000]).replace("{chapters}", chapters)
    hints = memory_hints(ctx["uid"]) if ctx.get("uid") else ""
    if hints:
        system += f"\n\nAbout this reader (for tone and examples only):\n{hints[:1500]}"
    history = "\n".join(f"{h.get('role')}: {str(h.get('content', ''))[:300]}" for h in ctx["history"][-6:])
    # Plain text, not JSON: given a JSON user message the model sometimes just echoes it back.
    user = (f"Screen: {ctx['screen']}. Book: {b['title'] if b else 'none open'}. Position: {ctx['position']}. "
            f"Chapter index: {ctx['chapter']}. Page: {ctx['page']}.\n"
            + (f"Recent conversation:\n{history}\n" if history else "")
            + f"Reader's request: {text}\n\nReply with the {{\"say\", \"steps\"}} JSON.")
    plan = sarvam.chat_json(system, user, max_tokens=3000)
    if "steps" not in plan and "say" not in plan:  # off-format reply: ask once more, past the cache
        plan = sarvam.chat_json(system, user, max_tokens=3000, cache=False)
    return plan


def _validate(raw, ctx: dict, b: dict | None) -> list[dict]:
    """Keep only known tools with usable arguments."""
    feature_ids = {str(f.get("id")) for f in ctx["features"]}
    steps: list[dict] = []
    for s in raw if isinstance(raw, list) else []:
        if not isinstance(s, dict):
            continue
        tool = s.get("tool")
        a = s.get("args") if isinstance(s.get("args"), dict) else {}
        if not isinstance(tool, str) or (b is None and tool in NEEDS_BOOK):
            continue
        args: dict | None = None
        if tool in NO_ARGS:
            args = {}
        elif tool == "jump_to":
            n = _int(a.get("position"))
            if n is not None and 0 <= n < b["total_positions"] and n != ctx["position"]:  # not "jump to here"
                args = {"position": n}
        elif tool == "go_chapter":
            n = _int(a.get("chapter"))
            if n is not None and 0 <= n < len(b["chapters"]):
                args = {"chapter": n}
        elif tool == "open_feature":
            if str(a.get("id")) in feature_ids:
                args = {"id": str(a["id"])}
        elif tool == "open_screen":
            if a.get("screen") in SCREENS:
                args = {"screen": a["screen"]}
        elif tool == "brain_act":
            if a.get("act") in BRAIN_ACTS:
                args = {"act": a["act"]}
        elif tool == "read_aloud":
            args = {}
            code = _lang(a.get("language"))
            if code:
                args["language"] = code
            try:
                args["pace"] = max(0.5, min(2.0, float(a["pace"])))
            except (KeyError, TypeError, ValueError):
                pass
        elif tool == "translate":
            code = _lang(a.get("language"))
            if code:
                args = {"language": code}
        elif tool == "open_talk":
            if _str(a.get("character")):
                args = {"character": _str(a["character"], 80)}
        elif tool in ("pin", "seal_guess", "ask_book"):
            if _str(a.get("question")):
                args = {"question": _str(a["question"])}
        elif tool == "talk_character":
            if _str(a.get("character")) and _str(a.get("message")):
                args = {"character": _str(a["character"], 80), "message": _str(a["message"])}
        elif tool == "who_is":
            name = _str(a.get("name"), 80)
            args = {"name": name} if name else {}
        elif tool == "rewind_to":
            if _str(a.get("query")):
                args = {"query": _str(a["query"], 300)}
        if args is not None:
            steps.append({"tool": tool, "args": args})
    return steps[:MAX_STEPS]


def _run_server(steps: list[dict], book_id: str, b: dict, position: int, language: str) -> tuple[list[dict], list[str], list[str]]:
    """Execute server steps in order. Returns (steps, spoken results, ready-made audios if any)."""
    out: list[dict] = []
    said: list[str] = []
    audios: list[str] = []
    for step in steps:
        tool, args = step["tool"], step["args"]
        if tool not in SERVER_TOOLS:
            out.append(step)
            continue
        jump = None
        try:
            if tool == "ask_book":
                result = voice.ask_in(book_id, args["question"], position, "companion", language).get("text", "")
                result = _trim(result)
            elif tool == "talk_character":
                r = voice.talk_in(book_id, args["character"], args["message"], position, [], language)
                result = _trim(r.get("reply", ""), 4)
                if result == r.get("reply"):
                    audios = r.get("audios") or []
            elif tool == "who_is":
                result = voice._who_on_page(book_id, b, position, args.get("name"))["say"]
                result = voice._ensure_language(_trim(result), language)[0]
            else:  # rewind_to
                q = args["query"]
                lead = "" if re.match(r"(?i)(when|where|the part where|the bit where)\s", q) else "the part where "
                found = voice.command(book_id, f"go back to {lead}{q}", position).get("result") or {}
                result = voice._ensure_language(found.get("message") or "I couldn't find that in what you've read so far.",
                                                language)[0]
                # The spoiler wall: only ever jump backwards.
                if found.get("found") and found["position"] <= position:
                    jump = {"tool": "jump_to", "args": {"position": found["position"]}}
        except sarvam.CreditsExhausted:
            raise
        except sarvam.SarvamError:  # one failed lookup must not lose the other steps
            logging.exception("Voice agent tool %s failed", tool)
            result = voice._ensure_language("I couldn't look that up just now. Ask me again in a moment.", language)[0]
        out.append({**step, "result": result})
        if jump:
            out.append(jump)
        if result:
            said.append(result)
    return out, said, audios


def turn(text: str, ctx: dict) -> dict:
    text = text.strip()
    if not text:
        raise ValueError("Didn't catch that. Say it again.")
    language = ctx["language"] if ctx["language"] in models.NARRATOR_VOICES else "en-IN"
    book_id = ctx["book_id"]
    b = rd.book(book_id) if book_id else None
    position = max(0, min(ctx["position"], b["total_positions"] - 1)) if b else 0

    plan = _fast_plan(text)
    fast = plan is not None
    if plan is None:
        plan = _llm_plan(text, ctx, b, language)
    steps = _validate(plan.get("steps"), ctx, b)
    say = _trim(_str(plan.get("say"), 1000), 2)
    _fix_chapter(text, steps, b)
    if any(s["tool"] == "open_feature" for s in steps):  # no pointless "open the screen you're on" step
        steps = [s for s in steps if s != {"tool": "open_screen", "args": {"screen": ctx["screen"]}}]
    wanted_book = b is None and any(isinstance(s, dict) and s.get("tool") in NEEDS_BOOK for s in plan.get("steps") or [])

    steps, said, ready = _run_server(steps, book_id, b, position, language)
    if said:
        say = " ".join(said) if len(said) > 1 else said[0]
        if len(said) > 1:
            say, ready = _trim(say, 4), []
    else:
        ready = []
        if wanted_book:
            say = "Open a book first, then ask me again."
        elif not say:
            say = "Done." if steps else "Sorry, I can't do that yet."
        if fast or wanted_book or say in ("Done.", "Sorry, I can't do that yet."):
            say = voice._ensure_language(say, language)[0]

    audios = ready
    if say and not audios:
        try:
            audios = sarvam.speak(say, language)
        except sarvam.CreditsExhausted:
            raise
        except sarvam.SarvamError:
            audios = []  # the text reply and steps still work without a voice
    return {"say": say, "steps": steps, "audios": audios, "language": language}


def voice_turn(audio: bytes, filename: str, ctx: dict) -> dict:
    stt = sarvam.transcribe(audio, filename, ctx["language"] or "unknown")
    heard = (stt.get("text") or "").strip()
    if not heard:
        raise ValueError("Didn't catch that. Hold the button and speak a little longer.")
    if ctx["language"] in ("", "unknown"):
        ctx = {**ctx, "language": stt.get("language") or "en-IN"}
    return {"heard": heard, **turn(heard, ctx)}
