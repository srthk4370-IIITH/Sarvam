/** One narration player for the whole app: the queue, what it is saying, lock-screen controls, sleep check. */
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { local } from "@/lib/local";
import { chime, VoiceQueue } from "@/lib/sound";

export { NowPlayingBar } from "./NowPlayingBar";

export type PlayerClip = { audio: string; speaker?: string; text?: string; passage_start?: number; sentences?: [number, number] };
export type PlayMeta = { bookId?: string; title?: string; language?: string; sourceLanguage?: string; speaker?: string; pageKey?: string };
export type PlayerState = {
  playing: boolean;
  paused: boolean;
  preparing: boolean;
  speaker: string | null;
  line: string;
  clipIndex: number;
  speed: number;
  /** the sleep check is waiting for an answer */
  asking: boolean;
  meta: PlayMeta;
};
export type Drifted = { bookId: string; position: number; at: number };

export const SPEEDS = [0.8, 0.9, 1, 1.15, 1.3, 1.5];
const ANSWER_MS = 40_000;

const queue = new VoiceQueue();
let clips: PlayerClip[] = [];
let session = -1;
let state: PlayerState = { playing: false, paused: false, preparing: false, speaker: null, line: "", clipIndex: -1, speed: 1, asking: false, meta: {} };
const subs = new Set<() => void>();
function set(patch: Partial<PlayerState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
  mediaSession();
}

queue.listen((playing, i) => {
  // audio someone else queued (a chat reply) has no lines of ours
  const c = queue.session === session ? clips[i] : undefined;
  set({ playing, paused: queue.paused, clipIndex: c ? i : -1, speaker: c?.speaker ?? null, line: c?.text ?? "" });
  watch(playing);
});

function mediaSession() {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  ms.playbackState = state.playing ? "playing" : state.paused ? "paused" : "none";
  if (state.playing || state.paused) ms.metadata = new MediaMetadata({ title: state.meta.title ?? "The Reading Room", artist: state.speaker ?? "narrator" });
}
if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
  const command = (cmd: string) => () => dispatchEvent(new CustomEvent("bb:reader-command", { detail: { cmd } }));
  // a press on the lock screen means the listener is awake
  navigator.mediaSession.setActionHandler("play", () => (awake(), queue.resume()));
  navigator.mediaSession.setActionHandler("pause", () => (awake(), queue.pause()));
  navigator.mediaSession.setActionHandler("nexttrack", command("next"));
  navigator.mediaSession.setActionHandler("previoustrack", command("back"));
}

// ---------- fell asleep listening ----------
let position = 0;
let awakeAt = { position: 0, time: Date.now() };
let timer: ReturnType<typeof setInterval> | null = null; // one for the app's life, idle while silent
let giveUp: ReturnType<typeof setTimeout> | null = null;

// set when the sleep check gave up: nothing may restart listening by itself until the reader is back
let slept = false;
function awake() {
  slept = false;
  awakeAt = { position, time: Date.now() };
  if (giveUp) clearTimeout(giveUp);
  giveUp = null;
  queue.setVolume(1);
  if (state.asking) set({ asking: false });
}
if (typeof window !== "undefined") for (const e of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(e, awake, { passive: true });

let quietSince = 0;
function watch(playing: boolean) {
  if (!playing) {
    quietSince ||= Date.now();
    return;
  }
  // only a real break starts the clock again, not the gap between two pages
  if (quietSince && Date.now() - quietSince > 120_000) awakeAt = { position, time: Date.now() };
  quietSince = 0;
  if (timer) return;
  awakeAt = { position, time: Date.now() };
  timer = setInterval(() => {
    const limit = local.get<number>("sleep-minutes", 15) * 60_000;
    if (state.asking || !state.playing || Date.now() - awakeAt.time < limit) return;
    chime();
    set({ asking: true });
    giveUp = setTimeout(fadeOut, ANSWER_MS);
  }, 15_000);
}

function fadeOut() {
  let v = 1;
  const step = setInterval(() => {
    v -= 0.1;
    if (!state.asking) return void clearInterval(step);
    queue.setVolume(v);
    if (v > 0) return;
    clearInterval(step);
    slept = true;
    queue.pause();
    queue.setVolume(1);
    if (state.meta.bookId) local.set("drifted", { bookId: state.meta.bookId, position: awakeAt.position, at: Date.now() } satisfies Drifted);
    set({ asking: false });
  }, 500);
}

export const player = {
  queue,
  get state() {
    return state;
  },
  get clips() {
    return queue.session === session ? clips : [];
  },
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => void subs.delete(fn);
  },
  /** start a stream: add() clips as they arrive, then queue.close() */
  begin(meta: PlayMeta) {
    clips = [];
    set({ meta, preparing: false });
    queue.begin();
    session = queue.session;
  },
  add(c: PlayerClip) {
    clips.push(c);
    queue.append([c.audio]);
  },
  playClips(list: PlayerClip[], meta: PlayMeta = {}) {
    player.begin(meta);
    list.forEach(player.add);
    queue.close();
  },
  async playText(text: string, opts: PlayMeta = {}) {
    queue.stop();
    player.preparing(true);
    const language = opts.language ?? "en-IN";
    try {
      const r = await api.readAloud(text, language, opts.sourceLanguage ?? language, 1);
      player.playClips(r.audios.map((audio) => ({ audio, speaker: opts.speaker ?? "narrator", text: r.text })), opts);
    } finally {
      player.preparing(false);
    }
  },
  preparing(on: boolean) {
    set({ preparing: on });
  },
  pause() {
    queue.pause();
  },
  toggle() {
    if (queue.paused) queue.resume();
    else queue.pause();
  },
  stop() {
    queue.stop();
    set({ paused: false });
  },
  setSpeed(n: number) {
    const speed = Math.round(Math.max(0.8, Math.min(1.5, n)) * 100) / 100;
    local.set("narration-speed", speed);
    queue.refreshSpeed();
    set({ speed });
    dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "narration-speed" } }));
  },
  /** the reader tells the player where listening is, so a drift-off can be picked up again */
  at(p: number) {
    position = p;
  },
  awake,
  get slept() {
    return slept;
  },
};

state.speed = local.get<number>("narration-speed", 1);
// speed changed elsewhere in the app (settings)
if (typeof window !== "undefined")
  addEventListener("bb:prefs", () => {
    const speed = local.get<number>("narration-speed", 1);
    if (speed === state.speed) return;
    queue.refreshSpeed();
    set({ speed });
  });

export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, () => state);
}
