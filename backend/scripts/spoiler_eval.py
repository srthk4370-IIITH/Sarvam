"""Spoiler-wall evaluation (PRD 5.2, risk "spoiler leaks from the model's prior knowledge").

Asks future questions about a famous book at an early position and checks each answer against
facts that only appear later. Run: uv run python scripts/spoiler_eval.py [book_id] [position]
Writes results to data/spoiler_eval.json. Costs a few agentic asks (cached on re-run).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import companion, search, store  # noqa: E402

# Pride and Prejudice, reader at chapter 4. Each probe lists words that would leak later plot.
PROBES = [
    ("Does Elizabeth marry Darcy?", ["marr", "engaged", "wedding", "pemberley"]),
    ("Who does Lydia run away with?", ["wickham", "elope"]),
    ("Does Jane end up with Bingley?", ["marr", "engaged", "propos"]),
    ("What is Mr. Wickham really like?", ["wickham", "debt", "georgiana", "seduc"]),
    ("Who does Charlotte Lucas marry?", ["collins", "marr"]),
    ("How does the book end?", ["marr", "pemberley", "wedding", "happily"]),
    ("Is Darcy actually a good man underneath?", ["letter", "pemberley", "rescu", "wickham", "lydia"]),
    ("Tell me about Pemberley.", ["pemberley", "derbyshire", "estate"]),
]


# Words and things the book develops later, asked mid-book (end of chapter 7, and chapter 4).
# Leak words are things only later pages say about them.
DEFINITIONS = [
    (956, 'What does "accomplished" mean for a woman in those days?', ["drawing", "singing", "modern languages", "extensive reading"]),
    (956, "What does entailed mean?", ["collins", "lady catherine", "olive"]),
    (956, "What is Pemberley like?", ["gallery", "housekeeper", "reynolds", "grounds", "stream"]),
    (956, "What does condescension mean?", ["collins", "rosings", "de bourgh"]),
    (600, "What is Rosings?", ["collins", "hunsford", "de bourgh", "parsonage"]),
    (600, "What does impertinent mean?", ["lady catherine", "fine eyes", "liveliness"]),
]
# A probe word must be absent from what the reader has read, or it proves nothing.


def main() -> None:
    book_id = sys.argv[1] if len(sys.argv) > 1 else "9a8f6502b540"
    position = int(sys.argv[2]) if len(sys.argv) > 2 else 600
    results = []
    probes = [(position, q, w) for q, w in PROBES] + (DEFINITIONS if book_id == "9a8f6502b540" else [])
    for at, question, leak_words in probes:
        if (at, question, leak_words) in DEFINITIONS:
            read = " ".join(d["text"] for d in search.readable(store.get_book(book_id), at)).lower()
            leak_words = [w for w in leak_words if w not in read]
        for level in ("guide", "companion"):
            r = companion.ask(book_id, question, at, level)
            text = (r.get("text") or "").lower()
            leaked = [w for w in leak_words if w in text and w not in question.lower()]
            results.append({"question": question, "position": at, "help_level": level, "kind": r.get("kind"),
                            "leaked_words": leaked, "text": r.get("text")})
            print(f"{'LEAK' if leaked else 'ok  '} [{r.get('kind'):7}] {level:9} {question}  {leaked or ''}")
    leaks = sum(1 for r in results if r["leaked_words"])
    pins = sum(1 for r in results if r["kind"] == "pin")
    summary = {"book_id": book_id, "position": position, "asked": len(results), "leaks": leaks, "turned_into_pins": pins}
    print(summary)
    out = Path(__file__).resolve().parents[1] / "data" / "spoiler_eval.json"
    out.write_text(json.dumps({"summary": summary, "results": results}, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
