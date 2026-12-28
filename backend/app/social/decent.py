"""Is a picture fit for everyone? A small open model (Marqo nsfw-image-detection-384, Apache-2.0, ONNX export by
ICIJ) that runs here on the CPU, so nobody's picture leaves for it. Sarvam reads words in pictures, not nudity."""

from __future__ import annotations

import logging
import threading
from functools import lru_cache
from pathlib import Path

from fastapi import HTTPException

log = logging.getLogger(__name__)
MODEL = Path(__file__).parent / "models" / "marqo-nsfw-384.onnx"
LIMIT = 0.85  # ordinary pictures reached 0.77 in our own check
_one = threading.Lock()  # one picture at a time: the server has a single small CPU


@lru_cache(1)
def _session():
    import onnxruntime as ort

    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.enable_cpu_mem_arena = False
    return ort.InferenceSession(str(MODEL), opts, providers=["CPUExecutionProvider"])


def score(img) -> float:
    """0 (fine) to 1 (not for everyone)."""
    import numpy as np

    if img.mode in ("RGBA", "LA", "PA"):  # what is under transparent parts must not hide it
        img = img.convert("RGB")
    x = np.asarray(img.convert("RGB").resize((384, 384), 3), dtype=np.float32) / 127.5 - 1
    with _one:
        a = _session().run(["logits"], {"pixel_values": x.transpose(2, 0, 1)[None]})[0][0]
    e = np.exp(a - a.max())
    return float(e[0] / e.sum())


def require(img) -> None:
    try:
        p = score(img)
    except Exception:
        log.exception("Picture check failed")
        raise HTTPException(503, "Pictures can't be checked right now. Try again in a minute.")
    if p >= LIMIT:
        raise HTTPException(422, "That picture isn't right for a place with younger readers. Choose another.")
