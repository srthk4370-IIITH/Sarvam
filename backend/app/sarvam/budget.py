"""Credit protection: every Sarvam call that misses the cache is charged to the reader who caused it.

Cached results are free, so a warmed demo costs nothing. Without this, a scripted sign-up loop on the
public site could spend the team's whole Sarvam balance in minutes (read-aloud, export, brain wake, STT).

Units are rough credit weights. A reader gets READER_HOURLY units an hour and READER_DAILY a day; the
whole server stops new calls at SARVAM_DAILY_BUDGET units a day (a kill switch, env-tunable).
Background work with no signed-in reader (ingest jobs, warm-up scripts) counts only toward the server cap.
"""

from __future__ import annotations

import os
import threading
import time

COST = {"chat": 1.0, "prism": 0.3, "tts": 0.2, "stt": 1.0, "vision": 4.0, "embed": 0.2, "translate": 0.5,
        "register": 0.5, "clone": 1.0, "voice": 2.0}
READER_HOURLY = float(os.getenv("SARVAM_READER_HOURLY", "300"))
READER_DAILY = float(os.getenv("SARVAM_READER_DAILY", "1200"))
SERVER_DAILY = float(os.getenv("SARVAM_DAILY_BUDGET", "20000"))

_lock = threading.Lock()
_spent: dict[str, list[tuple[float, float]]] = {}  # uid -> [(time, units)] within the last day
_server: list[tuple[float, float]] = []


class OverBudget(Exception):
    """Raised before the call is made. `who` is "reader" or "server"."""

    def __init__(self, who: str):
        super().__init__(who)
        self.who = who


def _trim(rows: list[tuple[float, float]], now: float) -> list[tuple[float, float]]:
    return [r for r in rows if now - r[0] < 86400]


# Demo readers (no account): a smaller share each, and all of them together have a daily pool, so a flood of
# demo sessions can't spend what signed-in readers need.
DEMO_HOURLY = float(os.getenv("SARVAM_DEMO_HOURLY", "80"))
DEMO_DAILY = float(os.getenv("SARVAM_DEMO_DAILY", "150"))
DEMO_POOL_DAILY = float(os.getenv("SARVAM_DEMO_POOL_DAILY", "4000"))
_demo_pool: list[tuple[float, float]] = []


def charge(kind: str, uid: str | None) -> None:
    units = COST.get(kind, 1.0)
    now = time.time()
    demo = bool(uid) and uid.startswith("demo_")
    with _lock:
        global _server, _demo_pool
        _server = _trim(_server, now)
        if sum(u for _, u in _server) + units > SERVER_DAILY:
            raise OverBudget("server")
        if demo:
            _demo_pool = _trim(_demo_pool, now)
            if sum(u for _, u in _demo_pool) + units > DEMO_POOL_DAILY:
                raise OverBudget("demo")
        if uid:
            rows = _trim(_spent.get(uid, []), now)
            hour = sum(u for t, u in rows if now - t < 3600)
            day = sum(u for _, u in rows)
            if hour + units > (DEMO_HOURLY if demo else READER_HOURLY) or day + units > (DEMO_DAILY if demo else READER_DAILY):
                _spent[uid] = rows
                raise OverBudget("reader")
            _spent[uid] = [*rows, (now, units)]
        if demo:
            _demo_pool.append((now, units))
        _server.append((now, units))


def spent(uid: str) -> float:
    with _lock:
        return sum(u for _, u in _trim(_spent.get(uid, []), time.time()))


def reset() -> None:
    with _lock:
        _spent.clear()
        _server.clear()
        _demo_pool.clear()
