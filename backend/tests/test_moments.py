"""The moment queue: prefs, page 1, one envelope a chapter. No Sarvam calls."""

import pytest

from app import glimpses, offers, page_engine
from tests.test_offers import library, make_book  # noqa: F401


def ask(page, **kw):
    return glimpses.for_page("abc123", 0, page, page, **kw)


def test_no_envelope_on_page_one(library):  # noqa: F811
    assert ask(0)["envelope"] is None


def test_envelope_grounded_and_switchable(library):  # noqa: F811
    env = ask(1)["envelope"]
    assert env["type"] == "envelope" and env["kind"] == "future_line" and env["action"]["payoff"]
    assert ask(1, questions=False)["envelope"] is None
    assert ask(1, never=("future_line",))["envelope"] is None
    assert ask(2, glimpses=False)["glimpses"] == []


def test_offers_give_one_envelope_a_chapter(library):  # noqa: F811
    library.save_book(make_book("self_help", text="Try this: write down one thing you should do today."))
    seen = [offers.next_offer("abc123", 0, p, p)["offer"] for p in range(0, 40, 3)]
    assert sum(1 for o in seen if o and o["feature"] in offers.ENVELOPE_KINDS) <= 1
    assert seen[0] is None or seen[0]["feature"] not in offers.ENVELOPE_KINDS


def test_ideas_glimpses_quote_the_page(library):  # noqa: F811
    text = "Some will say that studies show the reverse. I do not."
    library.save_book(make_book("ideas", text=text))
    found = {g["kind"]: g for g in ask(1, questions=False)["glimpses"]}
    assert {"pov", "research"} <= set(found) and found["research"]["line"] in text


def test_place_keeps_first_name():
    scene = {"place": "a sitting room", "place_kind": "indoor"}
    page_engine._keep_place(scene, {"place": "the Bennet sitting room", "place_kind": "indoor"})
    assert scene["place"] == "the Bennet sitting room"


def test_first_seen_is_the_first_line_naming_them(library):  # noqa: F811
    book = make_book("fiction", text="Bingley came to stay. Later Bingley danced twice.")
    person = {"id": "person-bingley", "name": "Bingley", "kind": "person", "names": ["Bingley"],
              "raw": {"first_chapter": len(book["chapters"]) - 1, "notes": []}}
    assert page_engine._summary(book, person, 1) == "\u201cBingley came to stay.\u201d"


def test_dead_invite_is_known_before_accept(monkeypatch):
    from fastapi import HTTPException

    from app.social import friends

    monkeypatch.setattr(friends.db, "get", lambda kind, key: None)
    with pytest.raises(HTTPException) as err:
        friends.check_invite("me", "bad")
    assert err.value.status_code == 404
