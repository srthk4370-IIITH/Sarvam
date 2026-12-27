"""Routes for the reader's memory (see app/memory.py)."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import memory, you

router = APIRouter()


class Fact(BaseModel):
    value: str = Field(min_length=1, max_length=200)
    source: Literal["settings", "asked"] = "settings"


@router.get("/memory")
def list_memory(uid: str = Depends(you.user_id)) -> dict:
    return {"facts": memory.list_facts(uid)}


@router.put("/memory/{key}")
def put_memory(key: str, body: Fact, uid: str = Depends(you.user_id)) -> dict:
    return memory.put(uid, key, body.value, body.source)


@router.delete("/memory/{fact_id}")
def delete_memory(fact_id: str, uid: str = Depends(you.user_id)) -> dict:
    if not memory.delete(uid, fact_id):
        raise HTTPException(404, "That note is already gone.")
    return {"deleted": fact_id}
