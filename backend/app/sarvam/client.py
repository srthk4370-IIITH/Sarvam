"""The only module that talks to the Sarvam API.

- Reads SARVAM_API_KEY from the environment (server only).
- Retries with backoff on 429 and 503; never retries 402 (credits exhausted).
- Caches results on disk during development to save credits.
"""

from __future__ import annotations

import contextvars
import hashlib
import json
import logging
import os
import re
import time
from pathlib import Path
from typing import Any, Callable

from dotenv import load_dotenv
import httpx
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from . import budget, models

load_dotenv()

CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "sarvam"
CACHE_DIR.mkdir(parents=True, exist_ok=True)


log = logging.getLogger(__name__)
FRIENDLY = "Couldn't prepare this. Try again in a moment."  # API error bodies are logged, never passed on

# A per-request override of the reader's talk language (else their profile's chosen one is used).
talk_language_var: contextvars.ContextVar[str | None] = contextvars.ContextVar("talk_language", default=None)


def talk_language() -> str | None:
    """The language the current reader chose to talk in, if any."""
    if talk_language_var.get():
        return talk_language_var.get()
    from app import user_state

    uid = user_state.uid_var.get()
    if not uid or uid.startswith("anon-"):
        return None
    try:
        from app import memory

        return memory.chosen_language(uid)
    except Exception:
        log.warning("talk language unavailable", exc_info=True)
        return None


def reply_language(requested: str | None = None) -> str:
    """Every AI reply and voice follows the chosen talk language; otherwise what was asked for."""
    return talk_language() or requested or "en-IN"


class SarvamError(Exception):
    """A Sarvam call failed. `status` is the HTTP status when known."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class CreditsExhausted(SarvamError):
    pass


class OverBudget(SarvamError):
    """This reader (or the whole server today) has used its share of Sarvam calls. Shown as a 429."""


def _charge(kind: str | None) -> None:
    if kind is None:
        return
    from app import user_state

    try:
        budget.charge(kind, user_state.uid_var.get())
    except budget.OverBudget as e:
        log.warning("Sarvam budget reached (%s) for %s", e.who, kind)
        raise OverBudget("You've used a lot of the book's voice and AI today. Give it an hour and try again."
                         if e.who == "reader" else "The demo has used today's AI share. Sign in to keep going."
                         if e.who == "demo" else "The reading room has used today's AI budget. Back tomorrow.",
                         429) from None


import threading as _threading

_inflight: dict[str, _threading.Lock] = {}
_inflight_guard = _threading.Lock()


_client: SarvamAI | None = None


def _get_client() -> SarvamAI:
    global _client
    if _client is None:
        key = os.getenv("SARVAM_API_KEY")
        if not key:
            log.error("SARVAM_API_KEY is not set on the server.")
            raise SarvamError(FRIENDLY)
        _client = SarvamAI(api_subscription_key=key)
    return _client


def _cached(kind: str, payload: dict[str, Any], call: Callable[[], Any]) -> Any:
    key = hashlib.sha256(json.dumps([kind, payload], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    path = CACHE_DIR / f"{kind}-{key}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    # Two readers asking for the same thing at once (the demo page's narration, say) wait for one call.
    with _inflight_guard:
        gate = _inflight.setdefault(key, _threading.Lock())
    with gate:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        result = _with_retry(call, kind=kind)
        path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    with _inflight_guard:
        _inflight.pop(key, None)
    return result


def _with_retry(call: Callable[[], Any], attempts: int = 4, kind: str | None = "chat") -> Any:
    """`kind` is what the call is charged as (see budget.COST); None when an outer layer already charged it."""
    _charge(kind)
    delay = 1.0
    for attempt in range(attempts):
        try:
            return call()
        except ApiError as e:
            status = getattr(e, "status_code", None)
            if status == 402:
                raise CreditsExhausted("Sarvam credits have run out.", 402) from e
            if status in (429, 503) and attempt < attempts - 1:
                time.sleep(delay)
                delay *= 2
                continue
            log.warning("Sarvam API error %s: %s", status, getattr(e, "body", e))
            raise SarvamError(FRIENDLY, status) from e
        except httpx.HTTPError as e:  # timeouts and dropped connections
            log.warning("Sarvam connection failed: %r", e)
            raise SarvamError(FRIENDLY) from e
    raise SarvamError(FRIENDLY)


# A dot that shortens a word is not the end of a sentence: "Mrs. Bennet", "St. Ives", "J. K. Rowling".
_SHORTENED = ("Mr", "Mrs", "Ms", "Dr", "St", "Rev", "Col", "Capt", "Lt", "Sgt", "Prof", "Jr", "Sr", "Mt", "Messrs")
# lookbehinds for sentence splitters: no split right after a title or an initial ("I." stays a sentence end)
NOT_AFTER_SHORTENED = "".join(rf"(?<!\b{a}\.)" for a in _SHORTENED) + r"(?<!\b[A-HJ-Z]\.)"
_SPOKEN_DOT = re.compile(
    rf"\b({'|'.join(_SHORTENED)})\."
    r"|\b([A-HJ-Z])\.(?=\s*[A-Z])(?!\s+(?:The|He|She|It|They|We|You|But|And|So|Then|There|This|That|In|On|At|As|If)\b)"
    r"|\b(I)\.(?=\s*[A-Z]\.)"
)


def spoken_text(text: str) -> str:
    """What Bulbul is given: without the dots of titles and initials, which some voices read as a full stop."""
    return _SPOKEN_DOT.sub(lambda m: (m[1] or m[2] or m[3]) + (" " if m.string[m.end():m.end() + 1].isalpha() else ""), text)


def split_text(text: str, limit: int) -> list[str]:
    """Split on sentence boundaries into chunks no longer than `limit` characters."""
    sentences = re.split(NOT_AFTER_SHORTENED + r"(?<=[.!?।])\s+", text.strip())
    chunks: list[str] = []
    current = ""
    for s in sentences:
        while len(s) > limit:  # a single very long sentence
            chunks.append(s[:limit])
            s = s[limit:]
        if len(current) + len(s) + 1 > limit and current:
            chunks.append(current)
            current = s
        else:
            current = f"{current} {s}".strip()
    if current:
        chunks.append(current)
    return chunks


def translate(text: str, target: str, source: str = "en-IN") -> str:
    """Translate book text with Sarvam Translate (formal, 23 languages)."""
    if target == source:
        return text
    parts = []
    for chunk in split_text(text, models.TRANSLATE_MAX_CHARS - 100):
        payload = {"input": chunk, "source": source, "target": target, "model": models.TRANSLATE}

        def call(chunk: str = chunk) -> str:
            resp = _get_client().text.translate(
                input=chunk,
                source_language_code=source,
                target_language_code=target,
                model=models.TRANSLATE,
            )
            return resp.translated_text

        parts.append(_cached("translate", payload, call))
    return " ".join(parts)


def speak_one(text: str, language: str, speaker: str, pace: float = 1.0, pitch: float | None = None,
              loudness: float | None = None, temperature: float | None = None) -> str:
    """One Bulbul request (one base64 WAV). Unset delivery params stay out of the cache key and the call."""
    if speaker.startswith(models.CLONED_VOICE_PREFIX):  # the reader's own voice (VC1): no pitch/loudness controls
        return clone_speak(text, language, speaker, pace)
    text = spoken_text(text)
    extra = {k: v for k, v in (("pitch", pitch), ("loudness", loudness), ("temperature", temperature)) if v is not None}
    payload = {"text": text, "lang": language, "speaker": speaker, "pace": pace, "model": models.TTS, **extra}

    def call() -> str:
        resp = _get_client().text_to_speech.convert(
            text=text,
            language_code=language,
            speaker=speaker,
            pace=pace,
            model=models.TTS,
            **extra,
        )
        return resp.audios[0]

    return _cached("tts", payload, call)


def speak(text: str, language: str | None = None, pace: float = 1.0, pitch: float | None = None, loudness: float | None = None,
          temperature: float | None = None, speaker: str | None = None) -> list[str]:
    """Read text aloud with Bulbul. Returns base64 WAV clips, one per chunk, in order."""
    language = language or reply_language()
    speaker = speaker or models.NARRATOR_VOICES.get(language)
    if speaker is None:
        raise SarvamError(f"No narrator voice configured for {language}.")
    return [speak_one(chunk, language, speaker, pace, pitch, loudness, temperature) for chunk in split_text(text, 1500)]


def extract_json(content: str) -> dict:
    """The first {...} block of a model reply, tolerating trailing commas, raw newlines in strings and text around it.
    Raises json.JSONDecodeError when there is no usable object."""
    start = content.find("{")
    if start < 0:
        raise json.JSONDecodeError("no JSON object", content, 0)
    depth, in_string, escaped, end = 0, False, False, len(content)
    for i in range(start, len(content)):
        c = content[i]
        if in_string:
            if escaped:
                escaped = False
            elif c == "\\":
                escaped = True
            elif c == '"':
                in_string = False
        elif c == '"':
            in_string = True
        elif c in "{[":
            depth += 1
        elif c in "}]":
            depth -= 1
            if depth == 0:
                end = i + 1
                break
    block = content[start:end]
    try:
        return json.loads(block, strict=False)
    except json.JSONDecodeError:
        return json.loads(re.sub(r",(\s*[}\]])", r"\1", block), strict=False)


def chat_json(system: str, user: str, max_tokens: int = 12000, cache: bool = True) -> dict:
    """Ask sarvam-105b for a JSON object. Cached by prompt during development."""
    payload = {"system": system, "user": user, "model": models.LLM, "max_tokens": max_tokens}

    def call() -> dict:
        resp = _get_client().chat.completions_v2(
            model=models.LLM,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            response_format={"type": "json_object"},
            reasoning_effort="low",
            max_tokens=max_tokens,
            temperature=0.2,
        )
        content = resp.choices[0].message.content or "{}"
        return extract_json(content) if "{" in content else {}

    def call_with_repair() -> dict:
        for _ in range(2):  # the model occasionally returns cut-off or malformed JSON
            try:
                return call()
            except json.JSONDecodeError:
                continue
        log.warning("sarvam-105b returned malformed JSON twice")
        raise SarvamError(FRIENDLY)

    return _cached("chat", payload, call_with_repair) if cache else _with_retry(call_with_repair)


def chat(messages: list[dict], model: str = models.LLM, tools: list[dict] | None = None,
         max_tokens: int = 4000, json_mode: bool = False, temperature: float = 0.3) -> Any:
    """One chat turn. Returns the assistant message (content + tool_calls). Not cached."""
    kwargs: dict[str, Any] = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": temperature}
    if tools:
        kwargs["tools"] = tools
        kwargs["tool_choice"] = "auto"
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}
    if model == models.LLM:
        kwargs["reasoning_effort"] = "low"

    def call() -> Any:
        return _get_client().chat.completions_v2(**kwargs).choices[0].message

    return _with_retry(call)


def converse(messages: list[dict], system: str, language: str | None = None) -> str:
    """A short conversational reply (sarvam-105b-conversations), in the reader's talk language."""
    lang = language or reply_language()
    msg = chat([{"role": "system", "content": f"{system}\nReply in the language with code {lang}."}, *messages],
               model=models.LLM_CONVERSATIONS, max_tokens=1000, temperature=0.6)
    return re.sub(r"<think>.*?</think>", "", msg.content or "", flags=re.DOTALL).strip()


def parse_json(content: str | None) -> dict:
    try:
        return extract_json(content or "")
    except json.JSONDecodeError:
        return {}


def decide(state: Any, questions: dict[str, dict]) -> dict:
    """Sarvam Prism: calibrated probabilities for yes/no (noul), choice and score questions."""
    payload = {"state": state, "questions": questions}

    def call() -> dict:
        resp = _get_client().decisions.create(model=models.DECISIONS, state=state, questions=questions)
        out = {}
        for qid, ans in resp.answers.items():
            out[qid] = ans.dict() if hasattr(ans, "dict") else dict(ans)
        return out

    return _cached("prism", payload, call)


def is_yes(state: Any, instructions: str, threshold: float = 0.5) -> tuple[bool, float]:
    ans = decide(state, {"q": {"type": "noul", "instructions": instructions}})["q"]
    p = float(ans.get("noul", 0.0))
    return p >= threshold, p


def choose(state: Any, instructions: str, options: dict[str, str]) -> tuple[str, dict]:
    ans = decide(state, {"q": {"type": "choice", "instructions": instructions, "criteria": options}})["q"]
    return ans.get("choice") or max(ans.get("probabilities", {"": 0}), key=lambda k: ans["probabilities"][k]), ans


def transcribe(audio: bytes, filename: str, language: str = "unknown") -> dict:
    """Saaras speech-to-text, codemix mode so Hinglish and mixed speech come out naturally."""
    def call() -> dict:
        resp = _get_client().speech_to_text.transcribe(
            file=(filename, audio), model=models.STT, mode="codemix", language_code=language,
        )
        return {"text": resp.transcript, "language": getattr(resp, "language_code", None) or language}

    return _with_retry(call, kind="stt")


def parse_document(data: bytes, filename: str, language: str = "en-IN", timeout_s: int = 240) -> str:
    """Sarvam Vision (Document AI Parse): scanned PDFs and page photos → Markdown text.

    Async job: submit, poll status, download the result ZIP, join the Markdown files in order.
    """
    import io
    import urllib.request
    import zipfile

    digest = hashlib.sha256(data).hexdigest()
    payload = {"sha": digest, "lang": language, "model": models.VISION}

    def call() -> str:
        c = _get_client()
        job = c.doc_ai.parse(file=[(filename, data)], language=language, output_format="md")
        start = time.time()
        while True:
            st = c.doc_ai.get_status(job.job_id)
            status = (st.status or "").lower()
            if status in ("completed", "partially_completed", "succeeded"):
                break
            if status in ("failed", "rejected", "error"):
                log.warning("Sarvam Vision job %s: %s", status, st.error)
                raise SarvamError("Couldn't read this file. Try a clearer copy.")
            if time.time() - start > timeout_s:
                raise SarvamError("Sarvam Vision is taking too long. Try fewer pages.")
            time.sleep(3)
        dl = c.doc_ai.get_download_url(job.job_id)
        req = urllib.request.Request(dl.url, headers=dict(dl.headers or {}), method=dl.method or "GET")
        with urllib.request.urlopen(req, timeout=60) as r:
            blob = r.read()
        texts = []
        try:
            with zipfile.ZipFile(io.BytesIO(blob)) as z:
                for name in sorted(z.namelist()):
                    if name.lower().endswith((".md", ".markdown", ".txt")):
                        texts.append(z.read(name).decode("utf-8", errors="replace"))
        except zipfile.BadZipFile:
            texts.append(blob.decode("utf-8", errors="replace"))
        return "\n\n".join(texts)

    return _cached("vision", payload, call)


# ---------- Embeddings (Token Factory: embeddinggemma-2) ----------
# The sarvamai SDK has no embeddings method yet, so this calls the documented REST endpoint directly.
EMBED_URL = "https://api.sarvam.ai/v2/embeddings"
EMBED_DOC_PREFIX = "title: none | text: "
EMBED_QUERY_PREFIX = "task: search result | query: "


def _embed_request(texts: list[str]) -> list[list[float]]:
    import urllib.error
    import urllib.request

    key = os.getenv("SARVAM_API_KEY")
    if not key:
        log.error("SARVAM_API_KEY is not set on the server.")
        raise SarvamError(FRIENDLY)
    _charge("embed")
    body = json.dumps({"model": models.EMBEDDINGS, "input": texts}).encode("utf-8")
    req = urllib.request.Request(EMBED_URL, data=body, method="POST",
                                 headers={"api-subscription-key": key, "Content-Type": "application/json"})
    delay = 1.0
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.loads(r.read())
            return [d["embedding"] for d in sorted(data["data"], key=lambda d: d["index"])]
        except urllib.error.HTTPError as e:
            if e.code == 402:
                raise CreditsExhausted("Sarvam credits have run out.", 402) from e
            if e.code in (429, 503) and attempt < 3:
                time.sleep(delay)
                delay *= 2
                continue
            log.warning("Sarvam embeddings error %s: %r", e.code, e.read()[:300])
            raise SarvamError(FRIENDLY, e.code) from e
    raise SarvamError(FRIENDLY)


def embed(texts: list[str], query: bool = False, batch: int = 32) -> list[list[float]]:
    """768-d unit vectors (dot product = cosine). Documents and queries get the model's task prefixes.

    Each text is cached on disk, so re-embedding a book costs nothing.
    """
    prefix = EMBED_QUERY_PREFIX if query else EMBED_DOC_PREFIX
    out: list[list[float] | None] = [None] * len(texts)
    todo: list[int] = []
    for i, t in enumerate(texts):
        path = CACHE_DIR / f"embed-{hashlib.sha256((prefix + t).encode('utf-8')).hexdigest()}.json"
        if path.exists():
            out[i] = json.loads(path.read_text(encoding="utf-8"))
        else:
            todo.append(i)
    for s in range(0, len(todo), batch):
        idxs = todo[s : s + batch]
        vecs = _embed_request([prefix + texts[i][:20000] for i in idxs])
        for i, v in zip(idxs, vecs):
            out[i] = v
            path = CACHE_DIR / f"embed-{hashlib.sha256((prefix + texts[i]).encode('utf-8')).hexdigest()}.json"
            path.write_text(json.dumps(v), encoding="utf-8")
    return out  # type: ignore[return-value]


# ---------- Paragraph-preserving translation (book export, long passages) ----------
import threading

TRANSLATE_BATCH_CHARS = 1800  # under sarvam-translate:v1's 2000-character input limit
TRANSLATE_MIN_GAP_S = 1.1  # stay under 60 requests/minute for uncached calls

_last_call = 0.0
_rate_lock = threading.Lock()


def _translate_block(text: str, target: str, source: str) -> str:
    """One Sarvam Translate request that keeps paragraph breaks ("\\n\\n").

    The shared `sarvam.translate` helper re-splits on sentences and joins with spaces, which loses
    paragraph breaks, so blocks that fit in one request go straight through the client's cached,
    retrying call path with the same cache key the helper uses.
    """
    global _last_call
    if target == source or not text.strip():
        return text
    if len(text) > models.TRANSLATE_MAX_CHARS - 100:
        return translate(text, target, source)
    payload = {"input": text, "source": source, "target": target, "model": models.TRANSLATE}

    def call() -> str:
        global _last_call
        with _rate_lock:
            wait = TRANSLATE_MIN_GAP_S - (time.time() - _last_call)
            if wait > 0:
                time.sleep(wait)
            _last_call = time.time()
        resp = _get_client().text.translate(
            input=text, source_language_code=source, target_language_code=target, model=models.TRANSLATE,
        )
        return resp.translated_text

    return _cached("translate", payload, lambda: _with_retry(call, kind=None))


def _batches(paragraphs: list[str], limit: int = TRANSLATE_BATCH_CHARS) -> list[list[str]]:
    out: list[list[str]] = []
    cur: list[str] = []
    size = 0
    for p in paragraphs:
        if cur and size + len(p) + 2 > limit:
            out.append(cur)
            cur, size = [], 0
        cur.append(p)
        size += len(p) + 2
    if cur:
        out.append(cur)
    return out


def translate_paragraphs(paragraphs: list[str], target: str, source: str) -> list[str]:
    if target == source:
        return list(paragraphs)
    result: list[str] = []
    for batch in _batches(paragraphs):
        if len(batch) == 1:
            result.append(_translate_block(batch[0], target, source).strip())
            continue
        translated = _translate_block("\n\n".join(batch), target, source)
        parts = [p.strip() for p in re.split(r"\n\s*\n", translated) if p.strip()]
        if len(parts) != len(batch):
            # Breaks were not kept this time: translate the batch paragraph by paragraph instead.
            parts = [_translate_block(p, target, source).strip() for p in batch]
        result.extend(parts)
    return result




# ---------- Read aloud yourself (RA1): Saaras word timestamps ----------

def transcribe_words(audio: bytes, filename: str, language: str = "unknown") -> dict:
    """One Saaras v4 request (30 s at most) with per-word times. Verbatim, so numbers stay as spoken. Not cached."""
    def call() -> dict:
        resp = _get_client().speech_to_text.transcribe(
            file=(filename, audio), model=models.STT, mode="verbatim", language_code=language,
            timestamp_granularity="word",
        )
        words = [{"text": w.text, "start": w.start, "end": w.end} for w in (getattr(resp, "words", None) or [])]
        return {"text": resp.transcript, "words": words}

    return _with_retry(call, kind="stt")


# ---------- Register dial (TR1): Mayura tones and roman script ----------

def translate_styled(text: str, target: str, source: str, mode: str, roman: bool = False) -> str:
    """Mayura translation in a chosen register, optionally in roman script. Cached per chunk."""
    parts = []
    for chunk in split_text(text, models.MAYURA_MAX_CHARS - 50):
        payload = {"input": chunk, "source": source, "target": target, "mode": mode, "roman": roman,
                   "model": models.TRANSLATE_COLLOQUIAL}

        def call(chunk: str = chunk) -> str:
            extra: dict[str, Any] = {"output_script": "roman"} if roman else {}
            return _get_client().text.translate(
                input=chunk, source_language_code=source, target_language_code=target,
                model=models.TRANSLATE_COLLOQUIAL, mode=mode, **extra,
            ).translated_text

        parts.append(_cached("register", payload, call))
    return " ".join(parts)


# ---------- Instant voice cloning, beta (VC1). Callers must have recorded explicit consent. ----------

def create_voice(audio_wav: bytes, name: str, language: str) -> str:
    """Save a cloned voice from a WAV reference clip; returns its voice_id."""
    def call() -> str:
        resp = _get_client().voice_cloning.create_voice(
            file=("reference.wav", audio_wav, "audio/wav"), name=name, language=language, style="audiobooks",
        )
        return resp.data.voice_id

    return _with_retry(call, kind="voice")


def delete_voice(voice_id: str) -> None:
    def call() -> None:
        try:
            _get_client().voice_cloning.delete_voice(voice_id)
        except ApiError as e:
            if getattr(e, "status_code", None) != 404:  # already gone
                raise

    _with_retry(call, kind=None)


def clone_speak(text: str, language: str, voice_id: str, pace: float = 1.0) -> str:
    """One base64 WAV in a cloned voice. Splits at the 1000-character request limit and joins the clips."""
    import base64
    import io
    import wave

    text = spoken_text(text)

    def one(chunk: str) -> str:
        payload = {"text": chunk, "lang": language, "voice": voice_id, "pace": pace}

        def call() -> str:
            return _get_client().voice_cloning.convert(
                text=chunk, voice_id=voice_id, language_code=language, pace=pace, output_audio_codec="wav",
            ).audio_b64

        return _cached("clone", payload, call)

    clips = [one(c) for c in split_text(text, models.CLONE_MAX_CHARS - 20)]
    if len(clips) == 1:
        return clips[0]
    out = io.BytesIO()
    with wave.open(out, "wb") as joined:
        for i, clip in enumerate(clips):
            with wave.open(io.BytesIO(base64.b64decode(clip))) as w:
                if i == 0:
                    joined.setparams(w.getparams())
                joined.writeframes(w.readframes(w.getnframes()))
    return base64.b64encode(out.getvalue()).decode("ascii")
