import { guestId, guestQuery } from "@/lib/api-you";
/**
 * Client for the general reading tools (PRD 7.1, 7.2, 7.9): backend/app/routes_reading.py.
 * Every call throws ApiError (with the HTTP status) so the UI can show 402 / 502 plainly.
 */
import { API, ApiError } from "@/lib/api";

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

const form = (fields: Record<string, string | number | boolean | Blob | null | undefined>, file?: [string, Blob, string]) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    f.append(k, v instanceof Blob ? v : String(v));
  }
  if (file) f.append(file[0], file[1], file[2]);
  return { method: "POST", body: f } as RequestInit;
};

const q = (params: Record<string, string | number | boolean | null | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

const audioName = (b: Blob) => (b.type.includes("wav") ? "speech.wav" : b.type.includes("ogg") ? "speech.ogg" : "speech.webm");

// ---------- Types ----------

export type CaptureIssue = { code: string; severity: "retake" | "warn" | "fixed"; message: string };
export type CaptureCheck = {
  ok: boolean;
  retake: boolean;
  issues: CaptureIssue[];
  metrics: { sharpness: number; brightness: number; contrast: number; skew_degrees: number; spread: boolean; width: number; height: number };
};

export type PageReportPage = {
  index: number;
  source?: string;
  status: "queued" | "reading" | "ok" | "unreadable";
  chars?: number;
  issues?: CaptureIssue[];
  message?: string | null;
  error?: string | null;
};
export type PageReport = {
  pages: PageReportPage[];
  readable: number | null;
  unreadable: number[];
  flagged_at_capture?: number[];
  summary: string;
};
export type DigitiseJob = {
  id: string;
  status: "reading" | "done" | "error";
  total: number;
  done: number;
  book_id: string | null;
  error: string | null;
  report: PageReport;
};

export type BookSummaryLite = {
  id: string;
  title: string;
  author: string | null;
  format: string;
  language: string;
  chapters: number;
  total_positions: number;
};
export type ShelfResult =
  | { duplicate: true; book: BookSummaryLite; reason: "same_file" | "same_text"; similarity: number; message?: string }
  | { duplicate: false; book: BookSummaryLite; languages?: { mix: Record<string, number>; mixed: boolean }; has_cover?: boolean };

export type MetaSuggestion = {
  current: { title: string; author: string | null };
  suggested: { title: string | null; author: string | null };
  evidence: string | null;
  has_cover: boolean;
  confirmed: boolean;
};

export type BrainProgress = {
  status: "idle" | "building" | "done" | "error";
  error: string | null;
  chapters_total: number;
  chapters_done: number;
  current_chapter: number | null;
  fraction: number;
  counts: { people: number; places: number; events: number; threads: number };
  silhouettes: { kind: "person" | "place" | "question"; chapter: number }[];
  readable: boolean;
};

export type PageLanguages = {
  chapter: number;
  page: number;
  passages: { start: number; language: string }[];
  book_mix: Record<string, number>;
  mixed: boolean;
};

export type Bite = {
  index: number;
  start: number;
  end: number;
  minutes: number;
  ends_at: "chapter_end" | "scene_break" | "paragraph";
  end_chapter: number;
  end_page: number;
  end_chapter_title: string;
};
export type Bites = { position: number; target_minutes: number; bites: Bite[]; next_break: Bite | null };

export type RecapDepth = "short" | "medium" | "full";
export type DepthRecap = {
  depth: RecapDepth;
  recap: string;
  chapters: { title: string; recap: string }[];
  last_line: string | null;
  audios: string[];
  people_so_far?: number;
  open_questions?: number;
};

export type Progress = {
  book_percent: number;
  chapter: { index: number; title: string; percent: number; minutes_left: number; page: number; pages: number };
  next_goal: string;
  goals: { chapter: number; title: string; minutes: number }[];
  chapters_done: number;
  chapters_total: number;
  endowed: { people_met: number; questions_open: number };
  daily: { chapters_per_day: number; done_today: number };
};

export type Silhouette = {
  index: number;
  kind: "person" | "place" | "question";
  hint: string;
  lit: boolean;
  name: string | null;
  note: string | null;
};
export type WhyLine = { text: string | null; has_audio: boolean; language?: string | null; at?: number };
export type Opening = { silhouettes: Silhouette[]; lit?: number; why: WhyLine | null; message?: string };

export type AuditionVoice = { voice: string; label: string; audio: string };
export type Audition = {
  language: string;
  text: string;
  voices: AuditionVoice[];
  chosen: string | null;
  single_pov: boolean;
  note: string | null;
};

export type TimedSentence = { position: number; text: string; start_s: number; end_s: number };
export type NarrationClip = { audio: string; seconds: number | null; approximate: boolean; sentences: TimedSentence[] };
export type Narration = { chapter: number; page: number; language: string; voice: string; pace: number; clips: NarrationClip[] };

export type CodeSwitchLevel = 0 | 20 | 60 | 100;
export type CodeSwitchPage = {
  chapter: number;
  page: number;
  level: number;
  describes: string;
  language: string;
  source_language: string;
  translated_share: number;
  passages: { start: number; segments: { text: string; translated: boolean; original?: string }[] }[];
};

export type AskSource = { position: number; chapter: number; page: number; text: string; chapter_title?: string };
export type AskInResponse = {
  kind: "answer" | "pointer" | "hint" | "pin";
  text: string;
  sources: AskSource[];
  language: string;
  translated_after: boolean;
  nicknames_used: { nickname: string; name: string }[];
  heard?: { text: string; language: string | null };
  audios?: string[];
  pin?: { id: string | null; question: string };
};

export type JournalEntry = {
  id: string;
  position: number;
  chapter: number;
  chapter_title: string;
  at: number;
  text: string;
  transcript: string;
  language: string | null;
  engine: "dictate-v1" | "saaras:v4" | "typed";
  has_audio: boolean;
};
export type JournalSummary = { text: string; language: string; notes: number; at: number };

export type CommandIntent =
  | "who_is"
  | "next_page"
  | "prev_page"
  | "rewind_to"
  | "translate"
  | "read_aloud"
  | "pause"
  | "faster"
  | "slower"
  | "pin"
  | "ask"
  | "open_brain"
  | "recap";
export type CommandResult = {
  intent: CommandIntent;
  args: { name?: string | null; query?: string; language?: string; language_code?: string | null; question?: string };
  heard: string;
  parsed_by: "rule" | "sarvam-105b";
  say?: string | null;
  language?: string | null;
  result?: { people?: { name: string; about: string }[]; say?: string } & Partial<Rewind>;
};

export type Rewind = {
  found: boolean;
  position?: number;
  chapter?: number;
  page?: number;
  chapter_title?: string;
  quote?: string | null;
  confidence?: "high" | "low";
  back_to?: { position: number; chapter: number; page: number };
  message: string;
};

export type SpoilerUnlock =
  | { needs_confirm: true; warning: string }
  | { needs_confirm: false; answer: string; logged: boolean; sources: AskSource[] };

export type Card = {
  name: string;
  about: string;
  aliases: string[] | string;
  first_chapter: number;
  confirmed: boolean;
  nickname: string | null;
  note: string | null;
};

export type FoldMode = "descriptions" | "context" | "ideas" | "arguments" | "steps";
export type FoldPage = {
  enabled: boolean;
  mode: FoldMode;
  preview?: boolean;
  folded?: number;
  passages: { start: number; fold: boolean; label: string | null; seconds: number }[];
};

export type LibraryLink = {
  books: string[];
  kind: "theme" | "person" | "place" | "idea" | "contrast";
  label: string;
  why: string;
  source: "exact" | "sarvam-105b";
};
export type LibraryLinks = {
  books: { book_id: string; title: string; read_upto_chapter?: number }[];
  links: LibraryLink[];
  message?: string;
};

export type GuessResult = {
  verdict: "called_it" | "close" | "different" | "later";
  closeness?: number;
  message: string;
  answer: string;
  sources: AskSource[];
  seal_suggestion?: { question: string; guess: string };
};

export type StopOrMore = {
  tension_now: number;
  tension_next: number | null;
  suggest: "stop" | "one_more";
  message: string;
  one_more: { minutes: number | null; end_position: number | null };
  choices: ("stop" | "one_more")[];
};

export type WrapupKind = "name_chapter" | "line_that_stayed" | "decision" | "experiment" | "quiz" | "mind_shift";
export type Wrapup = {
  kind: WrapupKind | null;
  message?: string;
  skippable?: boolean;
  seconds?: number;
  genre?: string;
  position?: number;
  prompt?: string;
  options?: string[];
  chapter?: number;
  chapter_title?: string;
  situation?: string;
  claim?: string;
  scale?: [number, number];
  stop_or_more?: StopOrMore;
};

export type HeartbeatPoint = { chapter: number; page: number; position: number; end_position: number; tension: number };
export type Heartbeat = {
  from?: number;
  to?: number;
  points: HeartbeatPoint[];
  peak: (HeartbeatPoint & { chapter_title: string; line: string | null }) | null;
  message?: string;
};

export type EnvelopeLite = {
  id: string;
  question: string;
  guess: string;
  confidence: number;
  status: "sealed" | "opened";
  outcome?: string;
  correct?: boolean;
  closeness?: number;
};
export type MomentKind = "why_line" | "envelope_reveal" | "pin_chime" | "echo" | "prediction" | "wrapup";
export type Moment = {
  kind: MomentKind;
  key: string;
  text?: string | null;
  has_audio?: boolean;
  message?: string;
  envelope?: EnvelopeLite;
  pin?: { id: string; question: string; answered: boolean };
  prompt?: string;
  about_chapter?: number | null;
  chapter?: number;
  question?: string;
  wrapup?: Wrapup;
};
export type MomentEvent = "chapter_end" | "scene_break" | "page_turn" | "book_end";
export type MomentResponse = { moment: Moment | null; waiting: MomentKind[]; event: MomentEvent };

export type SittingStep = {
  kind: "warmup" | "recall" | "read" | "end";
  recap?: string;
  last_line?: string | null;
  why?: string;
  item_id?: string;
  question?: string;
  chapter?: number;
  end?: "knot" | "cliff";
  message?: string;
  pages?: number;
  est_minutes?: number;
  ends_at?: string;
  to_chapter_title?: string;
};
export type Sitting = {
  book_id: string;
  minutes: number;
  mode: "read" | "listen";
  steps: SittingStep[];
  read: {
    from_position: number;
    to_position: number;
    from_chapter: number;
    from_page: number;
    to_chapter: number;
    to_page: number;
    to_chapter_title: string;
    pages: number;
    est_minutes: number;
    ends_at: "chapter_end" | "scene_break" | "paragraph";
  };
  end: { kind: "knot" | "cliff"; message: string; question?: string; tension?: number };
};

// ---------- Calls ----------

export const readingApi = {
  // 1.3 / 1.5 / 1.10
  captureCheck: (photo: Blob, name = "page.jpg") => request<CaptureCheck>("/capture/check", form({}, ["photo", photo, name])),
  digitise: (files: File[], title: string, language: string) => {
    const f = new FormData();
    files.forEach((file) => f.append("files", file, file.name));
    f.append("title", title);
    f.append("language", language);
    return request<DigitiseJob>("/books/digitise", { method: "POST", body: f });
  },
  digitiseStatus: (jobId: string) => request<DigitiseJob>(`/digitise/${jobId}`),
  retake: (jobId: string, index: number, photo: Blob, name = "retake.jpg") =>
    request<DigitiseJob>(`/digitise/${jobId}/pages/${index}/retake`, form({}, ["photo", photo, name])),
  pageReport: (bookId: string) => request<PageReport>(`/books/${bookId}/page-report`),

  // 1.6 / 1.7 / 1.8 / 1.9
  pageLanguages: (bookId: string, chapter: number, page: number) =>
    request<PageLanguages>(`/books/${bookId}/languages?${q({ chapter, page })}`),
  metaSuggest: (bookId: string) => request<MetaSuggestion>(`/books/${bookId}/meta/suggest`),
  metaConfirm: (bookId: string, title: string, author: string | null) =>
    request<BookSummaryLite>(`/books/${bookId}/meta`, post({ title, author })),
  coverUrl: (bookId: string) => `${API}/books/${bookId}/cover`,
  wakeBrain: (bookId: string, uptoChapter?: number) =>
    request<BrainProgress>(`/books/${bookId}/brain/wake?${q({ upto_chapter: uptoChapter })}`, { method: "POST" }),
  brainProgress: (bookId: string) => request<BrainProgress>(`/books/${bookId}/brain/progress`),
  shelfCheck: (sha256: string) => request<{ duplicate: boolean; book?: BookSummaryLite; reason?: string }>("/books/check", post({ sha256 })),
  smartUpload: (file: File, language: string) =>
    request<ShelfResult>("/books/smart", form({ language }, ["file", file, file.name])),

  // sessions: 1.12 / 1.14 / 2.3 / 2.21-2.23 / D4
  session: (bookId: string, position: number, event: "start" | "progress" | "end" = "progress") =>
    request<{ start_pos: number; end_pos: number; minutes: number }>(`/books/${bookId}/session`, post({ position, event })),
  sitting: (bookId: string, position: number, minutes: 5 | 15 | 30, mode: "read" | "listen", daysAway: number, language: string) =>
    request<Sitting>(`/books/${bookId}/sitting`, post({ position, minutes, mode, days_away: daysAway, language })),
  bites: (bookId: string, position: number, minutes = 15) => request<Bites>(`/books/${bookId}/bites?${q({ position, minutes })}`),
  recapDepth: (bookId: string, position: number, depth: RecapDepth, language: string, audio = true) =>
    request<DepthRecap>(`/books/${bookId}/recap/depth?${q({ position, depth, language, audio })}`),
  progress: (bookId: string, position: number) => request<Progress>(`/books/${bookId}/progress?${q({ position })}`),
  setGoal: (bookId: string, chaptersPerDay: number) =>
    request<{ chapters_per_day: number }>(`/books/${bookId}/progress/goal`, post({ chapters_per_day: chaptersPerDay })),
  cliff: (bookId: string, position: number) => request<StopOrMore>(`/books/${bookId}/cliff?${q({ position })}`),
  heartbeat: (bookId: string, from?: number, to?: number) =>
    request<Heartbeat>(`/books/${bookId}/heartbeat?${q({ from_position: from, to_position: to })}`),
  wrapup: (bookId: string, position: number, language: string, sessionStart?: number) =>
    request<Wrapup>(`/books/${bookId}/wrapup?${q({ position, language, session_start: sessionStart })}`),
  wrapupAnswer: (bookId: string, kind: string, answer: string, position: number, chapter?: number) =>
    request<{ saved: boolean; message: string }>(`/books/${bookId}/wrapup/answer`, post({ kind, answer, position, chapter })),
  myContents: (bookId: string) =>
    request<{ contents: { chapter: number; title: string; your_title: string | null }[] }>(`/books/${bookId}/my-contents`),
  moment: (bookId: string, position: number, event: MomentEvent, language: string, chapter?: number, peek = false) =>
    request<MomentResponse>(`/books/${bookId}/moment?${q({ position, event, language, chapter, peek })}`),

  // voice + language: 2.2 / 2.5 / 2.8 / 2.13 / 2.19 / D1
  audition: (bookId: string, language: string) => request<Audition>(`/books/${bookId}/narrator/audition?${q({ language })}`),
  chooseNarrator: (bookId: string, language: string, voice: string) =>
    request<{ language: string; voice: string }>(`/books/${bookId}/narrator`, post({ language, voice })),
  narrate: (bookId: string, chapter: number, page: number, language: string, pace = 1) =>
    request<Narration>(`/books/${bookId}/narrate`, { ...post({ chapter, page, language, pace }), headers: { "Content-Type": "application/json", "X-User": guestId() } }),
  codeswitch: (bookId: string, chapter: number, page: number, level: 20 | 60 | 100, language: string) =>
    request<CodeSwitchPage>(`/books/${bookId}/codeswitch?${q({ chapter, page, level, language })}`),
  askIn: (bookId: string, question: string, position: number, helpLevel: string, language: string) =>
    request<AskInResponse>(`/books/${bookId}/ask-in`, post({ question, position, help_level: helpLevel, language })),
  voiceAsk: (bookId: string, audio: Blob, position: number, helpLevel = "companion", replyLanguage = "") =>
    request<AskInResponse>(
      `/books/${bookId}/voice-ask`,
      form({ position, help_level: helpLevel, reply_language: replyLanguage }, ["audio", audio, audioName(audio)]),
    ),
  journalAdd: (bookId: string, position: number, input: { audio?: Blob; text?: string }, language = "auto") =>
    request<JournalEntry>(
      `/books/${bookId}/journal`,
      form({ position, text: input.text ?? "", language }, input.audio ? ["audio", input.audio, audioName(input.audio)] : undefined),
    ),
  journal: (bookId: string, position?: number) =>
    request<{ entries: JournalEntry[]; summary: JournalSummary | null }>(`/books/${bookId}/journal?${q({ position })}`),
  journalAudioUrl: (bookId: string, entryId: string) => `${API}/books/${bookId}/journal/${entryId}/audio?${guestQuery()}`,
  journalSummary: (bookId: string, language?: string) =>
    request<JournalSummary>(`/books/${bookId}/journal/summary`, post({ language: language ?? null })),
  command: (bookId: string, text: string, position: number, chapter?: number, page?: number) =>
    request<CommandResult>(`/books/${bookId}/command`, post({ text, position, chapter, page })),
  voiceCommand: (bookId: string, audio: Blob, position: number, chapter?: number, page?: number) =>
    request<CommandResult>(`/books/${bookId}/command/voice`, form({ position, chapter, page }, ["audio", audio, audioName(audio)])),

  // follow + pull: 2.1 / 2.14-2.16 / 2.18 / 2.24 / D3
  opening: (bookId: string, position: number) => request<Opening>(`/books/${bookId}/opening?${q({ position })}`),
  setWhy: (bookId: string, input: { audio?: Blob; text?: string }) =>
    request<WhyLine>(`/books/${bookId}/why`, form({ text: input.text ?? "" }, input.audio ? ["audio", input.audio, audioName(input.audio)] : undefined)),
  why: (bookId: string) => request<WhyLine>(`/books/${bookId}/why`),
  whyAudioUrl: (bookId: string) => `${API}/books/${bookId}/why/audio?${guestQuery()}`,
  rewind: (bookId: string, query: string, position: number) => request<Rewind>(`/books/${bookId}/rewind`, post({ query, position })),
  unlockSpoiler: (bookId: string, question: string, position: number, confirm: boolean, language: string) =>
    request<SpoilerUnlock>(`/books/${bookId}/spoiler-unlock`, post({ question, position, confirm, language })),
  cards: (bookId: string, position: number) => request<{ cards: Card[]; signed: number }>(`/books/${bookId}/cards?${q({ position })}`),
  signCard: (bookId: string, name: string, position: number, opts: { confirmed?: boolean; nickname?: string | null; note?: string | null }) =>
    request<Card>(`/books/${bookId}/cards`, post({ name, position, confirmed: opts.confirmed ?? true, nickname: opts.nickname, note: opts.note })),
  fold: (bookId: string, chapter: number, page: number, preview = false) =>
    request<FoldPage>(`/books/${bookId}/fold?${q({ chapter, page, preview })}`),
  setFold: (bookId: string, enabled: boolean, mode: FoldMode) =>
    request<{ enabled: boolean; mode: FoldMode }>(`/books/${bookId}/fold/settings`, post({ enabled, mode })),
  libraryLinks: (books: { book_id: string; position: number }[] = []) => request<LibraryLinks>("/library/links", post({ books })),
  bookLinks: (bookId: string, position: number) => request<LibraryLinks>(`/books/${bookId}/library-links?${q({ position })}`),
  guessOffer: (question: string) => request<{ offer: boolean; choices: string[] }>("/guess-first/offer", post({ question })),
  guessCheck: (bookId: string, question: string, guess: string, position: number, language: string) =>
    request<GuessResult>(`/books/${bookId}/guess-first`, post({ question, guess, position, language })),

  // existing hook endpoints used by the moment host (moments.py)
  echoAnswer: (bookId: string, chapter: number, answer: string, position: number) =>
    request<{ feedback: string }>(`/books/${bookId}/echo/answer`, post({ chapter, answer, position })),
  seal: (bookId: string, question: string, guess: string, confidence: number, position: number) =>
    request<EnvelopeLite>(`/books/${bookId}/envelopes`, post({ question, guess, confidence, position })),
};

/** SHA-256 of a file in the browser, for the shelf check before uploading (1.9). */
export async function sha256Hex(file: Blob): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
