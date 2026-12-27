/**
 * Calls for the "You" features: accounts (G11), profile (PE2-PE4, PE7), onboarding (PE1),
 * analogies (PE5), UI languages (PE6), progress/stats/streak (G3, G7), nudges (G4),
 * constellation (G6), commute pack (G8), classics (G9), end of book (G10) and sharing (SH1-SH4).
 *
 * Identity: every request carries `X-User` (a random guest id kept in localStorage) and, once
 * Firebase sign-in exists, `Authorization: Bearer <ID token>` from `setAuthTokenProvider`.
 */
import { API, ApiError } from "@/lib/api";

// ---------------------------------------------------------------- identity

const GUEST_KEY = "bb:guest-id";
let tokenProvider: (() => Promise<string | null>) | null = null;

/** Firebase hook-in: pass `() => auth.currentUser?.getIdToken() ?? null` once sign-in is wired. */
export function setAuthTokenProvider(fn: (() => Promise<string | null>) | null) {
  tokenProvider = fn;
}

/** A stable guest id for this browser ("guest-xxxxxxxx"); "local" during server rendering. */
export function guestId(): string {
  if (typeof window === "undefined") return "local";
  try {
    let id = localStorage.getItem(GUEST_KEY);
    if (!id) {
      id = `guest-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
      localStorage.setItem(GUEST_KEY, id);
    }
    return id;
  } catch {
    return "local";
  }
}

/** This browser's private guest key: never shown or shared; the id alone (which others can see) isn't enough. */
export function guestKey(): string {
  if (typeof window === "undefined") return "";
  try {
    let k = localStorage.getItem("bb:guest-key");
    if (!k) {
      const b = crypto.getRandomValues(new Uint8Array(32));
      k = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("bb:guest-key", k);
    }
    return k;
  } catch {
    return "";
  }
}

/** user=…&key=… for URLs the browser loads itself (<audio>, downloads), which can't carry headers. */
export const guestQuery = () => `user=${encodeURIComponent(guestId())}&key=${encodeURIComponent(guestKey())}`;

export async function identityHeaders(extra?: HeadersInit): Promise<Headers> {
  const h = new Headers(extra);
  h.set("X-User", guestId());
  h.set("X-Guest-Key", guestKey());
  if (tokenProvider) {
    try {
      const t = await tokenProvider();
      if (t) h.set("Authorization", `Bearer ${t}`);
    } catch {}
  }
  return h;
}

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers: await identityHeaders(init.headers) });
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail : typeof data.detail?.reason === "string" ? data.detail.reason : res.status === 404 ? "Not Found" : "";
    throw new ApiError(detail || `Request failed (${res.status}).`, res.status);
  }
  return data as T;
}

export const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Absolute URL for a server path (cards, clips, audio). */
export const abs = (path: string) => (path.startsWith("http") ? path : `${API}${path}`);

/** Fetch a protected file (needs X-User) as an object URL. */
export async function fileUrl(path: string): Promise<string> {
  const res = await fetch(abs(path), { headers: await identityHeaders() });
  if (!res.ok) throw new ApiError(res.status === 403 ? "This opens when you reach its page." : "Couldn't load audio.", res.status);
  return URL.createObjectURL(await res.blob());
}

// ---------------------------------------------------------------- types

export type HelpLevel = "explorer" | "companion" | "guide";
export type AgeBand = "under13" | "13to17" | "18plus";

export type Accessibility = {
  large_text: boolean;
  text_scale: number;
  high_contrast: boolean;
  reduce_motion: boolean;
  dyslexia_font: boolean;
  line_spacing: number;
  voice_navigation: boolean;
  screen_reader_hints: boolean;
  captions: boolean;
  audio_first: boolean;
};

export type Policy = {
  age_band: AgeBand | null;
  minor: boolean;
  behavioural_tracking: boolean;
  session_log: boolean;
  nudges_default: boolean;
  nudges_on: boolean;
  sharing_allowed: boolean;
  needs_guardian: boolean;
  explain: string;
};

export type Profile = {
  user_id: string;
  name: string | null;
  reading_language: string;
  talk_language: string;
  ui_language: string;
  daily_goal_minutes: number;
  help_dial: HelpLevel;
  help_dial_books: Record<string, HelpLevel>;
  age_band: AgeBand | null;
  guardian_consent: boolean;
  interests: string[];
  city: string | null;
  job: string | null;
  accessibility: Accessibility;
  nudges: boolean | null;
  onboarded: boolean;
  onboarded_by: "voice" | "typed" | "skipped" | null;
  policy: Policy;
  streak_opt_in: boolean;
};

export type ProfilePatch = Partial<Omit<Profile, "user_id" | "policy" | "streak_opt_in" | "accessibility" | "interests">> & {
  accessibility?: Partial<Accessibility>;
  interests?: string[] | string;
};

export type Me = { user_id: string; auth: "firebase" | "header" | "local"; signed_in: boolean; firebase_enabled: boolean; name?: string };

export type OnboardingSettings = Partial<{
  reading_language: string;
  talk_language: string;
  daily_goal_minutes: number;
  city: string;
  job: string;
  name: string;
  interests: string[];
  age_band: AgeBand;
}>;
export type OnboardingParse = {
  settings: OnboardingSettings;
  skip?: boolean;
  confirmation: string;
  transcript: string;
  heard_language?: string | null;
};
export type OnboardingPrompts = { language: string; questions: { id: string; text: string; audios?: string[] }[] };

export type Analogy = {
  concept: string;
  meaning: string;
  analogy: string;
  uses: string[];
  book_grounded: boolean;
  label: "outside the book";
  language: string;
  sources: { chapter: number; page: number; position: number; text: string }[];
};

export type Streak =
  | { opt_in: false }
  | {
      opt_in: true;
      since: string;
      current: number;
      best: number;
      today_done: boolean;
      minutes_needed_today: number;
      freezes: number;
      max_freezes: number;
      goal_days_to_next_freeze: number | null;
      frozen_days: string[];
      fresh_start: string | null;
      freeze_earned_today: boolean;
    };

export type TodayGoal = { minutes: number; goal_minutes: number; goal_met: boolean; progress: number };

export type ProgressResult = {
  position: number;
  new_pages: number;
  events: ("book_started" | "book_finished" | "goal_met" | "day_counted" | "freeze_earned")[];
  today: TodayGoal;
  streak: Streak;
};

export type BookStat = {
  book_id: string;
  title: string;
  author: string | null;
  pages_read: number;
  pages_total: number;
  progress: number;
  minutes: number | null;
  finished: boolean;
  last_at: number | null;
};

export type Stats = {
  minutes: number;
  pages: number;
  books_started: number;
  books_finished: number;
  words_learned: number;
  memories_kept: number;
  days_read: number;
  last_14_days: { day: string; minutes: number }[];
  books: BookStat[];
  today: TodayGoal;
  minor_mode: boolean;
};

export type NudgeMessage = { title: string; body: string; url: string; book_id: string | null; question?: string; source: string };

export type StarNode = {
  id: string;
  type: "book" | "person" | "place" | "question" | "idea";
  label: string;
  book_id: string;
  about?: string;
  progress?: number;
  finished?: boolean;
  /** Where on the book's spine it was first met (0-1 of the whole book, never past the reader). */
  at?: number;
  weight: number;
};
export type StarLink = { source: string; target: string; kind: "in" | "asks" | "met" | "same" | "echo"; label?: string };
export type Constellation = { nodes: StarNode[]; links: StarLink[]; counts: Record<string, number>; readout: string };

export type CommutePage = {
  chapter: number;
  chapter_title: string;
  page: number;
  start: number;
  text_url: string;
  audio_url: string;
  words: number;
};
export type CommutePack = {
  book_id: string;
  title: string;
  language: string;
  pages: CommutePage[];
  minutes_reading: number;
  minutes_listening: number;
  cache_name: string;
  urls: string[];
};

export type ClassicBook = {
  id: string;
  book_id: string;
  title: string;
  author: string | null;
  language: string;
  chapters: number;
  total_positions: number;
  source?: string | null;
  gutenberg_id?: number | null;
  blurb?: string | null;
  genre?: string | null;
  brain_chapters: number;
  warm: boolean;
  first_chapter: number;
};

export type EnvelopeLite = { id: string; question: string; guess: string; confidence: number; status: string; outcome?: string; correct?: boolean };
export type EndingMoment =
  | { kind: "why_i_started"; text: string; audios?: string[] }
  | { kind: "envelopes"; opened: EnvelopeLite[]; never_answered: EnvelopeLite[]; called_it: number; total: number }
  | { kind: "pins"; answered: { id: string; question: string }[]; open: { id: string; question: string }[] }
  | { kind: "letters"; letters: { to: string | null; text: string; reply: string }[] }
  | { kind: "journey"; days: number; minutes: number | null }
  | { kind: "recommend"; text: string };
export type Ending = { at_end: boolean; moments: EndingMoment[] };

export type TakeCard = {
  code: string;
  book_id: string;
  title: string;
  author: string | null;
  chapter: number;
  chapter_title?: string | null;
  quote: string;
  quote_words: number;
  take: string;
  by: string;
  clip: string | null;
  speaker: string | null;
  png: string;
  svg: string;
  public_book: boolean;
};

export type DuelEntry = { name: string; mine: boolean; confidence: number; guess?: string; result?: { closeness: number; correct: boolean } | null };
export type Duel = {
  code: string;
  book_id: string;
  title: string;
  chapter: number;
  where: string;
  players: number;
  locked: boolean;
  message?: string;
  question?: string;
  entries?: DuelEntry[];
  joined?: boolean;
  open?: boolean;
  outcome?: string | null;
  summary?: string;
};

export type VoiceNote = {
  id: string;
  name: string;
  chapter: number;
  page: number;
  position: number;
  text: string;
  language: string;
  translated: string | null;
  translated_language: string | null;
  audio: string;
};
export type Circle = { circle: string; book_id: string; title: string; unlocked: VoiceNote[]; waiting_ahead: number; ahead_chapters: number[] };

export type Recommendation = {
  code: string;
  book_id: string;
  title: string;
  author: string | null;
  available: boolean;
  from: string;
  to: string | null;
  message: string;
  hook: string;
  hook_chapter: number;
  hook_chapter_title?: string | null;
  has_sealed_note: boolean;
  sealed: boolean;
  sealed_note?: string | null;
  share_text?: string;
};

export type I18nResult = { language: string; strings: Record<string, string>; translated?: number; cached?: number; fallbacks?: string[] };

// ---------------------------------------------------------------- calls

export const youApi = {
  me: () => call<Me>("/you/me"),
  profile: () => call<Profile>("/you/profile"),
  patchProfile: (patch: ProfilePatch) => call<Profile>("/you/profile", send("PATCH", patch)),
  erase: () => call<{ erased: boolean }>("/you", { method: "DELETE" }),
  helpDial: (bookId?: string) =>
    call<{ book_id: string | null; level: HelpLevel; default: HelpLevel }>(`/you/help-dial${bookId ? `?book_id=${bookId}` : ""}`),
  setBookHelpDial: (bookId: string, level: HelpLevel | null) =>
    call<{ book_id: string; level: HelpLevel; default: HelpLevel }>(`/you/help-dial/${bookId}`, send("PUT", { level })),

  onboardingPrompts: (language: string, voice = true) =>
    call<OnboardingPrompts>(`/you/onboarding/prompts?language=${language}&voice=${voice}`),
  onboardingParse: (text: string, step?: string) => call<OnboardingParse>("/you/onboarding/parse", send("POST", { text, step })),
  onboardingVoice: (audio: Blob, step?: string) => {
    const f = new FormData();
    f.append("audio", audio, "answer.webm");
    if (step) f.append("step", step);
    return call<OnboardingParse>("/you/onboarding/voice", { method: "POST", body: f });
  },

  analogy: (concept: string, bookId: string, position?: number) =>
    call<Analogy>("/you/analogy", send("POST", { concept, book_id: bookId, position })),

  uiLanguages: () => call<{ code: string; name: string }[]>("/i18n/languages"),
  translateUi: (language: string, strings: Record<string, unknown>) =>
    call<I18nResult>(`/i18n/${language}`, send("POST", { strings })),

  progress: (bookId: string, position: number, seconds: number) =>
    call<ProgressResult>("/you/progress", send("POST", { book_id: bookId, position, seconds })),
  stats: () => call<Stats>("/you/stats"),
  addWord: (word: string, bookId?: string, meaning?: string) =>
    call<{ words: number }>("/you/words", send("POST", { word, book_id: bookId, meaning })),
  streak: () => call<Streak>("/you/streak"),
  setStreak: (on: boolean) => call<Streak>("/you/streak", send("PUT", { on })),

  pushKey: () => call<{ public_key: string }>("/you/push/key"),
  subscribe: (subscription: PushSubscriptionJSON) =>
    call<{ subscribed: boolean; devices: number; nudges_on: boolean }>("/you/push/subscribe", send("POST", { subscription })),
  unsubscribe: (endpoint?: string) => call<{ subscribed: boolean }>("/you/push/unsubscribe", send("POST", { endpoint })),
  nudgePreview: () => call<NudgeMessage>("/you/nudge/preview"),
  nudgeSend: () => call<{ sent: number; reason?: string; message?: NudgeMessage }>("/you/nudge/send", { method: "POST" }),

  constellation: (aiLinks = false) => call<Constellation>(`/you/constellation?ai_links=${aiLinks}`),
  commute: (bookId: string, position?: number, language?: string, pages = 8) => {
    const q = new URLSearchParams({ pages: String(pages) });
    if (position !== undefined) q.set("position", String(position));
    if (language) q.set("language", language);
    return call<CommutePack>(`/you/commute/${bookId}?${q}`);
  },
  classics: () => call<ClassicBook[]>("/classics"),
  setWhy: (bookId: string, why: string) => call<{ why: string }>(`/you/books/${bookId}/why`, send("PUT", { why })),
  ending: (bookId: string, position: number) => call<Ending>(`/you/books/${bookId}/ending?position=${position}`),

  createCard: (body: { book_id: string; position: number; take: string; quote?: string; clip?: boolean; language?: string }) =>
    call<TakeCard>("/you/cards", send("POST", body)),
  card: (code: string) => call<TakeCard>(`/you/cards/${code}`),

  createDuel: (body: { book_id: string; position: number; guess: string; confidence: number; question?: string }) =>
    call<Duel>("/you/duels", send("POST", body)),
  joinDuel: (code: string, position: number, guess: string, confidence: number) =>
    call<Duel>(`/you/duels/${code}/join`, send("POST", { position, guess, confidence })),
  duel: (code: string, position: number) => call<Duel>(`/you/duels/${code}?position=${position}`),

  createNote: (bookId: string, position: number, audio: Blob, circle?: string) => {
    const f = new FormData();
    f.append("book_id", bookId);
    f.append("position", String(position));
    f.append("audio", audio, "note.webm");
    if (circle) f.append("circle", circle);
    return call<{ circle: string; note: VoiceNote }>("/you/notes", { method: "POST", body: f });
  },
  notes: (circle: string, position: number, language: string) =>
    call<Circle>(`/you/circles/${circle}/notes?position=${position}&language=${language}`),
  noteVoice: (circle: string, noteId: string, position: number, language: string) =>
    call<{ text: string; language: string; audios: string[] }>(
      `/you/circles/${circle}/notes/${noteId}/voice?position=${position}&language=${language}`,
    ),

  recommend: (body: { book_id: string; position: number; message: string; sealed_note?: string; to_name?: string }) =>
    call<Recommendation>("/you/recommend", send("POST", body)),
  recommendation: (code: string, position = 0) => call<Recommendation>(`/you/recommend/${code}?position=${position}`),
};

/** Play base64 WAV clips in order. Returns a stop function. */
export function playClips(clips: string[], onEnd?: () => void): () => void {
  let i = 0;
  let stopped = false;
  let audio: HTMLAudioElement | null = null;
  const next = () => {
    if (stopped) return;
    if (i >= clips.length) return onEnd?.();
    audio = new Audio(`data:audio/wav;base64,${clips[i++]}`);
    audio.onended = next;
    audio.play().catch(() => onEnd?.());
  };
  next();
  return () => {
    stopped = true;
    audio?.pause();
  };
}
