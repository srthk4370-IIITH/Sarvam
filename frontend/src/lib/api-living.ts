/**
 * The living page (PRD 6.4): one call per page returns the scene (light, sound, mood), the names
 * the reader has already met, who is present, at most one wisp and at most one pondering stop.
 * Until the backend's page engine answers, the page composes the same shape from older endpoints.
 */
import { API, ApiError, brainApi, type BrainView, type Page } from "@/lib/api";
import { fictionApi, type AmbientLayer } from "@/lib/api-fiction";

export type SoundKind =
  | "rain" | "crowd" | "bells" | "wind" | "fire" | "sea" | "night"
  | "birds" | "carriage" | "clock" | "river" | "forest" | "city";

export type SceneMood = "calm" | "tense" | "sad" | "joyful" | "mysterious" | "romantic" | "eerie" | "grand";

export type Scene = {
  place: string;
  place_kind?: string;
  time: "dawn" | "day" | "dusk" | "night" | "unknown";
  weather: "clear" | "rain" | "storm" | "snow" | "fog" | "unknown";
  mood: SceneMood;
  light: { hue: number; warmth: number; intensity: number; label: string };
  sound: { layers: { kind: SoundKind; level: number }[]; music: { mood: string; tempo: string; key: string } };
};

export type Span = { passage_start: number; char_start: number; char_end: number };
export type Entity = {
  id: string;
  name: string;
  kind: "person" | "place";
  spans: Span[];
  summary_so_far: string;
  can_talk: boolean;
  /** first scenes and not yet given a first-impression word (RD3) */
  impression_prompt?: boolean;
};
export type Present = { id: string; name: string; speaking: boolean };
export type Ponder = { passage_start: number; question: string; why?: string };
export type Wisp = {
  kind: "return" | "pin_near" | "word" | "clue" | "echo" | "mood_shift" | string;
  text: string;
  anchor_passage: number;
  action?: string;
};
export type Annotations = {
  scene: Scene;
  entities: Entity[];
  present: Present[];
  ponder: Ponder | null;
  wisp: Wisp | null;
  narration?: { pace: number; pitch: number; loudness: number; style: string };
};

export type ReaderEvent = { type: string; at_position: number; data?: Record<string, unknown> };

async function get<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, init);
  } catch {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data.detail === "string" ? data.detail : `Request failed (${res.status}).`, res.status);
  return data as T;
}

export const NEUTRAL_SCENE: Scene = {
  place: "",
  time: "unknown",
  weather: "unknown",
  mood: "calm",
  light: { hue: 32, warmth: 0.7, intensity: 0.45, label: "lamplight" },
  sound: { layers: [], music: { mood: "calm", tempo: "slow", key: "major" } },
};

const MOOD_HUE: Record<string, number> = {
  calm: 34, tense: 8, sad: 220, joyful: 44, mysterious: 262, romantic: 340, eerie: 190, grand: 40,
};

/** Names the reader has met, found in the page text: longest first, whole words only. */
export function findSpans(page: Page, brain: BrainView | null): Entity[] {
  if (!brain) return [];
  const out: Entity[] = [];
  const people = brain.people.map((p) => ({
    id: p.name,
    name: p.name,
    kind: "person" as const,
    about: p.about,
    names: [p.name, ...(Array.isArray(p.aliases) ? p.aliases : String(p.aliases || "").split(/,\s*/))].filter(Boolean),
  }));
  const places = brain.places.map((p) => ({ id: p.name, name: p.name, kind: "place" as const, about: p.description, names: [p.name] }));
  const taken: { start: number; s: number; e: number }[] = [];
  const all = [...people, ...places]
    .flatMap((e) => e.names.map((n) => ({ e, n: n.trim() })))
    .filter((x) => x.n.length > 2)
    .sort((a, b) => b.n.length - a.n.length);
  const byId = new Map<string, Entity>();
  for (const { e, n } of all) {
    const re = new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "gu");
    for (const p of page.passages) {
      const text = p.sentences.join(" ");
      for (const m of text.matchAll(re)) {
        const s = m.index ?? 0;
        const end = s + m[0].length;
        if (taken.some((t) => t.start === p.start && s < t.e && end > t.s)) continue;
        taken.push({ start: p.start, s, e: end });
        let ent = byId.get(e.id);
        if (!ent) {
          ent = { id: e.id, name: e.name, kind: e.kind, spans: [], summary_so_far: e.about, can_talk: e.kind === "person" };
          byId.set(e.id, ent);
          out.push(ent);
        }
        ent.spans.push({ passage_start: p.start, char_start: s, char_end: end });
      }
    }
  }
  return out;
}

const OLD_LAYERS: AmbientLayer[] = ["rain", "crowd", "bells", "wind", "fire", "sea", "night"];

/** Older endpoints composed into the annotations shape (used until the page engine is live). */
async function compose(bookId: string, page: Page, position: number): Promise<Annotations> {
  const [light, sound, people, brain] = await Promise.all([
    fictionApi.sceneLight(bookId, page.chapter, page.page).catch(() => null),
    fictionApi.soundscape(bookId, page.chapter, page.page).catch(() => null),
    fictionApi.scenePeople(bookId, page.chapter, page.page).catch(() => null),
    brainApi.view(bookId, position).catch(() => null),
  ]);
  const mood = (light?.mood as SceneMood) ?? "calm";
  const scene: Scene = {
    ...NEUTRAL_SCENE,
    mood,
    light: { hue: MOOD_HUE[mood] ?? 34, warmth: 0.65, intensity: Math.min(0.9, 0.35 + (light?.strength ?? 0.3)), label: mood },
    sound: {
      layers: (sound?.layers ?? []).filter((l) => OLD_LAYERS.includes(l.layer)).map((l) => ({ kind: l.layer, level: l.intensity })),
      music: { mood, tempo: "slow", key: mood === "sad" || mood === "tense" ? "minor" : "major" },
    },
  };
  const entities = findSpans(page, brain);
  const present = (people?.present ?? []).map((p) => ({ id: p.name, name: p.name, speaking: false }));
  return { scene, entities, present, ponder: null, wisp: null };
}

const cache = new Map<string, Annotations>();

export const livingApi = {
  async annotations(bookId: string, page: Page, position: number): Promise<Annotations> {
    const key = `${bookId}:${page.chapter}:${page.page}`;
    const hit = cache.get(key);
    if (hit) return hit;
    let a: Annotations;
    try {
      a = await get<Annotations>(
        `/books/${bookId}/page/annotations?chapter=${page.chapter}&page=${page.page}&position=${position}`,
      );
      if (!a.entities?.length) {
        const brain = await brainApi.view(bookId, position).catch(() => null);
        a = { ...a, entities: findSpans(page, brain) };
      }
    } catch (e) {
      if (e instanceof ApiError && e.status !== 404 && e.status !== 0) throw e;
      a = await compose(bookId, page, position);
    }
    cache.set(key, a);
    return a;
  },
  events(bookId: string, events: ReaderEvent[]) {
    if (!events.length) return Promise.resolve();
    return get(`/books/${bookId}/reader/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
    }).catch(() => {});
  },
};

/** Batched, fire-and-forget reader events (the reader model learns from them). */
const queue: Record<string, ReaderEvent[]> = {};
let timer: ReturnType<typeof setTimeout> | null = null;
export function track(bookId: string, type: string, at_position: number, data?: Record<string, unknown>) {
  (queue[bookId] ??= []).push({ type, at_position, data });
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    for (const id of Object.keys(queue)) {
      const batch = queue[id].splice(0);
      void livingApi.events(id, batch);
    }
  }, 4000);
}

// ---- the reader model: what this reader keeps coming back to (PRD 6.4) ----

export type ReaderProfile = {
  interests: Record<string, number>;
  favourite_people: string[];
  open_curiosities: string[];
  pace: "slow" | "steady" | "fast";
  prompt_appetite: number;
  depth: "light" | "medium" | "deep";
  mood: string | null;
};

export const readerApi = {
  profile: (bookId: string) => get<ReaderProfile>(`/books/${bookId}/reader/profile`),
};
