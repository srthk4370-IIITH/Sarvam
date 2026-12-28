"""Sharing: the reader's words, never the book's pages (PRD 7.10, section 10).

- SH1 take card: a quote capped at 25 words, checked to be from text the reader has read,
  a 10 s clip of that line in the cast voice, and the reader's own take. PNG (Pillow) and SVG.
- SH2 guess duel: sealed predictions between friends on a Brain open question, via a share code.
  Each person only sees the outcome when *they* reach the resolving page. Free classics only.
- SH3 page-locked voice notes: a friend's spoken note (Saaras) opens when you reach its page,
  translated into your language (Sarvam Translate) and optionally voiced (Bulbul). Free classics only.
- SH4 recommend with a sealed hook: a recommendation carries an early open question from the
  book, plus the recommender's sealed note that opens at the page that answers it.
"""

from __future__ import annotations

import base64
import hashlib
import io
import math
import random
import re
import time
import wave
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import brain as brain_mod
from app import search, state, store
from app import you
from app.sarvam import client as sarvam
from app.sarvam import models

QUOTE_MAX_WORDS = 25
CLIP_SECONDS = 10.0


def _book(book_id: str) -> dict:
    b = store.get_book(book_id)
    if b is None:
        raise HTTPException(404, "Book not found.")
    return b


def _require_public(book: dict) -> None:
    if not book.get("public"):
        raise HTTPException(403, "Duels and voice notes work on free classics only, so friends can read the same book.")


def _require_sharing(uid: str) -> dict:
    prof = you.load_user(uid)["profile"]
    if not you.sharing_allowed(prof):
        raise HTTPException(403, "Sharing with friends needs a parent's or guardian's OK for readers under 13.")
    return prof


def _name(prof: dict) -> str:
    return prof.get("name") or "A friend"


def _norm(s: str) -> str:
    s = s.replace("“", '"').replace("”", '"').replace("‘", "'").replace("’", "'").replace("_", "")
    return re.sub(r"\s+", " ", s).strip().lower()


def cap_words(text: str, limit: int = QUOTE_MAX_WORDS) -> str:
    words = text.split()
    return text.strip() if len(words) <= limit else " ".join(words[:limit]).rstrip(",;:") + "…"


# ---------------------------------------------------------------- SH1 take card

def _find_quote(book: dict, position: int, quote: str) -> dict | None:
    """The read passage (chapter, page) that contains the quote, or None."""
    q = _norm(quote.rstrip("…"))
    if len(q) < 3:
        return None
    for d in reversed(search.passages_upto(book, position)):
        if q in _norm(d["text"]):
            return d
    return None


def _pick_quote(book: dict, position: int) -> tuple[str, dict]:
    """Let 105B pick a striking line from the last page read, then verify it is really there."""
    docs = search.passages_upto(book, position)
    if not docs:
        raise HTTPException(400, "Read a little first, then share a line.")
    loc = search.locate(book, position)
    page_docs = [d for d in docs if d["chapter"] == loc["chapter"] and d["page"] == loc["page"]] or docs[-3:]
    text = "\n".join(d["text"] for d in page_docs)[:5000]
    data = sarvam.chat_json(
        "Pick the single most striking line from this book page for a reader to share. Copy it EXACTLY, "
        f"word for word, at most {QUOTE_MAX_WORDS} words (a phrase is fine). Reply JSON: {{\"quote\": str}}",
        text,
    )
    quote = cap_words((data.get("quote") or "").strip().strip('"'))
    hit = _find_quote(book, position, quote) if quote else None
    if hit is None:  # the model paraphrased: fall back to the first short sentence on the page
        from app.ingest import split_sentences
        for d in page_docs:
            for s in split_sentences(d["text"]):
                if 4 <= len(s.split()) <= QUOTE_MAX_WORDS:
                    return s.strip(), d
        return cap_words(page_docs[0]["text"]), page_docs[0]
    return quote, hit


def _clip_voice(book_id: str, chapter: int, page: int, quote: str, language: str) -> tuple[str, str]:
    """(speaker, voice) for the quote: the cast voice if a character says it, else the narrator."""
    from app import cast as cast_mod

    narrator = models.NARRATOR_VOICES.get(language, models.NARRATOR_VOICES["en-IN"])
    try:
        c = cast_mod.cast(book_id, chapter, page, language)
    except (sarvam.SarvamError, KeyError, LookupError, ValueError):
        return "narrator", narrator
    q = _norm(quote.rstrip("…"))[:60]
    for s in c["segments"]:
        if q and (q in _norm(s["text"]) or _norm(s["text"])[:60] in q):
            return s["speaker"], c["voices"].get(s["speaker"], narrator)
    return "narrator", narrator


def trim_wav(b64: str, seconds: float) -> bytes:
    raw = base64.b64decode(b64)
    with wave.open(io.BytesIO(raw)) as w:
        params = w.getparams()
        frames = w.readframes(min(w.getnframes(), int(w.getframerate() * seconds)))
    out = io.BytesIO()
    with wave.open(out, "wb") as o:
        o.setparams(params)
        o.writeframes(frames)
    return out.getvalue()


def create_take_card(uid: str, book_id: str, position: int, take: str, quote: str | None,
                     clip: bool = True, language: str | None = None, kind: str = "take") -> dict:
    book = _book(book_id)
    prof = you.load_user(uid)["profile"]
    take = take.strip()
    if not take:
        raise HTTPException(400, "Add your take: one or two lines in your own words.")
    if quote and quote.strip():
        quote = cap_words(quote.strip().strip('"“”'))
        hit = _find_quote(book, position, quote)
        if hit is None:
            raise HTTPException(400, "That line isn't in the pages you've read. Pick a line from the book up to your page.")
    else:
        quote, hit = _pick_quote(book, position)
    lang = language or book.get("language", "en-IN")
    code = you.new_code(8)
    card = {
        "code": code, "kind": kind, "book_id": book_id, "title": book["title"], "author": book.get("author"),
        "chapter": hit["chapter"], "chapter_title": hit.get("chapter_title"), "quote": quote,
        "quote_words": len(quote.split()), "take": take[:400], "by": _name(prof), "user_id": uid,
        "created_at": time.time(), "clip": None, "speaker": None, "public_book": bool(book.get("public")),
    }
    if clip and lang in models.NARRATOR_VOICES:
        from app import cast as cast_mod
        speaker, voice = _clip_voice(book_id, hit["chapter"], hit["page"], quote, lang)
        text = sarvam.translate(quote.rstrip("…"), lang, book.get("language", "en-IN"))
        audio = cast_mod._tts(cast_mod._speakable(text), lang, voice, 1.0)
        wav = trim_wav(audio, CLIP_SECONDS)
        you.shared_path("cards", code).with_suffix(".wav").write_bytes(wav)
        card.update({"clip": f"/you/cards/{code}/clip.wav", "speaker": speaker, "voice": voice})
    you.save_shared("cards", code, card)
    return public_card(card)


def public_card(card: dict) -> dict:
    out = {k: v for k, v in card.items() if k != "user_id"}
    out.update({"png": f"/you/cards/{card['code']}.png", "svg": f"/you/cards/{card['code']}.svg"})
    return out


def card_clip(code: str) -> Path:
    p = you.shared_path("cards", code).with_suffix(".wav")
    if not p.exists():
        raise HTTPException(404, "This card has no clip.")
    return p


# ---- rendering

KICKERS = {"take": "A READER'S TAKE", "finished": "FINISHED THE BOOK", "called_it": "I CALLED IT"}

W, H = 1080, 1350
INK = (5, 6, 10)
GLOW = (228, 87, 46)  # vermilion: the reader's own words
TEXT = (233, 230, 223)
TEXT2 = (167, 165, 173)
TEXT3 = (111, 110, 120)

FONT_CANDIDATES = {
    "serif_italic": ["C:/Windows/Fonts/georgiai.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf",
                     "/usr/share/fonts/truetype/noto/NotoSerif-Italic.ttf", "/System/Library/Fonts/Supplemental/Georgia Italic.ttf"],
    "serif": ["C:/Windows/Fonts/georgia.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
              "/System/Library/Fonts/Supplemental/Georgia.ttf"],
    "sans": ["C:/Windows/Fonts/segoeui.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
             "/System/Library/Fonts/Supplemental/Arial.ttf"],
    "mono": ["C:/Windows/Fonts/consola.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
             "/System/Library/Fonts/Menlo.ttc"],
    "indic": ["C:/Windows/Fonts/Nirmala.ttc", "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
              "/usr/share/fonts/truetype/lohit-devanagari/Lohit-Devanagari.ttf"],
}


def _font(kind: str, size: int):
    from PIL import ImageFont
    for path in FONT_CANDIDATES[kind]:
        if Path(path).exists():
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    return ImageFont.load_default(size)


def _non_latin(s: str) -> bool:
    return any(ord(c) > 0x024F and not (0x2000 <= ord(c) <= 0x206F) for c in s)


def _wrap(draw, text: str, font, width: int) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font) <= width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def render_png(code: str) -> bytes:
    """Server-side PNG. Indian scripts need libraqm for perfect shaping; the SVG is always exact."""
    from PIL import Image, ImageDraw, ImageFilter

    card = you.load_shared("cards", code)
    cache = you.shared_path("cards", code).with_suffix(".png")
    if cache.exists():
        return cache.read_bytes()
    png = draw_card(card, code)
    cache.write_bytes(png)
    return png


def draw_card(card: dict, code: str) -> bytes:
    """Draws a card: share cards above, and public line links (app.social.links)."""
    from PIL import Image, ImageDraw, ImageFilter

    img = Image.new("RGB", (W, H), INK)
    glow = Image.new("RGB", (W, H), INK)
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-200, -300, W + 200, 520), fill=(24, 24, 28))
    gd.ellipse((W - 520, H - 420, W + 300, H + 300), fill=(44, 20, 14))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(160)), 1.0)
    d = ImageDraw.Draw(img)
    rnd = random.Random(code)
    for i in range(7):  # hairline threads (the sutra texture), drawn as gentle curves
        y0 = rnd.randint(0, H)
        pts = [(x, y0 + 40 * math.sin(x / 180 + i) + rnd.randint(-3, 3)) for x in range(0, W + 20, 20)]
        d.line(pts, fill=(30 + i * 2, 30 + i * 2, 34 + i * 2), width=1)
    m = 96
    d.text((m, 110), card.get("kicker") or KICKERS.get(card.get("kind"), KICKERS["take"]), font=_font("mono", 26), fill=TEXT3)
    d.line((m, 160, m + 64, 160), fill=GLOW, width=2)
    qfont = _font("indic" if _non_latin(card["quote"]) else "serif_italic", 54)
    y = 220
    lines = _wrap(d, card["quote"] if card.get("plain") else f"“{card['quote']}”", qfont, W - 2 * m)
    for line in lines[:9]:
        d.text((m, y), line, font=qfont, fill=TEXT)
        y += 74
    src = f"— {card['title']}" + (f", {card['author']}" if card.get("author") else "")
    d.text((m, y + 18), src, font=_font("indic" if _non_latin(src) else "serif", 30), fill=GLOW)
    y += 110
    d.line((m, y, W - m, y), fill=(40, 42, 52), width=1)
    y += 46
    tfont = _font("indic" if _non_latin(card["take"]) else "sans", 38)
    for line in _wrap(d, card["take"], tfont, W - 2 * m)[:7]:
        d.text((m, y), line, font=tfont, fill=TEXT2)
        y += 56
    by = f"{card['by']}"
    d.text((m, H - 150), by, font=_font("indic" if _non_latin(by) else "serif_italic", 36), fill=TEXT)
    foot = (f"listen: {card.get('speaker') or 'narrator'} · " if card.get("clip") else "") + f"card {code}"
    foot = card.get("foot") or foot
    d.text((m, H - 96), foot, font=_font("mono", 22), fill=TEXT3)
    d.ellipse((W - m - 18, H - 140, W - m, H - 122), fill=GLOW)
    out = io.BytesIO()
    img.save(out, "PNG", optimize=True)
    return out.getvalue()


def _esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _wrap_chars(text: str, per_line: int) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        if len(cur) + len(word) + 1 > per_line and cur:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}".strip()
    if cur:
        lines.append(cur)
    return lines


def render_svg(code: str) -> str:
    card = you.load_shared("cards", code)
    rnd = random.Random(code)
    stars = "".join(  # hairline threads, not stars
        f'<path d="M0 {y} C {W * 0.3:.0f} {y - rnd.randint(30, 90)}, {W * 0.7:.0f} {y + rnd.randint(30, 90)}, {W} {y + rnd.randint(-40, 40)}" '
        f'fill="none" stroke="#ffffff" stroke-opacity="{rnd.uniform(0.04, 0.09):.2f}" stroke-width="1"/>'
        for y in (rnd.randint(0, H) for _ in range(7))
    )
    q_lines = _wrap_chars(f"“{card['quote']}”", 30)[:9]
    t_lines = _wrap_chars(card["take"], 44)[:7]
    y = 250
    q = ""
    for line in q_lines:
        q += f'<text x="96" y="{y}" class="q">{_esc(line)}</text>'
        y += 74
    src = f"— {card['title']}" + (f", {card['author']}" if card.get("author") else "")
    q += f'<text x="96" y="{y + 30}" class="src">{_esc(src)}</text>'
    y += 100
    t = f'<line x1="96" y1="{y}" x2="{W - 96}" y2="{y}" stroke="#ffffff" stroke-opacity="0.1"/>'
    y += 80
    for line in t_lines:
        t += f'<text x="96" y="{y}" class="t">{_esc(line)}</text>'
        y += 56
    foot = (f"listen: {card.get('speaker') or 'narrator'} · " if card.get("clip") else "") + f"card {code}"
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs>
<radialGradient id="g1" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="1" stop-color="#9fb3ff" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="100%" cy="100%" r="60%"><stop offset="0" stop-color="#e4572e" stop-opacity="0.14"/><stop offset="1" stop-color="#e4572e" stop-opacity="0"/></radialGradient>
<style>
.l{{font:500 26px ui-monospace,Menlo,Consolas,monospace;letter-spacing:.18em;fill:#6f6e78}}
.q{{font:italic 54px Newsreader,Georgia,'Noto Serif','Nirmala UI',serif;fill:#e9e6df}}
.src{{font:30px Newsreader,Georgia,'Nirmala UI',serif;fill:#e4572e}}
.t{{font:38px system-ui,'Segoe UI','Noto Sans','Nirmala UI',sans-serif;fill:#a7a5ad}}
.by{{font:italic 36px Newsreader,Georgia,'Nirmala UI',serif;fill:#e9e6df}}
.f{{font:22px ui-monospace,Menlo,Consolas,monospace;fill:#6f6e78}}
</style></defs>
<rect width="{W}" height="{H}" fill="#05060a"/><rect width="{W}" height="{H}" fill="url(#g1)"/><rect width="{W}" height="{H}" fill="url(#g2)"/>
{stars}
<text x="96" y="134" class="l">{_esc(KICKERS.get(card.get("kind"), KICKERS["take"]))}</text><line x1="96" y1="160" x2="160" y2="160" stroke="#e4572e" stroke-width="2"/>
{q}{t}
<text x="96" y="{H - 122}" class="by">{_esc(card['by'])}</text>
<text x="96" y="{H - 80}" class="f">{_esc(foot)}</text>
<circle cx="{W - 105}" cy="{H - 131}" r="9" fill="#e4572e"/>
</svg>"""


# ---------------------------------------------------------------- SH2 guess duel

def _thread_resolved_pos(book: dict, question: str) -> int | None:
    for t in book.get("brain", {}).get("threads", []):
        if t["question"].strip().lower() == question.strip().lower():
            return t.get("resolved_pos")
    return None


def _resolved_for(book: dict, question: str) -> int | None:
    r = _thread_resolved_pos(book, question)
    if r is None:
        from app import moments

        r = moments._resolved_at(book, question)
    return r


def create_duel(uid: str, book_id: str, position: int, guess: str, confidence: float, question: str | None) -> dict:
    prof = _require_sharing(uid)
    book = _book(book_id)
    _require_public(book)
    chapter = search.locate(book, position)["chapter"]
    brain_mod.build(book_id, chapter)
    v = brain_mod.view(book_id, position)
    open_q = [t["question"] for t in v["threads"] if not t["resolved"]]
    sealed = [e["question"] for e in state.load(book_id).get("envelopes", []) if e.get("status") == "sealed"]
    if question and question.strip().lower() in [q.strip().lower() for q in sealed]:
        open_q = sealed  # any guess the reader sealed can be dueled
    if not open_q:
        raise HTTPException(400, "No open question at your page yet. Read on a little and try again.")
    if question:
        match = [q for q in open_q if q.strip().lower() == question.strip().lower()]
        if not match:
            raise HTTPException(400, "Duels use the book's own open questions, so they can open at the page that answers them.")
        question = match[0]
    else:
        question = open_q[-1]
    code = you.new_code(6)
    duel = {
        "code": code, "book_id": book_id, "title": book["title"], "question": question, "position": position,
        "chapter": chapter, "chapter_title": book["chapters"][chapter]["title"], "created_by": uid, "created_at": time.time(), "outcome": None,
        "entries": [{"user_id": uid, "name": _name(prof), "guess": guess.strip()[:500],
                     "confidence": max(0.0, min(1.0, confidence)), "position": position, "at": time.time(), "result": None}],
    }
    you.save_shared("duels", code, duel)
    return view_duel(uid, code, position)


def join_duel(uid: str, code: str, position: int, guess: str, confidence: float) -> dict:
    prof = _require_sharing(uid)
    duel = you.load_shared("duels", code)
    book = _book(duel["book_id"])
    if position < duel["position"]:
        raise HTTPException(409, f"Read up to {_where(duel)} first: the question would be a spoiler.")
    r = _resolved_for(book, duel["question"])
    if r is not None and r <= position:
        raise HTTPException(409, "You've already read the answer, so you can watch this duel but not guess.")

    def apply(d: dict) -> None:
        entry = {"user_id": uid, "name": _name(prof), "guess": guess.strip()[:500],
                 "confidence": max(0.0, min(1.0, confidence)), "position": position, "at": time.time(), "result": None}
        d["entries"] = [e for e in d["entries"] if e["user_id"] != uid] + [entry]
        d["entries"] = d["entries"][:12]
    you.update_shared("duels", code, apply)
    return view_duel(uid, code, position)


def _closeness(question: str, guess: str, outcome: str) -> float:
    """Prism score 0-4 → 0-1. Same payload as moments._open, so this is a cache hit."""
    score = sarvam.decide(
        {"question": question, "prediction": guess, "what_happened": outcome},
        {"q": {"type": "score", "instructions": "How close was the prediction to what happened?",
               "criteria": ["completely wrong", "mostly wrong", "partly right", "mostly right", "exactly right"]}},
    )["q"]
    return round(max(0.0, min(1.0, float(score.get("score", 0)) / 4)), 3)


def _where(duel: dict) -> str:
    return duel.get("chapter_title") or f"chapter {duel['chapter'] + 1}"


def view_duel(uid: str, code: str, position: int) -> dict:
    from app import moments

    duel = you.load_shared("duels", code)
    book = _book(duel["book_id"])
    base = {"code": code, "book_id": duel["book_id"], "title": duel["title"], "chapter": duel["chapter"], "where": _where(duel),
            "players": len(duel["entries"])}
    if position < duel["position"]:
        return {**base, "locked": True, "message": f"Opens when you reach {_where(duel)}. No spoilers."}
    brain_mod.build(duel["book_id"], search.locate(book, position)["chapter"])
    book = _book(duel["book_id"])
    r = _resolved_for(book, duel["question"])
    open_for_me = r is not None and r <= position
    if open_for_me and any(e.get("result") is None for e in duel["entries"]):
        results = {}
        for e in duel["entries"]:
            if e.get("result") is None:
                res = moments._open(book, {"question": duel["question"], "guess": e["guess"]}, r)
                res["closeness"] = _closeness(duel["question"], e["guess"], res["outcome"])
                res["correct"] = res["closeness"] >= 0.625
                results[e["user_id"]] = res

        def apply(d: dict) -> None:
            for e in d["entries"]:
                if e["user_id"] in results:
                    res = results[e["user_id"]]
                    e["result"] = {"closeness": res["closeness"], "correct": res["correct"]}
                    d["outcome"] = res["outcome"]
        duel = you.update_shared("duels", code, lambda d: (apply(d), d)[1])
    entries = []
    for e in duel["entries"]:
        mine = e["user_id"] == uid
        item = {"name": "You" if mine else e["name"], "mine": mine, "confidence": e["confidence"]}
        if open_for_me or mine:
            item["guess"] = e["guess"]
        if open_for_me:
            item["result"] = e.get("result")
        entries.append(item)
    out = {**base, "locked": False, "question": duel["question"], "entries": entries,
           "joined": any(e["user_id"] == uid for e in duel["entries"]), "open": open_for_me,
           "outcome": duel.get("outcome") if open_for_me else None}
    if open_for_me:
        called = [e["name"] for e in entries if (e.get("result") or {}).get("correct")]
        out["summary"] = (f"{', '.join(called)} called it." if called else "Nobody called this one. The book won.")
    return out


# ---------------------------------------------------------------- SH3 page-locked voice notes

def create_note(uid: str, book_id: str, position: int, audio: bytes, mime: str, filename: str,
                circle: str | None) -> dict:
    """The note is kept and handed to friends at once: it reaches them without anyone sharing a code."""
    from app.social import friends, mailbox, profiles, store_social, voice

    prof = _require_sharing(uid)
    book = _book(book_id)
    _require_public(book)
    stt = voice.transcribe(audio, mime, filename, required=True)  # WAV is cut into the 30 s Saaras takes
    text = stt["text"]
    lang = stt.get("language") or "en-IN"
    if lang not in models.LANGUAGE_NAMES and lang not in you.UI_LANGUAGES:
        lang = "en-IN"
    if circle:
        _need_member(uid, you.load_shared("circles", circle), circle)  # 404 if wrong, 403 if not theirs
    else:
        circle = you.new_code(6)
        you.save_shared("circles", circle, {"code": circle, "book_id": book_id, "title": book["title"],
                                            "created_by": uid, "created_at": time.time(), "notes": []})
    note_id = you.new_code(10)
    loc = search.locate(book, position)
    # with the database, not on the server's disk, which a redeploy may replace
    note = {"id": note_id, "user_id": uid, "name": _name(prof), "position": position, "chapter": loc["chapter"],
            "page": loc["page"], "text": text[:2000], "language": lang,
            "audio_id": store_social.put_audio(audio, mime, uid), "at": time.time()}

    def apply(c: dict) -> None:
        if c["book_id"] != book_id:
            raise HTTPException(400, "That circle is reading a different book.")
        c["notes"].append(note)
    you.update_shared("circles", circle, apply)

    # your own circle goes to your friends; in a friend's circle, to the friends already in it
    c = you.load_shared("circles", circle)
    theirs = friends.friend_ids(uid)
    if c.get("created_by") != uid:
        inside = {c.get("created_by"), *(c.get("members") or []), *[n["user_id"] for n in c["notes"]]}
        theirs = [f for f in theirs if f in inside]
    handles = [h for h in (card.get("handle") for card in profiles.cards(theirs, uid).values()) if h]
    sent = share_with(uid, "circle", circle, handles) if handles else []
    mailbox.post(uid, theirs, "note", note_id, book_id=book_id, position=position, chapter=loc["chapter"],
                 title=book["title"],
                 audio_url=f"/you/circles/{circle}/notes/{note_id}/audio?position={position}")
    return {"circle": circle, "sent": sent,
            "note": {k: v for k, v in note.items() if k not in ("user_id", "audio_id")}}


def _need_member(uid: str, c: dict, code: str) -> None:
    """A circle is for the reader who made it, everyone who left a note, and friends it was shared with.
    Knowing the code is not enough: it must have reached you."""
    if uid == c.get("created_by") or uid in (c.get("members") or ()) \
            or any(n.get("user_id") == uid for n in c.get("notes", [])) \
            or any(i.get("kind") == "circle" and i.get("code") == code for i in inbox(uid)):
        return
    raise HTTPException(403, "This circle hasn't been shared with you.")


def list_notes(uid: str, circle: str, position: int, language: str) -> dict:
    c = you.load_shared("circles", circle)
    _need_member(uid, c, circle)
    unlocked, locked = [], []
    for n in c["notes"]:
        if n["position"] <= position or n["user_id"] == uid:
            text = n["text"]
            translated = None
            if language != n["language"] and language in you.UI_LANGUAGES:
                try:
                    translated = sarvam.translate(text, language, n["language"])
                except sarvam.SarvamError:
                    translated = None
            unlocked.append({"id": n["id"], "name": "You" if n["user_id"] == uid else n["name"], "chapter": n["chapter"],
                             "page": n["page"], "position": n["position"], "text": text, "language": n["language"],
                             "translated": translated, "translated_language": language if translated else None,
                             "audio": f"/you/circles/{circle}/notes/{n['id']}/audio?position={position}"})
        else:
            locked.append({"chapter": n["chapter"], "name": n["name"]})
    return {"circle": circle, "book_id": c["book_id"], "title": c["title"], "unlocked": unlocked,
            "waiting_ahead": len(locked), "ahead_chapters": sorted({x["chapter"] for x in locked})}


def _note(circle: str, note_id: str, uid: str, position: int) -> dict:
    c = you.load_shared("circles", circle)
    _need_member(uid, c, circle)
    for n in c["notes"]:
        if n["id"] == note_id:
            if n["position"] > position and n["user_id"] != uid:
                raise HTTPException(403, "This note opens when you reach its page.")
            return n
    raise HTTPException(404, "Note not found.")


def note_audio(uid: str, circle: str, note_id: str, position: int) -> tuple[bytes, str]:
    from app.social import store_social

    n = _note(circle, note_id, uid, position)
    if n.get("audio_id"):
        hit = store_social.get_audio(n["audio_id"])
    else:  # older notes are files on disk
        path = you.SHARED_DIR / "circles" / n["audio"]
        ext = path.suffix[1:]
        kind = {"wav": "audio/wav", "ogg": "audio/ogg", "mp3": "audio/mpeg", "m4a": "audio/mp4", "mp4": "audio/mp4"}
        hit = (path.read_bytes(), kind.get(ext, "audio/webm")) if path.exists() else None
    if not hit:
        raise HTTPException(404, "That recording is no longer there.")
    return hit


def note_voice(uid: str, circle: str, note_id: str, position: int, language: str) -> dict:
    """The note translated and read aloud in the listener's language (Bulbul)."""
    n = _note(circle, note_id, uid, position)
    if language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"No voice for {language} yet.")
    text = sarvam.translate(n["text"], language, n["language"]) if language != n["language"] else n["text"]
    return {"text": text, "language": language, "audios": sarvam.speak(text, language)}


# ---------------------------------------------------------------- SH4 recommend with a sealed hook

def create_recommendation(uid: str, book_id: str, position: int, message: str, sealed_note: str | None,
                          to_name: str | None) -> dict:
    prof = _require_sharing(uid)
    book = _book(book_id)
    first = brain_mod._first_story_chapter(book)
    reader_ch = search.locate(book, position)["chapter"]
    brain_mod.build(book_id, min(reader_ch, first + 2))
    book = _book(book_id)
    threads = [t for t in book.get("brain", {}).get("threads", []) if t["chapter"] <= first + 2 and t["pos"] <= position]
    if not threads:
        raise HTTPException(400, "Read the first chapter or two so we can find a hook for your friend.")
    answered = [t for t in threads if t.get("resolved_pos") is not None and t["resolved_pos"] <= position]
    hook = (answered or threads)[0]
    code = you.new_code(6)
    rec = {
        "code": code, "book_id": book_id, "title": book["title"], "author": book.get("author"),
        "public_book": bool(book.get("public")), "from": _name(prof), "from_user": uid, "to": (to_name or "")[:40] or None,
        "message": message.strip()[:600], "hook": hook["question"], "hook_chapter": hook["chapter"],
        "hook_chapter_title": book["chapters"][hook["chapter"]]["title"],
        "resolve_pos": hook.get("resolved_pos"), "sealed_note": (sealed_note or "").strip()[:600] or None,
        "created_at": time.time(),
    }
    you.save_shared("recs", code, rec)
    return view_recommendation(code, 0) | {"share_text": f"{rec['from']} thinks you'd love {book['title']}. One question to carry in: {hook['question']} Code {code}"}


def view_recommendation(code: str, position: int) -> dict:
    rec = you.load_shared("recs", code)
    out = {"code": code, "book_id": rec["book_id"], "title": rec["title"], "author": rec.get("author"),
           "available": rec["public_book"], "from": rec["from"], "to": rec.get("to"), "message": rec["message"],
           "hook": rec["hook"], "hook_chapter": rec["hook_chapter"], "hook_chapter_title": rec.get("hook_chapter_title"), "has_sealed_note": bool(rec.get("sealed_note"))}
    if rec.get("resolve_pos") is None:
        book = store.get_book(rec["book_id"])
        r = _thread_resolved_pos(book, rec["hook"]) if book else None
        if r is not None:
            you.update_shared("recs", code, lambda d: d.__setitem__("resolve_pos", r))
            rec["resolve_pos"] = r
    opened = rec.get("resolve_pos") is not None and position >= rec["resolve_pos"]
    out["sealed"] = not opened
    if opened:
        out["sealed_note"] = rec.get("sealed_note")
    return out


# ---------------------------------------------------------------- share with friends (instead of typed codes)

router = APIRouter()
SHARE_KINDS = {"duel": "duels", "circle": "circles", "gift": "recs"}


def _inbox_code(uid: str) -> str:
    return hashlib.sha1(uid.encode()).hexdigest()[:20]


def inbox(uid: str) -> list[dict]:
    data = store.read_shared("inbox", _inbox_code(uid))
    return (data or {}).get("items", [])


def share_with(uid: str, kind: str, code: str, handles: list[str]) -> list[str]:
    """Drop a duel, voice-note circle or gift into friends' inboxes. Friends only."""
    from app.social import friends, profiles

    if kind not in SHARE_KINDS:
        raise HTTPException(400, "Unknown kind of share.")
    prof = _require_sharing(uid)
    item = you.load_shared(SHARE_KINDS[kind], code)
    mine = [item.get("created_by"), item.get("user_id"), item.get("from_user"),
            *[e.get("user_id") for e in item.get("entries", [])], *[n.get("user_id") for n in item.get("notes", [])]]
    if kind == "circle":  # passing a circle on grants membership, so only a member may
        _need_member(uid, item, code)
    elif uid not in mine and not any(i.get("kind") == kind and i["code"] == code for i in inbox(uid)):
        raise HTTPException(403, "You can only share your own.")
    sent = []
    for handle in handles[:12]:
        other = profiles.need_handle_of(handle, uid)["id"]
        if not friends.are_friends(uid, other):
            raise HTTPException(403, "You can share with friends only.")
        row = {"kind": kind, "code": code, "book_id": item.get("book_id"), "title": item.get("title"),
               "from": _name(prof), "at": time.time()}
        items = [i for i in inbox(other) if i["code"] != code]
        store.write_shared("inbox", _inbox_code(other), {"items": [row, *items][:50]})
        if kind == "circle":  # stays a member even after the inbox row ages out
            you.update_shared("circles", code, lambda c, o=other: c.__setitem__("members", sorted({*(c.get("members") or []), o})))
        sent.append(handle)
    return sent


class ShareBody(BaseModel):
    kind: str
    code: str = Field(min_length=4, max_length=24)
    handles: list[str] = Field(min_length=1, max_length=12)


_verified = [Depends(you.require_verified)] if hasattr(you, "require_verified") else []


@router.post("/you/share", dependencies=_verified)
def post_share(body: ShareBody, uid: str = Depends(you.user_id)) -> dict:
    return {"sent": share_with(uid, body.kind, body.code.upper(), body.handles)}


@router.get("/you/inbox")
def get_inbox(kind: str | None = None, book_id: str | None = None, uid: str = Depends(you.user_id)) -> list[dict]:
    return [i for i in inbox(uid) if (not kind or i["kind"] == kind) and (not book_id or i["book_id"] == book_id)]
