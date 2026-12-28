/** The category the app put a book in (PRD 7.15: every book shows it, so the tools it gets make sense). */
export type Genre = { primary?: string | null; secondary?: string | null; subgenre?: string | null } | null | undefined;

export const CATEGORY_LABEL: Record<string, string> = {
  fiction: "Fiction",
  life_history: "Life & history",
  self_help: "Self-help",
  academic: "Academic",
  ideas: "Ideas",
  poetry_plays: "Poetry & plays",
  children: "Children's",
};
export const SUBGENRE_LABEL: Record<string, string> = {
  fantasy_scifi: "fantasy & sci-fi",
  mystery_thriller: "mystery",
  romance_drama: "romance & drama",
  adventure: "adventure",
  literary: "literary",
};

export function categoryText(g: Genre): string | null {
  if (!g?.primary || !CATEGORY_LABEL[g.primary]) return null;
  const sub = g.subgenre && SUBGENRE_LABEL[g.subgenre];
  return sub ? `${CATEGORY_LABEL[g.primary]} · ${sub}` : CATEGORY_LABEL[g.primary];
}

export function CategoryChip({ genre, className = "" }: { genre: Genre; className?: string }) {
  const t = categoryText(genre);
  if (!t) return null;
  return (
    <span title="The kind of book this is; its tools follow from it" className={`${/(^| )hidden( |$)/.test(className) ? "" : "inline-flex"} items-center rounded-full border border-maroon-3/40 bg-maroon/15 px-2.5 py-0.5 text-[11px] tracking-wide text-maroon-3 uppercase ${className}`}>
      {t}
    </span>
  );
}
