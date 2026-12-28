"""FY3: catalogue classification, recommendation ranking and reader suggestions (no network, no Sarvam)."""

import time

import pytest

from app import catalogue, store, you
from app.social import store_social as db


@pytest.mark.parametrize("subjects,locc,expected", [
    (["Courtship -- Fiction", "Love stories"], "PR", ("fiction", "romance_drama")),
    (["Detective and mystery stories"], "PR", ("fiction", "mystery_thriller")),
    (["Historical fiction", "Adventure stories"], "PR", ("fiction", "adventure")),
    (["Fantasy fiction", "Children's stories"], "PR", ("children", None)),
    (["Franklin, Benjamin -- Autobiography"], "E", ("life_history", None)),
    (["Conduct of life", "New Thought"], "BF", ("self_help", None)),
    (["Tragedies", "Macbeth -- Drama"], "PR", ("poetry_plays", None)),
    (["Ethics", "Stoics"], "B", ("ideas", None)),
    (["Political science -- Early works to 1800", "Utopias"], "JC", ("ideas", None)),
    (["Geometry -- Textbooks"], "QA", ("academic", None)),
    (["English literature -- History and criticism"], "PR", ("ideas", None)),
    ([], "QA", ("academic", None)),
    ([], "PK", (None, None)),
])
def test_classify(subjects, locc, expected):
    assert catalogue.classify(subjects, locc) == expected


def test_names_and_editions():
    assert catalogue.person("Austen, Jane, 1775-1817") == "Jane Austen"
    assert catalogue.person("Marcus Aurelius, Emperor of Rome, 121-180") == "Marcus Aurelius"
    assert catalogue.person("Doyle, Arthur Conan, Sir, 1859-1930") == "Arthur Conan Doyle"
    assert catalogue.person("Homer, 750? BCE-650? BCE") == "Homer"
    assert catalogue.work_key("Frankenstein; or, The modern Prometheus", "Mary Shelley") == \
        catalogue.work_key("Frankenstein", "Mary Wollstonecraft Shelley")
    assert catalogue.work_key("गोदान", "Premchand") != catalogue.work_key("गबन", "Premchand")


def row(gid, title, author, category, subgenre=None, subjects=(), downloads=100):
    return {"gutenberg_id": gid, "title": title, "author": author, "category": category, "subgenre": subgenre,
            "subjects": list(subjects), "downloads": downloads, "description": "d", "description_source": "gutenberg",
            "language": "en", "cover": None}


ROWS = [
    row(1, "Pride and Prejudice", "Jane Austen", "fiction", "romance_drama", ["Courtship -- Fiction"], 9000),
    row(2, "Emma", "Jane Austen", "fiction", "romance_drama", ["Courtship -- Fiction"], 500),
    row(3, "Middlemarch", "George Eliot", "fiction", "romance_drama", ["Love stories"], 800),
    row(4, "Dracula", "Bram Stoker", "fiction", "fantasy_scifi", ["Vampires -- Fiction"], 8000),
    row(5, "Meditations", "Marcus Aurelius", "ideas", None, ["Ethics"], 7000),
    row(6, "Poems", "Emily Dickinson", "poetry_plays", None, ["American poetry"], 3000),
]


def liked(**over):
    item = {"title": "Pride and Prejudice", "author": "Jane Austen", "category": "fiction", "subgenre": "romance_drama",
            "terms": {"courtship"}, "weight": 6.0, "finished": True, "favourite": False, "abandoned": False, "last_at": 1}
    return {**item, **over}


def test_ranking_follows_the_reader_and_skips_the_shelf():
    out = catalogue.rank(ROWS, {"liked": [liked()], "interests": {}}, {1},
                         {catalogue.work_key("Pride and Prejudice", "Jane Austen")}, 4)
    assert out[0]["title"] == "Emma"
    assert "Pride and Prejudice" in out[0]["why"] and "Jane Austen" in out[0]["why"]
    assert "Pride and Prejudice" not in [b["title"] for b in out]
    assert out[1]["title"] == "Middlemarch" and out[1]["why"] == "Because you finished Pride and Prejudice"


def test_new_reader_gets_a_varied_popular_shelf():
    out = catalogue.rank(ROWS, {"liked": [], "interests": {}}, set(), set(), 4)
    assert out[0]["title"] == "Pride and Prejudice"
    assert len({b["category"] for b in out}) >= 3
    assert all("you" not in b["why"].lower() for b in out)


def test_abandoned_books_do_not_pull():
    out = catalogue.rank(ROWS, {"liked": [liked(abandoned=True, finished=False, weight=0.15)], "interests": {}},
                         {1}, set(), 3)
    assert all(not b["why"].startswith("Because") for b in out)


def test_interests_lean_the_shelf():
    out = catalogue.rank(ROWS[3:], {"liked": [], "interests": {"ideas": 1.0}}, set(), set(), 3)
    assert out[0]["title"] == "Meditations" and out[0]["why"] == "You often ask about ideas"


@pytest.fixture
def local_store(tmp_path, monkeypatch):
    (tmp_path / "books").mkdir()
    monkeypatch.setattr(store, "DATA_DIR", tmp_path / "books")
    monkeypatch.setattr(store, "backend", store.JsonBackend())
    monkeypatch.setattr(db, "DIR", tmp_path / "social")
    monkeypatch.setattr(catalogue, "_cache", (0.0, []))
    return tmp_path


def book(book_id, title, category="fiction", **extra):
    return {"id": book_id, "title": title, "author": "A Writer", "genre": {"primary": category}, "total_positions": 100,
            "chapters": [{"index": 0, "title": "One", "start": 0, "end": 100, "passages": [], "pages": []}], **extra}


def reads(uid, book_id, **rec):
    you.update_user(uid, lambda d: d["books"].__setitem__(
        book_id, {"position": 50, "max_position": 50, "last_at": time.time(), "finished_at": None, **rec}))


def test_recommend_uses_only_this_readers_books(local_store):
    store.write_catalogue(ROWS)
    assert store.read_catalogue() == ROWS
    store.save_book(book("aaa", "Pride and Prejudice", author="Jane Austen", gutenberg_id=1,
                         subjects=["Courtship -- Fiction"]))
    reads("reader-a", "aaa", finished_at=time.time())
    mine = catalogue.recommend("reader-a", 3)
    assert mine["personal"] and mine["books"][0]["title"] == "Emma"
    other = catalogue.recommend("reader-b", 3)
    assert not other["personal"] and "Pride and Prejudice" not in [b["title"] for b in other["books"]]
    found = catalogue.search("pride", None)["books"]
    assert found[0]["book_id"] == "aaa"
    assert [b["title"] for b in catalogue.search("", "ideas")["books"]] == ["Meditations"]


def test_add_to_shelf_ingests_once(local_store, monkeypatch):
    from app import brain

    store.write_catalogue(ROWS)
    text = b"Title: Emma\n*** START OF THE PROJECT GUTENBERG EBOOK EMMA ***\n\nCHAPTER I\n\nEmma was clever. She was rich."
    monkeypatch.setattr(catalogue, "fetch_text", lambda gid: text)
    monkeypatch.setattr(brain, "ensure_ahead", lambda *a, **k: None)
    first = catalogue.add_to_shelf(2)
    again = catalogue.add_to_shelf(2)
    assert not first["already"] and again == {**first, "already": True}
    saved = store.get_book(first["id"])
    assert saved["title"] == "Emma" and saved["author"] == "Jane Austen" and saved["gutenberg_id"] == 2


def test_suggests_only_public_readers(local_store):
    store.save_book(book("aaa", "Macbeth", "poetry_plays"))
    for uid in ("me", "open", "shy"):
        reads(uid, "aaa")
    db.put("profiles", {"id": "open", "handle": "open", "public": {"shelf": True, "progress": True}})
    db.put("profiles", {"id": "shy", "handle": "shy", "public": {"lines": True}})
    out = catalogue.suggest_readers("me")
    assert [u["handle"] for u in out] == ["open"]
    assert out[0]["why"] == "Also reading Macbeth"


def test_upload_twice_is_one_book_on_my_shelf(local_store):
    text = ("CHAPTER I\n\nThought and character are one. A man is literally what he thinks.\n\n" * 3).encode()
    catalogue.store.save_book({**catalogue.ingest.ingest("as-a-man-thinketh.txt", text), "author": "James Allen"})
    again = catalogue.upload("reader-a", "as-a-man-thinketh.txt", text, "en-IN")
    assert again["already"] is True
    assert [b["id"] for b in catalogue.shelf_books("reader-a", "mine")] == [again["id"]]
    assert catalogue.shelf_books("reader-b", "mine") == []
    assert len(catalogue.shelf_books("reader-b", "room")) == 1


def test_a_shelf_copy_without_an_author_is_still_not_recommended():
    rows = [row(1, "Emma", "Jane Austen", "fiction")]
    taste = {"liked": [], "interests": {}}
    assert catalogue.rank(rows, taste, set(), {catalogue.work_key("Emma", None)}, 5) == []


def test_import_drops_front_matter_and_keeps_verse():
    raw = ("Produced by Chetan K. Jain\n\nTo T. HARA\n\nThe mind that rests is still,\n"
           "and the leaf falls down.\nAll is quiet.\n")
    book = catalogue.ingest.ingest("poems.txt", raw.encode())
    said = [s for p in book["chapters"][0]["passages"] for s in p["sentences"]]
    assert said == ["The mind that rests is still,\nand the leaf falls down.\n", "All is quiet."]


def test_smart_upload_lands_on_this_readers_shelf_and_listening_does_not(local_store):
    from app import reading_ingest, user_state

    text = ("CHAPTER I\n\nThe lamp was lit early that evening, and the house was quiet.\n\n" * 3).encode()
    with user_state.as_user("reader-a"):
        first = reading_ingest.smart_upload("lamp.txt", text, "en-IN")
    with user_state.as_user("reader-b"):
        again = reading_ingest.smart_upload("lamp.txt", text, "en-IN")
    assert again["duplicate"] and again["book"]["id"] == first["book"]["id"]
    for uid in ("reader-a", "reader-b"):
        assert [b["id"] for b in catalogue.shelf_books(uid, "mine")] == [first["book"]["id"]]


def test_search_forgives_typos_and_pages(monkeypatch):
    rows = [{"gutenberg_id": i, "title": t, "author": a, "category": "fiction", "subjects": [], "language": lang,
             "downloads": d, "description": ""}
            for i, t, a, lang, d in [(1, "Frankenstein", "Mary Shelley", "en", 5),
                                     (2, "The Return of Frankenstein", "Nobody", "en", 50),
                                     (3, "Les Misérables", "Victor Hugo", "fr", 9)]]
    monkeypatch.setattr(catalogue, "entries", lambda refresh=False: rows)
    monkeypatch.setattr(catalogue, "_index", None)
    assert [b["gutenberg_id"] for b in catalogue.search("frankenstien")["books"]] == [1, 2]  # exact title first
    assert catalogue.search("miserables")["books"][0]["gutenberg_id"] == 3
    assert catalogue.search("", language="fr")["total"] == 1
    first = catalogue.search("", limit=2)
    rest = catalogue.search("", limit=2, cursor=first["next_cursor"])
    assert len(first["books"]) == 2 and len(rest["books"]) == 1 and rest["next_cursor"] is None
