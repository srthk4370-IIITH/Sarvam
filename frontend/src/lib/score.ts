/**
 * SC1: the composed score (PRD 7.13). sarvam-105b writes each page's score (key, mode, tempo, a chord
 * progression, intensity per passage, a leitmotif per main character, where to fall silent and where to
 * swell); Sarvam has no music model, so it composes and the browser performs it here with WebAudio:
 * a slow string pad on the chords, a soft instrument (piano, harp, celesta or plucked strings) breaking
 * them into arpeggios, and each character's motif played gently when they enter or speak.
 */
import { API } from "@/lib/api";

export type Score = {
  key: string;
  mode: "major" | "minor" | "dorian" | "aeolian" | string;
  tempo: number;
  intensity: { passage_start: number; level: number }[];
  progression: string[];
  instrument: "piano" | "strings" | "harp" | "celesta" | string;
  leitmotifs: { character: string; notes: number[]; rhythm: number[] }[];
  silence_at: number[];
  swell_at: number[];
};

const cache = new Map<string, Promise<Score | null>>();
export function fetchScore(bookId: string, chapter: number, page: number, position: number): Promise<Score | null> {
  const k = `${bookId}:${chapter}:${page}`;
  if (!cache.has(k))
    cache.set(
      k,
      fetch(`${API}/books/${bookId}/score?chapter=${chapter}&page=${page}&position=${position}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    );
  return cache.get(k)!;
}

const KEYS: Record<string, number> = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };
const MODES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii"];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

let ctx: AudioContext | null = null;
function ac() {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

class ScorePlayer {
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private wet: ConvolverNode | null = null;
  private score: Score | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pad: { stop: () => void } | null = null;
  private bar = 0;
  private level = 0.5;
  private ducked = false;
  volume = 0.5;
  playing = false;

  private ensure() {
    const c = ac();
    if (!this.master) {
      this.master = c.createGain();
      this.master.gain.value = 0;
      this.filter = c.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = 2200;
      this.wet = c.createConvolver();
      const len = c.sampleRate * 3.5;
      const buf = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
      }
      this.wet.buffer = buf;
      const wetGain = c.createGain();
      wetGain.gain.value = 0.5;
      this.filter.connect(this.master);
      this.filter.connect(this.wet).connect(wetGain).connect(this.master);
      this.master.connect(c.destination);
    }
    return c;
  }

  private scale() {
    const s = this.score!;
    const root = 48 + (KEYS[s.key] ?? KEYS[s.key?.[0]?.toUpperCase() ?? "C"] ?? 0);
    const mode = MODES[s.mode] ?? MODES.major;
    return (deg: number, oct = 0) => {
      const i = ((deg % 7) + 7) % 7;
      return root + mode[i] + 12 * (Math.floor(deg / 7) + oct);
    };
  }

  private chord(numeral: string) {
    const d = Math.max(0, ROMAN.indexOf(numeral.replace(/[^ivIV]/g, "").toLowerCase()));
    const n = this.scale();
    return [n(d), n(d + 2), n(d + 4)];
  }

  /** A held chord on soft strings (detuned saws through the shared low-pass). */
  private padChord(notes: number[], seconds: number) {
    const c = this.ensure();
    const t = c.currentTime;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05 + this.level * 0.05, t + Math.min(1.6, seconds / 3));
    g.gain.setTargetAtTime(0, t + seconds - 0.4, 0.5);
    g.connect(this.filter!);
    const oscs = notes.flatMap((m) =>
      [-7, 6].map((det) => {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(m);
        o.detune.value = det;
        const og = c.createGain();
        og.gain.value = 0.25;
        o.connect(og).connect(g);
        o.start(t);
        o.stop(t + seconds + 2);
        return o;
      }),
    );
    return { stop: () => oscs.forEach((o) => { try { o.stop(); } catch {} }) };
  }

  /** One note on the score's instrument. */
  private note(m: number, when: number, dur: number, level: number) {
    const c = this.ensure();
    const inst = this.score?.instrument ?? "piano";
    const g = c.createGain();
    g.gain.setValueAtTime(0, when);
    const peak = level * (inst === "celesta" ? 0.05 : 0.08);
    const decay = inst === "harp" ? 2.6 : inst === "celesta" ? 3.2 : inst === "strings" ? dur * 1.2 : 1.8;
    g.gain.linearRampToValueAtTime(peak, when + (inst === "strings" ? 0.25 : 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
    g.connect(this.filter!);
    const partials = inst === "celesta" ? [[1, 1], [4, 0.25]] : inst === "harp" ? [[1, 1], [2, 0.3], [3, 0.12]] : [[1, 1], [2, 0.4], [3, 0.15], [4, 0.08]];
    for (const [mult, amp] of partials) {
      const o = c.createOscillator();
      o.type = inst === "strings" ? "triangle" : "sine";
      o.frequency.value = hz(m) * mult;
      const og = c.createGain();
      og.gain.value = amp;
      o.connect(og).connect(g);
      o.start(when);
      o.stop(when + decay + 0.1);
    }
  }

  private tick = () => {
    const s = this.score;
    if (!s || !this.playing) return;
    const beat = 60 / Math.max(50, Math.min(130, s.tempo || 70));
    const barSec = beat * 4;
    const prog = s.progression?.length ? s.progression : ["I", "V", "vi", "IV"];
    const chord = this.chord(prog[this.bar % prog.length]);
    this.pad?.stop();
    this.pad = this.padChord(chord, barSec * 2);
    // arpeggio, sparser when quiet
    const c = ac();
    const t0 = c.currentTime + 0.05;
    const steps = this.level > 0.66 ? 8 : this.level > 0.33 ? 4 : 2;
    for (let i = 0; i < steps * 2; i++) {
      const m = chord[i % 3] + 12 + (i % 6 >= 3 ? 12 : 0);
      this.note(m, t0 + (i * barSec * 2) / (steps * 2), beat, 0.5 + this.level * 0.5);
    }
    this.bar += 1;
    this.timer = setTimeout(this.tick, barSec * 2 * 1000);
  };

  private gainTo(v: number, tc = 1) {
    if (!this.master) return;
    this.master.gain.setTargetAtTime(v, ac().currentTime, tc);
  }
  private target() {
    return this.ducked ? this.volume * 0.25 : this.volume * (0.55 + this.level * 0.45);
  }

  play(s: Score) {
    const same = this.score && this.score.key === s.key && this.score.mode === s.mode;
    this.score = s;
    this.ensure();
    if (!this.playing) {
      this.playing = true;
      this.bar = 0;
      this.tick();
    } else if (!same) {
      // a new key: let the bar finish, the next chord arrives in it
      this.bar = 0;
    }
    this.gainTo(this.target(), 1.5);
  }

  /** Where the reader is on the page: intensity follows, silence and swells land on their passages. */
  at(passage: number) {
    const s = this.score;
    if (!s) return;
    const pts = [...(s.intensity ?? [])].sort((a, b) => a.passage_start - b.passage_start);
    const here = pts.filter((p) => p.passage_start <= passage).pop() ?? pts[0];
    if (here) this.level = Math.max(0, Math.min(1, here.level));
    if (this.filter) this.filter.frequency.setTargetAtTime(900 + this.level * 2600, ac().currentTime, 1.2);
    if (s.silence_at?.includes(passage)) {
      this.gainTo(0.0001, 0.4); // the tense line, in silence
      setTimeout(() => this.gainTo(this.target(), 2), 4500);
    } else if (s.swell_at?.includes(passage)) {
      this.gainTo(Math.min(1, this.target() * 1.6), 1.2);
      setTimeout(() => this.gainTo(this.target(), 3), 3500);
    } else this.gainTo(this.target(), 1.5);
  }

  /** A character's leitmotif, softly, when they enter or speak. */
  motif(character: string) {
    const s = this.score;
    const m = s?.leitmotifs?.find((x) => x.character === character || character.includes(x.character) || x.character.includes(character));
    if (!s || !m || !this.playing) return;
    const n = this.scale();
    const beat = 60 / Math.max(50, Math.min(130, s.tempo || 70));
    let t = ac().currentTime + 0.1;
    m.notes.slice(0, 8).forEach((deg, i) => {
      const d = (m.rhythm?.[i] ?? 1) * beat;
      this.note(n(Math.round(deg) - 1, 2), t, d, 0.9);
      t += d;
    });
  }

  duck(on: boolean) {
    this.ducked = on;
    if (this.playing) this.gainTo(this.target(), 0.4);
  }

  stop() {
    this.playing = false;
    if (this.timer) clearTimeout(this.timer);
    this.gainTo(0.0001, 0.8);
    const p = this.pad;
    setTimeout(() => p?.stop(), 2500);
    this.pad = null;
  }
}

export const score = new ScorePlayer();
