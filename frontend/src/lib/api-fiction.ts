/**
 * Fiction building blocks (PRD 7.3). Every call goes to /books/{id}/fiction/... on the backend.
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
const base = (id: string) => `/books/${id}/fiction`;

// ---------- Types ----------

export type AmbientLayer = "rain" | "crowd" | "bells" | "wind" | "fire" | "sea" | "night";
export type Soundscape = {
  chapter: number;
  page: number;
  layers: { layer: AmbientLayer; intensity: number }[];
  probabilities: Record<AmbientLayer, number>;
};
export type SceneLight = {
  mood: string;
  color: string;
  accent: string;
  strength: number;
  gradient: string;
  probabilities: Record<string, number>;
};
export type Cliff = {
  stopped_at: number | null;
  resume_at?: number;
  chapter?: number;
  page?: number;
  lead_in?: string;
  saved_at?: number;
};
export type ScenePeople = {
  present: { name: string; doing: string; about: string }[];
  also_mentioned: string[];
};
export type ContentsRow = {
  index: number;
  original: string;
  start: number;
  reached: boolean;
  finished: boolean;
  yours: string | null;
};
export type Contents = { chapters: ContentsRow[]; named: number; reached: number };
export type ThreadItem = {
  id: string;
  kind: "thread" | "pin" | "envelope";
  question: string;
  chapter: number;
  opened_pos: number;
  status: "open" | "resolved";
  yours: boolean;
  envelope: { id: string; status: "sealed" | "opened"; confidence: number } | null;
};
export type ThreadsBoard = {
  position: number;
  chapter: number;
  items: ThreadItem[];
  counts: { open: number; resolved: number; yours: number };
};
export type Weather = "sun" | "cloud" | "storm";
export type RelKind = "family" | "romance" | "friendship" | "rivalry" | "acquaintance" | "work" | "other";
export type RelSnapshot = { pos: number; chapter: number; kind: RelKind; label: string; weather: Weather };
export type RelLink = {
  id: string;
  a: string;
  b: string;
  since_pos: number;
  since_chapter: number;
  kind: RelKind;
  label: string;
  weather: Weather;
  history: RelSnapshot[];
};
export type RelNode = { name: string; about: string; first_chapter: number; first_pos: number; met: boolean };
export type Relations = {
  position: number;
  chapter: number;
  chapters: { index: number; title: string; start: number }[];
  nodes: RelNode[];
  links: RelLink[];
};
export type Forecast = {
  id: string;
  a: string;
  b: string;
  forecast: Weather;
  confidence: number;
  position: number;
  status: "sealed" | "opened";
  opens_after_chapter?: number;
  actual?: Weather | null;
  label?: string | null;
  correct?: boolean | null;
};
export type ClubTurn = { who: "fan" | "critic" | "theorist"; text: string; voice: string; audios: string[] };
export type BookClub = { chapter: number; chapter_title: string; turns: ClubTurn[]; question_for_you: string };
export type HotSeatAnswer = { character: string; reply: string; refused_spoiler: boolean; voice: string; audios: string[] };
export type Reaction = {
  envelope_id: string;
  character: string;
  question: string;
  guess: string;
  outcome: string;
  correct?: boolean;
  reaction: string;
  audios: string[];
};
export type Farewell = {
  character: string;
  how: string;
  chapter: number;
  position: number;
  last_line: string | null;
  your_chats: { role: string; content: string }[];
  note: string;
};
export type CodexEntry = {
  term: string;
  kind: string;
  first_pos: number;
  first_chapter: number;
  state: "locked" | "unlocked";
  meaning: string;
  explained_chapter: number | null;
  members?: string[];
};
export type Codex = { entries: CodexEntry[]; counts: { unlocked: number; locked: number } };
export type MapPlace = { name: string; kind: string; description: string; first_pos: number; first_chapter: number; aka: string[] };
export type WorldMap = {
  places: MapPlace[];
  edges: { a: string; b: string; kind: "near" | "route"; travelled_by: string[] }[];
  factions: { name: string; description: string; members: string[]; first_chapter: number }[];
  journeys: { who: string; steps: { from: string; to: string; pos: number; chapter: number }[] }[];
};
export type Rule = {
  id: string;
  text: string;
  position: number;
  breaks: { chapter: number; page: number; position: number; probability: number }[];
};
export type RuleFlag = { rule_id: string; rule: string; probability: number; chapter: number; page: number; prompt: string };
export type Clue = {
  id: string;
  text: string;
  quote: string | null;
  suspect: string | null;
  position: number;
  chapter: number;
};
export type SuspicionPoint = { value: number; position: number; chapter: number; note: string | null };
export type Suspect = { name: string; about: string; first_chapter: number; suspicion: number; history: SuspicionPoint[] };
export type Replay = {
  reveal: { question: string; outcome: string; chapter: number } | null;
  culprit: string | null;
  tracks: { name: string; history: SuspicionPoint[]; final: number; is_culprit: boolean }[];
};
export type FairPlay = {
  question: string;
  outcome?: string;
  pointed: number;
  you_pinned: number;
  message: string;
  clues: { quote: string; why: string; position: number; chapter: number; chapter_title: string; pinned: boolean }[];
};
export type OldWord = { word: string; meaning: string; position: number; label: string };
export type WordMeaning = {
  word: string;
  sentence: string;
  meaning: string;
  part_of_speech: string;
  old_fashioned: boolean;
  modern_word: string;
  meaning_translated: string | null;
  label: string;
};
export type EraNote = { custom: string; background: string; position: number | null; from_the_book: string | null };
export type MoneyItem = { phrase: string; today: string; comparison: string; basis: string; position?: number | null };
export type AuthorCard = {
  author?: string;
  lived?: string;
  place?: string;
  era?: string;
  world?: string[];
  life?: string | null;
  read_with?: string | null;
  label: string;
};
export type CityPair = { custom: string; then: string; now: string; from_the_book: string | null };
export type MemoryItem = {
  id: string;
  kind: "word";
  book_id: string;
  front: string;
  back: string;
  context: string;
  source_position: number;
  level: number;
  due: number;
  created: number;
};
export type KidsPage = {
  words: { word: string; emoji: string; meaning: string }[];
  questions: { q: string; kind: "wonder" | "feel" | "spot" }[];
};
export type NarrationClip = { speaker: string; voice: string; text: string; audio: string };
export type ShelfItem = {
  id: string;
  prediction: string;
  position: number;
  chapter: number;
  reveal_ready: boolean;
  revealed: { close: boolean } | null;
};
export type ReadAlong = { heard: string; words: { word: string; lit: boolean }[]; stars: 1 | 2 | 3; cheer: string };
export type SfxSound =
  | "cow" | "dog" | "cat" | "bird" | "horse" | "duck" | "rooster" | "sheep" | "owl" | "frog" | "lion" | "bee"
  | "bell" | "door" | "knock" | "rain" | "thunder" | "wind" | "water" | "clock" | "train" | "car" | "footsteps"
  | "laugh" | "clap" | "drum" | "whistle" | "fire" | "sea" | "pop";

// ---------- Calls ----------

export const fictionApi = {
  // F3 / F4 / F6 / F7
  soundscape: (id: string, chapter: number, page: number) => request<Soundscape>(`${base(id)}/soundscape?${q({ chapter, page })}`),
  sceneLight: (id: string, chapter: number, page: number) => request<SceneLight>(`${base(id)}/scene-light?${q({ chapter, page })}`),
  saveCliff: (id: string, position: number) => request<Cliff>(`${base(id)}/cliff`, send("POST", { position })),
  cliff: (id: string) => request<Cliff>(`${base(id)}/cliff`),
  scenePeople: (id: string, chapter: number, page: number) => request<ScenePeople>(`${base(id)}/scene-people?${q({ chapter, page })}`),

  // F8 / F9
  nameChapter: (id: string, chapter: number, title: string, position: number) =>
    request<{ chapter: number; title: string | null }>(`${base(id)}/chapter-name`, send("PUT", { chapter, title, position })),
  contents: (id: string, position: number) => request<Contents>(`${base(id)}/contents?${q({ position })}`),
  threads: (id: string, position: number) => request<ThreadsBoard>(`${base(id)}/threads?${q({ position })}`),

  // F10 / RD1 / RD2
  relations: (id: string, position: number) => request<Relations>(`${base(id)}/relations?${q({ position })}`),
  forecast: (id: string, a: string, b: string, forecast: Weather, confidence: number, position: number, chaptersAhead = 2) =>
    request<Forecast>(`${base(id)}/relations/forecast`, send("POST", { a, b, forecast, confidence, position, chapters_ahead: chaptersAhead })),
  forecasts: (id: string, position: number) => request<Forecast[]>(`${base(id)}/relations/forecasts?${q({ position })}`),

  // F11 / T4 / T5 / T6
  bookClub: (id: string, chapter: number, position: number, language: string, readerSays?: string) =>
    request<BookClub>(`${base(id)}/book-club`, send("POST", { chapter, position, language, reader_says: readerSays || null })),
  hotSeat: (id: string, characters: [string, string], question: string, position: number, language: string) =>
    request<{ question: string; answers: HotSeatAnswer[] }>(`${base(id)}/hot-seat`, send("POST", { characters, question, position, language })),
  revealReactions: (id: string, position: number, language: string) =>
    request<{ reactions: Reaction[] }>(`${base(id)}/reveal-reactions?${q({ position, language })}`),
  farewells: (id: string, position: number) => request<{ cards: Farewell[] }>(`${base(id)}/farewells?${q({ position })}`),

  // FS1 / FS2 / FS3
  codex: (id: string, position: number) => request<Codex>(`${base(id)}/codex?${q({ position })}`),
  map: (id: string, position: number) => request<WorldMap>(`${base(id)}/map?${q({ position })}`),
  rules: (id: string, position: number) => request<Rule[]>(`${base(id)}/rules?${q({ position })}`),
  addRule: (id: string, text: string, position: number) => request<Rule>(`${base(id)}/rules`, send("POST", { text, position })),
  deleteRule: (id: string, ruleId: string) => request<{ deleted: string }>(`${base(id)}/rules/${ruleId}`, { method: "DELETE" }),
  checkRules: (id: string, chapter: number, page: number) =>
    request<{ flags: RuleFlag[]; checked: number }>(`${base(id)}/rules/check?${q({ chapter, page })}`),

  // M1 / M2 / M4
  clues: (id: string, position: number) => request<Clue[]>(`${base(id)}/clues?${q({ position })}`),
  addClue: (id: string, text: string, position: number, quote?: string, suspect?: string) =>
    request<Clue>(`${base(id)}/clues`, send("POST", { text, position, quote: quote || null, suspect: suspect || null })),
  deleteClue: (id: string, clueId: string) => request<{ deleted: string }>(`${base(id)}/clues/${clueId}`, { method: "DELETE" }),
  suspects: (id: string, position: number) => request<{ suspects: Suspect[] }>(`${base(id)}/suspects?${q({ position })}`),
  setSuspicion: (id: string, name: string, suspicion: number, position: number, note?: string) =>
    request<SuspicionPoint & { name: string }>(`${base(id)}/suspects`, send("PUT", { name, suspicion, position, note: note || null })),
  replay: (id: string, position: number) => request<Replay>(`${base(id)}/suspects/replay?${q({ position })}`),
  fairPlay: (id: string, position: number, envelopeId?: string) =>
    request<FairPlay>(`${base(id)}/fair-play`, send("POST", { position, envelope_id: envelopeId || null })),

  // C1-C6
  oldWords: (id: string, chapter: number, page: number) =>
    request<{ words: OldWord[] }>(`${base(id)}/old-words?${q({ chapter, page })}`),
  word: (id: string, word: string, position: number, language: string) =>
    request<WordMeaning>(`${base(id)}/word?${q({ word, position, language })}`),
  background: (id: string, chapter: number, position: number) =>
    request<{ notes: EraNote[]; label: string }>(`${base(id)}/background?${q({ chapter, position })}`),
  thenAndNow: (id: string, chapter: number, position: number) =>
    request<{ items: MoneyItem[]; label: string }>(`${base(id)}/then-and-now?${q({ chapter, position })}`),
  convert: (id: string, phrase: string, position: number) =>
    request<MoneyItem & { label: string }>(`${base(id)}/convert`, send("POST", { phrase, position })),
  authorCard: (id: string, language: string) => request<AuthorCard>(`${base(id)}/author-card?${q({ language })}`),
  thenVsCity: (id: string, chapter: number, position: number, city: string) =>
    request<{ city: string; pairs: CityPair[]; label: string }>(`${base(id)}/then-vs-city?${q({ chapter, position, city })}`),
  words: (id: string, dueOnly = false) =>
    request<{ words: MemoryItem[]; due: number; total: number }>(`${base(id)}/words?${q({ due_only: dueOnly })}`),
  addWord: (id: string, word: string, meaning: string, sentence: string, position: number) =>
    request<MemoryItem>(`${base(id)}/words`, send("POST", { word, meaning, sentence, position })),
  reviewWord: (id: string, itemId: string, remembered: boolean) =>
    request<{ next_in_days: number; level: number }>(`${base(id)}/words/${encodeURIComponent(itemId)}/review`, send("POST", { remembered })),
  deleteWord: (id: string, itemId: string) =>
    request<{ deleted: string }>(`${base(id)}/words/${encodeURIComponent(itemId)}`, { method: "DELETE" }),

  // K1-K4
  kidsPage: (id: string, chapter: number, page: number, language: string) =>
    request<KidsPage>(`${base(id)}/kids/page?${q({ chapter, page, language })}`),
  kidsNarrate: (id: string, chapter: number, page: number, language: string) =>
    request<{ clips: NarrationClip[]; storyteller: string }>(`${base(id)}/kids/narrate`, send("POST", { chapter, page, language })),
  storytellerAdd: (id: string, prediction: string, position: number, language: string) =>
    request<ShelfItem & { reply: string; audios: string[] }>(`${base(id)}/kids/storyteller`, send("POST", { prediction, position, language })),
  storyteller: (id: string, position: number) => request<{ shelf: ShelfItem[] }>(`${base(id)}/kids/storyteller?${q({ position })}`),
  storytellerReveal: (id: string, itemId: string, position: number, language: string) =>
    request<{ close: boolean; reply: string; audios: string[] }>(`${base(id)}/kids/storyteller/${itemId}/reveal`, send("POST", { position, language })),
  readAlong: (id: string, audio: Blob, sentence: string, language: string) => {
    const form = new FormData();
    form.append("audio", audio, audio.type.includes("wav") ? "reading.wav" : "reading.webm");
    form.append("sentence", sentence);
    form.append("language", language);
    return request<ReadAlong>(`${base(id)}/kids/read-along`, { method: "POST", body: form });
  },
  sfx: (id: string, chapter: number, page: number) =>
    request<{ taps: { word: string; sound: SfxSound }[] }>(`${base(id)}/kids/sfx?${q({ chapter, page })}`),
};
