/** Catalogue, recommendations and reader suggestions (PRD 7.15, FY3). */
import { call } from "@/lib/api-you";
import type { UserCard } from "@/lib/api-social";

export const CATEGORY_LABELS = {
  fiction: "Fiction",
  life_history: "Life & history",
  self_help: "Self-help",
  academic: "Academic",
  ideas: "Ideas",
  poetry_plays: "Poetry & plays",
  children: "Children",
} as const;
export type Category = keyof typeof CATEGORY_LABELS;

export type CatalogueBook = {
  gutenberg_id: number;
  title: string;
  author: string | null;
  /** The catalogue's own summary; empty when it has none. */
  description: string;
  description_source: "gutenberg" | "ai" | null;
  category: Category | null;
  subgenre: string | null;
  language: string;
  cover: string | null;
  why: string;
  /** set by search when the book is already on the shelf */
  book_id?: string | null;
};

export type SuggestedReader = UserCard & { why: string; shared: string[] };

export const catalogueApi = {
  recommend: (limit = 14) => call<{ books: CatalogueBook[]; personal: boolean; catalogue_size: number }>(`/catalogue/recommend?limit=${limit}`),
  search: (q: string, category: Category | null) =>
    call<{ books: CatalogueBook[]; total: number }>(`/catalogue/search?${new URLSearchParams({ q, ...(category ? { category } : {}) })}`),
  add: (gid: number) => call<{ id: string; title: string; already: boolean }>(`/catalogue/${gid}/add`, { method: "POST" }),
  readers: () => call<{ users: SuggestedReader[] }>("/social/suggest-readers"),
};
