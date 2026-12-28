"""Reactions, same page and reading now. No Sarvam calls."""

import asyncio

import pytest
from fastapi import HTTPException

from app import store, you
from app.social import chats, friends, lines, presence, profiles, reactions, store_social as db, ws
from tests.test_social_store import HDR, world  # noqa: F401  (the three readers and their book)

ANN, BOB, CAT = "fb_ann", "fb_bob", "fb_cat"


@pytest.fixture
def circle(world, monkeypatch):  # noqa: F811
    store.save_book({**store.get_book("abc123"), "public": True})
    friends._befriend(ANN, BOB)
    friends._befriend(ANN, CAT)
    monkeypatch.setattr(presence, "_reading", {})
    monkeypatch.setattr(presence, "_waved", {})
    sent: list[tuple[str, dict]] = []
    monkeypatch.setattr(ws, "publish", lambda uid, event: sent.append((uid, event)))
    monkeypatch.setattr(ws, "online", lambda uid: True)
    return sent


def _line(to="bob", chapter=None, position=0):
    r = lines.share(ANN, "abc123", position, "A plain sentence in chapter 0.", None, [to], chapter)
    return r["line_id"], r["messages"][0]


def test_one_reaction_each_tapped_off_again(circle):
    chat = chats.dm_between(ANN, BOB)
    m = chats.send(ANN, chat["id"], "Look.", None, None)
    reactions.on_message(BOB, m["id"], "heart")
    out = reactions.on_message(BOB, m["id"], "fire")
    assert [(r["reaction"], r["count"], r["names"], r["mine"]) for r in out] == [("fire", 1, ["You"], True)]
    reactions.on_message(ANN, m["id"], "fire")
    shown = chats.history(ANN, chat["id"], None, 10)[-1]["reactions"][0]
    assert shown["count"] == 2 and sorted(shown["names"]) == ["Bob Reader", "You"]
    assert any(u == ANN and e["type"] == "reaction" for u, e in circle)
    reactions.on_message(ANN, m["id"], None)
    assert chats.history(ANN, chat["id"], None, 10)[-1]["reactions"][0]["count"] == 1
    with pytest.raises(HTTPException):
        reactions.on_message(BOB, m["id"], "thumbs")
    with pytest.raises(HTTPException):
        reactions.on_message(CAT, m["id"], "heart")  # not in the chat


def test_nothing_sealed_is_reacted_to_or_shows_reactions(circle):
    line_id, message = _line(chapter=5)
    reactions.on_line(ANN, line_id, "sad")
    seen = chats.history(BOB, message["chat_id"], None, 10)[-1]
    assert seen["sealed"] and "reactions" not in seen
    for attempt in (lambda: reactions.on_message(BOB, message["id"], "wow"),
                    lambda: reactions.on_line(BOB, line_id, "wow")):
        with pytest.raises(HTTPException) as refused:
            attempt()
        assert refused.value.status_code == 403
    assert not any(u == BOB and e["type"] in ("reaction", "line_reaction") for u, e in circle)


def test_a_lines_reactions_are_the_same_in_chat_and_margin_and_stay_among_friends(circle):
    r = lines.share(ANN, "abc123", 0, "A plain sentence in chapter 0.", None, ["bob", "cat"], None)
    reactions.on_line(BOB, r["line_id"], "clap")
    reactions.on_message(CAT, r["messages"][1]["id"], "laugh")
    assert [x["reaction"] for x in lines.for_page(ANN, "abc123", 0, 0)[0]["reactions"]] == ["laugh", "clap"]
    # bob and cat are not friends: neither sees the other's, in the margin or in the chat
    assert [x["reaction"] for x in lines.for_page(BOB, "abc123", 0, 0)[0]["reactions"]] == ["clap"]
    bobs = chats.history(BOB, chats.dm_id(ANN, BOB), None, 10)
    assert [x["reaction"] for x in next(m for m in bobs if m["kind"] == "line")["reactions"]] == ["clap"]


def test_reaching_a_friends_line_tells_them_once(circle):
    _line()
    assert lines.for_page(BOB, "abc123", 0, 0)[0]["reached"]
    assert "reached" not in lines.for_page(BOB, "abc123", 0, 0)[0]
    notices = [e["text"] for u, e in circle if u == ANN and e["type"] == "notify"]
    assert notices == ["Bob Reader reached your line"]
    last = {uid: chats.history(uid, chats.dm_id(ANN, BOB), None, 10)[-1]["text"] for uid in (ANN, BOB)}
    assert last == {ANN: "Bob Reader reached your line", BOB: "You reached their line"}


def test_no_notice_with_sharing_off_or_for_public_lines(circle):
    _line()
    profiles.patch(BOB, {"show_reading": False})
    assert "reached" not in lines.for_page(BOB, "abc123", 0, 0)[0]
    lines.share(ANN, "abc123", 0, "A plain sentence in chapter 0.", None, "public", None)
    assert not any("reached" in row for row in lines.for_page(CAT, "abc123", 0, 0))
    assert not any(e["type"] == "notify" for _, e in circle)


def test_friends_see_each_other_in_the_same_book_and_nothing_more(circle):
    presence.reading(ANN, "a", "abc123")
    presence.reading(BOB, "b", "abc123")
    together = [e for u, e in circle if u == ANN and e["type"] == "together"][-1]
    assert [f["handle"] for f in together["friends"]] == ["bob"]
    assert set(together["friends"][0]) == {"user_id", "handle", "display_name", "avatar_url"}
    presence.reading(CAT, "c", "abc123")
    assert [f["handle"] for f in presence.here(BOB, together_work())] == ["ann"]  # cat is not bob's friend
    presence.reading(BOB, "b", None)
    assert [f["handle"] for f in presence.here(ANN, together_work())] == ["cat"]
    assert friends.listing(ANN)["friends"][0]["handle"] == "cat" and friends.listing(ANN)["friends"][0]["reading_now"]


def together_work() -> str:
    return next(iter(presence.open_works(ANN)))


def test_the_switch_is_off_for_under_18_until_chosen(circle):
    you.update_user(BOB, lambda u: u["profile"].__setitem__("age_band", "13to17"))
    presence.reading(ANN, "a", "abc123")
    presence.reading(BOB, "b", "abc123")
    assert presence.here(ANN, together_work()) == [] and not presence.shows(BOB)
    profiles.patch(BOB, {"show_reading": True})
    assert [f["handle"] for f in presence.here(ANN, together_work())] == ["bob"]
    friends.block(ANN, "bob")
    assert presence.here(ANN, together_work()) == []


def test_a_wave_a_minute(circle):
    presence.reading(ANN, "a", "abc123")
    presence.reading(BOB, "b", "abc123")
    presence.wave(ANN, "bob", "abc123")
    assert (BOB, {"type": "notify", "text": "Ann Reader waved. You're both in T."}) in circle
    with pytest.raises(HTTPException) as again:
        presence.wave(ANN, "bob", "abc123")
    assert again.value.status_code == 429


def test_the_routes(circle, client):
    chat = chats.dm_between(ANN, BOB)
    m = chats.send(ANN, chat["id"], "Look.", None, None)
    r = client.post(f"/social/messages/{m['id']}/reaction", json={"reaction": "heart"}, headers=HDR[BOB])
    assert r.status_code == 200 and r.json()["reactions"][0]["reaction"] == "heart"
    assert client.get("/social/me", headers=HDR[BOB]).json()["show_reading"] is True
    off = client.patch("/social/me", json={"show_reading": False}, headers=HDR[BOB])
    assert off.json()["show_reading"] is False
