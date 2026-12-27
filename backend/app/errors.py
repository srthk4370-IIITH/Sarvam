"""Friendly errors: the reader never sees raw model errors; the detail is logged."""

from __future__ import annotations

import logging

from fastapi import HTTPException

from app.sarvam import client as sarvam

FRIENDLY = "Couldn't prepare this. Try again in a moment."
CREDITS = "Sarvam credits have run out."


def friendly_502(e: Exception) -> HTTPException:
    """The exception to raise when a Sarvam call failed (402 keeps the credits message)."""
    if isinstance(e, sarvam.CreditsExhausted):
        return HTTPException(402, CREDITS)
    logging.error("Sarvam call failed: %s", e)
    return HTTPException(502, FRIENDLY)
