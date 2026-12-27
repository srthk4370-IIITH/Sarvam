"""Tool offers (PRD 7.15 TO1): triggers, pacing and mutes; and the exact-quote rule of Their world. No Sarvam calls."""

import pytest

from app import offers, page_engine, reader_model, store, their_world


def passage(start, text):
    return {"start": start, "sentences": [text]}


def make_book(category="life_history", pages=40, text="In 1723 I resolved to leave, for I was afraid and had no debts; I hoped."):
    passages = [passage(i, text) for i in range(pages)]
    return {"id": "abc123", "title": "T", "author": None, "format": "txt", "total_positions": pages,
            "genre": {"primary": category, "subgenre": None},
            "chapters": [{"index": 0, "title": "Chapter I", "start": 0, "end": pages,
                          "passages": passages, "pages": [[i] for i in range(pages)]}]}


@pytest.fixture
def library(tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(offers, "_tension", lambda *a: 0.0)
    monkeypatch.setattr(reader_model, "tracking_allowed", lambda: True)
    offers._corpus.cache_clear()
    store.save_book(make_book())
    return store


def ask(page):
    return offers.next_offer("abc123", 0, page, page)["offer"]


def test_offer_names_the_year_and_same_page_repeats(library):
    first = ask(0)
    assert first["feature"] == "their_world" and "1723" in first["reason"]
    assert ask(0) == first


def test_spacing_never_twice_in_a_row(library):
    first = ask(0)
    assert ask(1) is None  # default spacing is two pages
    second = ask(2)
    assert second and second["feature"] != first["feature"]


def test_ignoring_slows_and_opening_quickens(library):
    f = ask(0)["feature"]
    offers.feedback("abc123", "offer_ignore", {"feature": f})
    offers.feedback("abc123", "offer_ignore", {"feature": f})  # counted once
    assert offers._load("abc123")["gap"] == 3
    assert ask(0) is None and ask(2) is None
    f = ask(3)["feature"]
    offers.feedback("abc123", "offer_open", {"feature": f})
    assert offers._load("abc123")["gap"] == 2


def test_muted_tool_never_returns(library):
    f = ask(0)["feature"]
    offers.feedback("abc123", "offer_mute", {"feature": f})
    seen = [ask(p) for p in range(0, 40, 2)]
    assert all(o is None or o["feature"] != f for o in seen) and any(seen)


def test_events_reach_the_pacing(library):
    f = ask(0)["feature"]
    reader_model.add_events("abc123", [{"type": "offer_mute", "at_position": 0, "data": {"feature": f}}])
    assert offers._load("abc123")["muted"] == [f]


def test_category_and_subgenre_gates():
    assert "clue_board" not in offers.allowed_tools("fiction", "romance_drama", {})
    assert {"clue_board", "fair_play"} <= offers.allowed_tools("fiction", "mystery_thriller", {})
    assert "their_world" not in offers.allowed_tools("fiction", None, {})
    assert "their_world" in offers.allowed_tools("fiction", None, {"historical_context": 0.9})
    assert "hot_seat" not in offers.allowed_tools("poetry_plays", None, {})


def test_nothing_past_the_position(library):
    b = make_book(pages=2, text="x")
    b["chapters"][0]["passages"][0] = {"start": 0, "sentences": ["Plain words here.", "In 1999 it ended."]}
    b["chapters"][0]["pages"] = [[0]]
    assert "1999" not in offers._view(b, 0, 0, 0).text


def test_quote_is_always_exact():
    page = "I was put to the grammar-school at eight years of age. My father intended to devote me to the service of the Church."
    good = "put to the grammar-school at eight years"
    assert their_world.exact_quote(page, good) == good
    invented = their_world.exact_quote(page, "My father wanted me for the Church service")
    assert invented in page and invented.startswith("My father")
    long = "word " * 60
    assert len(their_world.exact_quote(long, long.strip()).split()) == 25


def test_footnotes_are_not_the_story():
    ch = make_book(pages=3)["chapters"][0]
    ch["passages"] = [passage(0, "I read much.[16]"), passage(1, "[16] A journal of 1711."), passage(2, "[Illustration: x] So it was.")]
    ch["pages"] = [[0, 1, 2]]
    assert their_world.story_passages(ch, 0, 2) == ["I read much.", "So it was."]


def test_hot_seat_only_after_a_confrontation(library, monkeypatch):
    book = make_book("fiction", text="Darcy and Elizabeth stood there.")
    book["brain"] = {"people": {n: {"name": n, "first_pos": 0} for n in ("Darcy", "Elizabeth")}}
    store.save_book(book)
    view = offers._view(store.get_book("abc123"), 0, 3, 3)
    assert offers._confronted("abc123", view) is None
    monkeypatch.setattr(page_engine, "cached_confrontation", lambda _b, _c, page: page == 2)
    assert set(offers._confronted("abc123", view)) == {"Darcy", "Elizabeth"}
