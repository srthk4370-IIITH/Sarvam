"""Ingest tools (PRD 7.1): smart capture checks (1.3), digitise mode (1.5), mixed-language pages (1.6),
auto title/author/cover (1.7), waking-Brain progress (1.8), already on the shelf (1.9) and the page
check report (1.10).

Image checks run locally (Pillow + NumPy) so a bad photo is caught before it costs a Vision call.
"""

from __future__ import annotations

import hashlib
import io
import re
import threading
import time
import uuid
import zlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageFilter, ImageOps

from app import access, user_state
from app import ingest as ingest_mod
from app import reading as rd
from app import store
from app.sarvam import client as sarvam

# ---------- 1.3 Smart capture checks ----------

BLUR_MIN = 90.0  # Laplacian variance on the 1000 px working image; sharp text pages score several hundred
DARK_MAX = 70
BRIGHT_MIN = 235
CONTRAST_MIN = 28
MIN_SIDE = 700
SKEW_WARN = 4.0
SPREAD_RATIO = 1.25


def _open(data: bytes) -> Image.Image:
    try:
        img = Image.open(io.BytesIO(data))
        img = ImageOps.exif_transpose(img)
        return img.convert("RGB")
    except Exception as e:
        raise ValueError(f"This file is not an image we can read: {e}")


def _working(img: Image.Image, side: int = 1000) -> np.ndarray:
    g = img.convert("L")
    g.thumbnail((side, side))
    return np.asarray(g, dtype=np.float32)


def _blur_score(a: np.ndarray) -> float:
    lap = -4 * a[1:-1, 1:-1] + a[:-2, 1:-1] + a[2:, 1:-1] + a[1:-1, :-2] + a[1:-1, 2:]
    return float(lap.var())


def _skew_angle(img: Image.Image) -> float:
    """Angle (degrees) to rotate the page by so text lines are level: projection-profile search."""
    g = img.convert("L")
    g.thumbnail((600, 600))
    a = np.asarray(g, dtype=np.float32)
    ink = Image.fromarray(((a < a.mean() - 0.5 * a.std()) * 255).astype(np.uint8))
    best, best_score = 0.0, -1.0
    for coarse in [x * 1.0 for x in range(-15, 16)]:
        s = _profile(ink, coarse)
        if s > best_score:
            best, best_score = coarse, s
    for fine in [best + d / 4 for d in range(-4, 5)]:
        s = _profile(ink, fine)
        if s > best_score:
            best, best_score = fine, s
    return round(best, 2)


def _profile(ink: Image.Image, angle: float) -> float:
    r = np.asarray(ink.rotate(angle, resample=Image.NEAREST, expand=False), dtype=np.float32)
    rows = r.sum(axis=1)
    return float(np.var(np.diff(rows)))


def _is_spread(img: Image.Image, a: np.ndarray) -> bool:
    """A landscape photo with a vertical gutter near the middle is a two-page spread."""
    h, w = a.shape
    if w / max(h, 1) < SPREAD_RATIO:
        return False
    cols = a.mean(axis=0)
    mid = cols[int(w * 0.42): int(w * 0.58)]
    if mid.size == 0:
        return False
    # Gutter: a band notably darker (shadow) or lighter (blank) than the text columns either side.
    sides = np.concatenate([cols[int(w * 0.15): int(w * 0.35)], cols[int(w * 0.65): int(w * 0.85)]])
    return bool(abs(mid.min() - sides.mean()) > 18 or abs(mid.max() - sides.mean()) > 18)


def check_image(data: bytes) -> dict:
    """PRD 1.3: is this photo good enough to read? Returns issues with a plain retake message."""
    img = _open(data)
    a = _working(img)
    blur = _blur_score(a)
    mean, std = float(a.mean()), float(a.std())
    skew = _skew_angle(img)
    spread = _is_spread(img, a)
    issues = []
    if blur < BLUR_MIN:
        issues.append({"code": "blurry", "severity": "retake",
                       "message": "This photo is blurry. Hold the phone steady and tap to focus on the text, then retake."})
    if mean < DARK_MAX:
        issues.append({"code": "dark", "severity": "retake",
                       "message": "Too dark to read. Move to better light or turn on the flash, then retake."})
    elif mean > BRIGHT_MIN and std < CONTRAST_MIN:  # a clean white page is bright too: glare also kills contrast
        issues.append({"code": "washed_out", "severity": "retake",
                       "message": "Too bright or glare on the page. Tilt the book away from the light, then retake."})
    if std < CONTRAST_MIN and DARK_MAX <= mean <= BRIGHT_MIN:
        issues.append({"code": "low_contrast", "severity": "warn",
                       "message": "The text is faint. Fill the frame with the page for a clearer photo."})
    if min(img.size) < MIN_SIDE:
        issues.append({"code": "low_resolution", "severity": "warn",
                       "message": "This photo is small. Move closer so the page fills the frame."})
    if abs(skew) > SKEW_WARN:
        issues.append({"code": "tilted", "severity": "fixed",
                       "message": f"The page is tilted about {abs(skew):.0f}°. We'll straighten it for you."})
    if spread:
        issues.append({"code": "spread", "severity": "fixed",
                       "message": "This looks like two pages. We'll split it into left and right pages."})
    ok = not any(i["severity"] == "retake" for i in issues)
    return {
        "ok": ok,
        "retake": not ok,
        "issues": issues,
        "metrics": {"sharpness": round(blur, 1), "brightness": round(mean, 1), "contrast": round(std, 1),
                    "skew_degrees": skew, "spread": spread, "width": img.size[0], "height": img.size[1]},
    }


def _prepare_pages(data: bytes) -> list[tuple[bytes, dict]]:
    """Straighten and split one photo into page images (PNG bytes) with its check report."""
    report = check_image(data)
    img = _open(data)
    m = report["metrics"]
    if abs(m["skew_degrees"]) > 1.0:
        img = img.rotate(m["skew_degrees"], resample=Image.BICUBIC, expand=True, fillcolor=(255, 255, 255))
    parts = [img]
    if m["spread"]:
        w, h = img.size
        parts = [img.crop((0, 0, w // 2, h)), img.crop((w // 2, 0, w, h))]
    out = []
    for p in parts:
        p = p.copy()
        p.thumbnail((2400, 2400))
        buf = io.BytesIO()
        p.save(buf, "PNG", optimize=True)
        out.append((buf.getvalue(), report))
    return out


def _pdf_pages(data: bytes) -> list[bytes]:
    import fitz

    doc = fitz.open(stream=data, filetype="pdf")
    return [page.get_pixmap(dpi=200).tobytes("png") for page in doc]


# ---------- 1.5 Digitise mode + 1.10 page check report ----------

_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()
UNREADABLE_CHARS = 40


def _job_dir(job_id: str):
    d = rd.MEDIA_DIR / "jobs" / job_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def start_digitise(files: list[tuple[str, bytes]], title: str | None, language: str) -> dict:
    """Batch photos (or a scanned PDF) → one book. Runs in the background; poll digitise_status."""
    if not files:
        raise ValueError("Add at least one page photo.")
    job_id = uuid.uuid4().hex[:12]
    pages: list[dict] = []
    d = _job_dir(job_id)
    for name, data in files:
        low = name.lower()
        sources = [(data, None)] if not low.endswith(".pdf") else [(b, None) for b in _pdf_pages(data)]
        for src, _ in sources:
            for png, report in _prepare_pages(src):
                idx = len(pages)
                (d / f"page-{idx}.png").write_bytes(png)
                pages.append({"index": idx, "source": name, "status": "queued", "chars": 0,
                              "issues": report["issues"], "check_ok": report["ok"]})
    job = {"id": job_id, "uid": user_state.current(), "status": "reading", "title": title, "language": language, "total": len(pages),
           "done": 0, "pages": pages, "book_id": None, "error": None, "started": time.time()}
    with _jobs_lock:
        _jobs[job_id] = job
    threading.Thread(target=_run_digitise, args=(job_id,), daemon=True).start()
    return digitise_status(job_id)


def _read_page(job_id: str, idx: int, language: str) -> str:
    png = (_job_dir(job_id) / f"page-{idx}.png").read_bytes()
    return sarvam.parse_document(png, f"page-{idx}.png", language)


def _run_digitise(job_id: str) -> None:
    job = _jobs[job_id]
    try:
        def work(p: dict) -> None:
            p["status"] = "reading"
            try:
                md = _read_page(job_id, p["index"], job["language"])
            except sarvam.CreditsExhausted:
                raise
            except sarvam.SarvamError as e:
                md = ""
                p["error"] = str(e)
            (_job_dir(job_id) / f"page-{p['index']}.md").write_text(md, encoding="utf-8")
            text = " ".join(ingest_mod._markdown_to_paragraphs(md))
            p["chars"] = len(text)
            p["status"] = "ok" if len(text) >= UNREADABLE_CHARS else "unreadable"
            if p["status"] == "unreadable":
                p["message"] = "We couldn't read this page. Retake it with the whole page in frame and good light."
            job["done"] += 1

        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(work, job["pages"]))
        _assemble(job_id)
    except sarvam.CreditsExhausted:
        job.update(status="error", error="Sarvam credits have run out. Top up the account to continue.")
    except Exception as e:  # keep the job visible with a plain message
        job.update(status="error", error=f"Couldn't build the book: {e}")


def _assemble(job_id: str) -> None:
    job = _jobs[job_id]
    d = _job_dir(job_id)
    paras: list[str] = []
    first_md = ""
    for p in job["pages"]:
        md_path = d / f"page-{p['index']}.md"
        md = md_path.read_text(encoding="utf-8") if md_path.exists() else ""
        if p["status"] == "ok":
            first_md = first_md or md
            paras.extend(ingest_mod._markdown_to_paragraphs(md))
    if not paras:
        job.update(status="error", error="None of the pages could be read. Retake them in better light.")
        return
    title = job["title"] or "Digitised book"
    raw = [c for c in ingest_mod._split_by_headings(paras, title) if c.paragraphs]
    b = ingest_mod.build_book(raw)
    b.update({"title": title, "author": None, "format": "photos", "image_pages": [],
              "language": job["language"]})
    if job.get("uid") not in (None, "local"):
        b["owner"] = job["uid"]
    if job.get("book_id"):
        b["id"] = job["book_id"]  # a retake rebuilds the same book (positions change, so the Brain restarts)
    book_id = store.save_book(b)
    job["book_id"] = book_id
    _on_my_shelf(book_id, job.get("uid"))  # a background thread: the request's reader is kept on the job
    _save_cover_from_png((d / f"page-{job['pages'][0]['index']}.png").read_bytes(), book_id)
    _index(book_id, None, b)
    rd.update(book_id, lambda s: s.__setitem__("page_report", {
        "job_id": job_id, "pages": [{k: p.get(k) for k in ("index", "source", "status", "chars", "issues", "message")}
                                    for p in job["pages"]]}))
    job["status"] = "done"


def _own_job(job_id: str) -> dict:
    """The job, only for the reader who started it."""
    job = _jobs.get(job_id)
    if job is None or job.get("uid") != user_state.current():
        raise LookupError("Digitise job not found.")
    return job


def digitise_status(job_id: str) -> dict:
    job = _own_job(job_id)
    unreadable = [p for p in job["pages"] if p["status"] == "unreadable"]
    warned = [p for p in job["pages"] if not p.get("check_ok", True)]
    return {
        "id": job["id"], "status": job["status"], "total": job["total"], "done": job["done"],
        "book_id": job["book_id"], "error": job["error"],
        "report": {  # PRD 1.10
            "pages": [{k: p.get(k) for k in ("index", "source", "status", "chars", "issues", "message", "error")}
                      for p in job["pages"]],
            "readable": sum(1 for p in job["pages"] if p["status"] == "ok"),
            "unreadable": [p["index"] for p in unreadable],
            "flagged_at_capture": [p["index"] for p in warned],
            "summary": (f"All {job['total']} pages read." if not unreadable and job["status"] == "done" else
                        f"{len(unreadable)} of {job['total']} pages couldn't be read. Tap a page to retake it."
                        if unreadable else f"Reading page {job['done']} of {job['total']}…"),
        },
    }


def retake_page(job_id: str, index: int, data: bytes) -> dict:
    """One-tap retake (1.10): replace a page photo, re-read it, rebuild the book."""
    job = _own_job(job_id)
    if not 0 <= index < len(job["pages"]):
        raise LookupError("Page not found.")
    report = check_image(data)
    png, _ = _prepare_pages(data)[0]
    (_job_dir(job_id) / f"page-{index}.png").write_bytes(png)
    p = job["pages"][index]
    p.update(status="queued", issues=report["issues"], check_ok=report["ok"], message=None, error=None)
    job["done"] -= 1
    job["status"] = "reading"

    def run() -> None:
        try:
            md = _read_page(job_id, index, job["language"])
            (_job_dir(job_id) / f"page-{index}.md").write_text(md, encoding="utf-8")
            text = " ".join(ingest_mod._markdown_to_paragraphs(md))
            p.update(chars=len(text), status="ok" if len(text) >= UNREADABLE_CHARS else "unreadable")
            job["done"] += 1
            _assemble(job_id)
        except sarvam.CreditsExhausted:
            job.update(status="error", error="Sarvam credits have run out.")
        except Exception as e:
            job.update(status="error", error=str(e))

    threading.Thread(target=run, daemon=True).start()
    return digitise_status(job_id)


def page_report(book_id: str) -> dict:
    """PRD 1.10 for any book: digitise report, or PDF pages with no text layer."""
    b = rd.book(book_id)
    saved = rd.load(book_id).get("page_report")
    if saved:
        job = _jobs.get(saved["job_id"])
        return digitise_status(saved["job_id"])["report"] if job else saved
    pages = b.get("image_pages") or []
    return {"pages": [{"index": p - 1, "status": "unreadable", "message": "This page is an image with no text layer."}
                      for p in pages],
            "unreadable": [p - 1 for p in pages], "readable": None,
            "summary": "Every page has text." if not pages else f"{len(pages)} page(s) had no text layer."}


# ---------- 1.7 Auto title, author, cover ----------

COVER_SIDE = 700


def _save_cover_from_png(png: bytes, book_id: str) -> None:
    try:
        img = Image.open(io.BytesIO(png)).convert("RGB")
        img.thumbnail((COVER_SIDE, COVER_SIDE))
        img.save(rd.media_dir(book_id) / "cover.jpg", "JPEG", quality=82)
    except Exception:
        pass


def _cover_from_file(filename: str, data: bytes, book_id: str) -> None:
    low = filename.lower()
    try:
        if low.endswith(".pdf"):
            import fitz

            doc = fitz.open(stream=data, filetype="pdf")
            if len(doc):
                _save_cover_from_png(doc[0].get_pixmap(dpi=110).tobytes("png"), book_id)
        elif low.endswith(".epub"):
            import zipfile

            with zipfile.ZipFile(io.BytesIO(data)) as z:
                names = [n for n in z.namelist() if re.search(r"cover.*\.(jpe?g|png)$", n, re.I)]
                if not names:
                    names = [n for n in z.namelist() if re.search(r"\.(jpe?g|png)$", n, re.I)][:1]
                if names:
                    _save_cover_from_png(z.read(names[0]), book_id)
        elif low.endswith((".jpg", ".jpeg", ".png")):
            _save_cover_from_png(data, book_id)
    except Exception:
        pass


def cover_path(book_id: str):
    p = rd.media_dir(book_id) / "cover.jpg"
    return p if p.exists() else None


META_SYSTEM = """You read the first pages of a book (title page, front matter) and find its title and author.
Use ONLY the text given. Never use outside knowledge to fill in a name that is not printed in the text.
If the title or the author is not clearly printed, use null. Copy them exactly as printed (fix only ALL-CAPS to Title Case).
Reply JSON: {"title": str|null, "author": str|null, "evidence": str (the few words of the text where you found them, copied exactly)}"""


def suggest_meta(book_id: str) -> dict:
    b = rd.book(book_id)
    text = ""
    for ch in b["chapters"][:3]:
        text += f"\n\n[{ch['title']}]\n" + "\n".join(rd.passage_text(p) for p in ch["passages"][:30])
        if len(text) > 4000:
            break
    data = sarvam.chat_json(META_SYSTEM, text[:4500], max_tokens=2000)
    title, author = data.get("title"), data.get("author")
    evidence = (data.get("evidence") or "").strip()
    # Grounding check: keep a suggestion only if it appears in the pages we sent.
    low = re.sub(r"\s+", " ", text.lower())
    def found(s):
        return bool(s) and all(w in low for w in re.findall(r"\w+", s.lower()) if len(w) > 2)
    return {
        "current": {"title": b["title"], "author": b.get("author")},
        "suggested": {"title": title if found(title) else None, "author": author if found(author) else None},
        "evidence": evidence if evidence and evidence.lower()[:40] in low else None,
        "has_cover": cover_path(book_id) is not None,
        "confirmed": rd.load(book_id).get("meta_confirmed", False),
    }


def confirm_meta(book_id: str, title: str, author: str | None) -> dict:
    """One-tap confirm (store.update_key, so a Brain build in progress never overwrites it)."""
    title = title.strip()
    if not title:
        raise ValueError("Title can't be empty.")
    rd.book(book_id)
    store.update_key(book_id, "title", title)
    store.update_key(book_id, "author", (author or "").strip() or None)
    b = rd.book(book_id)
    rd.update(book_id, lambda s: s.update(meta_confirmed=True))
    return store.summary(b)


# ---------- 1.6 Mixed-language pages ----------

def _lid(text: str) -> str | None:
    payload = {"input": text[:1000]}

    def call() -> dict:
        r = sarvam._get_client().text.identify_language(input=text[:1000])
        return {"language": getattr(r, "language_code", None), "script": getattr(r, "script_code", None)}

    try:
        return sarvam._cached("lid", payload, call).get("language")
    except sarvam.CreditsExhausted:
        raise
    except sarvam.SarvamError:
        return None


def detect_languages(book_id: str, refresh: bool = False) -> dict:
    """Language per paragraph: script first (free), Sarvam language ID only for Devanagari (Hindi vs Marathi etc.)."""
    saved = rd.load(book_id).get("languages")
    b = rd.book(book_id)
    if saved and not refresh and saved.get("total_positions") == b["total_positions"]:
        return saved
    book_lang = b.get("language", "en-IN")
    by_passage: dict[str, str] = {}
    chapters: dict[str, dict[str, int]] = {}
    totals: dict[str, int] = {}
    for ch in b["chapters"]:
        deva_sample = " ".join(rd.passage_text(p) for p in ch["passages"] if rd.script_of(rd.passage_text(p))[0] == "deva")
        deva_lang = None
        if deva_sample:
            deva_lang = book_lang if book_lang in ("hi-IN", "mr-IN") else None
            found = _lid(deva_sample) if len(deva_sample) > 40 else None
            deva_lang = found if found and found.endswith("-IN") else (deva_lang or "hi-IN")
        counts: dict[str, int] = {}
        for p in ch["passages"]:
            text = rd.passage_text(p)
            script, _ = rd.script_of(text)
            code = deva_lang if script == "deva" else rd.SCRIPT_LANG.get(script, book_lang)
            by_passage[str(p["start"])] = code
            n = len(text)
            counts[code] = counts.get(code, 0) + n
            totals[code] = totals.get(code, 0) + n
        chapters[str(ch["index"])] = counts
    total = sum(totals.values()) or 1
    result = {
        "total_positions": b["total_positions"],
        "book_language": book_lang,
        "mix": {k: round(v / total, 3) for k, v in sorted(totals.items(), key=lambda kv: -kv[1])},
        "mixed": sum(1 for v in totals.values() if v / total > 0.05) > 1,
        "chapters": {k: {c: round(n / (sum(v.values()) or 1), 3) for c, n in v.items()} for k, v in chapters.items()},
        "by_passage": by_passage,
    }
    rd.update(book_id, lambda s: s.__setitem__("languages", result))
    return result


def page_languages(book_id: str, chapter: int, page: int) -> dict:
    data = detect_languages(book_id)
    b = rd.book(book_id)
    ps = rd.page_passages(rd.chapter(b, chapter), page)
    return {"chapter": chapter, "page": page,
            "passages": [{"start": p["start"], "language": data["by_passage"].get(str(p["start"]), data["book_language"])}
                         for p in ps],
            "book_mix": data["mix"], "mixed": data["mixed"]}


# ---------- 1.9 Already on the shelf ----------

def _sketch(b: dict, k: int = 64) -> list[int]:
    """Bottom-k MinHash over 8-word shingles of the whole text: same book in another format still matches."""
    ws = re.findall(r"[a-z\u0900-\u0dff]+", " ".join(rd.passage_text(p) for ch in b["chapters"] for p in ch["passages"]).lower())
    hashes = {zlib.crc32(" ".join(ws[i:i + 8]).encode()) for i in range(max(len(ws) - 7, 1))}
    return sorted(hashes)[:k]


def _similarity(a: list[int], b: list[int]) -> float:
    if not a or not b:
        return 0.0
    k = min(len(a), len(b))
    union = sorted(set(a) | set(b))[:k]
    sa, sb = set(a), set(b)
    return sum(1 for h in union if h in sa and h in sb) / k


def _index(book_id: str, sha: str | None, b: dict) -> None:
    sk = _sketch(b)
    def fn(s):
        if sha:
            s["hashes"][sha] = book_id
        s["fingerprints"][book_id] = {"n": b["total_positions"], "sketch": sk}
    rd.library_update(fn)


def _ensure_indexed() -> dict:
    lib = rd.library_load()
    for summ in store.list_books():
        fp = lib["fingerprints"].get(summ["id"])
        if fp is None or fp["n"] != summ["total_positions"]:
            b = store.get_book(summ["id"])
            if b:
                _index(summ["id"], None, b)
    return rd.library_load()


def check_duplicate(sha256: str | None = None, book: dict | None = None) -> dict | None:
    lib = _ensure_indexed()
    if sha256:
        bid = lib["hashes"].get(sha256)
        if bid and (found := store.get_book(bid)) and access.can_read(found):
            return {"book": store.summary(store.get_book(bid)), "reason": "same_file", "similarity": 1.0}
    if book is not None:
        sk = _sketch(book)
        best, best_sim = None, 0.0
        for bid, fp in lib["fingerprints"].items():
            other = store.get_book(bid)
            if other is None or not access.can_read(other):
                continue
            sim = _similarity(sk, fp["sketch"])
            if sim > best_sim:
                best, best_sim = bid, sim
        if best and best_sim >= 0.5 and store.get_book(best):
            return {"book": store.summary(store.get_book(best)), "reason": "same_text", "similarity": round(best_sim, 2)}
    return None


def _on_my_shelf(book_id: str, uid: str | None = None) -> None:
    from app import catalogue, user_state  # catalogue imports ingest modules

    catalogue.remember_added(uid or user_state.current(), book_id)


def smart_upload(filename: str, data: bytes, language: str) -> dict:
    """Upload with shelf check (1.9), cover (1.7) and language map (1.6). Returns {duplicate, book, ...}."""
    sha = hashlib.sha256(data).hexdigest()
    if same_file := rd.library_load()["hashes"].get(sha):
        access.share(same_file)
    dup = check_duplicate(sha256=sha)
    if dup:
        _on_my_shelf(dup["book"]["id"])
        return {"duplicate": True, **dup, "message": "Already on your shelf. Opening it."}
    b = ingest_mod.ingest(filename, data, language)
    b["language"] = language
    if user_state.uid_var.get():
        b["owner"] = user_state.uid_var.get()
    dup = check_duplicate(book=b)
    if dup:
        rd.library_update(lambda s: s["hashes"].__setitem__(sha, dup["book"]["id"]))
        _on_my_shelf(dup["book"]["id"])
        return {"duplicate": True, **dup, "message": "This book is already on your shelf (another edition of the same text). Opening it."}
    book_id = store.save_book(b)
    _on_my_shelf(book_id)
    _index(book_id, sha, b)
    _cover_from_file(filename, data, book_id)
    langs = detect_languages(book_id)
    return {"duplicate": False, "book": store.summary(b), "languages": {"mix": langs["mix"], "mixed": langs["mixed"]},
            "has_cover": cover_path(book_id) is not None}


# ---------- 1.8 Waking Brain progress ----------

def wake_brain(book_id: str, upto_chapter: int | None = None) -> dict:
    """Ask the engine's background builder (brain.ensure_ahead) to read ahead, then report progress."""
    from app import brain as brain_mod

    b = rd.book(book_id)
    first = rd.story_start_chapter(b)
    if upto_chapter is None:
        brain_mod.ensure_ahead(book_id, first)
    else:
        brain_mod.ensure_ahead(book_id, min(upto_chapter, len(b["chapters"]) - 1), ahead=0)
    return brain_progress(book_id)


def brain_progress(book_id: str) -> dict:
    """brain.status counts plus unnamed silhouettes (kind + chapter only: nothing to spoil) for the thread view."""
    from app import brain as brain_mod

    b = rd.book(book_id)
    st = brain_mod.status(book_id)
    brain = b.get("brain") or {"chapters_done": [], "people": {}, "places": {}, "events": [], "threads": []}
    first = rd.story_start_chapter(b)
    target = st.get("target_chapter")
    done = sorted(brain["chapters_done"])
    upto = max(target if target is not None else first, max(done) if done else first)
    total = max(upto - first + 1, 1)
    done_n = sum(1 for c in done if first <= c <= upto)
    silhouettes = (
        [{"kind": "person", "chapter": p["first_chapter"]} for p in brain["people"].values()]
        + [{"kind": "place", "chapter": p["first_chapter"]} for p in brain["places"].values()]
        + [{"kind": "question", "chapter": t["chapter"]} for t in brain["threads"]]
    )
    silhouettes.sort(key=lambda s: s["chapter"])
    status = "error" if st.get("error") else "building" if st.get("working") else ("done" if done else "idle")
    return {
        "status": status,
        "error": st.get("error"),
        "chapters_total": total,
        "chapters_done": done_n,
        "current_chapter": None,
        "fraction": round(done_n / total, 3),
        "counts": {"people": st["people"], "places": st["places"], "events": st.get("events", len(brain["events"])),
                   "threads": st["threads"]},
        "silhouettes": silhouettes,
        "readable": True,  # chapter 1 is readable while the Brain builds ahead (PRD 1.2)
    }
