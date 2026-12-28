"""The English strings the app ships: the only text POST /i18n will translate and cache.

The screens write their English inline, `t("key", "English")`, so the list is read from the frontend
source. i18n_shipped.json is the committed copy for servers that don't have that source; refresh it
with `uv run python -m app.i18n_shipped` after changing screen text.
"""

from __future__ import annotations

import ast
import json
import re
from functools import lru_cache
from pathlib import Path

SNAPSHOT = Path(__file__).with_suffix(".json")
FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "src"
SERVER_TEXT = Path(__file__).with_name("memory.py")  # fact labels and group names the screens translate

_QUOTES = (r'"(?:[^"\\\n]|\\.)*"', r"'(?:[^'\\\n]|\\.)*'", r"`(?:[^`\\$]|\\.)*`")
_STR = "|".join(_QUOTES)
_STATIC = re.compile(rf"\bt\(\s*({_STR})\s*,\s*({_STR})\s*,?\s*\)", re.S)
_DYNAMIC = re.compile(r"\bt\(\s*`([\w.]*\.)\$\{")


def _value(literal: str) -> str:
    body = literal[1:-1]
    return re.sub(r"\\(u[0-9a-fA-F]{4}|.)", lambda m: chr(int(m[1][1:], 16)) if len(m[1]) > 1
                  else {"n": "\n", "t": "\t"}.get(m[1], m[1]), body)


def scan(src: Path = FRONTEND) -> dict:
    """{"strings": {key: [english]}, "dynamic": {key prefix: [english]}}."""
    files = {p: p.read_text(encoding="utf-8") for p in sorted(src.rglob("*.ts*"))} if src.is_dir() else {}
    strings: dict[str, set[str]] = {}
    dynamic: dict[str, set[str]] = {}
    for path, text in files.items():
        for key, english in _STATIC.findall(text):
            strings.setdefault(_value(key), set()).add(_value(english))
        prefixes = _DYNAMIC.findall(text)
        if not prefixes:
            continue
        # keys built at run time: their English is a literal in this file or in a module it imports
        near = [text] + [t for p, t in files.items()
                         if re.search(rf"""from ["'][^"']*\b{re.escape(p.stem)}["']""", text) and p != path]
        # each quote kind on its own, so an apostrophe in prose can't swallow a double-quoted string
        literals = {_value(s) for t in near for quote in _QUOTES for s in re.findall(quote, t)}
        if SERVER_TEXT.stem in path.as_posix().lower():
            literals |= {n.value for n in ast.walk(ast.parse(SERVER_TEXT.read_text(encoding="utf-8")))
                         if isinstance(n, ast.Constant) and isinstance(n.value, str)}
        # screen text only: capitalised words and sentences, not class names, paths or ids
        literals = {s for s in literals if len(s) <= 200 and (s[:1].isupper() or re.fullmatch(r"[a-z]+( [a-z]+){0,4}", s))}
        literals |= {w for s in list(literals) if re.fullmatch(r"\w+", s) for w in (s, s.capitalize())}
        for prefix in prefixes:
            dynamic.setdefault(prefix, set()).update(literals)
    return {"strings": {k: sorted(v) for k, v in sorted(strings.items())},
            "dynamic": {k: sorted(v) for k, v in sorted(dynamic.items())}}


@lru_cache(maxsize=1)
def _catalogue() -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    strings: dict[str, set[str]] = {}
    dynamic: dict[str, set[str]] = {}
    saved = json.loads(SNAPSHOT.read_text(encoding="utf-8")) if SNAPSHOT.exists() else {}
    for found in (saved, scan()):
        for target, name in ((strings, "strings"), (dynamic, "dynamic")):
            for key, values in found.get(name, {}).items():
                target.setdefault(key, set()).update(values)
    return strings, dynamic


def is_shipped(key: str, english: str) -> bool:
    strings, dynamic = _catalogue()
    if english in strings.get(key, ()):
        return True
    return any(key.startswith(p) and re.fullmatch(r"[\w -]{1,60}", key[len(p):]) and english in values
               for p, values in dynamic.items())


if __name__ == "__main__":
    SNAPSHOT.write_text(json.dumps(scan(), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
