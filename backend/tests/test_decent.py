import io

import pytest
from fastapi import HTTPException
from PIL import Image

from app.social import avatars, decent, images


def _png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (64, 64), (90, 120, 200)).save(out, "PNG")
    return out.getvalue()


def test_a_plain_picture_passes_the_real_model():
    assert images.prepare(_png())[1:] == (64, 64) and avatars.square(_png())


@pytest.mark.parametrize("take", [images.prepare, avatars.square])
def test_an_unfit_picture_or_a_failed_check_is_refused(monkeypatch, take):
    monkeypatch.setattr(decent, "score", lambda img: 0.95)
    with pytest.raises(HTTPException) as e:
        take(_png())
    assert e.value.status_code == 422
    monkeypatch.setattr(decent, "score", lambda img: 1 / 0)
    with pytest.raises(HTTPException) as e:
        take(_png())
    assert e.value.status_code == 503
