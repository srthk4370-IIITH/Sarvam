"""Personal world features (PRD PE1, PE5, PE6, G6, G8, G9, G10).

- PE1 voice onboarding: Bulbul asks, Saaras listens (codemix), sarvam-105b turns the answer into settings.
- PE5 your-world analogies: a concept from the book (as the book defines it, up to the reader's page)
  explained with an example from the reader's city, job or interests. Labelled "outside the book".
- PE6 UI in 11 languages: the frontend sends its English string catalogue; Sarvam Translate fills
  the rest, cached per string so only changed strings are re-translated.
- G6 library constellation: people, places, questions and ideas across the reader's books (read parts only).
- G8 offline commute pack: the next session's pages + audio URLs for the service worker to cache.
- G9 free classics shelf: books flagged public in the store.
- G10 end of a book: "why I started", envelopes crack, pins close, letters answered. No special screen.
"""

from __future__ import annotations

import io
import json
import logging
import re
import threading
import time
import wave
from pathlib import Path

from fastapi import HTTPException

from app import brain as brain_mod
from app import i18n_shipped, memory, search, state, store, user_state
from app import you
from app.sarvam import client as sarvam
from app.sarvam import models

log = logging.getLogger(__name__)


def _book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    return b


# ---------------------------------------------------------------- PE1 voice onboarding

ONBOARDING_QUESTIONS = [
    {"id": "languages", "text": "Hi! Which language do you like to read in, and which language do you like to talk in?"},
    {"id": "goal", "text": "How many minutes a day would you like to read? Even ten is great."},
    {"id": "you", "text": "Last one, and you can skip it: which city are you in, what do you do, and what do you love? I'll use it for examples."},
]


def onboarding_prompts(language: str, voice: bool) -> dict:
    """The three questions in the chosen language, optionally spoken (cached Bulbul audio)."""
    if language not in you.UI_LANGUAGES:
        raise HTTPException(400, f"Unsupported language {language}.")
    out = []
    for q in ONBOARDING_QUESTIONS:
        text = sarvam.translate(q["text"], language, "en-IN") if language != "en-IN" else q["text"]
        item = {"id": q["id"], "text": text}
        if voice and language in models.NARRATOR_VOICES:
            item["audios"] = sarvam.speak(text, language)
        out.append(item)
    return {"language": language, "questions": out}


def _language_list() -> str:
    names = {**{k: v for k, v in models.LANGUAGE_NAMES.items()}, **you.UI_LANGUAGES}
    return ", ".join(f"{code} ({name})" for code, name in names.items())


def parse_onboarding(text: str, heard_language: str | None = None, step: str | None = None) -> dict:
    """Free speech/text → settings. Only fields the reader actually said are returned."""
    text = text.strip()[:1500]
    if not text:
        return {"settings": {}, "transcript": ""}
    chosen = sarvam.talk_language() or (heard_language if heard_language in models.LANGUAGE_NAMES else None)
    reply_in = (f"in the language with code {chosen}" if chosen
                else "in the same language and script as their words")
    data = sarvam.chat_json(
        "You set up a reading app from what a new reader said (any Indian language or code-mixed). "
        "Extract ONLY what they actually said; use null for anything not mentioned. reading_language = the language they "
        "read books in; talk_language = the language they want to SPEAK or discuss in (listen for 'baat', 'talk', 'pesu', "
        "'maatadu'). The language they happen to be speaking right now is NOT automatically either one. Language codes must come from: "
        f"{_language_list()}. Reply JSON: {{\"reading_language\": code|null, \"talk_language\": code|null, "
        "\"daily_goal_minutes\": int|null, \"city\": str|null, \"job\": str|null, \"interests\": [str], "
        "\"name\": str|null, \"age_band\": \"under13\"|\"13to17\"|\"18plus\"|null, \"skip\": bool (they want to skip), "
        "\"reading_time\": str|null (preferred time of day in their words, e.g. 'before bed'), "
        f"\"confirmation\": str (one warm sentence repeating back what you understood, including any time of day, "
        f"written {reply_in})}}",
        f"Question context: {step or 'any'}\nThey said: {text}",
        cache=False,
    )
    valid_langs = set(models.LANGUAGE_NAMES) | set(you.UI_LANGUAGES)
    settings: dict = {}
    for key in ("reading_language", "talk_language"):
        if data.get(key) in valid_langs:
            settings[key] = data[key]
    if isinstance(data.get("daily_goal_minutes"), (int, float)) and data["daily_goal_minutes"]:
        settings["daily_goal_minutes"] = max(5, min(180, int(data["daily_goal_minutes"])))
    if isinstance(data.get("reading_time"), str) and data["reading_time"].strip():
        settings["reading_time"] = data["reading_time"].strip()[:60]
        uid = user_state.uid_var.get()
        if uid and not uid.startswith("anon-"):
            try:
                memory.put(uid, "reading_time", settings["reading_time"], "asked")
            except Exception:  # sensitive or unchecked: simply not kept
                log.info("reading time not remembered", exc_info=True)
    for key in ("city", "job", "name"):
        if isinstance(data.get(key), str) and data[key].strip():
            settings[key] = data[key].strip()[:60]
    if isinstance(data.get("interests"), list) and data["interests"]:
        settings["interests"] = [str(x)[:40] for x in data["interests"]][:8]
    if data.get("age_band") in you.AGE_BANDS:
        settings["age_band"] = data["age_band"]
    if "talk_language" not in settings and heard_language in valid_langs and step == "languages":
        settings["talk_language"] = heard_language  # they answered in this language
    return {"settings": settings, "skip": bool(data.get("skip")), "confirmation": data.get("confirmation") or "",
            "transcript": text, "heard_language": heard_language}


def onboarding_voice(audio: bytes, filename: str, step: str | None, language: str = "unknown") -> dict:
    stt = sarvam.transcribe(audio, filename, language)
    heard = stt.get("language")
    out = parse_onboarding(stt.get("text") or "", heard, step)
    if not out["transcript"]:
        raise HTTPException(422, "Didn't catch that. Try again, or type it.")
    return out


# ---------------------------------------------------------------- PE5 your-world analogies

def analogy(uid: str, concept: str, book_id: str, position: int | None = None) -> dict:
    prof = you.load_user(uid)["profile"]
    book = _book(book_id)
    if position is None:
        position = you.load_user(uid)["books"].get(book_id, {}).get("position", 0)
    first = brain_mod._first_story_chapter(book)  # prefaces discuss the whole plot: never use them
    hits = [h for h in search.search(book, position, concept, k=6) if h["chapter"] >= first][:3]
    context = "\n---\n".join(h["text"][:900] for h in hits)
    world = {k: prof.get(k) for k in ("city", "job") if prof.get(k)}
    if prof.get("interests"):
        world["interests"] = ", ".join(prof["interests"][:5])
    if not world:
        world = {"note": "No profile details: use an everyday Indian example."}
    minor = you.is_minor(prof)
    lang = prof.get("talk_language") or "en-IN"
    data = sarvam.chat_json(
        "You help a reader understand a concept from their book with an analogy from THEIR OWN world. "
        "First, say what the concept means using only the book passages (if they don't explain it, say what it means "
        "in plain words and mark book_grounded false). Then give ONE vivid analogy built from the reader's details "
        "(their city, job or interests), 2-3 sentences. Never add plot facts that aren't in the passages. "
        + ("The reader is a child or teen: keep examples school-age appropriate. " if minor else "")
        + f"Write in the language with code {lang}. Reply JSON: {{\"meaning\": str, \"analogy\": str, "
        "\"uses\": [\"city\"|\"job\"|\"interests\"|\"everyday\"], \"book_grounded\": bool}",
        f"Concept: {concept}\nReader's world: {json.dumps(world, ensure_ascii=False)}\nBook passages (up to the reader's page):\n{context or '(none found)'}",
    )
    return {
        "concept": concept, "meaning": data.get("meaning", ""), "analogy": data.get("analogy", ""),
        "uses": data.get("uses", []), "book_grounded": bool(data.get("book_grounded")) and bool(hits),
        "label": "outside the book", "language": lang,
        "sources": [{"chapter": h["chapter"], "page": h["page"], "position": h["position"], "text": h["text"][:240]} for h in hits],
    }


# ---------------------------------------------------------------- PE6 UI in 11 languages

I18N_DIR = you.DATA / "i18n"
I18N_DIR.mkdir(parents=True, exist_ok=True)
_i18n_lock = threading.Lock()
PLACEHOLDER = re.compile(r"\{[a-zA-Z_]+\}")
MAX_KEYS = 800


def _flatten(d: dict, prefix: str = "") -> dict[str, str]:
    out = {}
    for k, v in d.items():
        key = f"{prefix}.{k}" if prefix else k
        if isinstance(v, dict):
            out.update(_flatten(v, key))
        elif isinstance(v, str):
            out[key] = v
    return out


def _translate_strings(texts: list[str], target: str) -> list[str]:
    """Batch strings one per line through Sarvam Translate; fall back per string if lines drift."""
    from app import export

    return export.translate_paragraphs(texts, target, "en-IN")


def translate_catalogue(language: str, strings: dict) -> dict:
    if language not in you.UI_LANGUAGES:
        raise HTTPException(400, f"The interface isn't offered in {language}.")
    flat = _flatten(strings)
    if len(flat) > MAX_KEYS:
        raise HTTPException(413, "Catalogue too large.")
    # only the app's own screen text: the cache is shared by every reader
    flat = {k: v for k, v in flat.items() if i18n_shipped.is_shipped(k, v)}
    if language == "en-IN":
        return {"language": language, "strings": flat, "translated": 0, "cached": len(flat)}
    path = I18N_DIR / f"{language}.json"
    with _i18n_lock:
        cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    todo = [k for k, v in flat.items() if cache.get(k, {}).get("src") != v]
    if todo:
        # Placeholders like {count} are swapped for digits-free tokens the translator leaves alone.
        prepared = []
        for k in todo:
            src = flat[k]
            names = PLACEHOLDER.findall(src)
            for i, n in enumerate(names):
                src = src.replace(n, f"X{i}X", 1)
            prepared.append((k, src, names))
        outs = _translate_strings([p[1] for p in prepared], language)
        for (k, _, names), out in zip(prepared, outs):
            ok = True
            for i, n in enumerate(names):
                if f"X{i}X" in out:
                    out = out.replace(f"X{i}X", n)
                else:
                    ok = False
            cache[k] = {"src": flat[k], "out": out if ok and out.strip() else flat[k], "fallback": not ok}
        with _i18n_lock:
            fresh = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
            cache = {**fresh, **cache}  # another request may have added strings meanwhile
            path.write_text(json.dumps(cache, ensure_ascii=False, indent=0), encoding="utf-8")
    result = {k: cache[k]["out"] for k in flat}
    return {"language": language, "strings": result, "translated": len(todo), "cached": len(flat) - len(todo),
            "fallbacks": [k for k in flat if cache[k].get("fallback")]}


def cached_catalogue(language: str) -> dict:
    path = I18N_DIR / f"{language}.json"
    if language not in you.UI_LANGUAGES:
        raise HTTPException(400, f"The interface isn't offered in {language}.")
    cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    cache = {k: v for k, v in cache.items() if i18n_shipped.is_shipped(k, v["src"])}
    return {"language": language, "strings": {k: v["out"] for k, v in cache.items()},
            "sources": {k: v["src"] for k, v in cache.items()}}


def ui_languages() -> list[dict]:
    return [{"code": c, "name": n} for c, n in you.UI_LANGUAGES.items()]


# ---------------------------------------------------------------- G6 library constellation

def _norm_name(s: str) -> str:
    """Full name, lowercased (keeps titles: "Mr. Bennet" and "Mrs. Bennet" are different people)."""
    return re.sub(r"\s+", " ", s.strip().lower())


def constellation(uid: str, ai_links: bool = False) -> dict:
    """Graph of the reader's library, read parts only (spoiler wall layer 2)."""
    data = you.load_user(uid)
    nodes: list[dict] = []
    links: list[dict] = []
    by_name: dict[str, list[str]] = {}
    for book_id, b in data["books"].items():
        book = store.get_book(book_id)
        if book is None:
            continue
        pos = b["max_position"]
        v = brain_mod.view(book_id, pos)
        total = max(1, book["total_positions"])
        raw_brain = book.get("brain") or {}
        raw_people = raw_brain.get("people") or {}
        raw_places = raw_brain.get("places") or {}
        ch_start = {c["index"]: c["start"] for c in book["chapters"]}
        at = lambda position: round(min(position, pos) / total, 4)  # where on the spine (0 = first page)
        bid = f"book:{book_id}"
        nodes.append({"id": bid, "type": "book", "label": book["title"], "book_id": book_id,
                      "progress": round((pos + 1) / max(1, book["total_positions"]), 3),
                      "finished": b.get("finished_at") is not None})
        names_here: dict[str, str] = {}
        for p in v["people"][:24]:
            pid = f"person:{book_id}:{_norm_name(p['name'])}"
            fp = (raw_people.get(p["name"].lower()) or {}).get("first_pos", ch_start.get(p.get("first_chapter", 0), 0))
            nodes.append({"id": pid, "type": "person", "label": p["name"], "book_id": book_id, "about": p.get("about", ""), "at": at(fp)})
            links.append({"source": bid, "target": pid, "kind": "in"})
            keys = [_norm_name(p["name"])] + [_norm_name(a) for a in (p.get("aliases") or []) if isinstance(a, str)]
            for k in keys:
                if len(k) > 2:
                    names_here[k] = pid
            by_name.setdefault(_norm_name(p["name"]), []).append(pid)
        for pl in v["places"][:10]:
            plid = f"place:{book_id}:{pl['name'].lower()}"
            nodes.append({"id": plid, "type": "place", "label": pl["name"], "book_id": book_id, "about": pl.get("description", ""),
                          "at": at((raw_places.get(pl["name"].lower()) or {}).get("first_pos", pl.get("first_pos", 0)))})
            links.append({"source": bid, "target": plid, "kind": "in"})
            by_name.setdefault(pl["name"].lower(), []).append(plid)
        for i, t in enumerate([t for t in v["threads"] if not t["resolved"]][-6:]):
            qid = f"question:{book_id}:{i}"
            nodes.append({"id": qid, "type": "question", "label": t["question"], "book_id": book_id,
                          "at": at(ch_start.get(t["chapter"] + 1, pos))})
            links.append({"source": bid, "target": qid, "kind": "asks"})
        raw = book.get("brain", {})
        for j, idea in enumerate((raw.get("ideas") or [])[:12] if isinstance(raw.get("ideas"), list) else []):
            if not isinstance(idea, dict) or idea.get("pos", idea.get("first_pos", 1 << 30)) > pos:
                continue
            label = idea.get("name") or idea.get("idea") or idea.get("title")
            if label:
                iid = f"idea:{book_id}:{j}"
                nodes.append({"id": iid, "type": "idea", "label": str(label)[:80], "book_id": book_id,
                              "at": at(idea.get("pos", idea.get("first_pos", 0)))})
                links.append({"source": bid, "target": iid, "kind": "in"})
        # People who share an event the reader has passed are linked.
        for e in v["events"]:
            low = e["summary"].lower()
            present = sorted({pid for k, pid in names_here.items() if re.search(rf"\b{re.escape(k)}\b", low)})
            for a in range(len(present)):
                for c in range(a + 1, len(present)):
                    links.append({"source": present[a], "target": present[c], "kind": "met"})
    # Same name in two books (e.g. a historical person) → a bridge across the sky.
    for name, ids in by_name.items():
        books = {i.split(":")[1] for i in ids}
        if len(books) > 1:
            for a in range(len(ids) - 1):
                links.append({"source": ids[a], "target": ids[a + 1], "kind": "same", "label": name})
    # Deduplicate links.
    seen, uniq = set(), []
    for l in links:
        key = (l["source"], l["target"], l["kind"])
        if key not in seen and (l["target"], l["source"], l["kind"]) not in seen:
            seen.add(key)
            uniq.append(l)
    weight: dict[str, int] = {}
    for l in uniq:
        weight[l["source"]] = weight.get(l["source"], 0) + 1
        weight[l["target"]] = weight.get(l["target"], 0) + 1
    for n in nodes:
        n["weight"] = weight.get(n["id"], 0)
    bridges = _ai_bridges(nodes) if ai_links else []
    uniq.extend(bridges)
    counts = {t: sum(1 for n in nodes if n["type"] == t) for t in ("book", "person", "place", "question", "idea")}
    return {"nodes": nodes, "links": uniq, "counts": counts,
            "readout": f"{counts['book']} books · {counts['person']} people met · {counts['question']} open questions"}


def _ai_bridges(nodes: list[dict]) -> list[dict]:
    """Up to 6 thematic links between people/ideas of different books (105B, from read notes only)."""
    books = {n["book_id"] for n in nodes if n["type"] == "book"}
    if len(books) < 2:
        return []
    cands = [n for n in nodes if n["type"] in ("person", "idea") and n.get("about") is not None][:60]
    listing = "\n".join(f"{n['id']} | {n['label']} | {(n.get('about') or '')[:120]}" for n in cands)
    data = sarvam.chat_json(
        "These are people and ideas from different books a reader has read (notes cover only what they read). "
        "Find up to 6 meaningful echoes BETWEEN DIFFERENT BOOKS (ids contain the book id after the first colon): "
        "similar roles, shared ideas, mirrored choices. Use only the notes. Reply JSON: "
        "{\"links\": [{\"source\": id, \"target\": id, \"label\": str (max 8 words)}]}",
        listing,
    )
    ids = {n["id"] for n in cands}
    out = []
    for l in data.get("links", [])[:6]:
        if isinstance(l, dict) and l.get("source") in ids and l.get("target") in ids \
                and l["source"].split(":")[1] != l["target"].split(":")[1]:
            out.append({"source": l["source"], "target": l["target"], "kind": "echo", "label": str(l.get("label", ""))[:60]})
    return out


# ---------------------------------------------------------------- G8 offline commute pack

PACK_MAX_PAGES = 12
AUDIO_DIR = you.DATA / "audio"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)


def commute_pack(uid: str, book_id: str, position: int | None, language: str | None, pages: int = 8) -> dict:
    """The next bite session: pages from the reader's spot to the next chapter end (max `pages`)."""
    book = _book(book_id)
    if position is None:
        position = you.load_user(uid)["books"].get(book_id, {}).get("position", 0)
    lang = language or book.get("language", "en-IN")
    if lang not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"No narrator voice for {lang} yet.")
    loc = search.locate(book, position)
    out_pages = []
    ch_i, pg = loc["chapter"], loc["page"]
    pages = max(1, min(PACK_MAX_PAGES, pages))
    while len(out_pages) < pages and ch_i < len(book["chapters"]):
        ch = book["chapters"][ch_i]
        if pg >= len(ch["pages"]):
            if out_pages:  # a chapter end is a natural stop (bite session, PRD 1.12)
                break
            ch_i, pg = ch_i + 1, 0
            continue
        passages = [ch["passages"][i] for i in ch["pages"][pg]]
        out_pages.append({
            "chapter": ch_i, "chapter_title": ch["title"], "page": pg, "start": passages[0]["start"],
            "text_url": f"/books/{book_id}/chapters/{ch_i}/pages/{pg}",
            "audio_url": f"/you/commute/audio/{book_id}/{ch_i}/{pg}.wav?language={lang}",
            "words": sum(len(" ".join(p["sentences"]).split()) for p in passages),
        })
        pg += 1
    words = sum(p["words"] for p in out_pages)
    return {"book_id": book_id, "title": book["title"], "language": lang, "pages": out_pages,
            "minutes_reading": round(words / 230, 1), "minutes_listening": round(words / 150, 1),
            "cache_name": f"commute-{book_id}", "urls": [u for p in out_pages for u in (p["text_url"], p["audio_url"])]}


def _join_wavs(clips_b64: list[str]) -> bytes:
    import base64

    out = io.BytesIO()
    writer = None
    for c in clips_b64:
        with wave.open(io.BytesIO(base64.b64decode(c))) as w:
            if writer is None:
                writer = wave.open(out, "wb")
                writer.setparams(w.getparams())
            writer.writeframes(w.readframes(w.getnframes()))
    if writer is not None:
        writer.close()
    return out.getvalue()


def page_audio(book_id: str, chapter: int, page: int, language: str) -> Path:
    """Narrator audio of one page as a single WAV file (cached on disk for offline caching)."""
    book = _book(book_id)
    if not 0 <= chapter < len(book["chapters"]) or not 0 <= page < len(book["chapters"][chapter]["pages"]):
        raise HTTPException(404, "Page not found.")
    if language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"No narrator voice for {language} yet.")
    path = AUDIO_DIR / f"{book_id}-{chapter}-{page}-{language}.wav"
    if path.exists():
        return path
    ch = book["chapters"][chapter]
    text = " ".join(" ".join(ch["passages"][i]["sentences"]) for i in ch["pages"][page]).replace("_", "")
    source = book.get("language", "en-IN")
    if language != source:
        text = sarvam.translate(text, language, source)
    path.write_bytes(_join_wavs(sarvam.speak(text, language)))
    return path


# ---------------------------------------------------------------- G9 free classics shelf

def classics() -> list[dict]:
    out = []
    for b in store.iter_books():
        if not b.get("public"):
            continue
        brain = b.get("brain") or {}
        out.append({**store.summary(b), "book_id": b["id"], "source": b.get("source"), "gutenberg_id": b.get("gutenberg_id"),
                    "blurb": b.get("blurb"), "genre": (b.get("genre") or {}).get("top") if isinstance(b.get("genre"), dict) else None,
                    "brain_chapters": len(brain.get("chapters_done", [])), "warm": bool(b.get("warm")),
                    "first_chapter": brain_mod._first_story_chapter(b)})
    return sorted(out, key=lambda x: x["title"])


# ---------------------------------------------------------------- G10 end of a book

def set_why(uid: str, book_id: str, why: str) -> dict:
    _book(book_id)
    you.update_user(uid, lambda d: d["why"].__setitem__(book_id, why.strip()[:500]))
    return {"book_id": book_id, "why": why.strip()[:500]}


def ending(uid: str, book_id: str, position: int) -> dict:
    """Moments that fire on the last page. Empty `moments` if the reader isn't at the end yet."""
    from app import moments as moments_mod

    book = _book(book_id)
    last_ch = len(book["chapters"]) - 1
    at_end = position >= book["chapters"][last_ch]["start"] and \
        search.locate(book, position)["page"] >= len(book["chapters"][last_ch]["pages"]) - 1
    if not at_end:
        return {"at_end": False, "moments": []}
    data = you.load_user(uid)
    out: list[dict] = []
    why = data["why"].get(book_id) or state.load(book_id).get("why")
    if why:
        item = {"kind": "why_i_started", "text": why}
        lang = data["profile"].get("talk_language") or "en-IN"
        if lang in models.NARRATOR_VOICES:
            try:
                item["audios"] = sarvam.speak(f"When you started, you said: {why}" if lang == "en-IN" else why, lang)
            except sarvam.SarvamError:
                pass
        out.append(item)
    envs = moments_mod.list_envelopes(book_id, book["total_positions"] - 1)
    if envs:
        opened = [e for e in envs if e["status"] == "opened"]
        out.append({"kind": "envelopes", "opened": opened, "never_answered": [e for e in envs if e["status"] == "sealed"],
                    "called_it": sum(1 for e in opened if e.get("correct")), "total": len(envs)})
    pins = moments_mod.list_pins(book_id, book["total_positions"] - 1)
    if pins:
        out.append({"kind": "pins", "answered": [p for p in pins if p["answered"]], "open": [p for p in pins if not p["answered"]]})
    letters = _answer_letters(book, data)
    if letters:
        out.append({"kind": "letters", "letters": letters})
    b = data["books"].get(book_id, {})
    if b:
        days = max(1, round((time.time() - b.get("started_at", time.time())) / 86400))
        out.append({"kind": "journey", "days": days,
                    "minutes": None if you.is_minor(data["profile"]) else round(b.get("seconds", 0) / 60)})
    out.append({"kind": "recommend", "text": "Know someone who'd love this? Send it with a sealed question."})
    return {"at_end": True, "moments": out}


def _answer_letters(book: dict, data: dict) -> list[dict]:
    """Letters across time (B6): any letters the reader wrote get a reply grounded in the ending."""
    st = state.load(book["id"])
    letters = st.get("letters") or []
    if not letters:
        return []
    end_text = "\n".join(d["text"] for d in search.passages_upto(book, book["total_positions"] - 1)[-6:])[:6000]
    out = []
    for l in letters[:5]:
        if not isinstance(l, dict) or not l.get("text"):
            continue
        if l.get("reply"):
            out.append({"to": l.get("to"), "text": l["text"], "reply": l["reply"]})
            continue
        res = sarvam.chat_json(
            "A reader wrote a letter to a person in a book at an earlier point. Now they've finished the book. "
            "Write that person's short reply (3-5 sentences), in their voice, reflecting on what happened, using ONLY the "
            "ending passages given. No invented events. Reply JSON: {\"reply\": str}",
            f"To: {l.get('to') or 'the main character'}\nLetter: {l['text']}\nEnding passages:\n{end_text}",
        )
        reply = res.get("reply", "")
        if reply:
            l["reply"] = reply
        out.append({"to": l.get("to"), "text": l["text"], "reply": reply})
    state.update(book["id"], lambda s: s.__setitem__("letters", letters))
    return out
