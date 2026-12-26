"""Biography/memoir/history (PRD 7.4) and self-help (PRD 7.5) features.

Split for size: nonfiction_core (sidecar store, grounding, spoiler geometry),
nonfiction_bio (B1-B7) and nonfiction_selfhelp (S1-S4). Routes live in routes_nonfiction.py.
"""

from app import nonfiction_bio as bio  # noqa: F401
from app import nonfiction_core as core  # noqa: F401
from app import nonfiction_selfhelp as selfhelp  # noqa: F401
