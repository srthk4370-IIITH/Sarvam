"""The book page and its spoiler-free reviews (PRD 7.15, FY4)."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from app import reviews, you

router = APIRouter()
User = Depends(you.user_id)
# Email accounts must be verified before others see what they write (you.require_verified, from the accounts package).
Verified = [Depends(you.require_verified)] if hasattr(you, "require_verified") else []


class Review(BaseModel):
    rating: int = Field(ge=1, le=5)
    text: str = Field(min_length=20, max_length=2000)

    @field_validator("text", mode="before")
    @classmethod
    def trim(cls, v):
        return v.strip() if isinstance(v, str) else v


@router.get("/book-page/shelf/{book_id}")
def shelf_book_page(book_id: str, uid: str = User) -> dict:
    return reviews.page_for_shelf(book_id)


@router.get("/book-page/{gutenberg_id}")
def catalogue_book_page(gutenberg_id: str, uid: str = User) -> dict:
    if not (gutenberg_id.isdigit() and len(gutenberg_id) < 10):
        raise HTTPException(404, "Book not found.")
    return reviews.page_for_catalogue(int(gutenberg_id))


@router.get("/works/{work_id}/reviews")
def list_reviews(work_id: str, sort: Literal["newest", "helpful"] = "newest", uid: str = User) -> dict:
    return reviews.listing(work_id, uid, sort)


@router.post("/works/{work_id}/reviews", dependencies=[Depends(you.require_verified)])
def post_review(work_id: str, body: Review, uid: str = User) -> dict:
    return reviews.write(work_id, uid, body.rating, body.text)


@router.delete("/works/{work_id}/reviews")
def delete_review(work_id: str, uid: str = User) -> dict:
    reviews.remove(work_id, uid)
    return {"ok": True}


@router.post("/reviews/{review_id}/helpful", dependencies=[Depends(you.require_verified)])
def helpful(review_id: str, uid: str = User) -> dict:
    return reviews.toggle_helpful(review_id, uid)
