"""Pictures in a post or a reply: cleaned, made small, read by Sarvam Vision before others see them.

A picture is kept with the recordings (so account erase takes it too) and served only to a signed-in
reader who may see the post it is on. Its own mime keeps the public avatar address from serving it.
"""

from __future__ import annotations

import contextvars
import io
import logging
import time
import warnings
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response

from app import you
from app.sarvam import client as sarvam
from app.social import decent, friends, moderation, spoilers, store_social as db

log = logging.getLogger(__name__)
router = APIRouter()
User = Depends(you.user_id)

MAX_BYTES = 6 * 1024 * 1024
MAX_PIXELS = 40_000_000
SIDE = 1280
TARGET_BYTES = 200 * 1024
A_DAY = 10
ALT_CHARS = 140
MIME = "image/webp; kind=post"
PREFIX = "/social/pictures/"
READ_SECONDS = 25
BOOK_TEXT = "That picture is mostly a page of the book. Share a line of it instead."

_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="picture")


def prepare(data: bytes) -> tuple[bytes, int, int]:
    """(webp, width, height): at most 1280 px and about 200 KB, with no metadata."""
    from PIL import Image, ImageOps

    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Pictures can be 6 MB at most.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as img:
                if img.width * img.height > MAX_PIXELS:
                    raise HTTPException(413, "That picture is too large.")
                img = ImageOps.exif_transpose(img)
                clear = img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info
                img = img.convert("RGBA" if clear else "RGB")
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(413, "That picture is too large.")
    except (OSError, ValueError, SyntaxError):
        raise HTTPException(400, "Choose a JPEG, PNG or WebP picture.")
    img.info = {}
    img.thumbnail((SIDE, SIDE))
    decent.require(img)
    quality = 82
    while True:
        out = io.BytesIO()
        img.save(out, "WEBP", quality=quality)
        if out.tell() <= TARGET_BYTES or max(img.size) <= 320:
            return out.getvalue(), img.width, img.height
        if quality > 50:
            quality -= 16
        else:
            img.thumbnail((int(max(img.size) * 0.8),) * 2)


def room_today(uid: str) -> None:
    if db.count("picture_uploads", {"uid": uid, "at": {"$gt": time.time() - 86400}}) >= A_DAY:
        raise HTTPException(429, "That's ten pictures today. Try again tomorrow.")


def _words_in(webp: bytes) -> str:
    from PIL import Image

    png = io.BytesIO()
    with Image.open(io.BytesIO(webp)) as img:
        img.save(png, "PNG")
    return sarvam.parse_document(png.getvalue(), "picture.png", timeout_s=READ_SECONDS)


def read(webp: bytes, book_ids: list[str]) -> str | None:
    """The words in the picture, or None when it couldn't be checked yet. Refuses with 422."""
    from app.forum import store as forum

    try:
        job = _pool.submit(contextvars.copy_context().run, _words_in, webp)
        text = job.result(timeout=READ_SECONDS).strip()
    except Exception as e:  # away, late, out of budget: it waits, unseen, for the second look
        log.warning("Picture not read yet: %r", e)
        return None
    if forum.holds_book_text(text, book_ids):
        raise HTTPException(422, BOOK_TEXT)
    return None if moderation.require_ok(text).get("unchecked") else text


def save(uid: str, picture: tuple[bytes, int, int], item_id: str, alt: str) -> dict:
    """Keep the bytes. -> what the post or comment stores."""
    webp, width, height = picture
    pid = db.put_audio(webp, MIME, uid)
    db.put("post_pictures", {"id": pid, "item": item_id})
    db.put("picture_uploads", {"id": pid, "uid": uid, "at": time.time()})
    return {"id": pid, "w": width, "h": height, "alt": alt}


def forget(pid: str) -> None:
    db.delete_audio(pid)
    db.delete("post_pictures", pid)


def second_look(row: dict) -> bool:
    """For the moderation queue: a picture that couldn't be read when it was posted.
    True when it has been decided (shown or refused), False to try again later."""
    from app.forum import store as forum

    item = forum.get_item(row["item"])
    hit = db.get_audio((item.get("picture") or {}).get("id") or "-") if item else None
    if not hit:
        return True
    try:
        text = read(hit[0], forum.work(item["work_id"])["book_ids"])
    except HTTPException:
        forum.refuse(row["item"])
        return True
    except LookupError:
        return True
    if text is None:
        return False
    forum.release(row["item"], moderation.raise_chapter(item["work_id"], text, item["chapter"]))
    return True


@router.get(PREFIX + "{picture_id}")
def picture(picture_id: str, uid: str = User) -> Response:
    from app.forum import store as forum

    ref = db.get("post_pictures", picture_id) if picture_id.isalnum() else None
    item = forum.get_item(ref["item"]) if ref else None
    hit = db.get_audio(picture_id) if item else None
    if not hit:
        raise HTTPException(404, "No picture.")
    author = item["author_id"]
    if friends.blocked(uid, author) or (item.get("hidden") and author != uid) or (
            spoilers.is_sealed(uid, item["work_id"], item["chapter"], author)
            and not db.find("unseals", {"by": uid, "item": item["id"]})):
        raise HTTPException(403, "You can't see this picture.")
    return Response(hit[0], media_type="image/webp", headers={"Cache-Control": "private, max-age=86400",
                                                             "X-Content-Type-Options": "nosniff"})
