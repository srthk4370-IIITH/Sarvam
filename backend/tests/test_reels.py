"""Reels: community posts are sealed per viewer and the mix never runs one kind three times. No Sarvam calls."""

import json
import time

import pytest

from app import feed_reels, feed_social, store, you
from app.forum import store as forum
from app.social import friends, spoilers, store_social

SECRET = "SECRETWORD"


def _book():
    chapters = []
    for n in range(12):
        start = n * 10
        passages = [{"start": start + i, "sentences": [f"This is a plain and quite long enough sentence number {start + i} of the story."]}
                    for i in range(10)]
        chapters.append({"index": n, "title": f"Chapter {n}", "start": start, "end": start + 10, "passages": passages,
                         "pages": [list(range(10))]})
    return {"id": "abc123", "title": "T", "author": "A", "format": "txt", "total_positions": 120, "chapters": chapters}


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
    store.save_book(_book())
    at3 = 35  # a position inside chapter 3
    you.update_user("viewer", lambda u: u["books"].__setitem__(
        "abc123", {"position": at3, "max_position": at3, "last_at": time.time()}))
    work_id = spoilers.work_id_for("T", "A")

    def post(pid, chapter, flair="discussion", body="Harmless thought?"):
        return {"id": forum.code_of(work_id) + pid, "work_id": work_id, "author_id": "someone", "at": time.time(),
                "title": f"{SECRET} title" if chapter > 3 else "Open title", "body": f"{SECRET} body" if chapter > 3 else body,
                "flair": flair, "chapter": chapter, "votes": {"a": 1, "b": -1, "c": 1}}

    posts = [post("early", 1, "theory"), post("edge", 3), post("late", 10, "theory"), post("later", 11)]

    def comment(cid, post_id, chapter, text):
        return {"id": forum.code_of(work_id) + cid, "work_id": work_id, "post_id": post_id, "parent_id": None,
                "author_id": "someone", "at": time.time(), "body": text, "chapter": chapter, "votes": {}}

    comments = [comment("c1", posts[0]["id"], 2, "A fine reply."), comment("c2", posts[0]["id"], 10, f"{SECRET} reply"),
                comment("c3", posts[2]["id"], 10, f"{SECRET} under a sealed post")]
    # written the old way, one document per work: it is moved on first read
    store.write_shared(forum.KIND, forum.code_of(work_id), {
        "work_id": work_id, "members": [], "posts": {p["id"]: p for p in posts},
        "comments": {c["id"]: c for c in comments}})
    return work_id


def all_reels(uid):
    found, cursor = [], 0
    while cursor is not None:
        page = feed_social.reels(uid, cursor)
        found += page["reels"]
        cursor = page["next"]
    return found


def test_nothing_from_ahead_reaches_the_viewer(world):
    reels = all_reels("viewer")
    assert SECRET not in json.dumps(reels)
    sealed = [r for r in reels if r.get("sealed") and "post_id" in r]
    assert [r["chapter"] for r in sealed] == [10, 11]
    assert not any({"title", "text", "flair", "replies", "score"} & r.keys() for r in sealed)


def test_open_posts_carry_readable_replies_and_a_poll(world):
    early = next(r for r in all_reels("viewer") if r.get("post_id", "").endswith("early"))
    assert early["kind"] == "theory" and early["poll"] == {"up": 2, "down": 1} and early["your_chapter"] == 3
    assert [c["text"] for c in early["replies"]] == ["A fine reply."]
    assert early["sealed_replies"] == 1 and early["comments"] == 2


def test_protection_off_opens_them(world):
    spoilers.save_settings("viewer", works_off=[world])
    reels = all_reels("viewer")
    assert SECRET in json.dumps(reels) and not any(r.get("sealed") for r in reels)


def test_someone_without_the_book_sees_nothing_of_it(world):
    assert all_reels("stranger") == []


def test_never_three_of_a_kind_while_another_is_left(world):
    reels = all_reels("viewer")
    kinds = [feed_reels._family(r) for r in reels]
    assert len(reels) >= feed_reels.MAX_RUN + 1 and {"quote", "theory", "discussion", "sealed"} <= set(kinds)
    assert not any(len(set(kinds[i:i + 3])) == 1 for i in range(len(kinds) - 2))


def test_mix_still_fills_a_page_from_one_kind():
    lines = [{"id": str(i), "kind": "quote"} for i in range(12)]
    assert len(feed_reels.mix({"own": lines}, 8)) == 8
    assert len(feed_reels.mix({"own": lines[:3]}, 8)) == 3
