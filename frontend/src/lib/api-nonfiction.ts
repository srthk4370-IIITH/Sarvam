/**
 * Biography (PRD 7.4, B1-B7) and self-help (PRD 7.5, S1-S4) blocks.
 * Every call goes to /books/{id}/nf/... Reads take the reader's position: nothing later comes back.
 * Errors: 404 missing, 409 not allowed at this position, 402 credits, 502 Sarvam trouble.
 */
import { API, ApiError } from "./api";
import { guestQuery } from "./api-you";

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

const send = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const q = (o: Record<string, string | number | boolean | undefined | null>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");

const base = (id: string) => `/books/${id}/nf`;

/** The book's own sentence for a model note, found in the text (never a paraphrase). */
export type Evidence = { position: number; text: string } | null;

// ---------- Biography ----------

export type LifeEvent = {
  when: string;
  year: number | null;
  summary: string;
  kind: "life" | "background" | "frame";
  position: number;
  evidence: Evidence;
  chapter: number;
  age: number | null;
};
export type PersonGroup = "family" | "friend" | "mentor" | "colleague" | "rival" | "official" | "other";
export type LifePerson = {
  name: string;
  aliases: string[];
  relation: string;
  group: PersonGroup;
  position: number;
  evidence: Evidence;
  chapter: number;
  mentions: number;
  first_chapter: number;
};
export type Period = {
  chapter: number;
  title: string;
  years: [number, number] | null;
  approx: boolean;
  start: number;
  end: number;
};
export type Timeline = {
  subject: string;
  birth_year: number | null;
  position: number;
  events: LifeEvent[];
  people: LifePerson[];
  periods: Period[];
  groups: PersonGroup[];
};

export type EraCard = {
  chapter: number;
  title: string;
  subject: string;
  years: [number, number] | null;
  years_approx: boolean;
  headline: string;
  happening: { text: string; scope: "local" | "region" | "world" }[];
  felt_like: {
    sights_and_sounds: string;
    everyday_life: string;
    worries: string;
    hopes_and_beliefs: string;
    how_news_travelled: string;
  };
  climate: string;
  contrast: string;
  book_side: { state: string; evidence: Evidence } | null;
  confidence: "high" | "medium" | "low";
  outside_label: string;
};

export type DecisionPublic = {
  id: string;
  chapter: number;
  situation: string;
  options: string[];
  setup: Evidence;
};
export type DecisionSealed = DecisionPublic & { your_choice: number; your_reason: string };
export type DecisionRevealed = DecisionSealed & {
  chosen: number;
  what_they_did: string;
  why: string;
  outcome: Evidence;
  agree: boolean;
};
export type Decisions = {
  subject: string;
  open: DecisionPublic[];
  sealed: DecisionSealed[];
  revealed: DecisionRevealed[];
  ledger: { alike: number; total: number; passed: number; line: string | null };
};

export type InterviewTurn = { role: "user" | "assistant"; content: string };
export type InterviewReply = {
  reply: string;
  refused_spoiler: boolean;
  as_of: string;
  subject: string;
  audios: string[];
  sources: { position: number; chapter: number; text: string }[];
};

export type Letter = {
  id: string;
  text: string;
  position: number;
  chapter: number;
  moment: string;
  decision_id: string | null;
  reply: string | null;
  at: string;
  opens_at: number;
  status: "sealed" | "ready" | "replied";
};

export type Place = {
  order: number;
  name: string;
  chapter: number;
  position: number;
  evidence: Evidence;
  modern_name?: string | null;
  country?: string | null;
  lat?: number | null;
  lon?: number | null;
  kind?: string;
  confidence?: "high" | "medium" | "low";
  note?: string;
};
export type Places = { subject: string; places: Place[]; outside_label: string };

// ---------- Self-help ----------

export type Takeaway = { id: string; text: string; evidence: Evidence; chapter: number };
export type CheckItem = { id: string; item: string; chapter: number; done: boolean };
export type WorkedExample = {
  id: string;
  title: string;
  setup: string;
  inputs: { key: string; label: string; default: number; unit: string }[];
  formula: string;
  result_label: string;
  result_unit: string;
  template: string;
  evidence: Evidence;
  chapter: number;
};
export type ChapterNotes = {
  chapter: number;
  title: string;
  takeaways: Takeaway[];
  checklist: CheckItem[];
  worked_examples: WorkedExample[];
  reflection: { question: string; answer: string }[];
};
export type Computed = { id: string; values: Record<string, number>; result: number; result_text: string; sentence: string };

export type Verdict = "supports" | "mixed" | "contradicts" | "untested";
export type Claim = {
  id: string;
  claim: string;
  evidence: Evidence;
  chapter: number;
  statement?: string;
  verdict?: Verdict;
  confidence?: "high" | "medium" | "low";
  probabilities?: Partial<Record<Verdict, number>>;
};
export type Research = { note: string; source_method: string; claims: Claim[] };

export type Experiment = {
  id: string;
  title: string;
  steps: string[];
  notice: string;
  evidence: Evidence;
  chapter: number;
};
export type Plan = {
  id: string;
  experiment_id: string | null;
  title: string;
  when: string;
  then: string;
  sentence: string;
  position: number;
  created: string;
  checkins: { day: string; status: "done" | "skipped" | "tweaked"; note: string }[];
  active: boolean;
};
export type Nudge = { nudge: { plan_id: string; text: string; quote: string } | null; reason?: string };

export type RuleVerdict = "keep" | "tweak" | "drop" | "undecided";
export type Rule = {
  id: string;
  rule: string;
  evidence: Evidence;
  chapter: number;
  chapter_title: string;
  verdict: RuleVerdict;
  my_words: string;
};
export type OwnRule = { id: string; own: true; verdict: RuleVerdict; my_words: string; position: number };
export type Rulebook = { rules: Rule[]; own: OwnRule[]; counts: Record<RuleVerdict, number> };
export type Edition = {
  title: string;
  book: string;
  author: string | null;
  reader: string;
  groups: { heading: string; rules: { id: string; text: string; source: "book" | "tweaked" | "mine"; chapter: number | null }[] }[];
  dropped: string[];
  made: string;
  text: string;
};

export const nfApi = {
  // B1
  timeline: (id: string, position: number) => request<Timeline>(`${base(id)}/timeline?${q({ position })}`),
  // B1 + B2 + B3
  era: (id: string, chapter: number, position: number) => request<EraCard>(`${base(id)}/era?${q({ chapter, position })}`),
  // B4
  decisions: (id: string, position: number) => request<Decisions>(`${base(id)}/decisions?${q({ position })}`),
  choose: (id: string, decisionId: string, choice: number, position: number, reason = "") =>
    request<{ id: string; your_choice: number; sealed: boolean; message: string }>(
      `${base(id)}/decisions/${decisionId}/choose`,
      send("POST", { choice, position, reason }),
    ),
  // B5
  interview: (id: string, message: string, position: number, history: InterviewTurn[], language = "en-IN", voice = false) =>
    request<InterviewReply>(`${base(id)}/interview`, send("POST", { message, position, history, language, voice })),
  // B6
  letters: (id: string, position: number) => request<Letter[]>(`${base(id)}/letters?${q({ position })}`),
  writeLetter: (id: string, text: string, position: number, decisionId?: string | null) =>
    request<Letter>(`${base(id)}/letters`, send("POST", { text, position, decision_id: decisionId ?? null })),
  replyLetter: (id: string, letterId: string, position: number, language = "en-IN") =>
    request<Letter>(`${base(id)}/letters/${letterId}/reply`, send("POST", { position, language })),
  // B7
  places: (id: string, position: number) => request<Places>(`${base(id)}/places?${q({ position })}`),

  // S1
  takeaways: (id: string, position: number, chapter?: number | null) =>
    request<{ chapters: ChapterNotes[] }>(`${base(id)}/takeaways?${q({ position, chapter })}`),
  tick: (id: string, itemId: string, done: boolean) =>
    request<{ id: string; done: boolean }>(`${base(id)}/checklist/${itemId}`, send("PUT", { done })),
  reflect: (id: string, chapter: number, question: string, answer: string) =>
    request<{ chapter: number; question: string; answer: string }>(`${base(id)}/reflections`, send("POST", { chapter, question, answer })),
  compute: (id: string, exampleId: string, values: Record<string, number>, position: number) =>
    request<Computed>(`${base(id)}/worked/${exampleId}`, send("POST", { values, position })),
  // S2
  research: (id: string, position: number, chapter?: number | null) =>
    request<Research>(`${base(id)}/research?${q({ position, chapter })}`),
  // S3
  experiments: (id: string, position: number, chapter?: number | null) =>
    request<{ experiments: Experiment[]; plans: Plan[] }>(`${base(id)}/experiments?${q({ position, chapter })}`),
  makePlan: (id: string, body: { experiment_id?: string | null; title?: string; when: string; then: string; position: number }) =>
    request<Plan>(`${base(id)}/plans`, send("POST", body)),
  checkin: (id: string, planId: string, status: "done" | "skipped" | "tweaked", note = "") =>
    request<Plan>(`${base(id)}/plans/${planId}/checkin`, send("POST", { status, note })),
  setPlanActive: (id: string, planId: string, active: boolean) =>
    request<Plan>(`${base(id)}/plans/${planId}`, send("PUT", { active })),
  nudge: (id: string, peek = true, language = "en-IN") => request<Nudge>(`${base(id)}/nudge?${q({ peek, language })}`),
  // S4
  rulebook: (id: string, position: number, chapter?: number | null) =>
    request<Rulebook>(`${base(id)}/rulebook?${q({ position, chapter })}`),
  setVerdict: (id: string, ruleId: string, verdict: RuleVerdict, myWords = "") =>
    request<{ id: string; verdict: RuleVerdict; my_words: string }>(`${base(id)}/rulebook/${ruleId}`, send("PUT", { verdict, my_words: myWords })),
  addRule: (id: string, myWords: string, position: number) =>
    request<OwnRule>(`${base(id)}/rulebook`, send("POST", { my_words: myWords, position })),
  makeEdition: (id: string, position: number, readerName = "") =>
    request<Edition>(`${base(id)}/edition`, send("POST", { position, reader_name: readerName })),
  edition: (id: string) => request<Edition>(`${base(id)}/edition`),
  editionTxtUrl: (id: string) => `${API}${base(id)}/edition.txt?${guestQuery()}`,
};
