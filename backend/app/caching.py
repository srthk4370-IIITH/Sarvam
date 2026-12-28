"""What makes replies small and repeat visits cheap: gzip for JSON, ETags and Cache-Control.

Every GET that doesn't say otherwise is `private, no-cache` and varies by the signed-in reader, so no
cache can hand one reader's reply to another.
"""

from __future__ import annotations

import gzip
import hashlib
import json

from fastapi import Request, Response
from starlette.datastructures import Headers, MutableHeaders

BOOK = "private, max-age=60"  # book text can be corrected, so briefly; then an ETag check
PUBLIC = "public, max-age=3600, stale-while-revalidate=86400"
VARY = "Authorization, X-User"
MIN_BYTES = 1024
MAX_BYTES = 1 << 20  # past this it is audio in base64: not worth the processor time


def tagged(request: Request, data, cache: str, headers: dict | None = None) -> Response:
    """`data` as JSON with an ETag, or an empty 304 when the caller already holds exactly this."""
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
    tag = f'W/"{hashlib.sha1(body).hexdigest()[:20]}"'
    headers = {"ETag": tag, "Cache-Control": cache, "Vary": VARY, **(headers or {})}
    if tag in (t.strip() for t in request.headers.get("if-none-match", "").split(",")):
        return Response(status_code=304, headers=headers)
    return Response(body, media_type="application/json", headers=headers)


class Gzip:
    """Compresses a JSON reply that arrives whole. Streamed replies and audio pass through untouched
    (Starlette's GZipMiddleware would hold a stream back until its buffer filled)."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        zipped = "gzip" in Headers(scope=scope).get("accept-encoding", "")
        start = None

        async def out(message):
            nonlocal start
            if message["type"] == "http.response.start":
                start = message
                headers = MutableHeaders(scope=message)
                if scope["method"] == "GET" and "cache-control" not in headers:
                    headers["Cache-Control"] = "private, no-cache"
                    headers.add_vary_header(VARY)
                return
            if start is None:
                return await send(message)
            headers = MutableHeaders(scope=start)
            body = message.get("body", b"")
            if (zipped and not message.get("more_body") and MIN_BYTES <= len(body) <= MAX_BYTES
                    and headers.get("content-type", "").startswith("application/json")
                    and "content-encoding" not in headers):
                body = gzip.compress(body, compresslevel=5)
                headers["Content-Encoding"] = "gzip"
                headers["Content-Length"] = str(len(body))
                headers.add_vary_header("Accept-Encoding")
                message = {**message, "body": body}
            await send(start)
            start = None
            await send(message)

        await self.app(scope, receive, out)
