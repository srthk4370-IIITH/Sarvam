from fastapi import APIRouter
from pydantic import BaseModel, Field

from app import today

router = APIRouter()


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
