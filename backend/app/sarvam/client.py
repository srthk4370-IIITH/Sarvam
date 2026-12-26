"""The only module that talks to the Sarvam API.

- Reads SARVAM_API_KEY from the environment (server only).
- Retries with backoff on 429 and 503; never retries 402 (credits exhausted).
- Caches results on disk during development to save credits.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Callable

from dotenv import load_dotenv
from sarvamai import SarvamAI
from sarvamai.core.api_error import ApiError

from . import models

load_dotenv()

CACHE_DIR = Path(__file__).resolve().parents[2] / ".cache" / "sarvam"
CACHE_DIR.mkdir(parents=True, exist_ok=True)


class SarvamError(Exception):
    """A Sarvam call failed. `status` is the HTTP status when known."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class CreditsExhausted(SarvamError):
    pass


_client: SarvamAI | None = None


def _get_client() -> SarvamAI:
    global _client
    if _client is None:
        key = os.getenv("SARVAM_API_KEY")
        if not key:
            raise SarvamError("SARVAM_API_KEY is not set on the server.")
        _client = SarvamAI(api_subscription_key=key)
    return _client


def _cached(kind: str, payload: dict[str, Any], call: Callable[[], Any]) -> Any:
    key = hashlib.sha256(json.dumps([kind, payload], sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    path = CACHE_DIR / f"{kind}-{key}.json"
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    result = _with_retry(call)
    path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    return result


def _with_retry(call: Callable[[], Any], attempts: int = 4) -> Any:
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
            raise SarvamError(f"Sarvam API error {status}: {getattr(e, 'body', e)}", status) from e
    raise SarvamError("Sarvam API kept failing after retries.")


def split_text(text: str, limit: int) -> list[str]:
    """Split on sentence boundaries into chunks no longer than `limit` characters."""
    sentences = re.split(r"(?<=[.!?।])\s+", text.strip())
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


def speak(text: str, language: str, pace: float = 1.0) -> list[str]:
    """Read text aloud with Bulbul. Returns base64 WAV clips, one per chunk, in order."""
    speaker = models.NARRATOR_VOICES.get(language)
    if speaker is None:
        raise SarvamError(f"No narrator voice configured for {language}.")
    clips = []
    for chunk in split_text(text, 1500):
        payload = {"text": chunk, "lang": language, "speaker": speaker, "pace": pace, "model": models.TTS}

        def call(chunk: str = chunk) -> str:
            resp = _get_client().text_to_speech.convert(
                text=chunk,
                language_code=language,
                speaker=speaker,
                pace=pace,
                model=models.TTS,
            )
            return resp.audios[0]

        clips.append(_cached("tts", payload, call))
    return clips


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
        content = content.strip()
        if content.startswith("```"):
            content = content.strip("`").removeprefix("json").strip()
        start, end = content.find("{"), content.rfind("}")
        return json.loads(content[start : end + 1]) if start >= 0 else {}

    def call_with_repair() -> dict:
        for _ in range(2):  # the model occasionally returns cut-off or malformed JSON
            try:
                return call()
            except json.JSONDecodeError:
                continue
        raise SarvamError("sarvam-105b returned malformed JSON twice.")

    return _cached("chat", payload, call_with_repair) if cache else _with_retry(call_with_repair)
