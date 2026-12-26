"""FastAPI entry point. Checkpoint 2 slice: translate a book passage and read it aloud."""

import os

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.sarvam import client as sarvam
from app.sarvam import models

app = FastAPI(title="Reading companion API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"ok": True, "sarvam_key_set": bool(os.getenv("SARVAM_API_KEY"))}


@app.get("/languages")
def languages() -> list[dict]:
    return [{"code": code, "name": name} for code, name in models.LANGUAGE_NAMES.items()]


class ReadAloudRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    language: str = "en-IN"
    source_language: str = "en-IN"
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


class ReadAloudResponse(BaseModel):
    text: str
    language: str
    voice: str
    audios: list[str]  # base64 WAV clips, play in order


@app.post("/read-aloud", response_model=ReadAloudResponse)
def read_aloud(req: ReadAloudRequest) -> ReadAloudResponse:
    if req.language not in models.NARRATOR_VOICES:
        raise HTTPException(400, f"Language {req.language} is not supported yet.")
    try:
        text = sarvam.translate(req.text, req.language, req.source_language)
        audios = sarvam.speak(text, req.language, req.pace)
    except sarvam.CreditsExhausted:
        raise HTTPException(402, "Sarvam credits have run out. Top up the account to continue.")
    except sarvam.SarvamError as e:
        raise HTTPException(502, str(e))
    return ReadAloudResponse(
        text=text, language=req.language, voice=models.NARRATOR_VOICES[req.language], audios=audios
    )
