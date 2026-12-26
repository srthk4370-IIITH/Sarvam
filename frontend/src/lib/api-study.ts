/**
 * Study blocks API: academic (PRD 7.6), ideas (7.7), poetry and plays (7.8).
 * Server: backend/app/routes_study.py. Errors keep their HTTP status (403 = not reached yet).
 */
import { API, ApiError } from "@/lib/api";

async function req<T>(path: string, init?: RequestInit): Promise<T> {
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

const base = (id: string) => `/books/${id}/study`;

// ---------- Shared ----------
/** A quote verified against the book: the book's own sentence and where it is. */
export type Source = { text: string; position: number } | null;

// ---------- A1 ----------
export type Formula = { name: string; expression: string; meaning: string; source: Source; grounded: boolean };
export type Concept = { term: string; definition: string; source: Source; grounded: boolean };
export type Flashcard = { id: string; front: string; back: string; source: Source; grounded: boolean; kept: boolean };
export type Practice = { task: string; hint: string; answer: string; source: Source; grounded: boolean };
export type QuizItem = { question: string; options: string[]; answer: number; why: string; source: Source; grounded: boolean };
export type StudyPack = {
  chapter: number;
  chapter_title?: string;
  upto: number;
  complete?: boolean;
  formulas: Formula[];
  concepts: Concept[];
  flashcards: Flashcard[];
  practice: Practice[];
  quiz: QuizItem[];
};
export type PracticeCheck = { level: number; label: string; solved: boolean; expected: string };

export type ExplainMode = "steps" | "code" | "compare" | "analogy" | "jargon";
export type Explanation = {
  mode: ExplainMode;
  passage?: string;
  steps?: { step: string; why: string }[];
  lines?: { code: string; explanation: string }[];
  analogies?: { analogy: string; maps: string }[];
  idea?: string;
  summary?: string;
  label?: string;
  outside_book?: boolean;
  source?: Source;
  // compare
  a?: string;
  b?: string;
  rows?: { aspect: string; a: string; b: string }[];
  alike?: string;
  differ?: string;
  sources?: NonNullable<Source>[];
  // jargon
  terms?: { term: string; in_book: string | null; source: Source; general: string | null; general_label: string }[];
};

export type Card = {
  id: string;
  front: string;
  back: string;
  chapter: number;
  source: Source;
  level: number;
  due: number;
  is_due: boolean;
  mine?: boolean;
};

// ---------- A2 ----------
export type NextStep =
  | { available: false; reason: string }
  | { available: true; chapter: number; blank_position: number; lead: { position: number; text: string }[]; blank_words: number };
export type StepCheck = {
  actual: string;
  position: number;
  closeness: number;
  level: number;
  label: string;
  recent: { close: number; of: number };
  note: string;
};

// ---------- A3 ----------
export type TeachReply = {
  kid: string;
  reply: string;
  done: boolean;
  audios: string[];
  covered: string[];
  points_total: number;
  missed?: { point: string; source: Source }[];
};

// ---------- A4 ----------
export type ConfusionPin = {
  id: string;
  position: number;
  chapter: number;
  text: string;
  note: string;
  created: number;
  status: "open" | "resolved";
  resolved_by: null | { position?: number; chapter?: number; page?: number; text?: string; confidence?: number; by_reader?: boolean };
  seen_resolution: boolean;
  resurface?: boolean;
};
export type Confusions = { pins: ConfusionPin[]; open: number; resolved: number; resurface: string[] };

// ---------- A5 ----------
export type ExamSession = { date: string; kinds: string[]; chapters: number[]; chapter_titles: string[] };
export type ExamPlan = {
  exam: null | { date: string; chapters: number[] };
  days_left?: number;
  sessions?: ExamSession[];
  today?: ExamSession | null;
  upcoming?: ExamSession[];
  due_cards?: Card[];
  missed?: ExamSession[];
};

// ---------- I1 ----------
export type ArgKind = "thesis" | "claim" | "premise" | "objection" | "reply" | "example";
export type ArgNode = { id: string; kind: ArgKind; text: string; source: Source; grounded: boolean };
export type ArgEdge = { from: string; to: string; kind: "supports" | "objects" | "answers" | "illustrates" };
export type ArgumentMap = {
  chapter: number;
  chapter_title?: string;
  upto?: number;
  complete?: boolean;
  gist: string;
  nodes: ArgNode[];
  edges: ArgEdge[];
};
export type Counterpoints = {
  claim: string;
  counterpoints: { point: string; from?: string; question?: string }[];
  outside_book: true;
  label: string;
};

// ---------- I2 ----------
export type MindShiftPoint = {
  chapter: number;
  title: string;
  statement: string | null;
  before: number | null;
  after: number | null;
  shift: number | null;
  note: string | null;
};
export type MindShiftLine = { points: MindShiftPoint[]; total_shift: number; moved_most: MindShiftPoint | null };
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type DebateReply = { author: string; reply: string; quotes: NonNullable<Source>[]; conceded: boolean; audios: string[] };

// ---------- I3 ----------
export type Steelman = {
  id: string;
  view: string;
  case: string;
  points: { point: string; source: Source; grounded: boolean }[];
};
export type Rebuttal = { level: number; label: string; addressed: string[]; standing: string[]; reply: string };

// ---------- I4 ----------
export type LibraryBook = { book_id: string; title: string; author: string | null; position: number };
export type Thinkers =
  | { available: false; reason: string; library: LibraryBook[] }
  | {
      available: true;
      topic: string;
      turns: { speaker: "A" | "B"; name: string; book: string; text: string; source: Source }[];
      a: { book_id: string; title: string; author: string };
      b: { book_id: string; title: string; author: string };
      where_they_meet: string | null;
      where_they_split: string | null;
      label: string;
      library: LibraryBook[];
    };

// ---------- P1 / P2 ----------
export type LineMeaning = {
  position: number;
  line: string;
  role: string | null;
  meaning: string;
  tone: string;
  devices: { name: string; where: string }[];
  words: { word: string; meaning: string }[];
};
export type Reading = { lens: string; reading: string; source: Source };
export type MyReading = { lens: string | null; reading: string; own: boolean; at: number };
export type Readings = { position: number; line: string; role: string | null; readings: Reading[]; mine: MyReading | null; label: string };
export type Recital = { text: string; spoken_text: string; language: string; pace: number; voice: string; audios: string[] };
export type Roles = {
  chapter: number;
  title: string;
  is_play: boolean;
  language: string;
  roles: { name: string; lines: number; voice: string | null }[];
  narrator: string;
};
export type PlayLine = {
  position: number;
  role: string | null;
  text: string;
  stage?: boolean;
  mine: boolean;
  voice: string | null;
  audios: string[];
  spoken_text?: string;
};
export type PlayPage = {
  chapter: number;
  page: number;
  pages_in_chapter: number;
  language: string;
  my_role: string | null;
  voices: Record<string, string>;
  lines: PlayLine[];
};

// ---------- P3 ----------
export type AnthologyLine = {
  id: string;
  position: number;
  chapter: number;
  chapter_title: string;
  line: string;
  role: string | null;
  note: string;
  saved_at: number;
  shown: number[];
};
/** The Today item format for P3 ("morning line"). */
export type MorningLine =
  | { kind: "morning_line"; available: false; reason: string }
  | {
      kind: "morning_line";
      available: true;
      book_id: string;
      book_title: string;
      chapter: number;
      chapter_title: string;
      position: number;
      line: string;
      role: string | null;
      note: string | null;
      saved_at: number;
      times_shown: number;
      audios: string[];
    };

export const studyApi = {
  // A1
  pack: (id: string, chapter: number, position: number, language = "en-IN") =>
    req<StudyPack>(`${base(id)}/pack`, post({ chapter, position, language })),
  checkPractice: (id: string, task: string, expected: string, attempt: string) =>
    req<PracticeCheck>(`${base(id)}/practice/check`, post({ task, expected, attempt })),
  explain: (
    id: string,
    body: { position: number; mode: ExplainMode; text?: string; term?: string; other?: string; chapter?: number; language?: string },
  ) => req<Explanation>(`${base(id)}/explain`, post(body)),
  keepCards: (id: string, cards: { id?: string; front: string; back: string; chapter: number; source?: Source; mine?: boolean }[]) =>
    req<{ kept: number }>(`${base(id)}/cards`, post({ cards })),
  cards: (id: string, position: number, dueOnly = false) =>
    req<{ cards: Card[]; due: number }>(`${base(id)}/cards?position=${position}&due_only=${dueOnly}`),
  review: (id: string, cardId: string, remembered: boolean) =>
    req<{ id: string; next_in_days: number; level: number }>(`${base(id)}/cards/${cardId}/review`, post({ remembered })),
  // A2
  nextStep: (id: string, position: number) => req<NextStep>(`${base(id)}/next-step?position=${position}`),
  checkStep: (id: string, blankPosition: number, guess: string) =>
    req<StepCheck>(`${base(id)}/next-step/check`, post({ blank_position: blankPosition, guess })),
  // A3
  teach: (
    id: string,
    body: { position: number; chapter?: number; concept: string; explanation: string; followup_answer?: string; language?: string; voice?: boolean },
  ) => req<TeachReply>(`${base(id)}/teach`, post(body)),
  // A4
  confuse: (id: string, position: number, note?: string) => req<ConfusionPin>(`${base(id)}/confusions`, post({ position, note })),
  confusions: (id: string, position: number) => req<Confusions>(`${base(id)}/confusions?position=${position}`),
  actConfusion: (id: string, pinId: string, action: "seen" | "resolve" | "reopen" | "delete") =>
    req<ConfusionPin | { deleted: true }>(`${base(id)}/confusions/${pinId}`, post({ action })),
  // A5
  planExam: (id: string, date: string, position: number, chapters?: number[]) =>
    req<ExamPlan>(`${base(id)}/exam`, post({ date, position, chapters })),
  exam: (id: string, position: number) => req<ExamPlan>(`${base(id)}/exam?position=${position}`),
  clearExam: (id: string) => req<ExamPlan>(`${base(id)}/exam`, { method: "DELETE" }),
  // I1
  argumentMap: (id: string, chapter: number, position: number, language = "en-IN") =>
    req<ArgumentMap>(`${base(id)}/argument-map`, post({ chapter, position, language })),
  counterpoints: (id: string, position: number, claim: string, language = "en-IN") =>
    req<Counterpoints>(`${base(id)}/counterpoints`, post({ position, claim, language })),
  // I2
  mindshiftStatement: (id: string, chapter: number, position: number, language = "en-IN") =>
    req<{ chapter: number; statement: string }>(
      `${base(id)}/mindshift/statement?chapter=${chapter}&position=${position}&language=${language}`,
    ),
  rateMindshift: (id: string, chapter: number, phase: "before" | "after", agreement: number, note?: string) =>
    req<Record<string, unknown>>(`${base(id)}/mindshift`, post({ chapter, phase, agreement, note })),
  mindshift: (id: string) => req<MindShiftLine>(`${base(id)}/mindshift`),
  debate: (id: string, body: { position: number; message: string; history: ChatTurn[]; chapter?: number; language?: string; voice?: boolean }) =>
    req<DebateReply>(`${base(id)}/debate`, post(body)),
  // I3
  steelman: (id: string, position: number, view: string, chapter?: number, language = "en-IN") =>
    req<Steelman>(`${base(id)}/steelman`, post({ position, view, chapter, language })),
  rebut: (id: string, steelId: string, rebuttal: string, language = "en-IN") =>
    req<Rebuttal>(`${base(id)}/steelman/${steelId}/rebut`, post({ rebuttal, language })),
  // I4
  thinkers: (
    id: string,
    body: { position: number; others: { book_id: string; position: number }[]; other_book_id?: string; topic?: string; language?: string },
  ) => req<Thinkers>(`${base(id)}/thinkers`, post(body)),
  // P1 / P2
  line: (id: string, position: number, readerPosition: number, language = "en-IN") =>
    req<LineMeaning>(`${base(id)}/line`, post({ position, reader_position: readerPosition, language })),
  readings: (id: string, position: number, readerPosition: number, language = "en-IN") =>
    req<Readings>(`${base(id)}/readings`, post({ position, reader_position: readerPosition, language })),
  pickReading: (id: string, position: number, pick: { lens?: string; reading?: string; own?: string }) =>
    req<{ position: number; mine: MyReading }>(`${base(id)}/readings/pick`, post({ position, ...pick })),
  recite: (id: string, body: { reader_position: number; position?: number; chapter?: number; language?: string; pace?: number }) =>
    req<Recital>(`${base(id)}/recite`, post(body)),
  roles: (id: string, chapter: number, position: number, language?: string) =>
    req<Roles>(`${base(id)}/roles?chapter=${chapter}&position=${position}${language ? `&language=${language}` : ""}`),
  play: (
    id: string,
    body: { chapter: number; page: number; reader_position: number; language?: string; pace?: number; my_role?: string | null; stage_directions?: boolean },
  ) => req<PlayPage>(`${base(id)}/play`, post(body)),
  // P3
  saveLine: (id: string, position: number, readerPosition: number, note?: string, text?: string) =>
    req<AnthologyLine>(`${base(id)}/anthology`, post({ position, reader_position: readerPosition, note, text })),
  anthology: (id: string) => req<{ book_id: string; title: string; lines: AnthologyLine[] }>(`${base(id)}/anthology`),
  deleteLine: (id: string, lineId: string) => req<{ deleted: true }>(`${base(id)}/anthology/${lineId}`, { method: "DELETE" }),
  morningLine: (opts: { bookIds?: string[]; language?: string; voice?: boolean } = {}) =>
    req<MorningLine>(
      `/study/morning-line?language=${opts.language ?? "en-IN"}&voice=${opts.voice ?? false}${
        opts.bookIds?.length ? `&book_ids=${opts.bookIds.join(",")}` : ""
      }`,
    ),
};
