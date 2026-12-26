"use client";

import type { SfxSound } from "@/lib/api-fiction";

/** K4 sound-effect taps, synthesised (no files). Playful approximations, short and gentle. */

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

type Env = { a?: number; d: number; v?: number };

function tone(type: OscillatorType, f0: number, f1: number, env: Env, at = 0) {
  const c = audio();
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + env.d);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(env.v ?? 0.25, t + (env.a ?? 0.02));
  g.gain.exponentialRampToValueAtTime(0.0001, t + env.d);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + env.d + 0.05);
}

function noise(d: number, freq: number, q: number, v = 0.3, at = 0, type: BiquadFilterType = "bandpass") {
  const c = audio();
  const t = c.currentTime + at;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * d), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

const SOUNDS: Record<SfxSound, () => void> = {
  cow: () => tone("sawtooth", 140, 110, { a: 0.15, d: 1.2, v: 0.18 }),
  dog: () => { tone("square", 420, 260, { d: 0.15, v: 0.15 }); tone("square", 420, 250, { d: 0.15, v: 0.15 }, 0.25); },
  cat: () => tone("triangle", 600, 900, { a: 0.1, d: 0.7, v: 0.2 }),
  bird: () => [0, 0.12, 0.24, 0.5].forEach((t) => tone("sine", 2600, 3800, { d: 0.08, v: 0.15 }, t)),
  horse: () => [0, 0.08, 0.16, 0.24, 0.32].forEach((t, i) => tone("sawtooth", 900 - i * 80, 500, { d: 0.12, v: 0.12 }, t)),
  duck: () => [0, 0.22].forEach((t) => tone("sawtooth", 500, 380, { d: 0.14, v: 0.15 }, t)),
  rooster: () => [0, 0.2, 0.4].forEach((t, i) => tone("sawtooth", 700 + i * 150, 900 + i * 80, { d: i === 2 ? 0.6 : 0.18, v: 0.14 }, t)),
  sheep: () => tone("sawtooth", 380, 360, { a: 0.05, d: 0.9, v: 0.14 }),
  owl: () => [0, 0.45].forEach((t) => tone("sine", 420, 380, { a: 0.08, d: 0.35, v: 0.25 }, t)),
  frog: () => [0, 0.15].forEach((t) => tone("square", 180, 120, { d: 0.12, v: 0.15 }, t)),
  lion: () => { noise(1.2, 200, 1, 0.5, 0, "lowpass"); tone("sawtooth", 110, 70, { a: 0.2, d: 1.2, v: 0.2 }); },
  bee: () => tone("sawtooth", 220, 240, { a: 0.1, d: 1.2, v: 0.08 }),
  bell: () => [1, 2.76, 5.4].forEach((m, k) => tone("sine", 880 * m, 880 * m, { d: 2.5 - k * 0.5, v: 0.15 / (k + 1) })),
  door: () => tone("sawtooth", 180, 320, { a: 0.3, d: 1, v: 0.08 }),
  knock: () => [0, 0.18, 0.36].forEach((t) => noise(0.08, 300, 2, 0.6, t)),
  rain: () => { for (let i = 0; i < 40; i++) noise(0.03, 3000 + Math.random() * 3000, 1, 0.12, Math.random() * 1.5); },
  thunder: () => noise(2.2, 120, 0.7, 0.8, 0, "lowpass"),
  wind: () => noise(2, 600, 0.8, 0.3),
  water: () => [0, 0.2, 0.35, 0.6].forEach((t) => tone("sine", 500, 1200, { d: 0.1, v: 0.15 }, t)),
  clock: () => [0, 0.5, 1, 1.5].forEach((t, i) => noise(0.03, i % 2 ? 2200 : 3000, 5, 0.5, t)),
  train: () => { tone("square", 520, 520, { a: 0.05, d: 0.8, v: 0.08 }); tone("square", 650, 650, { a: 0.05, d: 0.8, v: 0.06 }); },
  car: () => { tone("square", 440, 440, { d: 0.25, v: 0.1 }); tone("square", 440, 440, { d: 0.25, v: 0.1 }, 0.35); },
  footsteps: () => [0, 0.4, 0.8, 1.2].forEach((t) => noise(0.1, 150, 1, 0.5, t, "lowpass")),
  laugh: () => [0, 0.14, 0.28, 0.42].forEach((t, i) => tone("triangle", 520 - i * 30, 420, { d: 0.1, v: 0.18 }, t)),
  clap: () => [0, 0.3, 0.6].forEach((t) => noise(0.07, 1500, 1, 0.6, t)),
  drum: () => [0, 0.25, 0.5].forEach((t) => tone("sine", 150, 50, { d: 0.25, v: 0.5 }, t)),
  whistle: () => tone("sine", 1800, 2400, { a: 0.05, d: 0.6, v: 0.15 }),
  fire: () => { for (let i = 0; i < 15; i++) noise(0.03, 2500 + Math.random() * 2000, 2, 0.3, Math.random() * 1.2); },
  sea: () => noise(2.5, 500, 0.6, 0.4, 0, "lowpass"),
  pop: () => tone("sine", 900, 200, { d: 0.12, v: 0.3 }),
};

export function playSfx(sound: SfxSound) {
  SOUNDS[sound]?.();
}
