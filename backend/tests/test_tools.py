"""Tool fit: subgenre picks, children-only tools, no people panels in non-fiction, odd cards, typo fix."""

from app import reading_follow, traits
from app.data_fixes.fix_typos import fix


def _active(monkeypatch, genre: dict, on: list[str]) -> list[str]:
    monkeypatch.setattr(traits, "genre_blend", lambda _id: genre)
    monkeypatch.setattr(traits, "chapter_traits", lambda _id, _ch: {"on": on, "probabilities": {t: 0.9 for t in on}})
    monkeypatch.setattr(traits.reader_model, "profile", lambda _id: None)
    out = traits.active_blocks("b", 0)
    return [m["feature"] for m in out["active"]]


def test_romance_leads_with_people(monkeypatch):
    got = _active(monkeypatch, {"primary": "fiction", "subgenre": "romance_drama", "classic": True}, ["dialogue_heavy"])
    assert got[:3] == ["hot_seat", "forecasts", "character_cards"]


def test_mystery_tools_only_for_mystery(monkeypatch):
    romance = _active(monkeypatch, {"primary": "fiction", "subgenre": "romance_drama"}, [])
    assert not {"clue_board", "predict_twist"} & set(romance)
    mystery = _active(monkeypatch, {"primary": "fiction", "subgenre": "mystery_thriller"}, [])
    assert mystery[:2] == ["clue_board", "predict_twist"]


def test_children_get_only_kids_tools(monkeypatch):
    got = _active(monkeypatch, {"primary": "children", "classic": True}, ["dialogue_heavy", "many_characters"])
    assert got and set(got) <= traits.KIDS_TOOLS


def test_no_people_tools_in_non_fiction():
    for cat in ("self_help", "academic", "ideas", "poetry_plays"):
        assert not any(traits.fits_book(f, {"primary": cat}, set()) for f in traits.PEOPLE_TOOLS)
    assert traits.fits_book("who_is_this", {"primary": "poetry_plays"}, {"dialogue_heavy"})
    assert traits.fits_book("who_is_this", {"primary": "life_history"}, set())


def test_odd_opening_cards():
    assert reading_follow._odd_card("person", "a savage")
    assert reading_follow._odd_card("place", "A letter arrives from a distant shore")
    assert not reading_follow._odd_card("person", "Mr. Bennet")
    assert not reading_follow._odd_card("place", "the Capitol")


def test_typo_fix():
    assert fix({"a": ["One of the3 witches"]}) == ({"a": ["One of the 3 witches"]}, 1)
