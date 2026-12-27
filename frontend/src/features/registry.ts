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

export const FEATURES: FeatureDef[] = Object.values(modules).flatMap((m) => m.features ?? []);

/** Named components areas export for hosts (moments, settings sheet, etc.). */
export function named<P = FeatureProps>(name: string): ComponentType<P> | null {
  for (const m of Object.values(modules)) if (typeof m[name] === "function") return m[name] as ComponentType<P>;
  return null;
}

export const byId = (id: string) => FEATURES.find((f) => f.id === id) ?? null;

/** Features for a surface and a book's genre (primary, secondary), "any" always included. */
export function forSurface(surface: Surface, genres: (string | null | undefined)[]): FeatureDef[] {
  const g = new Set<string>(["any", ...genres.filter(Boolean).map(String)]);
  return FEATURES.filter((f) => f.surface === surface && f.genres.some((x: Genre) => g.has(x)));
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
