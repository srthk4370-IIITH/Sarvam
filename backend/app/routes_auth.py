"""Sign-in helpers. GET /auth/media-token: the short-lived token audio and image URLs carry as ?mt=."""

from fastapi import APIRouter, HTTPException, Request

from app import you

router = APIRouter()


@router.get("/auth/media-token")
def media_token(request: Request) -> dict:
    if "mt" in request.query_params:  # a media token can't mint the next one
        raise HTTPException(401, you.SIGN_IN_MESSAGE)
    return you.media_token(you.user_id(request))
