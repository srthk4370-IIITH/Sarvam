import os
import threading
import time

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app import today, you, you_push

router = APIRouter()


def _push_loop() -> None:
    while True:
        time.sleep(300)
        you_push.send_due()


if os.getenv("PUSH_SCHEDULER") == "1":  # one instance only; off by default
    threading.Thread(target=_push_loop, name="push-scheduler", daemon=True).start()


class PushTime(BaseModel):
    time: str


@router.post("/today/push/time")
def push_time(req: PushTime, uid: str = Depends(you.user_id)) -> dict:
    """R12: when the one daily push should arrive (IST)."""
    return you_push.set_time(uid, req.time)


class TodayRequest(BaseModel):
    books: list[dict] = Field(default_factory=list)  # [{book_id, position}]
    language: str = "en-IN"


@router.post("/today")
def today_episode(req: TodayRequest) -> dict:
    """PRD G1: the daily audio episode across the books you're reading."""
    return today.episode(req.books, req.language)


class TodayAnswer(BaseModel):
    book_id: str
    item_id: str
    answer: str = Field(min_length=1, max_length=2000)


@router.post("/today/answer")
def today_answer(req: TodayAnswer) -> dict:
    """PRD G2: grade a recall answer (Prism) and reschedule it (spaced repetition)."""
    return today.answer(req.book_id, req.item_id, req.answer)
