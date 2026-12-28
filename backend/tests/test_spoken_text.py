from app.cast import _units
from app.ingest import split_sentences
from app.sarvam import client as sarvam


def test_dots_of_titles_and_initials_are_not_spoken():
    assert sarvam.spoken_text("Mr. and Mrs. Bennet met Dr. Roy.") == "Mr and Mrs Bennet met Dr Roy."
    assert sarvam.spoken_text("J. K. Rowling and I. A. Richards, Rs. 5 on Mt.Abu") == "J K Rowling and I A Richards, Rs. 5 on Mt Abu"


def test_real_sentence_ends_keep_their_stop():
    assert sarvam.spoken_text("So did I. He left.") == "So did I. He left."
    assert sarvam.spoken_text("He chose plan B. Then he slept.") == "He chose plan B. Then he slept."


def test_sentences_do_not_break_at_a_title():
    assert split_sentences("Mr. Bennet was odd. Mrs. Long came.") == ["Mr. Bennet was odd.", "Mrs. Long came."]
    assert sarvam.split_text("Call Dr. Rao. Go.", 14) == ["Call Dr. Rao.", "Go."]


def test_a_stored_split_at_a_title_is_read_as_one_clip():
    ch = {"passages": [{"start": 0, "sentences": ["“Oh, Mr.", "Bennet, listen!”"]}]}
    segs = [{"passage": 0, "text": "“Oh, Mr. Bennet, listen!”", "skip": False, "quote": True}]
    units = _units(ch, segs)
    assert [(u["text"], u["sentences"]) for u in units] == [("“Oh, Mr. Bennet, listen!”", [0, 1])]
