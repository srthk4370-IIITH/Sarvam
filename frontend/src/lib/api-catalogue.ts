/** Catalogue, recommendations and reader suggestions (PRD 7.15, FY3). */
import { API, ApiError, type BookSummary } from "@/lib/api";
import { call, identityHeaders } from "@/lib/api-you";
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
export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English", hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", kn: "Kannada", mr: "Marathi",
  gu: "Gujarati", pa: "Punjabi", ml: "Malayalam", ur: "Urdu", sa: "Sanskrit", or: "Odia", as: "Assamese",
};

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
  search: (q: string, category: Category | null, language = "", cursor = "") =>
    call<{ books: CatalogueBook[]; total: number; next_cursor: string | null }>(
      `/catalogue/search?${new URLSearchParams({ q, ...(category ? { category } : {}), ...(language ? { language } : {}), ...(cursor ? { cursor } : {}) })}`,
    ),
  add: (gid: number, keep = true) => call<{ id: string; title: string; already: boolean }>(`/catalogue/${gid}/add${keep ? "" : "?keep=false"}`, { method: "POST" }),
  readers: () => call<{ users: SuggestedReader[] }>("/social/suggest-readers"),
};

/** Upload with progress, onto this reader's shelf. XHR skips the fetch patch, so it sends who is asking itself. */
export async function uploadToShelf(file: File, language: string, onProgress: (fraction: number) => void) {
  const headers = await identityHeaders();
  return new Promise<BookSummary & { already?: boolean }>((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API}/books`);
    headers.forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.upload.onload = () => onProgress(1);
    xhr.onerror = () => reject(new ApiError("Can't reach the server. Is the backend running?", 0));
    xhr.onload = () => {
      let data: Partial<BookSummary> & { detail?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as BookSummary);
      else reject(new ApiError(data.detail ?? "Couldn't read that file.", xhr.status));
    };
    xhr.send(form);
  });
}
