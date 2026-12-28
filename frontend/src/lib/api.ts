import { announceNoted } from "@/lib/api-memory";
import { cached } from "@/lib/cache";
import { identityHeaders, mediaQuery } from "@/lib/api-you";

export const API = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

/** Exactly what the server says when an unverified email account tries to post. */
export const VERIFY_MESSAGE = "Verify your email to post.";
const CREDITS_MESSAGE = "Sarvam credits have run out. Top up the account to continue.";
const BROKEN_MESSAGE = "Couldn't prepare this. Try again in a moment.";
const BUSY_MESSAGE = "Sarvam is busy right now. Try again in a moment.";

/** The plain words for a failed status, or "" when the server's own message is the right one. */
function friendly(status: number): string {
  if (status === 401) return "Please sign in again.";
  if (status === 402) return CREDITS_MESSAGE;
  if (status === 429 || status === 503) return BUSY_MESSAGE;
  return status >= 500 && status !== 501 ? BROKEN_MESSAGE : "";
}

// The server only answers signed-in readers. Done once here, for all callers: any fetch to the API gets
// the sign-in token, and the failures that need the app's attention are announced.
if (typeof window !== "undefined") {
  const plain = window.fetch.bind(window);
  // without an account the server refuses these: don't make the round trip (the list that counts is the server's)
  const guest = !!sessionStorage.getItem("bb-demo");
  const refused = /^\/(social|forum|feed)\/|^\/books\/\w+\/(brain|fiction\/relations|fold|genre\/impressions|reader\/|score)/;
  window.fetch = async (input, init) => {
    if (!(typeof input === "string" && input.startsWith(`${API}/`))) return plain(input, init);
    if (guest && refused.test(input.slice(API.length)))
      return new Response('{"detail":"That needs an account. Sign in to use it."}', { status: 403, headers: { "Content-Type": "application/json" } });
    const res = await plain(input, { ...init, headers: await identityHeaders(init?.headers) });
    if (res.status === 402) dispatchEvent(new CustomEvent("bb:credits-out"));
    if (res.status === 403)
      void res
        .clone()
        .json()
        .then((d) => d?.detail === VERIFY_MESSAGE && dispatchEvent(new CustomEvent("bb:verify-needed")))
        .catch(() => {});
    return res;
  };
}

export type BookSummary = {
  id: string;
  title: string;
  author: string | null;
  format: string;
  language: string;
  chapters: number;
  total_positions: number;
  image_pages: number[];
  genre?: { primary?: string | null; secondary?: string | null; subgenre?: string | null } | null;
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

/** An API failure that keeps the HTTP status, so the UI can tell "not built yet" from "broken".
 * The message is always fit to show: server and model errors are swapped for plain words. */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    // no message from the server ("Request failed (422).") means nothing a reader can use
    super(friendly(status) || (/ failed \(\d+\)\.$/.test(message) ? "That didn't work. Check what you typed and try again." : message));
    this.status = status;
  }
}

/** True when the endpoint does not exist yet on the backend (shown as a quiet "coming soon"). */
export function isComingSoon(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  return e.status === 501 || e.status === 405 || (e.status === 404 && e.message === "Not Found");
}

export function errorText(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof ApiError) return e.message || fallback;
  // only messages we wrote ourselves; a TypeError or SyntaxError is nothing a reader can use
  return e instanceof Error && e.constructor === Error && e.message ? e.message : fallback;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, init);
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

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export type ReadAloud = { text: string; language: string; voice: string; audios: string[] };

export const api = {
  languages: () => request<Language[]>("/languages"),
  books: () => request<BookSummary[]>("/books"),
  /** contents rarely change, so the kept copy opens the book at once and is refreshed behind it */
  book: (id: string) => cached(`contents:${id}`, () => request<BookContents>(`/books/${id}`)),
  page: (id: string, chapter: number, page: number) =>
    request<Page>(`/books/${id}/chapters/${chapter}/pages/${page}`),
  upload: (file: File, language: string) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    return request<BookSummary>("/books", { method: "POST", body: form });
  },
  readAloud: (text: string, language: string, sourceLanguage: string, pace: number) =>
    request<ReadAloud>("/read-aloud", json({ text, language, source_language: sourceLanguage, pace })),
};

/**
 * Upload with byte progress (fetch can't report upload progress).
 * onProgress receives 0..1 while sending; the promise resolves once the server has read the book.
 */
export function uploadWithProgress(
  file: File,
  language: string,
  onProgress: (fraction: number) => void,
): Promise<BookSummary> {
  // XHR (for progress) doesn't go through the patched fetch, so it signs itself
  return identityHeaders().then((headers) => new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    form.append("language", language);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API}/books`);
    headers.forEach((v, k) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.upload.onload = () => onProgress(1);
    xhr.onerror = () => reject(new ApiError("Can't reach the server. Is the backend running?", 0));
    xhr.onload = () => {
      let data: { detail?: string } & Partial<BookSummary> = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status === 402) dispatchEvent(new CustomEvent("bb:credits-out"));
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as BookSummary);
      else reject(new ApiError(data.detail ?? `Upload failed (${xhr.status}).`, xhr.status));
    };
    xhr.send(form);
  }));
}

export type BrainView = {
  built_chapters: number[];
  people: { name: string; aliases: string[] | string; about: string; first_chapter: number }[];
  places: { name: string; description: string }[];
  events: { summary: string; chapter: number }[];
  threads: { question: string; chapter: number; position?: number; resolved: boolean; sources?: { position: number; text: string }[] }[];
};

export const brainApi = {
  build: (id: string, uptoChapter: number) =>
    request<{ built_chapters: number[] }>(`/books/${id}/brain/build?upto_chapter=${uptoChapter}`, { method: "POST" }),
  view: (id: string, position: number) => request<BrainView>(`/books/${id}/brain?position=${position}`),
};

// ---- Companion: ask, talk ----

export type HelpLevel = "explorer" | "companion" | "guide";
export type Source = { position: number; chapter: number; page: number; text: string };
export type AskResponse = {
  kind: "answer" | "pointer" | "hint" | "pin";
  /** the language it answered in: the question's, when asked in another script than the book's */
  language?: string;
  text: string;
  sources: Source[];
  pin?: { id: string; question: string };
};
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type TalkResponse = { reply: string; audios: string[]; refused_spoiler: boolean };

// ---- Moments: envelopes, pins, echoes, recap, mood ----

export type Envelope = {
  id: string;
  question: string;
  guess: string;
  confidence: number;
  status: "sealed" | "opened";
  outcome?: string;
  correct?: boolean;
  closeness?: number;
  opened_at?: number;
  /** where the reader sealed it */
  position?: number;
};

/** Confidence may come back as 0..1 or 0..100; always show a percentage. */
export const pct = (c: number) => Math.round(c <= 1 ? c * 100 : c);
export type Pin = { id: string; question: string; answered: boolean; answer_position?: number | null; position?: number };
export type PhotoMatch = { chapter: number; page: number; chapter_title: string; position: number; confidence: number };
export type CastClip = { speaker: string; voice: string; text: string; audio: string; passage_start?: number; sentences?: [number, number]; index?: number };
export type Traits = {
  genre?: string;
  traits?: string[] | Record<string, unknown>;
  active?: { feature: string; block?: string; why?: string }[];
};
export type ExportJob = { status: string; progress?: number; error?: string; detail?: string };
export type Mood = "calm" | "tense" | "sad" | "joyful" | "mysterious";

export type AskSources = { boundary: { chapter: number; page: number; chapter_title: string; position: number }; sources: Source[] };

export const companionApi = {
  /** Sources first: the read passages Ask will draw on, back in about a second, while the answer is written. */
  sources: (id: string, question: string, position: number) =>
    request<AskSources>(`/books/${id}/ask/sources?q=${encodeURIComponent(question)}&position=${position}`),
  ask: (id: string, question: string, position: number, helpLevel: HelpLevel, language: string) =>
    request<AskResponse>(`/books/${id}/ask`, json({ question, position, help_level: helpLevel, language })).then(announceNoted),
  talk: (id: string, character: string, message: string, position: number, history: ChatTurn[], language: string) =>
    request<TalkResponse>(`/books/${id}/talk`, json({ character, message, position, history, language })).then(announceNoted),

  envelopes: (id: string, position: number) => request<Envelope[]>(`/books/${id}/envelopes?position=${position}`),
  seal: (id: string, question: string, guess: string, confidence: number, position: number) =>
    request<Envelope>(`/books/${id}/envelopes`, json({ question, guess, confidence, position })),
  suggestEnvelope: (id: string, chapter: number) =>
    request<{ question: string }>(`/books/${id}/envelopes/suggest?chapter=${chapter}`),

  pins: (id: string, position: number) => request<Pin[]>(`/books/${id}/pins?position=${position}`),
  pin: (id: string, question: string, position: number) => request<Pin>(`/books/${id}/pins`, json({ question, position })),

  echo: (id: string, chapter: number) => request<{ prompt: string | null; about_chapter: number | null }>(`/books/${id}/echo?chapter=${chapter}`),
  echoAnswer: (id: string, chapter: number, answer: string, position: number) =>
    request<{ feedback: string }>(`/books/${id}/echo/answer`, json({ chapter, answer, position })),

  recap: (id: string, position: number, language: string) =>
    request<{ recap: string; audios: string[] }>(`/books/${id}/recap?position=${position}&language=${language}`),
  recapCheck: (id: string, said: string, position: number) =>
    request<{ missed: string[]; message: string }>(`/books/${id}/recap/check`, json({ said, position })),

  mood: (id: string, chapter: number, page: number) =>
    request<{ mood: Mood }>(`/books/${id}/mood?chapter=${chapter}&page=${page}`),

  positionFromPhoto: (id: string, photo: File) => {
    const form = new FormData();
    form.append("photo", photo);
    return request<PhotoMatch>(`/books/${id}/position-from-photo`, { method: "POST", body: form });
  },

  castAudio: (id: string, chapter: number, page: number, language: string) =>
    // The server uses the reader's own cloned voice as narrator if they chose it (VC1)
    request<{ clips: CastClip[] }>(`/books/${id}/cast-audio`, json({ chapter, page, language })),

  traits: (id: string, chapter: number) => request<Traits>(`/books/${id}/traits?chapter=${chapter}`),
  genre: (id: string) => request<Record<string, unknown>>(`/books/${id}/genre`),

  exportBook: (id: string, language: string, format: "epub" | "pdf") =>
    request<{ job_id: string }>(`/books/${id}/export`, json({ language, format })),
  exportStatus: (jobId: string) => request<ExportJob>(`/exports/${jobId}`),
  exportUrl: (jobId: string) => `${API}/exports/${jobId}/download?${mediaQuery()}`,

  stt: (audio: Blob, language: string) => {
    const form = new FormData();
    form.append("audio", audio, audio.type.includes("wav") ? "speech.wav" : "speech.webm");
    form.append("language", language);
    return request<{ text: string; language: string }>("/stt", { method: "POST", body: form });
  },
};

// ---- Today: daily episode + spaced recall across books ----

export type TodayItem = { book_id: string; id: string; question: string; chapter: number };
export type TodayEpisode = { script: string; audios: string[]; items: TodayItem[] };

export const todayApi = {
  episode: (books: { book_id: string; position: number }[], language: string) =>
    request<TodayEpisode>("/today", json({ books, language })),
  answer: (bookId: string, itemId: string, answer: string) =>
    request<{ correct: boolean; feedback: string; next_in_days: number }>(
      "/today/answer",
      json({ book_id: bookId, item_id: itemId, answer }),
    ),
};

/**
 * A1 fast start: the page's cast clips arrive one by one, in order, as the server makes them.
 * Calls onClip for each; resolves with the count, or throws ApiError on a failure line.
 */
export async function streamCast(id: string, chapter: number, page: number, language: string, onClip: (c: CastClip) => void, signal?: AbortSignal): Promise<number> {
  let res: Response;
  try {
    res = await fetch(`${API}/books/${id}/cast-audio/stream`, { ...json({ chapter, page, language }), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") return 0;
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }
  if (!res.ok || !res.body) {
    const d = await res.json().catch(() => ({}));
    throw new ApiError(typeof d.detail === "string" ? d.detail : `Request failed (${res.status}).`, res.status);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", n = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const d = JSON.parse(line);
      if (d.error) throw new ApiError(d.error, d.status ?? 502);
      if (d.done) return n;
      onClip(d as CastClip);
      n += 1;
    }
  }
  return n;
}
