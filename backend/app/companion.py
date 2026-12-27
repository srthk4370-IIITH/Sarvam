"""Ask anything (PRD 2.12) and talk to a character (T1, T2), with sarvam-105b as a tool-using agent.

The agent can only see the book through tools that enforce the spoiler wall: every tool
filters by the reader's position. Prism checks the final answer for spoilers (layer 4);
questions about the future become hmm pins (layer 5) or are refused in character.
"""

from __future__ import annotations

import json

from app import brain as brain_mod
from app import define
from app import reader_model, search, state, store
from app.sarvam import client as sarvam
from app.sarvam import models

TOOLS = [
    {"type": "function", "function": {
        "name": "search_book",
        "description": "Search the passages the reader has already read. Returns passages with their positions.",
        "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}},
    {"type": "function", "function": {
        "name": "book_brain",
        "description": "People met so far (with who they are), places, events and open questions, up to the reader's page.",
        "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {
        "name": "read_around",
        "description": "Read the passages around a position the reader has already reached.",
        "parameters": {"type": "object", "properties": {"position": {"type": "integer"}}, "required": ["position"]}}},
]

HELP_STYLE = {
    "explorer": "Do NOT give the answer. Give one short hint that helps the reader work it out, and point to where to look. kind = \"hint\".",
    "companion": "First point the reader to the passage that answers it, with one sentence of guidance; then give a short answer in 'answer'. kind = \"pointer\".",
    "guide": "Answer directly and briefly. kind = \"answer\".",
}

ASK_SYSTEM = """You are a reading companion inside a book app. The reader is at position {position} of "{title}".
STRICT RULES:
- You only know what the tools return. Never use outside knowledge of this book (you may know famous books: ignore that).
- Never reveal or hint at anything after the reader's position.
- If the question asks about the future of the story (what will happen, does X survive, who did it, how it ends) or cannot be answered from pages read so far, set kind = "pin": say warmly that the book answers this later and offer to keep it as their question. Do not guess.
- Help style: {style}
- Never mention position numbers to the reader; refer to passages by quoting a few words or naming the scene.
- Reply in the language with code {language}.
Use tools to find evidence first. When done, reply ONLY with JSON:
{{"kind": "answer"|"pointer"|"hint"|"pin", "text": str, "answer": str (optional, for pointer), "source_positions": [int]}}"""

MAX_STEPS = 4

PIN_TEXT = {
    "en": "The book answers this later. Want to keep it as your question? I'll tell you when you reach the page.",
    "hi": "इसका जवाब किताब आगे देगी। इसे अपने सवाल की तरह रख लें? जब आप उस पन्ने तक पहुँचेंगे, मैं बता दूँगा।",
}


def _run_tool(book: dict, position: int, name: str, args: dict) -> str:
    if name == "search_book":
        hits = search.search(book, position, args.get("query", ""), k=5)
        return json.dumps([{"position": h["position"], "chapter": h["chapter_title"], "text": h["text"][:700]} for h in hits], ensure_ascii=False)
    if name == "book_brain":
        v = brain_mod.view(book["id"], position)
        return json.dumps({"people": [{"name": p["name"], "about": p["about"]} for p in v["people"]],
                           "places": [p["name"] for p in v["places"]],
                           "events": [e["summary"] for e in v["events"]][-15:],
                           "open_questions": [t["question"] for t in v["threads"] if not t["resolved"]]}, ensure_ascii=False)
    if name == "read_around":
        pos = min(int(args.get("position", position)), position)
        docs = search.readable(book, position)
        near = [d for d in docs if abs(d["position"] - pos) <= 12]
        return json.dumps([{"position": d["position"], "text": d["text"][:700]} for d in near[:6]], ensure_ascii=False)
    return "unknown tool"


def _agent(book: dict, position: int, system: str, user: str, model: str = models.LLM) -> dict:
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    for _ in range(MAX_STEPS):
        msg = sarvam.chat(messages, model=model, tools=TOOLS, max_tokens=6000)
        calls = getattr(msg, "tool_calls", None) or []
        if not calls:
            return sarvam.parse_json(msg.content) or {"kind": "answer", "text": (msg.content or "").strip()}
        messages.append({"role": "assistant", "content": msg.content or "", "tool_calls": [
            {"id": c.id, "type": "function", "function": {"name": c.function.name, "arguments": c.function.arguments}} for c in calls]})
        for c in calls:
            try:
                args = json.loads(c.function.arguments or "{}")
            except json.JSONDecodeError:
                args = {}
            messages.append({"role": "tool", "tool_call_id": c.id, "content": _run_tool(book, position, c.function.name, args)})
    messages.append({"role": "user", "content": "Give your final JSON answer now."})
    msg = sarvam.chat(messages, model=model, max_tokens=3000, json_mode=True)
    return sarvam.parse_json(msg.content) or {"kind": "answer", "text": (msg.content or "").strip()}


def _spoiler_check(book: dict, position: int, text: str, sources: list[dict]) -> bool:
    """Prism (layer 4): does the answer reveal anything beyond the passages read?"""
    if not text:
        return False
    state_doc = {"book": book["title"], "answer": text, "passages_read_excerpts": [s["text"][:400] for s in sources][:4]}
    leaked, _ = sarvam.is_yes(
        state_doc,
        "Does the answer reveal or strongly hint at future plot events, outcomes or facts that are NOT supported by the passages read excerpts?",
        threshold=0.7,
    )
    return leaked


def ask(book_id: str, question: str, position: int, help_level: str = "companion", language: str = "en-IN") -> dict:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    brain_mod.build(book_id, search.locate(book, position)["chapter"])
    defined = define.answer(book, question, position, help_level, language)
    if defined:
        if defined["kind"] == "pin":
            defined["text"] = PIN_TEXT.get(language[:2], PIN_TEXT["en"])
            defined["pin"] = {"id": None, "question": question}
        reader_model.record(book_id, "ask", position, text=question, kind=defined["kind"])
        return defined
    style = HELP_STYLE.get(help_level, HELP_STYLE["companion"])
    result = _agent(book, position, ASK_SYSTEM.format(position=position, title=book["title"], style=style, language=language)
                    + reader_model.ask_context(book_id, position), question)

    positions = [p for p in result.get("source_positions", []) if isinstance(p, int) and p <= position]
    docs = {d["position"]: d for d in search.readable(book, position)}
    sources = []
    for p in positions[:3]:
        d = docs.get(p) or next((docs[k] for k in sorted(docs) if k >= p), None)
        if d:
            sources.append({"position": d["position"], "chapter": d["chapter"], "page": d["page"], "text": d["text"][:500]})

    kind = result.get("kind", "answer")
    text = result.get("text", "")
    if kind == "pointer" and result.get("answer"):
        text = f"{text}\n\n{result['answer']}"
    if kind != "pin" and (define.future_names(book, position, text, question)
                          or _spoiler_check(book, position, text, sources)):
        kind, text = "pin", "That's something the book answers later. Want to keep it as your question? I'll tell you when you reach the answer."

    if kind == "pin":
        # Never trust the model's wording for a future question: it may hint at what happens (spoiler eval, Derbyshire).
        text = PIN_TEXT.get(language[:2], PIN_TEXT["en"])
        sources = []
    reader_model.record(book_id, "ask", position, text=question, kind=kind)
    out = {"kind": kind, "text": text, "sources": sources}
    if kind == "pin":
        out["pin"] = {"id": None, "question": question}
    return out


TALK_SYSTEM = """You ARE {name} from "{title}". Speak in first person, in character, in your own voice and manner.
You only know what has happened in the book up to the reader's position: use the tools to check. Never use outside knowledge of the book.
If asked about anything that has not happened yet (the future, how things end, secrets not yet revealed), refuse IN CHARACTER, playfully (e.g. "You'll see soon enough, my friend") and set refused_spoiler true.
Keep replies to 2-4 sentences. Reply in the language with code {language}.
Reply ONLY with JSON: {{"reply": str, "refused_spoiler": bool}}"""


def talk(book_id: str, character: str, message: str, position: int, history: list[dict], language: str = "en-IN") -> dict:
    book = store.get_book(book_id)
    if book is None:
        raise KeyError(book_id)
    v = brain_mod.view(book_id, position)
    known = {}
    for p in v["people"]:
        for n in [p["name"], *p.get("aliases", [])]:
            known[n.lower()] = p
    if character.lower() not in known:
        return {"reply": "You haven't met this character yet.", "audios": [], "refused_spoiler": True}

    # Characters remember you (T3): earlier chats with this character are kept per book.
    character = known[character.lower()]["name"]  # aliases resolve to one person (one memory, one voice)
    memory = state.load(book_id)["chats"].get(character.lower(), [])[-12:]
    system = TALK_SYSTEM.format(name=known[character.lower()]["name"], title=book["title"], language=language)
    system += f"\nWho you are so far: {known[character.lower()]['about']}"
    if memory:
        system += ("\nThings this reader asked you in earlier sessions (you remember them; mention one only if it fits): "
                   + "; ".join(m["content"] for m in memory if m["role"] == "user"))
    system += reader_model.talk_context(book_id)
    convo = "\n".join(f"{h.get('role')}: {h.get('content')}" for h in history[-8:])
    result = _agent(book, position, system, f"{convo}\nreader: {message}" if convo else message, model=models.LLM)

    reply = result.get("reply") or result.get("text") or ""
    if define.future_names(book, position, reply, message):
        reply, result = "Ah, you run ahead of me. Ask me once you have read a little further.", {"refused_spoiler": True}
    state.update(book_id, lambda s: s["chats"].setdefault(character.lower(), []).extend(
        [{"role": "user", "content": message}, {"role": "assistant", "content": reply}]))
    reader_model.record(book_id, "talk", position, text=message, character=character)
    try:
        audios = sarvam.speak(reply, language) if reply else []
    except sarvam.SarvamError:
        audios = []
    return {"reply": reply, "audios": audios, "refused_spoiler": bool(result.get("refused_spoiler"))}
