"""/ws: live messages, typing and friend events. In-process (one server machine)."""

from __future__ import annotations

import asyncio
import json
import logging
import threading

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool

from app import you

log = logging.getLogger(__name__)
router = APIRouter()

_conns: dict[str, dict[WebSocket, asyncio.AbstractEventLoop]] = {}
_guard = threading.Lock()
MAX_PER_USER = 8


def online(uid: str) -> bool:
    return bool(_conns.get(uid))


async def _send(sock: WebSocket, event: dict) -> None:
    try:
        await sock.send_json(event)
    except Exception:  # the socket closed under us; the receive loop cleans up
        pass


def publish(uid: str, event: dict) -> None:
    """Send to every open tab of a user. Safe to call from worker threads."""
    with _guard:
        targets = list((_conns.get(uid) or {}).items())
    for sock, loop in targets:
        try:
            asyncio.run_coroutine_threadsafe(_send(sock, event), loop)
        except RuntimeError:  # loop shutting down
            pass


def _identify(user: str | None, token: str | None, key: str | None = None) -> str | None:
    if token and you.firebase_enabled():
        try:
            claims = you._verify_firebase(token)
        except Exception:
            return None
        return "fb_" + "".join(c for c in claims.get("uid", "") if c.isalnum() or c in "_-")[:40]
    if user and you._SAFE_ID.match(user) and not user.startswith("fb_"):
        if user.startswith("guest-"):
            return user if you.guest_key_ok(user, key) else None
        if not you.firebase_enabled():
            return user
    return None


@router.websocket("/ws")
async def socket(ws: WebSocket, user: str | None = None, token: str | None = None, key: str | None = None) -> None:
    uid = await run_in_threadpool(_identify, user, token, key)
    await ws.accept()
    if not uid:
        await ws.close(code=4401)
        return
    with _guard:
        mine = _conns.setdefault(uid, {})
        full = len(mine) >= MAX_PER_USER
        if not full:
            mine[ws] = asyncio.get_running_loop()
    if full:
        await ws.close(code=4429)
        return
    try:
        while True:
            try:
                event = json.loads(await ws.receive_text())
                kind = event.get("type")
            except (json.JSONDecodeError, AttributeError, KeyError):
                continue
            if kind == "ping":
                await _send(ws, {"type": "pong"})
            elif kind == "typing":
                from app.social import chats

                await run_in_threadpool(chats.typing, uid, str(event.get("chat_id") or ""))
    except WebSocketDisconnect:
        pass
    finally:
        with _guard:
            _conns.get(uid, {}).pop(ws, None)
            if not _conns.get(uid):
                _conns.pop(uid, None)
