"""Routes for the voice agent (PRD V1). Logic lives in app/agent.py."""

from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, ValidationError

from app import agent
from app.routes_reading import MAX_AUDIO, _read, _run

router = APIRouter()


class AgentContext(BaseModel):
    book_id: str | None = None
    position: int = Field(default=0, ge=0)
    chapter: int | None = None
    page: int | None = None
    screen: str = "reader"
    language: str = "en-IN"
    features: list[dict] = []
    history: list[dict] = []


class TurnRequest(AgentContext):
    text: str = Field(min_length=1, max_length=1000)


@router.post("/agent/turn")
def agent_turn(req: TurnRequest) -> dict:
    return _run(agent.turn, req.text, req.model_dump(exclude={"text"}))


@router.post("/agent/voice")
async def agent_voice(audio: UploadFile = File(...), ctx: str = Form("{}")) -> dict:
    try:
        context = AgentContext.model_validate_json(ctx)
    except ValidationError:
        raise HTTPException(400, "ctx must be a JSON object with the agent context.")
    data = await _read(audio, MAX_AUDIO, "Recording")
    return await run_in_threadpool(_run, agent.voice_turn, data, audio.filename or "speech.webm", context.model_dump())
