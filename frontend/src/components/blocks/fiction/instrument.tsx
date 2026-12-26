"use client";

import { motion, useReducedMotion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { errorText, isComingSoon } from "@/lib/api";
import { VoiceQueue } from "@/lib/sound";
import { ComingSoon, Dots, ErrorNote, cx, ease } from "@/components/ui";

/**
 * Shared "instrument" texture for the fiction lenses (feel of tryfarsight.space, our own UI):
 * near-black glass, 1px hairlines, tiny mono caps, live-counting numbers.
 * ONE accent, ONE meaning (ui-psychology.md): vermilion = what the reader owns or "now"
 * (their pins, predictions, clues, rules, current position). Data colours only for data.
 */
export const INK = {
  line: "var(--line)",
  line2: "var(--line-2)",
  text: "var(--text)",
  text2: "var(--text-2)",
  text3: "var(--text-3)",
  own: "var(--glow)", // vermilion: yours / now
  gold: "var(--gold)", // closed loops, opened knots
  // data colours, only where there is data
  people: "var(--people)",
  places: "var(--places)",
  threads: "var(--threads)",
  ideas: "var(--ideas)",
  seal: "var(--seal)",
} as const;

/** Relationship kinds and weather share the data palette (never vermilion). */
export const KIND_COLOR: Record<string, string> = {
  family: "#8fa3ff",
  romance: "#e79bb8",
  friendship: "#6cc9b0",
  rivalry: "#d9a35b",
  acquaintance: "#8a8794",
  work: "#b49cf0",
  other: "#6f6e78",
};

/**
 * Load data from an async function, with loading, error and reload. Re-runs when `deps` change
 * (compared by value). The last data stays visible while a reload is in flight.
 */
export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const [nonce, setNonce] = useState(0);
  const k = `${JSON.stringify(deps)}#${nonce}#${fn ? 1 : 0}`;
  const [res, setRes] = useState<{ k: string; data: T | null; error: unknown; ok: boolean } | null>(null);
  useEffect(() => {
    const f = fnRef.current;
    if (!f) return;
    let live = true;
    f()
      .then((data) => live && setRes({ k, data, error: null, ok: true }))
      .catch((error) => live && setRes((r) => ({ k, data: r?.data ?? null, error, ok: false })));
    return () => {
      live = false;
    };
  }, [k]);
  const state: "idle" | "loading" | "ready" | "error" = !fn ? "idle" : res?.k !== k ? "loading" : res.ok ? "ready" : "error";
  return {
    data: res?.data ?? null,
    setData: (data: T) => setRes((r) => ({ k: r?.k ?? k, data, error: null, ok: true })),
    state,
    error: state === "error" ? res?.error : null,
    reload: () => setNonce((n) => n + 1),
  };
}

/** Loading / error / coming-soon states, shared by every block. */
export function LoadState({
  state,
  error,
  label,
  what,
  onRetry,
}: {
  state: "idle" | "loading" | "ready" | "error";
  error: unknown;
  label: string;
  what: string;
  onRetry?: () => void;
}) {
  if (state === "loading")
    return (
      <div className="py-8">
        <Dots label={label} />
      </div>
    );
  if (state === "error")
    return isComingSoon(error) ? <ComingSoon what={what} /> : <ErrorNote onRetry={onRetry}>{errorText(error)}</ErrorNote>;
  return null;
}

/** Inside BlockHost the host draws the glass panel: render content only (no frame, no title). */
const BareCtx = createContext(false);
export function Bare({ children }: { children: ReactNode }) {
  return <BareCtx.Provider value={true}>{children}</BareCtx.Provider>;
}

/** A framed instrument panel with a mono kicker, serif title and an optional readout row. */
export function Panel({
  kicker,
  title,
  readout,
  actions,
  children,
  className,
}: {
  kicker: string;
  title?: string;
  readout?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const bare = useContext(BareCtx);
  if (bare)
    return (
      <div className={className}>
        {(readout || actions) && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            {readout && <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-text-3">{readout}</div>}
            {actions && <div className="flex items-center gap-2">{actions}</div>}
          </div>
        )}
        {children}
      </div>
    );
  return (
    <section
      className={cx(
        "relative rounded-2xl border border-white/[0.08] bg-[#08090c]/75 p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_30px_80px_-40px_rgba(0,0,0,0.9)] backdrop-blur-xl",
        className,
      )}
    >
      <Corners />
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="label mb-1">{kicker}</div>
          {title && <h3 className="font-serif text-xl italic text-text">{title}</h3>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      {readout && <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10.5px] text-text-3">{readout}</div>}
      {children}
    </section>
  );
}

/** Small corner ticks: the "instrument" frame. */
function Corners() {
  const c = "pointer-events-none absolute h-2 w-2 border-white/20";
  return (
    <>
      <span className={cx(c, "left-2 top-2 border-l border-t")} />
      <span className={cx(c, "right-2 top-2 border-r border-t")} />
      <span className={cx(c, "bottom-2 left-2 border-b border-l")} />
      <span className={cx(c, "bottom-2 right-2 border-b border-r")} />
    </>
  );
}

/** "23 people met" style readout: a number that counts up live, mono caps label. `own` = vermilion. */
export function Stat({ n, label, own }: { n: number; label: string; own?: boolean }) {
  const [shown, setShown] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      setShown(Math.round(n * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [n, reduce]);
  const value = reduce ? n : shown;
  return (
    <span className="uppercase tracking-[0.14em]">
      <span className={cx("tabular-nums", own ? "text-glow" : "text-text")}>{value}</span> {label}
    </span>
  );
}

/** Label for anything not from the book's text (PRD: always labelled). */
export function OutsideBadge({ text = "Outside the book" }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky/30 bg-sky/5 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-sky">
      <span className="h-1 w-1 rounded-full bg-sky" />
      {text}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-text-3">{children}</p>;
}

/** One shared voice queue for the fiction blocks, so two players never talk over each other. */
let queue: VoiceQueue | null = null;
let owner: symbol | null = null;
const stateFns = new Map<symbol, (playing: boolean) => void>();
const clipFns = new Map<symbol, (index: number) => void>();
function voice(): VoiceQueue {
  if (!queue) {
    queue = new VoiceQueue();
    queue.subscribe(
      (p) => stateFns.forEach((fn, id) => fn(p && id === owner)),
      (i) => owner && clipFns.get(owner)?.(i),
    );
  }
  return queue;
}

/** A player handle: play clips as this owner, know when they're playing and which clip is on. */
export function useVoice(onClip?: (index: number) => void) {
  const [id] = useState(() => Symbol("voice"));
  const [playing, setPlaying] = useState(false);
  const clip = useRef(onClip);
  useEffect(() => {
    clip.current = onClip;
  });
  useEffect(() => {
    stateFns.set(id, setPlaying);
    clipFns.set(id, (i) => clip.current?.(i));
    return () => {
      stateFns.delete(id);
      clipFns.delete(id);
      if (owner === id) voice().stop();
    };
  }, [id]);
  return {
    playing,
    play: (audios: string[]) => {
      if (!audios.length) return;
      owner = id;
      voice().play(audios);
    },
    stop: () => {
      if (owner === id) voice().stop();
    },
  };
}

/** Play/stop a list of base64 WAV clips. */
export function PlayButton({ audios, label = "Listen", className }: { audios: string[]; label?: string; className?: string }) {
  const v = useVoice();
  if (!audios.length) return null;
  return (
    <button
      onClick={() => (v.playing ? v.stop() : v.play(audios))}
      aria-label={v.playing ? "Stop" : label}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
        v.playing ? "border-glow/60 bg-glow/10 text-glow-2" : "border-white/15 text-text-2 hover:border-white/30 hover:text-text",
        className,
      )}
    >
      {v.playing ? <Pause size={12} /> : <Play size={12} />}
      {v.playing ? "Stop" : label}
    </button>
  );
}

/** Fade-and-rise entry used across the blocks. */
export function Rise({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease, delay }}
    >
      {children}
    </motion.div>
  );
}

/** Deterministic hash → 0..1, for stable layouts. */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

type SimNode = { id: string; x: number; y: number; vx: number; vy: number };

/**
 * A small, deterministic force layout (no dependencies): repulsion, spring links, gentle centring.
 * Positions are stable for the same ids, so nodes don't jump while the time slider moves.
 */
export function forceLayout(
  ids: string[],
  edges: { a: string; b: string }[],
  width: number,
  height: number,
  iterations = 260,
): Record<string, { x: number; y: number }> {
  const cx0 = width / 2;
  const cy0 = height / 2;
  const nodes: SimNode[] = ids.map((id, i) => {
    const a = hash01(id) * Math.PI * 2;
    const r = Math.min(width, height) * (0.18 + 0.22 * hash01(id + "r")) + i * 0.5;
    return { id, x: cx0 + Math.cos(a) * r, y: cy0 + Math.sin(a) * r, vx: 0, vy: 0 };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const k = Math.sqrt((width * height) / Math.max(ids.length, 1)) * 0.62;
  for (let it = 0; it < iterations; it++) {
    const t = 1 - it / iterations;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const d2 = dx * dx + dy * dy || 0.01;
        const f = (k * k) / d2;
        dx *= f * 0.02;
        dy *= f * 0.02;
        a.vx += dx;
        a.vy += dy;
        b.vx -= dx;
        b.vy -= dy;
      }
    }
    for (const e of edges) {
      const a = byId.get(e.a);
      const b = byId.get(e.b);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const f = ((d - k) / d) * 0.06;
      a.vx += dx * f;
      a.vy += dy * f;
      b.vx -= dx * f;
      b.vy -= dy * f;
    }
    for (const n of nodes) {
      n.vx += (cx0 - n.x) * 0.004;
      n.vy += (cy0 - n.y) * 0.004;
      n.x += Math.max(-12, Math.min(12, n.vx)) * t;
      n.y += Math.max(-12, Math.min(12, n.vy)) * t;
      n.vx *= 0.55;
      n.vy *= 0.55;
      n.x = Math.max(40, Math.min(width - 40, n.x));
      n.y = Math.max(28, Math.min(height - 28, n.y));
    }
  }
  return Object.fromEntries(nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
}
