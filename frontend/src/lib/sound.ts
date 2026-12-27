
import type { Mood } from "./api";
import { local } from "./local";

/**
 * All browser-side sound: generative mood music (Web Audio, no files), small UI cues
 * (pin chime, seal crack) and a queue player for base64 WAV voice from the backend.
 */

let ctx: AudioContext | null = null;
function audioCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// ---------- Mood music ----------

type MoodSpec = {
  notes: number[]; // MIDI notes for the pad
  bells: number[]; // MIDI notes for sparse bell tones
  cutoff: number; // low-pass cutoff in Hz
  lfo: number; // filter sweep rate in Hz
  tremolo: number; // amplitude pulse rate (0 = none)
  bellEvery: [number, number]; // seconds between bells (min, max)
};

const MOODS: Record<Mood, MoodSpec> = {
  calm: { notes: [48, 55, 59, 64], bells: [72, 76, 79, 83], cutoff: 950, lfo: 0.05, tremolo: 0, bellEvery: [6, 12] },
  tense: { notes: [38, 45, 51, 50], bells: [62, 63, 69], cutoff: 520, lfo: 0.18, tremolo: 1.6, bellEvery: [9, 16] },
  sad: { notes: [45, 52, 60, 67], bells: [69, 72, 76], cutoff: 720, lfo: 0.04, tremolo: 0, bellEvery: [8, 14] },
  joyful: { notes: [50, 57, 64, 66], bells: [74, 78, 81, 86], cutoff: 1700, lfo: 0.09, tremolo: 0, bellEvery: [4, 8] },
  mysterious: { notes: [41, 47, 52, 57], bells: [71, 73, 77, 79], cutoff: 620, lfo: 0.03, tremolo: 0.25, bellEvery: [7, 13] },
};

const midiHz = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

function impulse(c: AudioContext, seconds = 4): AudioBuffer {
  const len = c.sampleRate * seconds;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return buf;
}

type Layer = { gain: GainNode; stop: () => void };

class MoodMusic {
  private master: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private layer: Layer | null = null;
  mood: Mood | null = null;
  volume = 0.5;

  private ensure() {
    const c = audioCtx();
    if (!this.master) {
      this.master = c.createGain();
      this.master.gain.value = 0;
      this.reverb = c.createConvolver();
      this.reverb.buffer = impulse(c);
      const wet = c.createGain();
      wet.gain.value = 0.55;
      this.reverb.connect(wet).connect(this.master);
      this.master.connect(c.destination);
    }
    return c;
  }

  private build(mood: Mood): Layer {
    const c = this.ensure();
    const spec = MOODS[mood];
    const gain = c.createGain();
    gain.gain.value = 0;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = spec.cutoff;
    filter.Q.value = 0.7;
    filter.connect(gain);
    gain.connect(this.master!);
    gain.connect(this.reverb!);

    const nodes: (OscillatorNode | AudioBufferSourceNode)[] = [];

    // Slow filter sweep gives the pad its breathing.
    const lfo = c.createOscillator();
    lfo.frequency.value = spec.lfo;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = spec.cutoff * 0.35;
    lfo.connect(lfoAmt).connect(filter.frequency);
    lfo.start();
    nodes.push(lfo);

    // Optional tremolo for tension.
    const voiceBus = c.createGain();
    voiceBus.gain.value = 1;
    voiceBus.connect(filter);
    if (spec.tremolo > 0) {
      const trem = c.createOscillator();
      trem.frequency.value = spec.tremolo;
      const tremAmt = c.createGain();
      tremAmt.gain.value = 0.25;
      trem.connect(tremAmt).connect(voiceBus.gain);
      trem.start();
      nodes.push(trem);
    }

    spec.notes.forEach((n, i) => {
      for (const [type, detune] of [
        ["sine", -6],
        ["triangle", 7],
      ] as const) {
        const o = c.createOscillator();
        o.type = type;
        o.frequency.value = midiHz(n);
        o.detune.value = detune;
        const g = c.createGain();
        g.gain.value = (type === "sine" ? 0.11 : 0.05) / (1 + i * 0.35);
        o.connect(g).connect(voiceBus);
        o.start();
        nodes.push(o);
      }
    });

    // Sparse bells from the mood's scale.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bell = () => {
      const [lo, hi] = spec.bellEvery;
      timer = setTimeout(
        () => {
          const note = spec.bells[Math.floor(Math.random() * spec.bells.length)];
          tone(c, midiHz(note), 0.035, 4.5, this.reverb!, this.master!);
          bell();
        },
        (lo + Math.random() * (hi - lo)) * 1000,
      );
    };
    bell();

    return {
      gain,
      stop: () => {
        if (timer) clearTimeout(timer);
        const t = c.currentTime;
        nodes.forEach((n) => {
          try {
            n.stop(t + 0.1);
          } catch {}
        });
        setTimeout(() => gain.disconnect(), 300);
      },
    };
  }

  /** Start or crossfade to a mood over a few seconds. */
  play(mood: Mood) {
    if (this.mood === mood && this.layer) return;
    const c = this.ensure();
    const t = c.currentTime;
    this.master!.gain.cancelScheduledValues(t);
    this.master!.gain.setTargetAtTime(this.volume * 0.35, t, 0.8);
    const old = this.layer;
    if (old) {
      old.gain.gain.setTargetAtTime(0, t, 1.2);
      setTimeout(old.stop, 5000);
    }
    const next = this.build(mood);
    next.gain.gain.setTargetAtTime(1, t, 1.5);
    this.layer = next;
    this.mood = mood;
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master && this.layer) this.master.gain.setTargetAtTime(v * 0.35, audioCtx().currentTime, 0.3);
  }

  /** Duck under a voice so speech stays clear. */
  duck(on: boolean) {
    if (this.master && this.layer)
      this.master.gain.setTargetAtTime(this.volume * (on ? 0.12 : 0.35), audioCtx().currentTime, 0.4);
  }

  stop() {
    if (!this.master || !this.layer) return;
    const c = audioCtx();
    this.master.gain.setTargetAtTime(0, c.currentTime, 0.6);
    const old = this.layer;
    this.layer = null;
    this.mood = null;
    setTimeout(old.stop, 3000);
  }
}

function tone(c: AudioContext, hz: number, level: number, decay: number, ...dest: AudioNode[]) {
  const t = c.currentTime;
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  dest.forEach((d) => g.connect(d));
  for (const [mult, amp] of [
    [1, 1],
    [2.76, 0.35],
    [5.4, 0.12],
  ]) {
    const o = c.createOscillator();
    o.frequency.value = hz * mult;
    const og = c.createGain();
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + decay + 0.1);
  }
}

export const music = new MoodMusic();

// ---------- UI cues ----------

/** A small two-note bell: a hmm pin was answered. */
export function chime() {
  const c = audioCtx();
  tone(c, midiHz(84), 0.12, 2.2, c.destination);
  setTimeout(() => tone(c, midiHz(91), 0.09, 2.6, c.destination), 140);
}

/** A soft wax crack: an envelope opened or sealed. */
export function crack() {
  const c = audioCtx();
  const len = c.sampleRate * 0.25;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 1800;
  f.Q.value = 0.9;
  const g = c.createGain();
  g.gain.value = 0.5;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
}

// ---------- Voice queue ----------

export class VoiceQueue {
  private queue: string[] = [];
  private current: HTMLAudioElement | null = null;
  private index = -1;
  rate = 1;
  /** bumped on every new play()/begin(), so a listener can tell whose audio this is */
  session = 0;
  private extra = new Set<(playing: boolean, index: number) => void>();
  onState: (playing: boolean) => void = () => {};
  /** Called with the index of each clip as it starts (for showing the speaker). */
  onClip: (index: number) => void = () => {};
  /** Called only when the queue plays to its end (not on stop): lets listening turn the page. */
  onEnd: () => void = () => {};

  /** Listen for playback state and clip changes. */
  subscribe(onState: (playing: boolean) => void, onClip?: (index: number) => void) {
    this.onState = onState;
    if (onClip) this.onClip = onClip;
  }

  private open = false;
  paused = false;

  /** A second listener beside subscribe(); returns the unsubscribe. */
  listen(fn: (playing: boolean, index: number) => void) {
    this.extra.add(fn);
    return () => void this.extra.delete(fn);
  }
  private emit(on: boolean) {
    this.onState(on);
    this.extra.forEach((f) => f(on, this.index));
  }
  private speed() {
    return this.rate * local.get<number>("narration-speed", 1);
  }
  /** Apply a changed speed or rate to the clip playing now. */
  refreshSpeed() {
    if (this.current) this.current.playbackRate = this.speed();
  }
  setVolume(v: number) {
    if (this.current) this.current.volume = Math.max(0, Math.min(1, v));
  }

  play(audios: string[]) {
    this.stop();
    this.session += 1;
    this.queue = [...audios];
    this.index = -1;
    this.next();
  }

  /** Streaming: start an empty queue that clips are appended to as the server makes them. */
  begin() {
    this.stop();
    this.session += 1;
    this.open = true;
    this.index = -1;
    this.emit(true);
  }
  append(audios: string[]) {
    this.queue.push(...audios);
    if (!this.current && !this.paused && (this.open || this.queue.length)) this.next();
  }
  /** No more clips are coming; ends the queue if it has already played everything. */
  close() {
    this.open = false;
    if (!this.current && !this.queue.length && !this.paused) this.next();
  }

  /** Pause keeps the place; resume carries on from the same clip. */
  pause() {
    if (!this.current && !this.open) return;
    this.paused = true;
    this.current?.pause();
    this.emit(false);
    music.duck(false);
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.current) {
      music.duck(true);
      this.emit(true);
      void this.current.play().catch(() => {});
    } else this.next();
  }

  private next() {
    const b64 = this.queue.shift();
    if (!b64) {
      if (this.open) {
        // waiting for the server's next clip: stay "speaking"
        this.current = null;
        return;
      }
      this.current = null;
      this.emit(false);
      music.duck(false);
      if (this.index >= 0) this.onEnd();
      return;
    }
    this.index += 1;
    this.onClip(this.index);
    this.extra.forEach((f) => f(true, this.index));
    const a = new Audio(`data:audio/wav;base64,${b64}`);
    a.playbackRate = this.speed();
    this.current = a;
    a.onended = () => this.next();
    music.duck(true);
    this.emit(true);
    a.play().catch(() => {
      this.emit(false);
      music.duck(false);
    });
  }

  stop() {
    this.queue = [];
    this.open = false;
    this.paused = false;
    if (this.current) {
      this.current.onended = null;
      this.current.pause();
      this.current = null;
    }
    this.emit(false);
    music.duck(false);
  }
}

// ---------- musical moments: the score answers the story ----------

export type MomentSound = "arrive" | "reveal" | "discover" | "ponder" | "answer";

/**
 * A short musical gesture for a big moment, mixed over the room's music, which dips under it:
 * arrive (an envelope flies in: a rising three-note figure), reveal (a seal breaks: a warm swell
 * resolving up), discover (a new person: a soft two-note ping), ponder (a low held fifth),
 * answer (a pin answered: a bright resolution).
 */
export function moment(kind: MomentSound) {
  const c = audioCtx();
  const out = c.createGain();
  out.gain.value = 0.9;
  out.connect(c.destination);
  music.duck(true);
  setTimeout(() => music.duck(false), kind === "reveal" ? 3800 : 2200);
  const at = (n: number, t: number, lvl: number, decay: number) => setTimeout(() => tone(c, midiHz(n), lvl, decay, out), t);
  const pad = (notes: number[], dur: number, lvl: number) => {
    const t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(lvl, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(2200, t + dur * 0.4);
    f.connect(g).connect(out);
    for (const n of notes)
      for (const det of [-5, 6]) {
        const o = c.createOscillator();
        o.type = "triangle";
        o.frequency.value = midiHz(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.1);
      }
  };
  if (kind === "arrive") {
    at(76, 0, 0.06, 2.4);
    at(79, 160, 0.055, 2.4);
    at(83, 320, 0.05, 3);
  } else if (kind === "reveal") {
    pad([57, 64, 69, 73], 3.6, 0.05);
    at(81, 900, 0.06, 3.5);
    at(85, 1250, 0.05, 4);
  } else if (kind === "discover") {
    at(84, 0, 0.045, 1.8);
    at(88, 120, 0.035, 2.2);
  } else if (kind === "ponder") {
    pad([45, 52, 57], 4.2, 0.04);
  } else if (kind === "answer") {
    at(79, 0, 0.06, 2);
    at(84, 140, 0.06, 2.6);
    at(88, 300, 0.05, 3.2);
  }
  setTimeout(() => out.disconnect(), 6000);
}
