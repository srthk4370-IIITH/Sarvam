/** The reading guide: what to read in this book and why. */
import { call } from "@/lib/api-you";

export type Chapter = {
  chapter: number;
  title: string;
  start: number;
  minutes: number;
  ready: boolean;
  gives?: string;
  topics?: string[];
  kind?: "core" | "example" | "story" | "reference";
  quote?: { position: number; text: string } | null;
  mood?: string;
  pace?: string;
};
export type PathItem = { chapter: number; title: string; start: number; end: number; verdict: "read" | "skim"; why: string; minutes: number; bridge: string | null };
export type Path = { need: string; covered: boolean; items: PathItem[]; total_minutes: number; done?: number[] };
export type GuideView = {
  guarded: boolean;
  demo: boolean;
  chapters: Chapter[];
  suggested: string[];
  progress: { done: number; total: number; running: boolean; error: string | null };
  path: Path | null;
};
export type Found = {
  shelf: { book_id: string; title: string; author: string | null; why: string }[];
  catalogue: { gutenberg_id: number; title: string; author: string | null; why: string }[];
};

const send = <T>(path: string, method: string, body?: unknown) =>
  call<T>(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

export const guideApi = {
  view: (id: string) => call<GuideView>(`/books/${id}/guide`),
  prepare: (id: string) => send<{ running: boolean }>(`/books/${id}/guide/prepare`, "POST"),
  path: (id: string, need: string, language: string) => send<({ ready: true } & Path) | { ready: false }>(`/books/${id}/guide/path`, "POST", { need, language }),
  done: (id: string, chapter: number) => send<{ path: Path | null }>(`/books/${id}/guide/path`, "PUT", { chapter }),
  leave: (id: string) => send<{ path: null }>(`/books/${id}/guide/path`, "DELETE"),
  reveal: (id: string, chapter: number) => send<{ happens: string }>(`/books/${id}/guide/reveal`, "POST", { chapter, confirm: true }),
  find: (need: string, language: string) => send<Found>("/guide/find", "POST", { need, language }),
};
