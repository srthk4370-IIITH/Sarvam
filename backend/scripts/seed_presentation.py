"""Fill one account so every feature has something to show in a live presentation (sid/demo branch).

    uv run python scripts/seed_presentation.py                  the most recently active signed-in account
    uv run python scripts/seed_presentation.py --uid fb_XXXX    a chosen account
    uv run python scripts/seed_presentation.py --warm           also cache Chapter VI's cast audio and the script's questions
    uv run python scripts/seed_presentation.py --restore DIR    put the account back as it was before seeding

What it fills, all through the app's own API (so the records are exactly what the app writes):
- Pride and Prejudice open at Chapter VI (Darcy, Bingley and the Lucases are met; the Story map is built that far),
  Meditations started, so "Find echoes" has two books.
- 12 days of reading, streak on.
- Pinned questions (one about the ending, which stays pinned), a sealed prediction, a relationship forecast,
  kept words, a voice-journal line, what the room remembers about you.
- Reader-model events, so "How it reads you" shows real adaptations.
- Two sample readers (@meera_reads, @arjun_reads): Meera is a friend who shared a line with you and messaged you;
  Arjun's friend request is waiting in the bell.
- The labelled sample discussions in the Pride and Prejudice community (scripts/seed_forum_demo.py).

Seeding calls no Sarvam model, so it costs no credits. --warm does (about 3 pages of cast audio and 9 asks, once;
re-running is free because both are cached). The account's files are backed up first under
data/seed_backups/<time>/ (JSON store). Run it with the server stopped or running; no restart needed.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["ALLOW_DEV_USER"] = "1"  # this process only: lets the script act as the account, through the real routes

from fastapi.testclient import TestClient  # noqa: E402

from app import you  # noqa: E402
from app.main import app  # noqa: E402

DATA = ROOT / "data"
PP = "bcb6f082a4dd"  # Pride and Prejudice
MED = "68851064e56a"  # Meditations
CH6 = 700  # a few paragraphs into Chapter VI (starts at 684)
IST = timezone(timedelta(hours=5, minutes=30))
FRIENDS = {"sample_meera": ("meera_reads", "Meera"), "sample_arjun": ("arjun_reads", "Arjun")}


def latest_account() -> str:
    users = sorted((DATA / "users").glob("fb_*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not users:
        sys.exit("No signed-in account found. Sign in once on http://localhost:3000, then run this again.")
    return users[0].stem


def backup(uid: str) -> Path:
    out = DATA / "seed_backups" / time.strftime("%Y%m%d-%H%M%S")
    (out / "books").mkdir(parents=True)
    (out / "users").mkdir()
    for f in (DATA / "users").glob(f"{uid}.json"):
        shutil.copy2(f, out / "users" / f.name)
    for f in (DATA / "books").glob(f"*~{uid}.json"):
        shutil.copy2(f, out / "books" / f.name)
    (out / "uid").write_text(uid)
    return out


def restore(src: Path) -> None:
    uid = (src / "uid").read_text().strip()
    for f in (DATA / "books").glob(f"*~{uid}.json"):
        f.unlink()
    for sub in ("users", "books"):
        for f in (src / sub).glob("*.json"):
            shutil.copy2(f, DATA / sub / f.name)
    print(f"Restored {uid} from {src}. Shared records (friends, lines, chats, forum) were left as they are.")


def sentence(at: int) -> str:
    """The book's own sentence at a position, so a shared line is real text."""
    book = json.loads((DATA / "books" / f"{PP}.json").read_text())
    for ch in book["chapters"]:
        for p in ch["passages"]:
            if p["start"] <= at < p["start"] + len(p["sentences"]):
                return p["sentences"][at - p["start"]]
    raise SystemExit(f"No sentence at {at}")


class As:
    """Requests made as one account."""

    def __init__(self, client: TestClient, uid: str):
        self.c, self.h = client, {"X-User": uid}

    def __call__(self, method: str, path: str, body=None, ok=(200, 201), form: dict | None = None):
        r = self.c.request(method, path, json=body, data=form, headers=self.h)
        if r.status_code not in ok:
            print(f"  ! {method} {path} -> {r.status_code} {r.text[:160]}")
            return None
        return r.json() if r.content else None


def seed(uid: str, force: bool = False) -> None:
    if you.load_user(uid).get("seeded_presentation") and not force:
        print(f"{uid} is already seeded (pins and messages would be doubled). Pass --force to add them again.")
        return
    c = TestClient(app)
    me = As(c, uid)
    step = lambda s: print(f"- {s}")  # noqa: E731

    step("books and place in the story")
    me("POST", "/you/progress", {"book_id": PP, "position": CH6, "seconds": 2400})
    me("POST", f"/books/{PP}/session", {"position": CH6, "event": "start"})
    me("POST", "/you/progress", {"book_id": MED, "position": 40, "seconds": 600})
    me("POST", "/you/progress", {"book_id": PP, "position": CH6, "seconds": 60})  # P&P is the latest book

    step("12 days of reading and a streak")
    me("PUT", "/you/streak", {"on": True})
    today = datetime.now(IST).date()

    def days(u: dict) -> dict:
        u.setdefault("days", {})
        for k in range(12):
            d = (today - timedelta(days=k)).isoformat()
            u["days"].setdefault(d, {"seconds": 900 + 120 * (k % 4), "pages": 6 + k % 5, "books": [PP]})
        st = u.setdefault("streak", {})
        st["opt_in"] = True
        st["since"] = min(st.get("since") or "9999", (today - timedelta(days=11)).isoformat())
        return u

    you.update_user(uid, days)

    step("pinned questions, a sealed prediction, a forecast")
    for q, at in [("Why does Mr. Darcy refuse to dance with Elizabeth?", 470), ("Will Jane and Mr. Bingley end up together?", 640),
                  ("Does Elizabeth marry Mr. Darcy?", 690)]:
        me("POST", f"/books/{PP}/pins", {"question": q, "position": at})
    me("POST", f"/books/{PP}/envelopes", {"question": "Will Mr. Darcy change his mind about Elizabeth?",
                                          "guess": "Yes. He's already watching her more than he admits.", "confidence": 0.7, "position": 695})
    me("POST", f"/books/{PP}/fiction/relations/forecast", {"a": "Elizabeth Bennet", "b": "Mr. Darcy", "forecast": "storm",
                                                           "confidence": 0.8, "position": 698, "chapters_ahead": 10})

    step("kept words and a journal line")
    for w, m, at in [("circumspection", "caution; thinking before you act", 395), ("amiable", "friendly and pleasant", 460),
                     ("entailed", "the estate must pass to a male heir", 300)]:
        me("POST", f"/books/{PP}/fiction/words", {"word": w, "meaning": m, "position": at})
        me("POST", "/you/words", {"word": w, "book_id": PP, "meaning": m})
    me("POST", f"/books/{PP}/journal", form={"position": "690", "language": "en-IN",
                                             "text": "Charlotte thinks Jane should show Bingley more. Lizzy disagrees. I think Charlotte is right."})

    step("what the room remembers")
    for k, v in [("reading_time", "on the metro, evenings"), ("goal", "finish one classic a month"),
                 ("favourite_genre", "classics with sharp dialogue"), ("talk_language", "hi-IN"), ("city", "Hyderabad")]:
        me("PUT", f"/memory/{k}", {"value": v, "source": "settings"})

    step("how it reads you (reader-model events)")
    ev = [("ask", 470, {"text": "Why is Mr. Darcy so proud?"}), ("talk", 520, {"text": "Mr. Bennet, why do you tease your wife?", "character": "Mr. Bennet"}),
          ("word_lookup", 395, {"text": "circumspection"}), ("ask", 560, {"text": "What does Elizabeth think of Darcy now?"}),
          ("pin", 640, {"text": "Will Jane and Mr. Bingley end up together?"}), ("ask", 650, {"text": "Who are the Lucases?"}),
          ("linger", 690, {}), ("ask", 699, {"text": "Is Charlotte right about Jane?"})]
    me("POST", f"/books/{PP}/reader/events", {"events": [{"type": t, "at_position": p, "data": d} for t, p, d in ev]})

    step("sample readers: a friend, a line, a message, a request")
    mine = (me("GET", "/social/me") or {}).get("handle")
    if not mine:
        mine = "sid_reads"
        me("PATCH", "/social/me", {"handle": mine})
    for fid, (handle, name) in FRIENDS.items():
        f = As(c, fid)
        f("PATCH", "/you/profile", {"name": name, "onboarded": True})
        f("PATCH", "/social/me", {"handle": handle})
        f("POST", "/you/progress", {"book_id": PP, "position": 1000 if fid == "sample_meera" else 520, "seconds": 1800})
    meera, arjun = As(c, "sample_meera"), As(c, "sample_arjun")
    meera("POST", "/social/friends/request", {"handle": mine}, ok=(200, 201, 400, 409))
    me("POST", "/social/friends/respond", {"handle": "meera_reads", "accept": True}, ok=(200, 201, 400, 409))
    arjun("POST", "/social/friends/request", {"handle": mine}, ok=(200, 201, 400, 409))  # left waiting: shows in the bell
    line = 470
    meera("POST", "/social/lines", {"book_id": PP, "position": line, "text": sentence(line), "chapter": 3,
                                     "note": "Darcy at the ball. I laughed out loud.", "to": [mine]})
    chat = meera("POST", "/social/chats/dm", {"handle": mine})
    if chat and chat.get("id"):
        meera("POST", f"/social/chats/{chat['id']}/messages", {"text": "Where are you in P&P? I just met Mr. Collins and I can't stop laughing."})
        me("POST", f"/social/chats/{chat['id']}/messages", {"text": "Chapter VI! No spoilers please 😅"})

    step("sample discussions in the community")
    subprocess.run([sys.executable, str(ROOT / "scripts" / "seed_forum_demo.py")], cwd=ROOT, check=False)
    you.update_user(uid, lambda u: u.update(seeded_presentation=time.time()))
    print(f"\nDone: {uid} is ready. Reload the site (or sign out and in) to see it.")


ASKS = ["Why does Charlotte think Jane should show Bingley more affection?",
        "What does Elizabeth think of Charlotte's advice?",
        "Does Elizabeth marry Mr. Darcy?"]  # the wall: comes back pinned, not answered


def warm(uid: str) -> None:
    """Cache what the script plays live, at the spots the presenter stands on (Chapter VI, pages 1 to 3)."""
    from app import cast, companion, store, user_state

    book = store.get_book(PP)
    ch = book["chapters"][6]
    for page in range(min(3, len(ch["pages"]))):
        t0 = time.time()
        cast.cast_audio(PP, 6, page, "en-IN", 1.0)
        last = ch["passages"][ch["pages"][page][-1]]
        at = last["start"] + len(last["sentences"]) - 1
        print(f"- cast audio, page {page + 1}: {time.time() - t0:.1f}s")
        for q in ASKS:
            with user_state.as_user(uid):
                t0 = time.time()
                r = companion.ask(PP, q, at, "companion", "en-IN")
            print(f"  ask [{r.get('kind', '?'):7}] {time.time() - t0:5.1f}s  {q}")


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--uid")
    a.add_argument("--restore", type=Path)
    a.add_argument("--warm", action="store_true")
    a.add_argument("--force", action="store_true")
    o = a.parse_args()
    if o.restore:
        return restore(o.restore)
    uid = o.uid or latest_account()
    if os.getenv("MONGODB_URI"):
        print("MONGODB_URI is set: writing to that database, with no file backup.")
    else:
        print(f"Backed up {uid} to {backup(uid)}")
    seed(uid, o.force)
    if o.warm:
        warm(uid)


if __name__ == "__main__":
    main()
