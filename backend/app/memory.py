"""What the app remembers about a reader: reading life and life context (PRD 6.0, R4/R14/R15).

Facts live in the user document under "memory": [{id, key, value, source, at}], one per key, so deleting the
account deletes them. Health, religion, caste, politics, money and relationships are never stored: a keyword
list first, then a model check, and if the check can't run nothing is stored.
"""

from __future__ import annotations

import logging
import re
import time
import uuid

from fastapi import HTTPException

from app import you
from app.sarvam import client as sarvam

log = logging.getLogger(__name__)

# key -> (label, group)
READING, LIFE = "Your reading", "Your life"
KEYS: dict[str, tuple[str, str]] = {
    "talk_language": ("You talk in", READING),
    "reading_language": ("You read in", READING),
    "reading_time": ("You like to read", READING),
    "goal": ("Your goal", READING),
    "favourite_genre": ("Favourite kind of book", READING),
    "favourite_book": ("Favourite book", READING),
    "likes": ("You enjoy", READING),
    "dislikes": ("You skip", READING),
    "why_read": ("Why you read", READING),
    "name": ("Call you", LIFE),
    "city": ("City", LIFE),
    "job": ("Work or study", LIFE),
    "interests": ("Interests", LIFE),
}
MIRRORED = ("city", "job", "interests")  # also profile fields; the profile wins if changed in Settings
CODED = ("talk_language", "reading_language")
MAX_VALUE = 80
SENSITIVE_MESSAGE = "We don't keep notes about health, religion, caste, politics, money or relationships."
TRY_AGAIN = "Couldn't prepare this. Try again in a moment."

_SENSITIVE = re.compile(
    r"\b(health|disease|illness|ill|sick|diabet\w*|cancer|depress\w*|anxi\w*|therap\w*|medication|pregnan\w*|adhd|"
    r"autis\w*|dyslex\w*|disab\w*|surgery|hospital\w*|hiv|"
    r"religio\w*|hindu\w*|muslim|islam\w*|christian\w*|sikh\w*|jain\w*|buddhis\w*|jewish|atheis\w*|temple|mosque|"
    r"church|gurudwara|god|pray\w*|"
    r"caste\w*|brahmin|dalit|rajput|obc|"
    r"politic\w*|election|vot(?:e|ed|er|ing)|bjp|congress|aap|modi|communis\w*|socialis\w*|liberal|conservative|"
    r"money|salar\w*|income|debt|loan|rent|earn\w*|rich|poor|rupees?|lakhs?|crores?|paise|paisa|"
    r"wife|husband|girlfriend|boyfriend|partner|divorc\w*|marri\w*|marry|dating|affair|crush|ex|breakup|"
    r"mother|father|mom|mum|dad|parents?|daughter|son|sister|brother|family|relationship\w*|"
    r"asthma|bipolar|insulin|gay|lesbian|wedding|fianc\w*)s?\b|"
    r"₹|बीमार|धर्म|जाति|चुनाव|पैसा|पैसे|कर्ज|शादी|पत्नी|पति",
    re.IGNORECASE)
_SELF = re.compile(r"\b(i|i'm|im|i've|my|me|we|main|mein|mera|meri|mere|mujhe|naan|nenu)\b|मैं|मेरा|मेरी|मेरे|मुझे",
                   re.IGNORECASE)


def sensitive_words(text: str) -> bool:
    return bool(_SENSITIVE.search(text))


def about_self(text: str) -> bool:
    """Cheap gate: could this say something about the speaker? (Non-Latin scripts always pass.)"""
    return bool(_SELF.search(text)) or any(ord(c) > 0x0900 and c.isalpha() for c in text)


def is_sensitive(key: str, value: str) -> bool:
    """Keyword filter, then Prism. Raises SarvamError if the model check can't run (callers store nothing)."""
    if sensitive_words(value):
        return True
    if key in CODED:
        return False
    flagged, _ = sarvam.is_yes(
        {"note": f"{KEYS[key][0]}: {value}"},
        "Does this note reveal the person's physical or mental health, religion, caste, political views, money or "
        "finances, or romantic or family relationships?", threshold=0.4)
    return flagged


def _minor(data: dict) -> bool:
    return data["profile"].get("age_band") in you.MINOR_BANDS


def _clean(value) -> str:
    if isinstance(value, (list, tuple)):
        value = ", ".join(str(v) for v in value)
    return " ".join(str(value or "").split())[:MAX_VALUE]


def _public(f: dict) -> dict:
    label, group = KEYS[f["key"]]
    return {**f, "label": label, "group": group}


def _facts(data: dict) -> list[dict]:
    """Stored facts, with the profile's city, job and interests folded in so everything used is visible."""
    facts = {f["key"]: dict(f) for f in data.get("memory", []) if f.get("key") in KEYS}
    for key in MIRRORED:
        value = _clean(data["profile"].get(key))
        if not value:
            continue
        if key not in facts:
            if not sensitive_words(value):
                facts[key] = {"id": f"profile-{key}", "key": key, "value": value, "source": "settings",
                              "at": data.get("created_at", 0)}
        elif facts[key]["value"] != value and not sensitive_words(value):
            facts[key].update(value=value, source="settings")
    return list(facts.values())


def list_facts(uid: str) -> list[dict]:
    return [_public(f) for f in _facts(you.load_user(uid))]


def get(uid: str, key: str) -> str | None:
    return next((f["value"] for f in _facts(you.load_user(uid)) if f["key"] == key), None)


def _mirror(data: dict, key: str, value: str | None) -> None:
    prof = data["profile"]
    if key in ("city", "job"):
        prof[key] = value
    elif key == "interests":
        prof[key] = [v.strip() for v in value.split(",") if v.strip()][:8] if value else []
    elif key in CODED and value:
        prof[key] = value


def _store(uid: str, key: str, value: str, source: str) -> dict:
    fact = {"id": uuid.uuid4().hex[:12], "key": key, "value": value, "source": source, "at": time.time()}

    def apply(data: dict) -> None:
        data["memory"] = [f for f in data.get("memory", []) if f.get("key") != key] + [fact]
        _mirror(data, key, value)

    you.update_user(uid, apply)
    return _public(fact)


def put(uid: str, key: str, value, source: str = "settings") -> dict:
    """The reader typed or picked it (memory page, an ask envelope)."""
    value = _clean(value)
    if key not in KEYS:
        raise HTTPException(404, "There's nothing to remember under that name.")
    if not value:
        raise HTTPException(400, "Type something to remember.")
    if key in CODED:
        from app.sarvam import models

        if value not in set(models.LANGUAGE_NAMES) | set(you.UI_LANGUAGES):
            raise HTTPException(400, "That language isn't available yet.")
    try:
        if is_sensitive(key, value):
            raise HTTPException(422, SENSITIVE_MESSAGE)
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        log.warning("sensitivity check failed; not storing", exc_info=True)
        raise HTTPException(503, TRY_AGAIN)
    return _store(uid, key, value, source)


def delete(uid: str, fact_id: str) -> bool:
    found = False

    def apply(data: dict) -> None:
        nonlocal found
        key = fact_id.removeprefix("profile-") if fact_id.startswith("profile-") else next(
            (f["key"] for f in data.get("memory", []) if f["id"] == fact_id), None)
        if key not in KEYS:
            return
        found = True
        data["memory"] = [f for f in data.get("memory", []) if f.get("key") != key]
        if key in MIRRORED:
            _mirror(data, key, None)
        elif key == "talk_language":  # forgetting it must also stop using it
            data["profile"][key] = "en-IN"

    you.update_user(uid, apply)
    return found


def learn(uid: str, text: str, source: str = "said") -> list[dict]:
    """Keep what the reader says about themselves. Returns the new facts ([{id,key,label,value,...}]).
    Optional by nature: any failure learns nothing and never breaks the caller."""
    text = " ".join((text or "").split())[:800]
    if not uid or uid.startswith("anon-") or not text or not about_self(text):
        return []
    try:
        data = you.load_user(uid)
        if _minor(data):  # DPDP: declared choices only
            return []
        found = sarvam.chat_json(
            "A reader typed or said something in a reading app. List ONLY lasting facts the reader states about "
            "THEMSELVES, never about a book, a character or anyone else, and never guesses. Most messages have none. "
            f"Allowed keys: {', '.join(k for k in KEYS if k not in CODED)}. Never include health, religion, caste, "
            "politics, money or relationships. Values are a few words, in the reader's own words. "
            'Reply JSON: {"facts": [{"key": str, "value": str}]}', text, max_tokens=1500, cache=False).get("facts")
        known = {f["key"]: f["value"].lower() for f in _facts(data)}
        out: list[dict] = []
        for item in (found if isinstance(found, list) else [])[:3]:
            key, value = item.get("key"), _clean(item.get("value"))
            if key not in KEYS or key in CODED or not value or known.get(key) == value.lower():
                continue
            if not is_sensitive(key, value):
                out.append(_store(uid, key, value, source))
                known[key] = value.lower()
        return out
    except Exception:
        log.warning("learning from the reader failed", exc_info=True)
        return []


def hints(uid: str) -> str:
    """One short line for prompts; never sensitive. Empty when there is nothing."""
    try:
        data = you.load_user(uid)
        parts = [f"{KEYS[f['key']][0].lower()}: {f['value']}" for f in _facts(data)
                 if f["key"] not in CODED and not sensitive_words(f["value"])]
    except Exception:
        log.warning("memory hints unavailable", exc_info=True)
        return ""
    return "; ".join(parts)[:300]


def chosen_language(uid: str) -> str | None:
    """The talk language the reader actually chose; None while the profile still has the default."""
    data = you.load_user(uid)
    said = next((f["value"] for f in data.get("memory", []) if f.get("key") == "talk_language"), None)
    profile = data["profile"].get("talk_language")
    if said:  # storing it also set the profile, so a different profile value is a later change in Settings
        return profile or said
    return profile if profile != "en-IN" else None
