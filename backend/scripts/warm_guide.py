"""Prepare one book's reading guide, with the paths for its suggested needs. Spends Sarvam credits.

Usage (from backend/):  uv run python scripts/warm_guide.py <book_id>
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import guide  # noqa: E402

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    needs = guide.warm(sys.argv[1])
    left = len(guide.missing(guide.get_book(sys.argv[1])))
    print(f"{needs} paths ready; {left} chapters still missing (run again to retry).")
