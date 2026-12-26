"use client";

import type { AmbientLayer } from "@/lib/api-fiction";

/**
 * F3 ambient soundscape, synthesised in the browser (Web Audio, no files): rain, crowd, bells,
 * wind, fire, sea, night. Layers cross-fade when the scene changes; the bed ducks under narration.
 */

let ctx: AudioContext | null = null;
function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

const buffers = new Map<string, AudioBuffer>();
function noiseBuffer(c: AudioContext, kind: "white" | "pink" | "brown", seconds = 4): AudioBuffer {
  const key = `${kind}:${seconds}`;
  const hit = buffers.get(key);
  if (hit) return hit;
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w;
      else if (kind === "pink") {
        b0 = 0.99765 * b0 + w * 0.099;
        b1 = 0.963 * b1 + w * 0.2965;
        b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
  }
  buffers.set(key, buf);
  return buf;
}

function loopNoise(c: AudioContext, kind: "white" | "pink" | "brown"): AudioBufferSourceNode {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, kind);
  src.loop = true;
  return src;
}

function filter(c: AudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function gain(c: AudioContext, v: number): GainNode {
  const g = c.createGain();
  g.gain.value = v;
  return g;
}

/** A self-rescheduling timer that stops cleanly. */
function every(fn: () => void, nextMs: () => number): () => void {
  let alive = true;
  let t: ReturnType<typeof setTimeout>;
  const loop = () => {
    if (!alive) return;
    fn();
    t = setTimeout(loop, nextMs());
  };
  t = setTimeout(loop, nextMs());
  return () => {
    alive = false;
    clearTimeout(t);
  };
}

type Layer = { out: GainNode; stop: () => void };

const BUILDERS: Record<AmbientLayer, (c: AudioContext) => Layer> = {
  rain(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "pink");
    src.connect(filter(c, "highpass", 900)).connect(filter(c, "lowpass", 7000)).connect(gain(c, 0.55)).connect(out);
    src.start();
    const stopDrips = every(
      () => {
        const o = c.createOscillator();
        const g = gain(c, 0.04);
        o.frequency.value = 1800 + Math.random() * 2200;
        g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.05);
        o.connect(g).connect(out);
        o.start();
        o.stop(c.currentTime + 0.06);
      },
      () => 60 + Math.random() * 380,
    );
    return { out, stop: () => { stopDrips(); src.stop(); } };
  },
  wind(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "pink");
    const bp = filter(c, "bandpass", 500, 0.8);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.08;
    lfo.connect(gain(c, 320)).connect(bp.frequency);
    src.connect(bp).connect(gain(c, 0.8)).connect(out);
    src.start();
    lfo.start();
    return { out, stop: () => { src.stop(); lfo.stop(); } };
  },
  sea(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "brown");
    const swell = gain(c, 0.4);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11; // a wave every ~9 s
    lfo.connect(gain(c, 0.35)).connect(swell.gain);
    src.connect(filter(c, "lowpass", 700)).connect(swell).connect(out);
    src.start();
    lfo.start();
    return { out, stop: () => { src.stop(); lfo.stop(); } };
  },
  fire(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "brown");
    src.connect(filter(c, "lowpass", 400)).connect(gain(c, 0.5)).connect(out);
    src.start();
    const stopCrackle = every(
      () => {
        const n = c.createBufferSource();
        n.buffer = noiseBuffer(c, "white", 0.03);
        n.connect(filter(c, "bandpass", 2500 + Math.random() * 3000)).connect(gain(c, 0.15 + Math.random() * 0.25)).connect(out);
        n.start();
      },
      () => 40 + Math.random() * (Math.random() < 0.2 ? 900 : 220),
    );
    return { out, stop: () => { stopCrackle(); src.stop(); } };
  },
  crowd(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "pink");
    const mix = gain(c, 0.35);
    const lfos: OscillatorNode[] = [];
    [350, 800, 1300, 2300].forEach((f, i) => {
      const bp = filter(c, "bandpass", f, 4);
      const lfo = c.createOscillator();
      lfo.frequency.value = 2.5 + i * 1.3;
      lfo.connect(gain(c, f * 0.12)).connect(bp.frequency);
      lfo.start();
      lfos.push(lfo);
      src.connect(bp).connect(mix);
    });
    mix.connect(out);
    src.start();
    return { out, stop: () => { src.stop(); lfos.forEach((l) => l.stop()); } };
  },
  bells(c) {
    const out = gain(c, 0);
    const notes = [72, 76, 79, 84, 79, 76];
    let i = 0;
    const stopBells = every(
      () => {
        const f = 440 * Math.pow(2, (notes[i++ % notes.length] - 69) / 12);
        [1, 2.76, 5.4].forEach((m, k) => {
          const o = c.createOscillator();
          const g = gain(c, 0.12 / (k + 1));
          o.frequency.value = f * m;
          g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 4 - k);
          o.connect(g).connect(out);
          o.start();
          o.stop(c.currentTime + 4);
        });
      },
      () => (i % notes.length === 0 ? 9000 + Math.random() * 8000 : 1100),
    );
    return { out, stop: stopBells };
  },
  night(c) {
    const out = gain(c, 0);
    const src = loopNoise(c, "brown");
    src.connect(filter(c, "lowpass", 250)).connect(gain(c, 0.25)).connect(out);
    src.start();
    const stopChirps = every(
      () => {
        const base = 4200 + Math.random() * 600;
        for (let k = 0; k < 3; k++) {
          const o = c.createOscillator();
          const g = gain(c, 0);
          const t = c.currentTime + k * 0.07;
          o.frequency.value = base;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(0.03, t + 0.01);
          g.gain.linearRampToValueAtTime(0, t + 0.05);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + 0.06);
        }
      },
      () => 700 + Math.random() * 2400,
    );
    return { out, stop: () => { stopChirps(); src.stop(); } };
  },
};

class SoundscapeEngine {
  private master: GainNode | null = null;
  private layers = new Map<AmbientLayer, Layer>();
  private volume = 0.35;
  private ducked = false;

  private ensure(): GainNode {
    const c = audio();
    if (!this.master) {
      this.master = gain(c, this.volume);
      this.master.connect(c.destination);
    }
    return this.master;
  }

  /** Cross-fade to these layers (intensity 0..1). An empty list fades everything out. */
  set(target: { layer: AmbientLayer; intensity: number }[]) {
    const c = audio();
    const master = this.ensure();
    const want = new Map(target.map((t) => [t.layer, t.intensity]));
    for (const [name, l] of this.layers) {
      if (!want.has(name)) {
        l.out.gain.cancelScheduledValues(c.currentTime);
        l.out.gain.setTargetAtTime(0, c.currentTime, 1.2);
        setTimeout(() => l.stop(), 5000);
        this.layers.delete(name);
      }
    }
    for (const [name, intensity] of want) {
      let l = this.layers.get(name);
      if (!l) {
        l = BUILDERS[name](c);
        l.out.connect(master);
        this.layers.set(name, l);
      }
      l.out.gain.setTargetAtTime(0.25 + 0.75 * intensity, c.currentTime, 1.5);
    }
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(this.ducked ? v * 0.3 : v, audio().currentTime, 0.3);
  }

  /** Narration first: the bed drops while a voice speaks (PRD 4.2a "the text comes first"). */
  duck(on: boolean) {
    this.ducked = on;
    this.setVolume(this.volume);
  }

  stop() {
    this.set([]);
  }

  get active(): AmbientLayer[] {
    return [...this.layers.keys()];
  }
}

export const soundscape = new SoundscapeEngine();
