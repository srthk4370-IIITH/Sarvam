"""TR1 Register dial: the current page in a chosen tone (Mayura), optionally in roman script."""

from __future__ import annotations

from app import cast as cast_mod
from app import reading as rd
from app.sarvam import client as sarvam
from app.sarvam import models

MODES = ("formal", "modern-colloquial", "classic-colloquial", "code-mixed")


def page_in_register(book_id: str, chapter: int, page: int, language: str, mode: str, roman: bool) -> dict:
    b = rd.book(book_id)
    source = b.get("language", "en-IN")
    if mode not in MODES:
        raise ValueError(f"mode must be one of {', '.join(MODES)}.")
    if language == "en-IN" or language == source:
        raise ValueError("Tones and roman script apply to Indian languages. Pick one to translate into.")
    if language not in models.MAYURA_LANGUAGES or source not in models.MAYURA_LANGUAGES:
        raise ValueError("Tones aren't available for this language yet.")
    ch = rd.chapter(b, chapter)
    out = []
    for p in rd.page_passages(ch, page):
        text = rd.clean(rd.passage_text(p)).strip()
        if not text or text.startswith("[Illustration"):
            continue
        out.append({"start": p["start"],
                    "text": sarvam.translate_styled(cast_mod._speakable(text), language, source, mode, roman)})
    return {"language": language, "mode": mode, "roman": roman, "passages": out}
