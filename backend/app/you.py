"""The reader ("You" tab): identity, profile, age bands, accessibility (PRD G11, PE2-PE4, PE7, section 10).

Identity (G11): sign in first, no guests. Every request carries `Authorization: Bearer <Firebase ID token>`;
the user id is `fb_<uid>`. Media URLs the browser loads itself (<audio>, <img>) carry `?mt=<media token>`
(GET only, short-lived HMAC, from GET /auth/media-token). Local dev and tests only: with ALLOW_DEV_USER=1 the
`X-User` header is accepted instead.

Profiles live in backend/data/users/<user_id>.json (JSON store until MongoDB, PRD 9.1).

Age bands (PE4, PRD 4.3 and 10, India's DPDP rules): minors (<13, 13-17) get declared choices only.
No behavioural tracking: no per-session log, no inferred interests, nudges off by default.
Under-13 needs a guardian's consent for nudges and for sharing with friends.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

from fastapi import HTTPException, Request

from app import store, user_state

DATA = Path(__file__).resolve().parents[1] / "data"
USERS_DIR = DATA / "users"
SHARED_DIR = DATA / "shared"
for _d in (USERS_DIR, SHARED_DIR):
    _d.mkdir(parents=True, exist_ok=True)

IST = timezone(timedelta(hours=5, minutes=30))

HELP_LEVELS = ("explorer", "companion", "guide")
AGE_BANDS = ("under13", "13to17", "18plus")
MINOR_BANDS = ("under13", "13to17")

# PE6: the interface languages (English + 10 Indian languages Sarvam Translate covers).
UI_LANGUAGES: dict[str, str] = {
    "en-IN": "English",
    "hi-IN": "हिन्दी",
    "bn-IN": "বাংলা",
    "gu-IN": "ગુજરાતી",
    "kn-IN": "ಕನ್ನಡ",
    "ml-IN": "മലയാളം",
    "mr-IN": "मराठी",
    "od-IN": "ଓଡ଼ିଆ",
    "pa-IN": "ਪੰਜਾਬੀ",
    "ta-IN": "தமிழ்",
    "te-IN": "తెలుగు",
}

DEFAULT_ACCESSIBILITY = {
    "large_text": False,
    "text_scale": 1.0,  # 0.85-2.0, applied to reading text and UI
    "high_contrast": False,
    "reduce_motion": False,
    "dyslexia_font": False,
    "line_spacing": 1.0,  # 1.0-2.0 multiplier
    "voice_navigation": False,  # hold-to-talk commands for navigation
    "screen_reader_hints": True,  # extra aria descriptions (e.g. lens summaries as text)
    "captions": True,  # show text under every audio clip
    "audio_first": False,  # open books in listen mode
}


def today_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")


def new_code(n: int = 6) -> str:
    """Short share code without look-alike characters."""
    alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
    raw = uuid.uuid4().int
    out = ""
    for _ in range(n):
        raw, i = divmod(raw, len(alphabet))
        out += alphabet[i]
    return out


# ---------------------------------------------------------------- identity (G11)

_SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{1,48}$")
_firebase_ready = False
_firebase_lock = threading.Lock()


def firebase_enabled() -> bool:
    return bool(os.getenv("FIREBASE_PROJECT_ID"))


def _verify_firebase(token: str) -> dict:
    global _firebase_ready
    import firebase_admin
    from firebase_admin import auth, credentials
    from google.auth.credentials import AnonymousCredentials

    class NoCredential(credentials.Base):
        """Checking ID tokens uses only Google's public certificates. Without this, firebase-admin looks for
        application default credentials and rejects every token on a machine that has none."""

        def get_credential(self):
            return AnonymousCredentials()

    with _firebase_lock:
        if not _firebase_ready:
            if not firebase_admin._apps:
                # Verifying ID tokens needs only the project id (Google's public certs are fetched).
                firebase_admin.initialize_app(NoCredential(), {"projectId": os.environ["FIREBASE_PROJECT_ID"]})
            _firebase_ready = True
    return auth.verify_id_token(token)


# ---------------------------------------------------------------- media tokens and posting rights

MEDIA_TOKEN_TTL = 3600
VERIFY_MESSAGE = "Verify your email to post."
SIGN_IN_MESSAGE = "Please sign in again."
_media_secret = secrets.token_bytes(32)  # used when MEDIA_TOKEN_SECRET is unset: tokens end with the process


def dev_users_allowed() -> bool:
    return os.getenv("ALLOW_DEV_USER") == "1"


def _sign(body: str) -> str:
    key = (os.getenv("MEDIA_TOKEN_SECRET") or "").encode() or _media_secret
    return hmac.new(key, f"media:{body}".encode(), hashlib.sha256).hexdigest()


def media_token(uid: str) -> dict:
    exp = int(time.time()) + MEDIA_TOKEN_TTL
    body = f"{uid}.{exp}"
    return {"token": f"{body}.{_sign(body)}", "exp": exp}


def media_user(token: str) -> str | None:
    """The user a media token was made for, or None if it is forged or expired."""
    try:
        uid, exp, sig = token.split(".")
        good = hmac.compare_digest(sig.encode(), _sign(f"{uid}.{exp}").encode()) and int(exp) > time.time()
    except ValueError:
        return None
    return uid if good and _SAFE_ID.match(uid) else None


# ---------------------------------------------------------------- judge demo (proposal on sid/ui)
# "Try it without an account": a short-lived reader for first-time visitors; nothing about them is stored.
# The token is an HMAC like the media token, in its own namespace, so neither can stand in for the other.
# What a demo reader may do is decided in reader_model.demo_allowed; its Sarvam share in sarvam/budget.py.

DEMO_TTL = 6 * 3600
DEMO_PREFIX = user_state.DEMO_PREFIX


def demo_enabled() -> bool:
    return os.getenv("JUDGE_DEMO", "1") != "0"


def demo_token() -> dict:
    uid = DEMO_PREFIX + secrets.token_hex(8)
    exp = int(time.time()) + DEMO_TTL
    body = f"{uid}.{exp}"
    return {"token": f"{body}.{_sign('demo:' + body)}", "exp": exp, "user_id": uid}


def demo_user(token: str) -> str | None:
    try:
        uid, exp, sig = token.split(".")
        good = hmac.compare_digest(sig.encode(), _sign(f"demo:{uid}.{exp}").encode()) and int(exp) > time.time()
    except ValueError:
        return None
    return uid if good and uid.startswith(DEMO_PREFIX) and _SAFE_ID.match(uid) else None


def is_demo(uid: str | None) -> bool:
    return bool(uid) and uid.startswith(DEMO_PREFIX)


def firebase_uid(claims: dict) -> str:
    return "fb_" + re.sub(r"[^A-Za-z0-9_-]", "", claims.get("uid", ""))[:40]


def identify(request: Request) -> dict:
    """{user_id, auth: firebase|dev, name, email, email_verified}. Raises 401 when nobody is signed in."""
    authz = request.headers.get("authorization", "")
    if firebase_enabled() and authz.lower().startswith("bearer "):
        try:
            claims = _verify_firebase(authz[7:].strip())
        except Exception:
            raise HTTPException(401, SIGN_IN_MESSAGE)
        google = (claims.get("firebase") or {}).get("sign_in_provider") == "google.com"
        return {"user_id": firebase_uid(claims), "auth": "firebase", "name": claims.get("name"),
                "email": claims.get("email"), "email_verified": bool(claims.get("email_verified")) or google}
    if demo_enabled() and authz.lower().startswith("demo "):
        uid = demo_user(authz[5:].strip())
        if uid:  # never verified: nothing a demo reader does is seen by others
            return {"user_id": uid, "auth": "demo", "name": "Guest reader", "email": None, "email_verified": False}
        raise HTTPException(401, "The demo has ended. Start it again, or sign in.")
    if dev_users_allowed():
        header = request.headers.get("x-user", "").strip()
        if _SAFE_ID.match(header):
            return {"user_id": header, "auth": "dev", "name": None, "email": None, "email_verified": True}
    if request.method in ("GET", "HEAD"):
        uid = media_user(request.query_params.get("mt", ""))
        if uid:  # read-only: never counts as verified
            return {"user_id": uid, "auth": "firebase" if uid.startswith("fb_") else ("demo" if is_demo(uid) else "dev"), "name": None,
                    "email": None, "email_verified": False}
    raise HTTPException(401, SIGN_IN_MESSAGE)


def user_id(request: Request) -> str:
    """FastAPI dependency: the current user's id."""
    return identify(request)["user_id"]


def require_verified(request: Request) -> None:
    """FastAPI dependency for anything others will see: email accounts must be verified first."""
    ident = identify(request)
    demo = {e.strip().lower() for e in os.getenv("DEMO_EMAILS", "").split(",") if e.strip()}
    if not ident["email_verified"] and (ident["email"] or "").lower() not in demo:
        raise HTTPException(403, VERIFY_MESSAGE)


# ---------------------------------------------------------------- per-user JSON store

_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _lock(key: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


def _user_path(uid: str) -> Path:
    if not _SAFE_ID.match(uid):
        raise HTTPException(400, "Bad user id.")
    return USERS_DIR / f"{uid}.json"


def _blank_user(uid: str) -> dict:
    return {
        "user_id": uid,
        "created_at": time.time(),
        "profile": default_profile(),
        "books": {},  # book_id -> {position, max_position, started_at, last_at, finished_at, seconds}
        "days": {},  # YYYY-MM-DD -> {seconds, pages, books: [ids]}  (adults only; minors get totals only)
        "streak": {"opt_in": False, "since": None},
        "push": {"subscriptions": [], "last_sent_day": None, "last_text": None},
        "why": {},  # book_id -> "why I started" (2.1, G10)
        "words": [],  # words learned (C6) recorded through /you/words
    }


def load_user(uid: str) -> dict:
    _user_path(uid)  # rejects bad ids
    data = store.read_user(uid)
    if data is not None:
        blank = _blank_user(uid)
        for k, v in blank.items():
            data.setdefault(k, v)
        prof = data["profile"]
        for k, v in default_profile().items():
            prof.setdefault(k, v)
        for k, v in DEFAULT_ACCESSIBILITY.items():
            prof["accessibility"].setdefault(k, v)
        return data
    return _blank_user(uid)


def update_user(uid: str, fn: Callable[[dict], Any]) -> Any:
    with _lock(f"user:{uid}"):
        data = load_user(uid)
        result = fn(data)
        store.write_user(uid, data)
        return result


def _erase_book_data(uid: str) -> None:
    """Their notes on every book, and the recordings that go with them."""
    from app import reading, user_state

    with user_state.as_user(uid):
        for book_id in store.sidecar_ids("reading"):
            data = reading.load(book_id)
            files = [f"journal-{e['id']}.{e.get('audio_ext', 'webm')}" for e in data.get("journal", []) if e.get("has_audio")]
            files.append((data.get("why") or {}).get("audio"))
            for f in filter(None, files):
                (reading.MEDIA_DIR / book_id / f).unlink(missing_ok=True)
    store.delete_user_sidecars(uid)


def delete_user(uid: str) -> bool:
    """One-tap erase (PRD 4.3: obstruction-free)."""
    with _lock(f"user:{uid}"):
        _user_path(uid)  # rejects bad ids
        voice = (store.read_user(uid) or {}).get("voice")
        if voice:  # a cloned voice lives at Sarvam too, so erase it there first
            from app.sarvam import client as sarvam

            sarvam.delete_voice(voice["id"])
        from app.social.erase import erase

        erase(uid)
        _erase_book_data(uid)
        return store.delete_user(uid)


# ---------------------------------------------------------------- shared store (cards, duels, notes, recs)

def shared_path(kind: str, code: str) -> Path:
    if not re.match(r"^[A-Za-z0-9]{4,24}$", code):
        raise HTTPException(404, "Not found.")
    d = SHARED_DIR / kind
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{code}.json"


def load_shared(kind: str, code: str) -> dict:
    shared_path(kind, code)  # rejects bad codes
    data = store.read_shared(kind, code)
    if data is None:
        raise HTTPException(404, "That share code doesn't exist.")
    return data


def save_shared(kind: str, code: str, data: dict) -> None:
    shared_path(kind, code)  # rejects bad codes
    store.write_shared(kind, code, data)


def update_shared(kind: str, code: str, fn: Callable[[dict], Any]) -> Any:
    with _lock(f"{kind}:{code}"):
        data = load_shared(kind, code)
        result = fn(data)
        save_shared(kind, code, data)
        return result


# ---------------------------------------------------------------- profile (PE2, PE3, PE4, PE7)

def default_profile() -> dict:
    return {
        "name": None,
        "reading_language": "en-IN",
        "talk_language": "en-IN",
        "ui_language": "en-IN",
        "daily_goal_minutes": 15,
        "help_dial": "companion",  # PE2 default for new books
        "help_dial_books": {},  # book_id -> level (per-book override)
        "age_band": None,  # None until declared
        "guardian_consent": False,  # under-13 only
        "interests": [],
        "city": None,
        "job": None,
        "accessibility": dict(DEFAULT_ACCESSIBILITY),
        "moments": None,  # glimpse/envelope choices; None until the reader makes one
        "nudges": None,  # None = default for the age band (on for adults once subscribed, off for minors)
        "onboarded": False,
        "onboarded_by": None,  # "voice" | "typed" | "skipped"
    }


def is_minor(profile: dict) -> bool:
    return profile.get("age_band") in MINOR_BANDS


def nudges_on(profile: dict) -> bool:
    """G4 + 4.2a: one push a day at most; off by default for minors; under-13 needs a guardian."""
    if profile.get("age_band") == "under13" and not profile.get("guardian_consent"):
        return False
    if profile.get("nudges") is None:
        return not is_minor(profile)
    return bool(profile["nudges"])


def sharing_allowed(profile: dict) -> bool:
    return not (profile.get("age_band") == "under13" and not profile.get("guardian_consent"))


def policy(profile: dict) -> dict:
    """What the age band switches on and off, shown to the reader in plain words."""
    band = profile.get("age_band")
    minor = is_minor(profile)
    return {
        "age_band": band,
        "minor": minor,
        "behavioural_tracking": not minor,
        "session_log": not minor,
        "nudges_default": not minor,
        "nudges_on": nudges_on(profile),
        "sharing_allowed": sharing_allowed(profile),
        "needs_guardian": band == "under13" and not profile.get("guardian_consent"),
        "explain": (
            "Under 13: only what you choose is kept. A parent or guardian must agree before reminders or sharing."
            if band == "under13" else
            "13-17: only what you choose is kept. No tracking of how you read; reminders are off unless you turn them on."
            if band == "13to17" else
            "Adult: reading time is kept so your stats and streak work. Erase it any time."
            if band == "18plus" else
            "Tell us your age band so we can set safe defaults."
        ),
    }


def _clean_list(v: Any, limit: int = 12, size: int = 40) -> list[str]:
    if isinstance(v, str):
        v = [x for x in re.split(r"[,;\n]", v)]
    if not isinstance(v, list):
        return []
    out = []
    for x in v:
        s = str(x).strip()[:size]
        if s and s.lower() not in {o.lower() for o in out}:
            out.append(s)
    return out[:limit]


def validate_patch(patch: dict, current: dict) -> dict:
    """Validate a partial profile update. Unknown keys are ignored."""
    from app.sarvam import models

    out: dict = {}
    langs = set(models.LANGUAGE_NAMES) | set(UI_LANGUAGES)
    for key in ("reading_language", "talk_language"):
        if key in patch and patch[key] is not None:
            if patch[key] not in langs:
                raise HTTPException(400, f"Unsupported language {patch[key]}.")
            out[key] = patch[key]
    if "ui_language" in patch and patch["ui_language"] is not None:
        if patch["ui_language"] not in UI_LANGUAGES:
            raise HTTPException(400, f"The interface isn't available in {patch['ui_language']} yet.")
        out["ui_language"] = patch["ui_language"]
    if "daily_goal_minutes" in patch and patch["daily_goal_minutes"] is not None:
        out["daily_goal_minutes"] = max(5, min(180, int(patch["daily_goal_minutes"])))
    if "help_dial" in patch and patch["help_dial"] is not None:
        if patch["help_dial"] not in HELP_LEVELS:
            raise HTTPException(400, "help_dial must be explorer, companion or guide.")
        out["help_dial"] = patch["help_dial"]
    if "age_band" in patch:
        if patch["age_band"] not in (*AGE_BANDS, None):
            raise HTTPException(400, "age_band must be under13, 13to17 or 18plus.")
        out["age_band"] = patch["age_band"]
    if "guardian_consent" in patch:
        out["guardian_consent"] = bool(patch["guardian_consent"])
    if "interests" in patch:
        out["interests"] = _clean_list(patch["interests"])
    for key in ("name", "city", "job"):
        if key in patch:
            v = (str(patch[key]).strip()[:60] if patch[key] else None)
            out[key] = v or None
    if isinstance(patch.get("moments"), dict):
        m = dict(current.get("moments") or {})
        new = patch["moments"]
        for k in ("glimpses", "questions", "firstTipAnswered"):
            if k in new:
                m[k] = bool(new[k])
        if new.get("frequency") in ("rarely", "sometimes", "often"):
            m["frequency"] = new["frequency"]
        if "never" in new:
            m["never"] = _clean_list(new["never"], limit=30)
        out["moments"] = m
    if "nudges" in patch:
        out["nudges"] = None if patch["nudges"] is None else bool(patch["nudges"])
    if "onboarded" in patch:
        out["onboarded"] = bool(patch["onboarded"])
    if "onboarded_by" in patch and patch["onboarded_by"] in ("voice", "typed", "skipped"):
        out["onboarded_by"] = patch["onboarded_by"]
    if "accessibility" in patch and isinstance(patch["accessibility"], dict):
        acc = dict(current.get("accessibility") or DEFAULT_ACCESSIBILITY)
        for k, v in patch["accessibility"].items():
            if k not in DEFAULT_ACCESSIBILITY:
                continue
            if k == "text_scale":
                acc[k] = round(max(0.85, min(2.0, float(v))), 2)
            elif k == "line_spacing":
                acc[k] = round(max(1.0, min(2.0, float(v))), 2)
            else:
                acc[k] = bool(v)
        if acc["large_text"] and acc["text_scale"] < 1.25:
            acc["text_scale"] = 1.25
        out["accessibility"] = acc
    return out


def get_profile(uid: str) -> dict:
    data = load_user(uid)
    prof = data["profile"]
    return {"user_id": uid, **prof, "policy": policy(prof), "streak_opt_in": data["streak"]["opt_in"]}


def patch_profile(uid: str, patch: dict) -> dict:
    def apply(data: dict) -> None:
        prof = data["profile"]
        changes = validate_patch(patch, prof)
        becoming_minor = changes.get("age_band") in MINOR_BANDS and prof.get("age_band") not in MINOR_BANDS
        prof.update(changes)
        if prof.get("age_band") != "under13":
            prof["guardian_consent"] = False  # only meaningful for under-13
        if becoming_minor:
            # DPDP: drop behavioural data already collected; keep only declared choices and positions.
            data["days"] = {d: {"seconds": v.get("seconds", 0)} for d, v in data["days"].items()}
            if prof.get("nudges") is None:
                prof["nudges"] = False
    update_user(uid, apply)
    if patch.get("age_band") in MINOR_BANDS:
        from app import reader_model

        reader_model.forget_all(uid)
    return get_profile(uid)


def help_dial(uid: str, book_id: str | None = None) -> str:
    prof = load_user(uid)["profile"]
    if book_id and book_id in prof.get("help_dial_books", {}):
        return prof["help_dial_books"][book_id]
    return prof.get("help_dial", "companion")


def set_book_help_dial(uid: str, book_id: str, level: str | None) -> dict:
    if level is not None and level not in HELP_LEVELS:
        raise HTTPException(400, "level must be explorer, companion or guide.")

    def apply(data: dict) -> None:
        books = data["profile"].setdefault("help_dial_books", {})
        if level is None:
            books.pop(book_id, None)
        else:
            books[book_id] = level
    update_user(uid, apply)
    return {"book_id": book_id, "level": help_dial(uid, book_id), "default": help_dial(uid)}
