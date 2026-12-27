"""Routes for sharing (PRD 7.10), personalisation (7.11) and app-wide features (7.12, G3-G11).

Every route takes the reader from `you.user_id` (Firebase ID token, `X-User` header, or "local").
Sarvam errors map to 402 (credits) and 502 (Sarvam trouble) through main.py's handlers.
"""

from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from app import adopt, you, you_progress, you_push, you_social, you_world

router = APIRouter()
User = Depends(you.user_id)


# ---------------------------------------------------------------- G11 accounts

@router.get("/you/me")
def me(request: Request) -> dict:
    ident = you.identify(request)
    return {**ident, "signed_in": ident["auth"] == "firebase", "firebase_enabled": you.firebase_enabled()}


class AdoptGuestBody(BaseModel):
    guest_id: str = Field(max_length=64)


@router.post("/you/adopt-guest")
def adopt_guest(body: AdoptGuestBody, request: Request) -> dict:
    """Right after sign-in: move what this person did as a guest onto their account."""
    ident = you.identify(request)
    if ident["auth"] != "firebase" or not ident["user_id"].startswith("fb_"):
        raise HTTPException(403, "Sign in first.")
    if not re.fullmatch(r"guest-[a-f0-9]{8,32}", body.guest_id):
        raise HTTPException(400, "That isn't a guest id.")
    # guest ids are public (they appear on cards), so prove this browser holds the guest's key
    if not you.guest_key_ok(body.guest_id, request.headers.get("x-guest-key"), register=False):
        raise HTTPException(403, "That guest reading isn't from this browser.")
    return adopt.adopt(body.guest_id, ident["user_id"])


# ---------------------------------------------------------------- PE2-PE4, PE7 profile

@router.get("/you/profile")
def get_profile(uid: str = User) -> dict:
    return you.get_profile(uid)


@router.patch("/you/profile")
def patch_profile(patch: dict[str, Any], uid: str = User) -> dict:
    """Partial update: languages, daily_goal_minutes, help_dial, age_band, guardian_consent, interests,
    city, job, name, nudges, onboarded, onboarded_by, accessibility{...}."""
    return you.patch_profile(uid, patch)


@router.delete("/you")
def erase_me(uid: str = User) -> dict:
    """Erase the reader's profile, stats and streak in one tap (PRD 4.3)."""
    return {"erased": you.delete_user(uid)}


@router.get("/you/help-dial")
def get_help_dial(book_id: str | None = None, uid: str = User) -> dict:
    return {"book_id": book_id, "level": you.help_dial(uid, book_id), "default": you.help_dial(uid)}


class HelpDialBody(BaseModel):
    level: str | None = None  # None clears the per-book override


@router.put("/you/help-dial/{book_id}")
def put_help_dial(book_id: str, body: HelpDialBody, uid: str = User) -> dict:
    return you.set_book_help_dial(uid, book_id, body.level)


# ---------------------------------------------------------------- PE1 voice onboarding

@router.get("/you/onboarding/prompts")
def onboarding_prompts(language: str = "en-IN", voice: bool = True) -> dict:
    return you_world.onboarding_prompts(language, voice)


class OnboardingText(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    step: str | None = None


@router.post("/you/onboarding/parse")
def onboarding_parse(body: OnboardingText) -> dict:
    """Typed answer → settings to confirm (nothing is saved until PATCH /you/profile)."""
    return you_world.parse_onboarding(body.text, None, body.step)


@router.post("/you/onboarding/voice")
async def onboarding_voice(audio: UploadFile = File(...), step: str | None = Form(None),
                           language: str = Form("unknown")) -> dict:
    """Spoken answer → Saaras transcript → 105B settings to confirm."""
    data = await audio.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Recording too long.")
    return you_world.onboarding_voice(data, audio.filename or "answer.webm", step, language)


# ---------------------------------------------------------------- PE5 analogies

class AnalogyBody(BaseModel):
    concept: str = Field(min_length=1, max_length=200)
    book_id: str
    position: int | None = Field(default=None, ge=0)


@router.post("/you/analogy")
def analogy(body: AnalogyBody, uid: str = User) -> dict:
    return you_world.analogy(uid, body.concept, body.book_id, body.position)


# ---------------------------------------------------------------- PE6 UI languages

@router.get("/i18n/languages")
def i18n_languages() -> list[dict]:
    return you_world.ui_languages()


class Catalogue(BaseModel):
    strings: dict[str, Any]


@router.post("/i18n/{language}")
def i18n_translate(language: str, body: Catalogue) -> dict:
    """Send the English catalogue (en.json); get it back in `language`. Cached per string."""
    return you_world.translate_catalogue(language, body.strings)


@router.get("/i18n/{language}")
def i18n_cached(language: str) -> dict:
    """Whatever is already translated for `language` (no Sarvam calls)."""
    return you_world.cached_catalogue(language)


# ---------------------------------------------------------------- G7 progress + stats, G3 streak

class ProgressBody(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    seconds: float = Field(default=0, ge=0)


@router.post("/you/progress")
def progress(body: ProgressBody, uid: str = User) -> dict:
    """Reader heartbeat: call every ~60 s while reading/listening and on page turns."""
    return you_progress.record(uid, body.book_id, body.position, body.seconds)


@router.get("/you/stats")
def stats(uid: str = User) -> dict:
    return you_progress.stats(uid)


@router.get("/you/history")
def history(uid: str = User) -> list[dict]:
    return you_progress.history(uid)


class WordBody(BaseModel):
    word: str = Field(min_length=1, max_length=60)
    book_id: str | None = None
    meaning: str | None = None


@router.post("/you/words")
def add_word(body: WordBody, uid: str = User) -> dict:
    return you_progress.add_word(uid, body.word, body.book_id, body.meaning)


@router.get("/you/streak")
def get_streak(uid: str = User) -> dict:
    return you_progress.streak(uid)


class OptIn(BaseModel):
    on: bool


@router.put("/you/streak")
def put_streak(body: OptIn, uid: str = User) -> dict:
    return you_progress.set_streak_opt_in(uid, body.on)


# ---------------------------------------------------------------- G4 nudge (Web Push)

@router.get("/you/push/key")
def push_key() -> dict:
    return {"public_key": you_push.public_key()}


class Subscription(BaseModel):
    subscription: dict[str, Any]


@router.post("/you/push/subscribe")
def push_subscribe(body: Subscription, uid: str = User) -> dict:
    return you_push.subscribe(uid, body.subscription)


class Unsubscribe(BaseModel):
    endpoint: str | None = None  # None removes every device


@router.post("/you/push/unsubscribe")
def push_unsubscribe(body: Unsubscribe, uid: str = User) -> dict:
    return you_push.unsubscribe(uid, body.endpoint)


@router.get("/you/nudge/preview")
def nudge_preview(uid: str = User) -> dict:
    return you_push.compose(uid)


@router.post("/you/nudge/send")
def nudge_send(dry_run: bool = False, uid: str = User) -> dict:
    """Send today's one cliffhanger nudge to the reader's devices (refuses a second one today)."""
    return you_push.send_today(uid, dry_run)


# ---------------------------------------------------------------- G6 constellation

@router.get("/you/constellation")
def constellation(ai_links: bool = False, uid: str = User) -> dict:
    return you_world.constellation(uid, ai_links)


# ---------------------------------------------------------------- G8 commute pack

@router.get("/you/commute/{book_id}")
def commute(book_id: str, position: int | None = None, language: str | None = None, pages: int = 8,
            uid: str = User) -> dict:
    return you_world.commute_pack(uid, book_id, position, language, pages)


@router.get("/you/commute/audio/{book_id}/{chapter}/{page}.wav")
def commute_audio(book_id: str, chapter: int, page: int, language: str = "en-IN") -> FileResponse:
    return FileResponse(you_world.page_audio(book_id, chapter, page, language), media_type="audio/wav",
                        headers={"Cache-Control": "public, max-age=604800"})


# ---------------------------------------------------------------- G9 classics

@router.get("/classics")
def classics() -> list[dict]:
    return you_world.classics()


@router.post("/classics/{book_id}")
def open_classic(book_id: str) -> dict:
    """Classics are already processed books (PRD 1.9): "adding" one just returns its id, no sign-in."""
    if not any(c["id"] == book_id for c in you_world.classics()):
        raise HTTPException(404, "That classic isn't on the shelf.")
    return {"book_id": book_id}


# ---------------------------------------------------------------- G10 end of a book

class WhyBody(BaseModel):
    why: str = Field(min_length=1, max_length=500)


@router.put("/you/books/{book_id}/why")
def put_why(book_id: str, body: WhyBody, uid: str = User) -> dict:
    return you_world.set_why(uid, book_id, body.why)


@router.get("/you/books/{book_id}/ending")
def ending(book_id: str, position: int, uid: str = User) -> dict:
    return you_world.ending(uid, book_id, position)


# ---------------------------------------------------------------- SH1 take card

class TakeCardBody(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    take: str = Field(min_length=1, max_length=400)
    quote: str | None = Field(default=None, max_length=400)
    clip: bool = True
    language: str | None = None


@router.post("/you/cards")
def create_card(body: TakeCardBody, uid: str = User) -> dict:
    return you_social.create_take_card(uid, body.book_id, body.position, body.take, body.quote, body.clip, body.language)


@router.get("/you/cards/{code}.png")
def card_png(code: str) -> Response:
    return Response(you_social.render_png(code), media_type="image/png")


@router.get("/you/cards/{code}.svg")
def card_svg(code: str) -> Response:
    return Response(you_social.render_svg(code), media_type="image/svg+xml")


@router.get("/you/cards/{code}/clip.wav")
def card_clip(code: str) -> FileResponse:
    return FileResponse(you_social.card_clip(code), media_type="audio/wav")


@router.get("/you/cards/{code}")
def get_card(code: str) -> dict:
    return you_social.public_card(you.load_shared("cards", code))


# ---------------------------------------------------------------- SH2 guess duel

class DuelBody(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    guess: str = Field(min_length=1, max_length=500)
    confidence: float = Field(default=0.5, ge=0, le=1)
    question: str | None = None


@router.post("/you/duels")
def create_duel(body: DuelBody, uid: str = User) -> dict:
    return you_social.create_duel(uid, body.book_id, body.position, body.guess, body.confidence, body.question)


class JoinDuel(BaseModel):
    position: int = Field(ge=0)
    guess: str = Field(min_length=1, max_length=500)
    confidence: float = Field(default=0.5, ge=0, le=1)


@router.post("/you/duels/{code}/join")
def join_duel(code: str, body: JoinDuel, uid: str = User) -> dict:
    return you_social.join_duel(uid, code.upper(), body.position, body.guess, body.confidence)


@router.get("/you/duels/{code}")
def view_duel(code: str, position: int, uid: str = User) -> dict:
    return you_social.view_duel(uid, code.upper(), position)


# ---------------------------------------------------------------- SH3 page-locked voice notes

@router.post("/you/notes")
async def create_note(book_id: str = Form(...), position: int = Form(...), audio: UploadFile = File(...),
                      circle: str | None = Form(None), language: str = Form("unknown"), uid: str = User) -> dict:
    data = await audio.read()
    return you_social.create_note(uid, book_id, position, data, audio.filename or "note.webm",
                                  circle.upper() if circle else None, language)


@router.get("/you/circles/{circle}/notes")
def list_notes(circle: str, position: int, language: str = "en-IN", uid: str = User) -> dict:
    return you_social.list_notes(uid, circle.upper(), position, language)


@router.get("/you/circles/{circle}/notes/{note_id}/audio")
def note_audio(circle: str, note_id: str, position: int, uid: str = User) -> FileResponse:
    return FileResponse(you_social.note_audio(uid, circle.upper(), note_id, position))


@router.get("/you/circles/{circle}/notes/{note_id}/voice")
def note_voice(circle: str, note_id: str, position: int, language: str = "en-IN", uid: str = User) -> dict:
    return you_social.note_voice(uid, circle.upper(), note_id, position, language)


# ---------------------------------------------------------------- SH4 recommend with a sealed hook

class RecommendBody(BaseModel):
    book_id: str
    position: int = Field(ge=0)
    message: str = Field(min_length=1, max_length=600)
    sealed_note: str | None = Field(default=None, max_length=600)
    to_name: str | None = None


@router.post("/you/recommend")
def recommend(body: RecommendBody, uid: str = User) -> dict:
    return you_social.create_recommendation(uid, body.book_id, body.position, body.message, body.sealed_note, body.to_name)


@router.get("/you/recommend/{code}")
def view_recommend(code: str, position: int = 0) -> dict:
    return you_social.view_recommendation(code.upper(), position)
