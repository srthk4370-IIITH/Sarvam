/**
 * Genre pieces (PRD RD3, A6, I5, EP1, EP2). Every call goes to /books/{id}/genre/... on the backend.
 * Spoiler wall: pass the reader's position (or the chapter/page they're on); nothing later comes back.
 */
import { API, ApiError } from "./api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const q = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
const base = (id: string) => `/books/${id}/genre`;

// ---------- RD3 First impressions ----------
// Page annotations' person entities also carry `impression_prompt: boolean`.

export type TurningPoint = { chapter: number; position: number; what: string };
export type Revisited = { still: boolean; new_word: string | null; position: number; at: number };
export type Impression = {
  character: string;
  word: string;
  position: number;
  chapter: number;
  at: number; // unix seconds
  turning_point: TurningPoint | null;
  revisited: Revisited | null;
  revisit: { prompt: string } | null;
};

export const saveImpression = (id: string, character: string, word: string, position: number) =>
  request<{ character: string; word: string; position: number; chapter: number; at: number }>(
    `${base(id)}/impression`,
    post({ character, word, position }),
  );
export const getImpressions = (id: string, position: number) =>
  request<{ position: number; impressions: Impression[] }>(`${base(id)}/impressions?${q({ position })}`);
export const revisitImpression = (
  id: string,
  body: { character: string; still: boolean; new_word?: string; position: number },
) => request<Revisited & { character: string; word: string }>(`${base(id)}/revisit`, post(body));

// ---------- A6 Shaky map ----------

export type ConceptState = "unseen" | "read" | "explained" | "confident_miss";
export type Concept = {
  concept: string;
  state: ConceptState;
  chapter: number;
  position: number;
  quote: string | null; // the book's own words
  tries: number;
  grew: boolean; // explained now after an earlier miss
};
export type ShakyMap = {
  position: number;
  concepts: Concept[];
  pending_chapters: number[]; // not mapped yet: call again to fill them in
};
export type ExplainResult =
  | { too_soon: true; concept: string; come_back_after: { pages: number; minutes: number } } // either is enough
  | {
      too_soon: false;
      concept: string;
      state: ConceptState;
      got: string;
      missing: string;
      source: { text: string; position: number } | null;
      grew: boolean;
    };

export const getShakyMap = (id: string, position: number) =>
  request<ShakyMap>(`${base(id)}/shaky-map?${q({ position })}`);
export const explainConcept = (
  id: string,
  body: { concept: string; text: string; position: number; confidence?: "low" | "medium" | "high"; language?: string },
) => request<ExplainResult>(`${base(id)}/shaky-map/explain`, post(body));

// ---------- I5 The other voice ----------

export type Voice = "author" | "opponent" | "quoted_other";
export type OtherVoice = {
  chapter: number;
  page: number;
  voices: { passage_start: number; voice: Voice | null; evidence: string | null }[]; // null: hidden behind the pretest
  pretest: { passage_start: number; question: string; options: ["author", "other"] } | null;
};
export type OtherVoiceAudio = {
  chapter: number;
  page: number;
  language: string;
  clips: { passage_start: number; role: Voice; voice: string; text: string; audio: string }[]; // base64 WAV
};

export const getOtherVoice = (id: string, chapter: number, page: number) =>
  request<OtherVoice>(`${base(id)}/other-voice?${q({ chapter, page })}`);
export const answerOtherVoice = (
  id: string,
  body: { chapter: number; page: number; passage_start: number; guess: "author" | "other" },
) =>
  request<{ correct: boolean; passage_start: number; voice: Voice; evidence: string | null }>(
    `${base(id)}/other-voice/answer`,
    post(body),
  );
export const getOtherVoiceAudio = (id: string, chapter: number, page: number, language?: string, pace?: number) =>
  request<OtherVoiceAudio>(`${base(id)}/other-voice/audio?${q({ chapter, page, language, pace })}`);

// ---------- EP1 Who is telling this ----------

export type Tellers = {
  chapter: number;
  page: number;
  stack: { teller: string; listener: string }[]; // outermost first; empty when there is no frame
  passage_layers: { passage_start: number; depth: number }[];
};

export const getTellers = (id: string, chapter: number, page: number) =>
  request<Tellers>(`${base(id)}/tellers?${q({ chapter, page })}`);

// ---------- EP2 The way I heard it ----------

export type Telling = {
  id: string;
  episode_hint: string;
  text: string;
  language: string;
  position: number;
  at: number;
};
export type TellingPoint = {
  yours: string;
  book: string; // the book's own words, in the book's language
  book_translated: string | null;
  position: number | null;
  note: string;
};
export type TellingCompare =
  | { ready: false; id: string; message: string }
  | {
      ready: true;
      id: string;
      episode_hint: string;
      language: string;
      your_telling: string;
      differs: TellingPoint[];
      shared: TellingPoint[];
    };

export const saveTelling = (
  id: string,
  body: { episode_hint: string; position: number; language?: string; text?: string; audio?: string }, // audio: base64
) => request<Telling>(`${base(id)}/heard-it`, post(body));
export const getTellings = (id: string, position: number) =>
  request<Telling[]>(`${base(id)}/heard-it?${q({ position })}`);
export const compareTelling = (id: string, tellingId: string, position: number) =>
  request<TellingCompare>(`${base(id)}/heard-it/compare?${q({ id: tellingId, position })}`);
