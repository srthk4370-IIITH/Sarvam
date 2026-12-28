"""Community storage, pages, people search and moderation, on both backends. No Sarvam calls."""

import json
import threading
import time
from pathlib import Path

import mongomock
import pytest
from fastapi import HTTPException

from app import indexes, store, you
from app.forum import chapter_check
from app.forum import store as forum
from app.social import chats, friends, moderation, profiles, spoilers, store_social as db
from app.store_mongo import MongoBackend

HDR = {u: {"X-User": u} for u in ("fb_ann", "fb_bob", "fb_cat")}


def _book():
    chapters = [{"index": n, "title": f"Chapter {n}", "start": n * 10, "end": n * 10 + 10, "pages": [[0]],
                 "passages": [{"start": n * 10, "sentences": [f"A plain sentence in chapter {n}."] * 10}]}
                for n in range(12)]
    return {"id": "abc123", "title": "T", "author": "A", "format": "txt", "total_positions": 120, "chapters": chapters}


@pytest.fixture(params=["json", "mongo"])
def world(request, tmp_path, monkeypatch, client):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend() if request.param == "json"
                        else MongoBackend(mongomock.MongoClient().db))
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(you, "USERS_DIR", tmp_path / "users")
    monkeypatch.setattr(forum, "_catalog", (0.0, {}))
    monkeypatch.setattr(forum, "_moved", set())
    monkeypatch.setattr(moderation, "_hits", {})
    monkeypatch.setattr(moderation, "_verdicts", {})
    monkeypatch.setattr(moderation, "judge", lambda text: "nasty" not in text)
    monkeypatch.setattr(moderation, "kick", lambda: None)
    monkeypatch.setattr(chapter_check, "furthest_chapter", lambda work_id, text: 0)
    store.save_book(_book())
    for uid, handle in (("fb_ann", "ann"), ("fb_bob", "bob"), ("fb_cat", "cat")):
        profiles.patch(uid, {"handle": handle, "display_name": f"{handle.title()} Reader"})
        forum.reader_opened(uid, "abc123")
    return spoilers.work_id_for("T", "A")


def post(client, who, work_id, body="A thought about the start.", chapter=0):
    r = client.post("/forum/posts", json={"work_id": work_id, "title": "Title", "body": body, "chapter": chapter},
                    headers=HDR[who])
    assert r.status_code == 200, r.text
    return r.json()


def listed(client, who, work_id, **params):
    return client.get(f"/forum/works/{work_id}/posts", params=params, headers=HDR[who]).json()


@pytest.mark.parametrize("sort", ["new", "hot", "top"])
def test_pages_do_not_overlap_when_a_post_arrives(world, client, sort):
    ids = [post(client, "fb_ann", world, f"Thought {i}.")["id"] for i in range(10)]
    moderation._hits.clear()
    ids += [post(client, "fb_bob", world, f"Thought {i}.")["id"] for i in range(10)]
    ids += [post(client, "fb_cat", world, f"Thought {i}.")["id"] for i in range(5)]
    first = listed(client, "fb_ann", world, sort=sort)
    assert len(first["posts"]) == 20 and first["next"]
    post(client, "fb_cat", world, "Late arrival.")
    second = listed(client, "fb_ann", world, sort=sort, cursor=first["next"])
    seen = [p["id"] for p in first["posts"] + second["posts"]]
    assert len(seen) == len(set(seen)) and set(ids) <= set(seen) and second["next"] is None
    assert client.get(f"/forum/works/{world}/posts", params={"cursor": "zzz"}, headers=HDR["fb_ann"]).status_code == 400


def test_comment_pages_keep_replies_with_their_parent(world, client):
    p = post(client, "fb_ann", world)
    url = f"/forum/posts/{p['id']}/comments"
    roots = [client.post(url, json={"body": f"Root {i}"}, headers=HDR["fb_bob"]).json() for i in range(23)]
    reply = client.post(url, json={"body": "Reply", "parent_id": roots[0]["id"]}, headers=HDR["fb_ann"]).json()
    client.post(url, json={"body": "Deeper", "parent_id": reply["id"]}, headers=HDR["fb_cat"])
    first = client.get(f"/forum/posts/{p['id']}", headers=HDR["fb_ann"]).json()
    assert len(first["comments"]) == 20 and first["post"]["comments"] == 25
    assert first["comments"][0]["children"][0]["children"][0]["body"] == "Deeper"
    second = client.get(f"/forum/posts/{p['id']}", params={"cursor": first["next"]}, headers=HDR["fb_ann"]).json()
    assert [c["body"] for c in second["comments"]] == ["Root 20", "Root 21", "Root 22"] and second["next"] is None


def test_votes_from_many_threads_all_count(world, client):
    p = post(client, "fb_ann", world)
    threads = [threading.Thread(target=forum.vote, args=(f"fb_v{i}", "post", p["id"], 1 if i else -1))
               for i in range(12)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    forum.vote("fb_v1", "post", p["id"], 1)  # the same vote again changes nothing
    item = forum.get_item(p["id"])
    assert (item["score"], item["up"], item["down"]) == (10, 11, 1)
    assert item["rank"] == forum._rank(10, item["at"])
    r = client.post("/forum/vote", json={"target_kind": "post", "target_id": p["id"], "value": 1}, headers=HDR["fb_bob"])
    assert r.json() == {"score": 11, "my_vote": 1}


def _old_doc(work_id):
    code, at = forum.code_of(work_id), time.time()
    base = {"work_id": work_id, "author_id": "fb_bob", "at": at}
    early = {**base, "id": f"{code}early", "title": "Old post", "body": "Old words", "flair": "discussion",
             "chapter": 0, "votes": {"fb_ann": 1, "fb_cat": 1}}
    late = {**base, "id": f"{code}late", "title": "SECRET title", "body": "SECRET body", "flair": "theory",
            "chapter": 9, "votes": {}}
    c = {**base, "id": f"{code}c1", "post_id": early["id"], "parent_id": None, "body": "Old comment", "chapter": 0,
         "votes": {"fb_ann": -1}}
    r = {**c, "id": f"{code}c2", "parent_id": c["id"], "body": "SECRET reply", "chapter": 9, "votes": {}}
    doc = {"work_id": work_id, "members": ["fb_bob"], "posts": {early["id"]: early, late["id"]: late},
           "comments": {c["id"]: c, r["id"]: r}}
    store.write_shared("forum", code, doc)
    return code


def test_an_old_document_is_moved_on_first_read_and_sealed_stays_sealed(world, client):
    code = _old_doc(world)
    got = client.get(f"/forum/posts/{code}early", headers=HDR["fb_ann"]).json()
    assert got["post"]["score"] == 2 and got["post"]["my_vote"] == 1 and got["post"]["comments"] == 2
    top = got["comments"][0]
    assert top["score"] == -1 and top["children"][0]["sealed"] and "body" not in top["children"][0]
    rows = listed(client, "fb_ann", world, sort="new")
    assert "SECRET" not in json.dumps(rows) and sum(p["sealed"] for p in rows["posts"]) == 1
    forum.vote("fb_ann", "post", f"{code}early", 0)
    forum._moved.clear()
    assert forum.ensure_moved(code) is False and forum.get_item(f"{code}early")["score"] == 1
    assert store.read_shared("forum", code)["posts"]  # the old copy is kept


def test_migration_script_is_dry_by_default_and_runs_twice(world, client, capsys):
    import importlib.util

    spec = importlib.util.spec_from_file_location("migrate_social", Path(__file__).parents[1] / "scripts" / "migrate_social.py")
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    _old_doc(world)
    chat = chats.dm_between("fb_ann", "fb_bob")
    db.change("chats", chat["id"], unset=["unread"])
    assert script.run(False)["posts"] == 2 and not db.find("forum_posts") and "unread" not in db.get("chats", chat["id"])
    assert script.run(True)["comments"] == 2
    assert script.run(True)["old_documents"] == 0
    assert len(db.find("forum_posts")) == 2 and db.get("chats", chat["id"])["unread"] == {"fb_ann": 0, "fb_bob": 0}


def test_erase_takes_a_readers_things_from_rows_and_old_documents(world, client):
    code = _old_doc(world)
    mine = post(client, "fb_ann", world)
    forum.erase("fb_bob")
    assert [p["id"] for p in db.find("forum_posts")] == [mine["id"]]
    assert not db.find("forum_comments") and not db.find("forum_members", {"uid": "fb_bob"})
    assert not store.read_shared("forum", code)["posts"]


def test_two_reports_hide_an_item_from_all_but_its_author(world, client):
    p = post(client, "fb_ann", world)
    friends.report("fb_bob", "post", p["id"], "no")
    friends.report("fb_bob", "post", p["id"], "again")
    assert listed(client, "fb_cat", world)["posts"]
    friends.report("fb_cat", "post", p["id"], "no")
    assert not listed(client, "fb_bob", world)["posts"] and listed(client, "fb_ann", world)["posts"]
    assert client.get(f"/forum/posts/{p['id']}", headers=HDR["fb_bob"]).status_code == 404
    assert len(db.find("reports")) == 3


def test_works_list_and_private_uploads(world, client):
    private = {**_book(), "id": "def456", "title": "My notes", "author": None}
    store.save_book(private)
    forum.reader_opened("fb_ann", "def456")
    forum._catalog = (0.0, {})
    mine = client.get("/forum/works", headers=HDR["fb_ann"]).json()
    theirs = client.get("/forum/works", headers=HDR["fb_bob"]).json()
    assert {w["work"]["title"] for w in mine["works"]} == {"T", "My notes"} and mine["next"] is None
    assert [w["work"]["title"] for w in theirs["works"]] == ["T"] and theirs["works"][0]["members"] == 3


def test_unread_and_last_message_are_kept_and_blocked_people_do_not_show(world, client):
    chat = {"id": "clubx", "kind": "club", "title": "C", "members": ["fb_ann", "fb_bob", "fb_cat"], "at": 1,
            "reads": {}, "work_id": world, "created_by": "fb_ann"}
    db.put("chats", chat)
    chats.add(chat, "fb_bob", "text", text="one")  # before any counter
    assert chats.chat_view("fb_ann", db.get("chats", "clubx"))["unread"] == 1
    chats.add(chat, "fb_cat", "text", text="two")
    view = chats.chat_view("fb_ann", db.get("chats", "clubx"))
    assert view["unread"] == 2 and view["last"]["text"] == "two"
    friends.block("fb_ann", "cat")
    view = chats.chat_view("fb_ann", db.get("chats", "clubx"))
    assert view["unread"] == 1 and view["last"]["text"] == "one"
    chats.mark_read("fb_ann", "clubx")
    assert chats.chat_view("fb_ann", db.get("chats", "clubx"))["unread"] == 0


def test_friends_and_favourites_come_twenty_at_a_time(world, client):
    for i in range(25):
        db.put("friends", {"id": f"fb_ann|fb_{i:02}", "users": ["fb_ann", f"fb_{i:02}"], "status": "friends",
                           "from": "fb_ann", "at": i})
        db.put("favourites", {"id": f"f{i:02}", "owner": "fb_ann", "kind": "line", "ref": str(i), "at": i})
    for path, key in (("/social/friends", "friends"), ("/social/favourites", "favourites")):
        first = client.get(path, headers=HDR["fb_ann"]).json()
        second = client.get(path, params={"cursor": first["next"]}, headers=HDR["fb_ann"]).json()
        assert (len(first[key]), len(second[key]), second["next"]) == (20, 5, None)


def test_search_exact_handle_first_then_prefix_then_names(world, client):
    for uid, handle, name in (("fb_d", "annie", "Zed"), ("fb_e", "zoe", "Annabel Lee"), ("fb_f", "joann", "Jo")):
        profiles.patch(uid, {"handle": handle, "display_name": name})
    out = client.get("/social/users", params={"q": "@ann"}, headers=HDR["fb_bob"]).json()
    assert out["exact"] and [u["handle"] for u in out["users"]] == ["ann", "annie", "zoe"]
    you.update_user("fb_d", lambda u: u["profile"].__setitem__("age_band", "under13"))
    assert [u["handle"] for u in profiles.search("fb_bob", "ann")["users"]] == ["ann", "zoe"]
    assert profiles.search("fb_bob", "annie")["exact"]
    assert [u["handle"] for u in profiles.search("fb_bob", "lee")["users"]] == ["zoe"]


def test_refused_text_is_not_posted(world, client):
    body = {"work_id": world, "title": "Title", "chapter": 0}
    for text in ("something nasty", "you 1d10t chutiya"):
        r = client.post("/forum/posts", json={**body, "body": text}, headers=HDR["fb_ann"])
        assert r.status_code == 422
    with pytest.raises(HTTPException):
        profiles.patch("fb_ann", {"handle": "chutiya_99"})
    assert moderation.check_private("tu chutiya")["ok"] is False and not db.find("forum_posts")


def test_an_unjudged_post_is_looked_at_again(world, client, monkeypatch):
    def slow(text):
        time.sleep(0.3)
        return False

    monkeypatch.setattr(moderation, "judge", slow)
    monkeypatch.setattr(moderation, "JUDGE_SECONDS", 0.05)
    p = post(client, "fb_ann", world, "Looks fine to the lists.")
    assert [r["item"] for r in db.find("moderation_queue")] == [p["id"]]
    assert moderation.run_queue() == 0 and forum.get_item(p["id"])["hidden"]


def test_the_lists_leave_book_talk_alone():
    cases = json.loads((Path(__file__).parent / "moderation_cases.json").read_text(encoding="utf-8"))
    assert not [c["text"] for c in cases if c["allowed"] and moderation.has_bad_word(c["text"])]
    for text in ("abe chutiye", "g a n d u", "f u c k you", "बहनचोद"):
        assert moderation.has_bad_word(text), text


@pytest.mark.parametrize("answer,allowed", [("OK", True), ("BLOCK", False), ("<think>ok</think>BLOCK", False)])
def test_both_judges_read_their_answer(monkeypatch, answer, allowed):
    from types import SimpleNamespace

    monkeypatch.setattr(moderation, "JUDGE_MODEL", "sarvam-105b")
    monkeypatch.setattr(moderation.sarvam, "chat", lambda *a, **k: SimpleNamespace(content=answer))
    assert moderation.judge("x") is allowed
    monkeypatch.setattr(moderation, "JUDGE_MODEL", "sarvam-prism")
    monkeypatch.setattr(moderation.sarvam, "is_yes", lambda *a, **k: (not allowed, 0.9))
    assert moderation.judge("x") is allowed


def test_indexes_are_idempotent_and_duplicate_handles_are_only_logged(monkeypatch, caplog):
    fake = mongomock.MongoClient().db
    monkeypatch.setattr(store, "backend", MongoBackend(fake))
    fake.social_profiles.insert_many([{"_id": "a", "handle": "x"}, {"_id": "b", "handle": "x"}])
    indexes.ensure()
    indexes.ensure()
    assert "Handles used twice" in caplog.text
