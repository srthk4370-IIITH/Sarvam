import { Link } from "react-router";
import { FEATURES } from "@/features/registry";
import type { FeatureDef } from "@/features/types";

const GROUPS = ["When you open a book", "While reading", "Hold a line", "Chapter end", "Leaving the book", "Book end", "Between books"] as const;
const BY_ID: Record<string, (typeof GROUPS)[number]> = {
  background: "When you open a book", author_card: "When you open a book",
  cliff_bookmark: "Leaving the book", morning_line: "Leaving the book",
  end_of_book: "Book end", reveal_reactions: "Book end", recommend: "Book end",
  mind_shift_meter: "Chapter end", shaky_map: "Chapter end", argument_map: "Chapter end", takeaways: "Chapter end", my_rulebook: "Chapter end",
  chapter_naming: "Chapter end", book_club: "Chapter end", storyteller: "Chapter end", formula_sheet: "Chapter end",
};

function groupFor(f: FeatureDef) {
  if (BY_ID[f.id]) return BY_ID[f.id];
  if (f.surface === "line") return "Hold a line";
  if (f.surface === "you" || f.surface === "settings") return "Between books";
  return "While reading";
}

/** "What can this room do?": every tool, grouped by the moment it belongs to. */
export default function RoomGuide() {
  return (
    <div className="mx-auto max-w-3xl px-5 pt-16 pb-24 font-sans">
      <Link to="/you" className="text-sm text-ivory-3 hover:text-ivory">← Back</Link>
      <h1 className="mt-3 font-serif text-4xl text-ivory">What can this room do?</h1>
      {GROUPS.map((g) => {
        const tools = FEATURES.filter((f) => groupFor(f) === g);
        if (!tools.length) return null;
        return (
          <section key={g} className="mt-10">
            <h2 className="readout text-maroon-3">{g.toUpperCase()}</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {tools.map((f) => (
                <li key={f.id} className="flex gap-3 rounded-xl border border-line-2 p-3">
                  <f.icon size={16} />
                  <span>
                    <span className="block font-serif text-lg text-ivory">{f.title}</span>
                    <span className="block text-[13px] text-ivory-3">{f.blurb}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
