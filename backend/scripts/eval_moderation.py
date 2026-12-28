"""Run tests/moderation_cases.json through one judge model, live (it spends Sarvam credits).

    uv run python scripts/eval_moderation.py --model prism
    uv run python scripts/eval_moderation.py --model 105b
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.sarvam import client as sarvam  # noqa: E402
from app.sarvam import models  # noqa: E402
from app.social import moderation  # noqa: E402


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--model", choices=("prism", "105b"), default="prism")
    moderation.JUDGE_MODEL = {"prism": models.DECISIONS, "105b": models.LLM}[args.parse_args().model]
    sys.stdout.reconfigure(encoding="utf-8")
    sarvam.CACHE_DIR = Path(tempfile.mkdtemp())  # a cached verdict would hide the real time
    cases = json.loads((ROOT / "tests" / "moderation_cases.json").read_text(encoding="utf-8"))
    missed, wrongly, failed, times, by_lists = [], [], [], [], 0
    for case in cases:
        listed = moderation.has_bad_word(case["text"])
        by_lists += listed and not case["allowed"]
        start = time.perf_counter()
        try:
            allowed = moderation.judge(case["text"])
        except Exception as e:
            failed.append(f"{case['text']}  ({e})")
            continue
        times.append(time.perf_counter() - start)
        if allowed and not case["allowed"] and not listed:
            missed.append(case["text"])
        if case["allowed"] and (listed or not allowed):
            wrongly.append(case["text"])
    print(f"model {moderation.JUDGE_MODEL}, {len(cases)} cases, {by_lists} stopped by the word lists alone")
    for name, rows in (("missed", missed), ("wrongly blocked", wrongly), ("no answer", failed)):
        print(f"\n{name}: {len(rows)}")
        for row in rows:
            print("  ", row)
    if times:
        late = sum(t > moderation.JUDGE_SECONDS for t in times)
        print(f"\nmedian {statistics.median(times):.2f} s, slowest {max(times):.2f} s, over {moderation.JUDGE_SECONDS} s: {late}")


if __name__ == "__main__":
    main()
