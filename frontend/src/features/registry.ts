import type { ComponentType } from "react";
import type { FeatureDef, FeatureProps, Genre, Surface } from "./types";

/**
 * One registry of every ported feature. Each area folder exports `features` from its index.ts;
 * glob picks them up, so a missing or half-built area never breaks the app.
 * The command line searches this list, the desk/Brain/select-bar mount from it, and the voice
 * agent (PRD V1) uses the same ids as its tools.
 */
type AreaModule = { features?: FeatureDef[] } & Record<string, unknown>;
const modules = import.meta.glob<AreaModule>("./*/index.ts", { eager: true });

type Group = NonNullable<FeatureDef["group"]>;
const GROUPS: Record<Exclude<Group, "understand">, string[]> = {
  play: ["hot_seat", "forecasts", "clue_board", "suspects", "fair_play", "book_club", "guess_next_step", "storyteller", "sound_taps", "kids_corner", "read_along", "play_roles", "decision_points", "interview_at_age", "debate_author", "steelman", "teach_kid"],
  remember: ["word_bank", "keep_word", "your_sitting", "formula_sheet", "exam_mode", "anthology", "morning_line", "book_journal", "takeaways", "my_rulebook", "sit_with_line", "shaky_map"],
  share: ["guess_duel", "voice_notes", "recommend", "take_card"],
};
export const groupOf = (def: FeatureDef): Group =>
  def.group ?? (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).find((g) => GROUPS[g].includes(def.id)) ?? "understand";

/**
 * The hackathon cut (Sid, 28 Dec): tools that repeat another one or sit far from the core loop are
 * kept in the code but left off every screen, so each kind of book shows a short, clear set.
 * Why each one went: HACKATHON.md, "What we left out". Bring one back by deleting its line here,
 * or see everything on one device with localStorage `bb:all-tools` = true.
 */
export const HIDDEN = new Set([
  // fiction: the classics context lives in Historical background and Old words
  "author_card", "then_vs_city", "then_and_now", "chapter_naming",
  // biography: Their world covers the era; one place to talk to them (Interview)
  "era_card", "where_it_happened", "letters_across_time", "tellers",
  // study and ideas: one tool per need (Study pack, Debate, Steelman, Mind shift, Sit with a line)
  "shaky_map", "argument_map", "other_voice", "many_readings", "anthology",
  // reading: translation and Listen already cover these
  "read_aloud_yourself", "code_switch", "language_mix", "fold_filter", "your_voice",
]);
const showAll = (() => {
  try {
    return localStorage.getItem("bb:all-tools") === "true";
  } catch {
    return false;
  }
})();
export const isHidden = (id: string) => !showAll && HIDDEN.has(id);

export const FEATURES: FeatureDef[] = Object.values(modules)
  .flatMap((m) => m.features ?? [])
  .filter((f) => !isHidden(f.id))
  .map((f) => ({ ...f, group: groupOf(f), kidsOnly: f.genres.length === 1 && f.genres[0] === "children" }));

/** Named components areas export for hosts (moments, settings sheet, etc.). */
export function named<P = FeatureProps>(name: string): ComponentType<P> | null {
  for (const m of Object.values(modules)) {
    const v = m[name];
    if (typeof v === "function" || (typeof v === "object" && v && "$$typeof" in v)) return v as ComponentType<P>;
  }
  return null;
}

export const byId = (id: string) => FEATURES.find((f) => f.id === id) ?? null;

const PEOPLE_TOOLS = new Set(["character_cards", "hot_seat", "forecasts"]);
const NO_PEOPLE = new Set(["self_help", "academic", "ideas"]);

/** Children see only children's tools while reading; books without characters get no people panels. */
function fitsGenre(f: FeatureDef, primary: string | null | undefined): boolean {
  if (primary === "children" && ["desk", "line", "brain"].includes(f.surface)) return f.genres.includes("children");
  return !(primary && NO_PEOPLE.has(primary) && PEOPLE_TOOLS.has(f.id));
}

/** The traits reply (GET /books/{id}/traits), as far as the picks need it. */
export type ChapterTraits = {
  genre?: string | { primary?: string | null; subgenre?: string | null } | null;
  active?: { feature: string; why?: string }[];
};

const LEADS: Record<string, [string, string][]> = {
  romance_drama: [["hot_seat", "Ask two of them the same thing"], ["forecasts", "Sun or storm between these two?"], ["character_cards", "Keep track of who's who"]],
  mystery_thriller: [["clue_board", "A mystery: pin what feels off"], ["suspects", "Who do you suspect?"], ["fair_play", "Were the clues there?"]],
  fantasy_scifi: [["lore_codex", "This world has its own words"], ["world_rules", "Note the rules of this world"]],
};
const SITTING: [string, string] = ["your_sitting", "See where to stop next"];
const JOURNAL: [string, string] = ["book_journal", "Write down what stayed"];
const DEFAULTS: Record<string, [string, string][]> = {
  fiction: [["character_cards", "The people so far"], ["book_club", "Talk over what you just read"], SITTING, ["word_bank", "Words worth keeping"], JOURNAL, ["voice_notes", "Leave a spoken note here"], ["guess_duel", "Bet a friend on what comes next"]],
  children: [["kids_corner", "Have it read to you"], ["read_along", "Read it aloud together"], ["storyteller", "Say what happens next"], ["sound_taps", "Tap to hear the sounds"]],
  life_history: [["their_world", "When and where this is"], ["decision_points", "Choose before they do"], ["interview_at_age", "Talk to them on your page"], ["life_timeline", "Their life up to your page"], SITTING, JOURNAL],
  self_help: [["try_it", "Try it for one day"], ["takeaways", "Keep the ideas"], ["my_rulebook", "Make your own edition"], SITTING, JOURNAL],
  academic: [["formula_sheet", "Your study pack"], ["guess_next_step", "Predict the next step"], ["teach_kid", "Explain it simply"], ["exam_mode", "Plan back from your test"], SITTING, JOURNAL],
  ideas: [["debate_author", "Argue back"], ["steelman", "Meet the strongest case"], ["mind_shift_meter", "Where do you stand now?"], ["thinkers_table", "Ask an author from your other books"], SITTING, JOURNAL],
  poetry_plays: [["sit_with_line", "Stay with one line"], ["play_roles", "A voice for every part"], ["recital", "Hear it read slowly"], JOURNAL, ["voice_notes", "Leave a spoken note here"]],
};

/** At most five tools for this chapter, each with why. The subgenre leads. `ok` is the reader's own gate for this book. */
export function deskPicks(traits: ChapterTraits | null, genre: string | null, ok: (def: FeatureDef) => boolean = () => true): { def: FeatureDef; why: string }[] {
  const g = typeof traits?.genre === "object" ? traits.genre : null;
  const primary = g?.primary ?? (typeof traits?.genre === "string" ? traits.genre : null) ?? genre;
  const sub = g?.subgenre ?? (genre && genre in LEADS ? genre : null);
  const wanted: [string, string][] = [
    ...((primary !== "children" && sub && LEADS[sub]) || []),
    ...(traits?.active ?? []).map((a): [string, string] => [a.feature, a.why ?? ""]),
    ...(DEFAULTS[primary ?? ""] ?? DEFAULTS.fiction),
  ];
  const out: { def: FeatureDef; why: string }[] = [];
  for (const [id, why] of wanted) {
    const def = byId(id);
    if (!def || def.surface === "line" || out.some((o) => o.def.id === id) || !ok(def)) continue;
    if (primary === "children" ? !def.genres.includes("children") : !fitsGenre(def, primary)) continue;
    out.push({ def, why: why || def.blurb });
    if (out.length === 5) break;
  }
  return out;
}

/** The backend's trait names that differ from the tool's id here. */
export const toolId = (feature: string) => (feature === "way_i_heard_it" ? "heard_it" : feature);

/** Features for a surface and a book's genre (primary, secondary), "any" always included. */
export function forSurface(surface: Surface, genres: (string | null | undefined)[]): FeatureDef[] {
  const g = new Set<string>(["any", ...genres.filter(Boolean).map(String)]);
  return FEATURES.filter((f) => f.surface === surface && f.genres.some((x: Genre) => g.has(x)) && fitsGenre(f, genres[0]));
}

/** Rank features for a free-text query (command line / voice). */
export function search(q: string, genres: (string | null | undefined)[] = []): FeatureDef[] {
  const t = q.trim().toLowerCase();
  if (!t) return [];
  const g = new Set<string>(["any", ...genres.filter(Boolean).map(String)]);
  return FEATURES.map((f) => {
    const hay = [f.title, f.blurb, f.prd, f.id.replace(/_/g, " "), ...(f.keywords ?? [])].join(" ").toLowerCase();
    let s = 0;
    if (f.title.toLowerCase().startsWith(t)) s += 5;
    for (const w of t.split(/\s+/)) if (hay.includes(w)) s += 2;
    if (f.genres.some((x) => g.has(x))) s += 1;
    return { f, s };
  })
    .filter((x) => x.s > 1)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.f)
    .slice(0, 8);
}
