"""Profile pictures: re-encoded to a 256 px square WebP with every bit of metadata left behind."""

from __future__ import annotations

import io
import warnings

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import Response

from app import you
from app.social import decent, moderation, profiles, store_social as db

router = APIRouter()
User = Depends(you.user_id)

MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 40_000_000
SIZE = 256
PREFIX = "/social/avatars/"
moderation.LIMITS.setdefault("avatar", 10)


def square(data: bytes) -> bytes:
    from PIL import Image, ImageOps

    bad = HTTPException(400, "Choose a JPEG, PNG or WebP picture.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            # the type comes from the bytes: only these three decoders are tried
            with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as img:
                if img.width * img.height > MAX_PIXELS:
                    raise HTTPException(413, "That picture is too large.")
                img = ImageOps.exif_transpose(img)
                clear = img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info
                img = ImageOps.fit(img.convert("RGBA" if clear else "RGB"), (SIZE, SIZE))
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(413, "That picture is too large.")
    except (OSError, ValueError, SyntaxError):
        raise bad
    decent.require(img)
    img.info = {}  # exif, colour profile, comments: none of it is written
    out = io.BytesIO()
    img.save(out, "WEBP", quality=85)
    return out.getvalue()


def _forget(url: str | None) -> None:
    if url and url.startswith(PREFIX):
        db.delete_audio(url[len(PREFIX):])


def _set(uid: str, url: str | None) -> None:
    with db.lock():
        p = profiles.require_handle(uid)
        _forget(p.get("avatar_url"))
        db.put("profiles", {**p, "avatar_url": url})


@router.post("/social/me/avatar", dependencies=[Depends(you.require_verified)])
def upload(file: UploadFile, uid: str = User) -> dict:
    profiles.require_handle(uid)
    moderation.require_sharing(uid)
    moderation.rate_limit(uid, "avatar")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Pictures can be 5 MB at most.")
    url = PREFIX + db.put_audio(square(data), "image/webp", uid)  # kept and erased like a recording
    _set(uid, url)
    return {"avatar_url": url}


@router.delete("/social/me/avatar")
def remove(uid: str = User) -> dict:
    _set(uid, None)
    return {"ok": True}


@router.get("/social/avatars/{avatar_id}")
def picture(avatar_id: str) -> Response:
    hit = db.get_audio(avatar_id)
    if not hit or hit[1] != "image/webp":
        raise HTTPException(404, "No picture.")
    return Response(hit[0], media_type="image/webp", headers={
        "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})
