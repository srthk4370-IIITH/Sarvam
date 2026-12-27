/**
 * Calls used by the "book as a world" shell: classics shelf, ingest progress,
 * chapter-end moments and the traits registry. Every endpoint here may not exist yet
 * on the backend; callers treat a 404 as "not built yet" (isComingSoon) and fall back.
 */
import { API, ApiError, type BrainView } from "@/lib/api";
import { identityHeaders } from "@/lib/api-you";

async function get<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers: await identityHeaders(init?.headers) });
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail : res.status === 404 ? "Not Found" : "";
    throw new ApiError(detail || `Request failed (${res.status}).`, res.status);
  }
  return data as T;
}

/** A free public-domain book. `book_id` is set once it is in the library. */
export type Classic = {
  id: string;
  title: string;
  author?: string | null;
  language?: string;
  year?: number | string | null;
  blurb?: string | null;
  book_id?: string | null;
};

/** Chapter-by-chapter Brain build progress (endpoint may not exist yet). */
export type BrainProgress = {
  built_chapters?: number[];
  total_chapters?: number;
  stage?: string;
  people?: number;
  places?: number;
  threads?: number;
  done?: boolean;
};

/**
 * One moment at a breath mark (PRD 4.2a). Priority on the server:
 * envelope reveal > echo > prediction > wrap-up.
 */
export type Moment =
  | { kind: "envelope_reveal"; envelope_id?: string; question?: string; guess?: string; outcome?: string; correct?: boolean }
  | { kind: "echo"; prompt: string; about_chapter?: number | null }
  | { kind: "prediction"; question?: string }
  | { kind: "wrap_up"; prompt?: string }
  | { kind: null | "none" };

export type BrainCount = { people: number; places: number; threads: number; bonds: number; working?: boolean };
export type RegistryFeature = {
  feature: string;
  prd?: string;
  block?: string;
  tier?: number;
  label?: string;
  why?: string[];
};
export type Registry = { features: RegistryFeature[]; traits?: Record<string, string> };

export type ActiveFeature = { feature: string; label?: string; prd?: string; block?: string; why?: string; source?: string };
export type ChapterTraits = {
  active?: ActiveFeature[];
  available?: ActiveFeature[];
  genre?: { primary?: string; secondary?: string | null; subgenre?: string | null; classic?: boolean };
};

export const worldApi = {
  classics: () => get<Classic[] | { classics: Classic[] }>("/classics").then((r) => (Array.isArray(r) ? r : r.classics ?? [])),
  addClassic: (id: string) =>
    get<{ id?: string; book_id?: string }>(`/classics/${id}`, { method: "POST" }).then((r) => r.book_id ?? r.id ?? ""),
  brainProgress: (id: string) => get<BrainProgress>(`/books/${id}/brain/progress`),
  brainView: (id: string, position: number) => get<BrainView>(`/books/${id}/brain?position=${position}`),
  buildBrain: (id: string, upto: number) =>
    get<{ built_chapters: number[] }>(`/books/${id}/brain/build?upto_chapter=${upto}`, { method: "POST" }),
  moment: (id: string, position: number) =>
    get<Moment>(`/books/${id}/moment?position=${position}&event=chapter_end`),
  registry: () => get<Registry>("/traits/registry"),
  traits: (id: string, chapter: number) => get<ChapterTraits>(`/books/${id}/traits?chapter=${chapter}`),
  brainCount: (id: string, position: number) => get<BrainCount>(`/books/${id}/brain/count?position=${position}`),
  health: () => get<{ ok?: boolean; status?: string }>("/health"),
};
