"""Reels: books the reader hasn't opened, what others made of them, and a few cards from their own rooms,
sealed per viewer. No Sarvam calls."""

import json
import time

import pytest

from app import access, feed_social, store, you
from app.forum import store as forum
from app.social import friends, spoilers, store_social

SECRET = "SECRETWORD"


def _book(book_id="abc123", title="T", chapters=12, **extra):
    found = []
    for n in range(chapters):
        start = n * 10
        passages = [{"start": start + i, "sentences": [
            f"This is a plain and quite long enough sentence number {start + i} of the story called {title}."
            if n == 0 else f"{SECRET} is said only after the first chapter, in sentence number {start + i} of it."]}
            for i in range(10)]
        found.append({"index": n, "title": f"Chapter {n}", "start": start, "end": start + 10, "passages": passages,
                      "pages": [list(range(10))]})
    return {"id": book_id, "title": title, "author": "A", "format": "txt", "total_positions": chapters * 10,
            "chapters": found, **extra}


@pytest.fixture
def world(tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(store_social, "DIR", tmp_path / "social")
    monkeypatch.setattr(you, "USERS_DIR", tmp_path / "users")
    monkeypatch.setattr(forum, "_catalog", (0.0, {}))
    monkeypatch.setattr(forum, "_moved", set())
    monkeypatch.setattr(friends, "hidden", lambda uid: set())
    monkeypatch.setattr(feed_social, "_openings", {})
    store.save_book(_book())
    for n in range(1, 4):
        store.save_book(_book(f"new{n}", f"New {n}", public=True))
    store.save_book(_book("mine1", "Someone's upload", owner="someone"))
    at3 = 35  # a position inside chapter 3
    you.update_user("viewer", lambda u: u["books"].__setitem__(
        "abc123", {"position": at3, "max_position": at3, "last_at": time.time()}))
    work_id = spoilers.work_id_for("T", "A")

    def post(pid, chapter, flair="discussion"):
        return {"id": forum.code_of(work_id) + pid, "work_id": work_id, "author_id": "someone", "at": time.time(),
                "title": f"{SECRET} title" if chapter > 3 else "Open title",
                "body": f"{SECRET} body" if chapter > 3 else "Harmless thought?",
                "flair": flair, "chapter": chapter, "votes": {"a": 1, "b": -1, "c": 1}}

    posts = [post("early", 1, "theory"), post("edge", 3), post("late", 10, "theory"), post("later", 11)]

    def comment(cid, post_id, chapter, text):
        return {"id": forum.code_of(work_id) + cid, "work_id": work_id, "post_id": post_id, "parent_id": None,
                "author_id": "someone", "at": time.time(), "body": text, "chapter": chapter, "votes": {}}

    comments = [comment("c1", posts[0]["id"], 2, "A fine reply."), comment("c2", posts[0]["id"], 10, f"{SECRET} reply")]
    store.write_shared(forum.KIND, forum.code_of(work_id), {
        "work_id": work_id, "members": [], "posts": {p["id"]: p for p in posts},
        "comments": {c["id"]: c for c in comments}})
    other = spoilers.work_id_for("New 1", "A")
    for rid, uid in (("r1", "someone"), ("r2", "viewer")):
        store_social.put("reviews", {"id": rid, "work_id": other, "uid": uid, "rating": 5, "at": time.time(),
                                     "text": "Worth every page.", "helpful": []})
    return work_id


def one_round(uid):
    """Every card of the first round."""
    page = feed_social.reels(uid)
    found, cursor = page["reels"], page["next"]
    since = cursor.split(":")[0]
    while cursor and cursor.split(":")[0] == since:
        page = feed_social.reels(uid, cursor)
        found, cursor = found + page["reels"], page["next"]
    return found


def test_only_first_chapters_of_books_not_opened(world):
    reels = one_round("viewer")
    openings = [r for r in reels if r["kind"] == "opening"]
    assert {r["book_id"] for r in openings} == {"new1", "new2", "new3"}  # not the one being read, nor a private one
    assert len(openings) == 9 and all(r["chapter"] == 0 and r["position"] < 10 for r in openings)
    assert openings[0]["position"] == 0
    assert SECRET not in json.dumps(reels)
    assert [r["id"] for r in reels if r["kind"] == "review"] == ["review:r1"]  # their own review is left out


def test_one_card_in_four_is_from_a_room_and_sealed_ones_say_nothing(world):
    reels = one_round("viewer")
    rooms = [r for r in reels if r["kind"] in ("theory", "discussion")]
    assert rooms and len(rooms) <= len(reels) // 4
    assert all("post_id" not in r for r in reels[:3])
    sealed = [r for r in rooms if r.get("sealed")]
    assert not any({"title", "text", "flair", "replies", "score"} & r.keys() for r in sealed)


def test_seen_cards_stay_away_while_there_is_anything_else(world):
    first = feed_social.reels("viewer")
    seen = [r["id"] for r in first["reels"]]
    feed_social.mark_seen("viewer", seen)
    again = {r["id"] for r in one_round("viewer")}
    assert again and not again & set(seen)
    feed_social.mark_seen("viewer", list(again))
    assert feed_social.reels("viewer")["reels"]  # all seen: they come round again


def test_marks_made_during_a_round_do_not_move_the_pages(world):
    whole = [r["id"] for r in one_round("viewer")]
    page = feed_social.reels("viewer")
    since = page["next"].split(":")[0]
    feed_social.mark_seen("viewer", [r["id"] for r in page["reels"]])
    rest = feed_social.reels("viewer", page["next"])["reels"]
    assert rest and len({r["id"] for r in page["reels"] + rest}) == len(page["reels"] + rest)
    assert since and len(rest) <= len(whole) - len(page["reels"])


def test_demo_readers_get_no_reels(world):
    assert feed_social.reels("demo_someone") == {"reels": [], "next": None}


def test_opening_lines_may_be_heard_and_nothing_further(world, monkeypatch):
    spoken = []
    monkeypatch.setattr(feed_social.sarvam, "speak_one", lambda text, language, voice: spoken.append(text) or "")
    monkeypatch.setattr(feed_social.cast, "narrator_voice", lambda *a: "narrator")
    feed_social.reel_audio("viewer", "new1", 0)
    assert "New 1" in spoken[0]
    with pytest.raises(LookupError):
        feed_social.reel_audio("viewer", "new1", 50)
    with pytest.raises(KeyError):
        feed_social.reel_audio("viewer", "mine1", 0)


def test_a_reader_who_has_had_every_shared_book_still_gets_reels(world):
    for n in range(1, 4):
        you.update_user("viewer", lambda u: u["books"].__setitem__(f"new{n}", {"position": 0, "max_position": 0}))
    openings = [r for r in one_round("viewer") if r["kind"] == "opening"]
    assert {r["book_id"] for r in openings} == {"new1", "new2", "new3"}


def test_a_classic_saved_without_the_public_mark_is_in_reels(world, monkeypatch):
    store.save_book(_book("seed1", "Meditations"))
    monkeypatch.setattr(access, "_known_classic", lambda b: b.get("title") == "Meditations")
    assert "seed1" in {r.get("book_id") for r in one_round("viewer")}
