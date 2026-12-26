export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type BookSummary = {
  id: string;
  title: string;
  author: string | null;
  format: string;
  language: string;
  chapters: number;
  total_positions: number;
  image_pages: number[];
};

export type TocEntry = { index: number; title: string; pages: number; start: number; end: number };
export type BookContents = BookSummary & { toc: TocEntry[] };

export type Passage = { start: number; sentences: string[] };
export type Page = {
  book_id: string;
  chapter: number;
  chapter_title: string;
  page: number;
  pages_in_chapter: number;
  chapters: number;
  passages: Passage[];
  start: number;
  language: string;
};

export type Language = { code: string; name: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, init);
  } catch {
    throw new Error("Can't reach the server. Is the backend running?");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Request failed (${res.status}).`);
  return data as T;
}

export const api = {
  languages: () => request<Language[]>("/languages"),
  books: () => request<BookSummary[]>("/books"),
  book: (id: string) => request<BookContents>(`/books/${id}`),
  page: (id: string, chapter: number, page: number) =>
    request<Page>(`/books/${id}/chapters/${chapter}/pages/${page}`),
  upload: (file: File, language: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    return request<BookSummary>("/books", { method: "POST", body: form });
  },
  readAloud: (text: string, language: string, sourceLanguage: string, pace: number) =>
    request<{ text: string; language: string; voice: string; audios: string[] }>("/read-aloud", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, language, source_language: sourceLanguage, pace }),
    }),
};

export type BrainView = {
  built_chapters: number[];
  people: { name: string; aliases: string[] | string; about: string; first_chapter: number }[];
  places: { name: string; description: string }[];
  events: { summary: string; chapter: number }[];
  threads: { question: string; chapter: number; resolved: boolean }[];
};

export const brainApi = {
  build: (id: string, uptoChapter: number) =>
    request<{ built_chapters: number[] }>(`/books/${id}/brain/build?upto_chapter=${uptoChapter}`, { method: "POST" }),
  view: (id: string, position: number) => request<BrainView>(`/books/${id}/brain?position=${position}`),
};
