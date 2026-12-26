"use client";

/**
 * Shared parts for the biography (B1-B7) and self-help (S1-S4) blocks.
 *
 * Texture (tryfarsight.space feel, our own UI): near-black glass, 1px hairlines with a faint inner
 * highlight, tiny mono caps micro-labels, numbers that count up. ONE accent, ONE meaning
 * (ui-psychology.md): vermilion = what the reader owns or "now" (their choices, plans, verdicts,
 * their position). Data colours only for data. "Outside the book" is always labelled.
 * No motion beside reading text: these blocks animate only on the reader's own actions.
 */

import { animate, motion, useReducedMotion } from "motion/react";
import { BookOpen, CircleDashed } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorText, isComingSoon, type BookContents } from "@/lib/api";
import { locate } from "@/lib/threads";
import { ComingSoon, ErrorNote, Narrated, cx, ease } from "@/components/ui";
import type { Evidence } from "@/lib/api-nonfiction";

export const NF = {
  line: "rgba(255,255,255,0.08)",
  line2: "rgba(255,255,255,0.16)",
  text: "#ecebe6",
  text2: "#a5a3a8",
  text3: "#6b6a71",
  own: "#e4572e", // vermilion: yours / now
  ownSoft: "rgba(228,87,46,0.14)",
  // data colours (never vermilion)
  people: "#8fa3ff",
  places: "#6cc9b0",
  time: "#d9b56f",
  outside: "#9aa4b8",
} as const;

export const GROUP_COLOR: Record<string, string> = {
  family: "#8fa3ff",
  friend: "#6cc9b0",
  mentor: "#d9b56f",
  colleague: "#b49cf0",
  rival: "#d98a6a",
  official: "#9aa4b8",
  other: "#6b6a71",
};

/** Load data from an async function, with loading, error and reload. Re-runs when deps change. */
export function useLoad<T>(fn: (() => Promise<T>) | null, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);
  const run = useCallback(() => {
    if (!fn) return;
    const n = ++seq.current;
    setState("loading");
    fn()
      .then((d) => {
        if (n !== seq.current) return;
        setData(d);
        setState("ready");
      })
      .catch((e) => {
        if (n !== seq.current) return;
        setError(e);
        setState("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    run();
  }, [run]);
  return { data, setData, state, error, reload: run };
}

/** Loading (shows the work, with what is happening) / error / coming-soon. */
export function LoadState({
  state,
  error,
  lines,
  what,
  onRetry,
  hasData,
}: {
  state: "idle" | "loading" | "ready" | "error";
  error: unknown;
  lines: string[];
  what: string;
  onRetry?: () => void;
  hasData?: boolean;
}) {
  if (state === "loading" && !hasData) return <Narrated lines={lines} className="py-6" />;
  if (state === "error")
    return isComingSoon(error) ? <ComingSoon what={what} /> : <ErrorNote onRetry={onRetry}>{errorText(error)}</ErrorNote>;
  return null;
}

/** Glass panel: hairline border, faint inner highlight, mono kicker. */
export function Glass({ children, className, own }: { children: ReactNode; className?: string; own?: boolean }) {
  return (
    <div
      className={cx(
        "relative rounded-xl border bg-white/[0.025] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl",
        own ? "border-[#e4572e]/35" : "border-white/[0.08]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Micro({ children, className, color }: { children: ReactNode; className?: string; color?: string }) {
  return (
    <div className={cx("label", className)} style={color ? { color } : undefined}>
      {children}
    </div>
  );
}

/** A number that counts up once, on change (no ambient motion). */
export function CountUp({ value, className, color }: { value: number; className?: string; color?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = String(value);
      prev.current = value;
      return;
    }
    const c = animate(prev.current, value, {
      duration: 0.9,
      ease,
      onUpdate: (v) => {
        el.textContent = String(Math.round(v));
      },
    });
    prev.current = value;
    return () => c.stop();
  }, [value, reduce]);
  return (
    <span ref={ref} className={cx("font-mono tabular-nums", className)} style={color ? { color } : undefined}>
      {value}
    </span>
  );
}

/** Label for anything not from the book. */
export function OutsideBadge({ text = "Outside the book", confidence }: { text?: string; confidence?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-[#9aa4b8]">
      <CircleDashed size={10} />
      {text}
      {confidence && <span className="text-text-3">· {confidence} confidence</span>}
    </span>
  );
}

export function BookBadge({ text = "From the book" }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-2">
      <BookOpen size={10} />
      {text}
    </span>
  );
}

const bookCache = new Map<string, Promise<BookContents>>();
function contents(bookId: string) {
  if (!bookCache.has(bookId)) bookCache.set(bookId, api.book(bookId));
  return bookCache.get(bookId)!;
}

/** Jump the reader to a sentence position (chapter + approximate page). */
export function useJump(bookId: string, onJump?: (chapter: number, page: number) => void) {
  return useCallback(
    (position: number) => {
      if (!onJump) return;
      contents(bookId)
        .then((b) => {
          const at = locate(b, position);
          onJump(at.chapter, at.page);
        })
        .catch(() => {});
    },
    [bookId, onJump],
  );
}

/** The book's own sentence, shown as a quote with a "go to page" link. */
export function Quote({ evidence, onJump, className }: { evidence: Evidence; onJump?: (p: number) => void; className?: string }) {
  if (!evidence) return null;
  return (
    <figure className={cx("border-l border-white/[0.14] pl-3", className)}>
      <blockquote className="font-serif text-[0.95rem] italic leading-relaxed text-text-2">“{evidence.text}”</blockquote>
      {onJump && (
        <button
          onClick={() => onJump(evidence.position)}
          className="mt-1 font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3 transition hover:text-text"
        >
          Go to this page →
        </button>
      )}
    </figure>
  );
}

/** Up to three choices (Hick's law), as large targets. */
export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
  own = true,
}: {
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  own?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.slice(0, 3).map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cx(
              "rounded-lg border px-2 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] transition",
              on && own ? "border-[#e4572e]/60 bg-[#e4572e]/12 text-[#ffb39e]" : on ? "border-white/30 text-text" : "border-white/[0.08] text-text-3 hover:border-white/20 hover:text-text-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Text field in the instrument style. */
export function Field({
  value,
  onChange,
  placeholder,
  rows,
  label,
  onBlur,
  maxLength = 1000,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  label: string;
  onBlur?: () => void;
  maxLength?: number;
}) {
  const cls =
    "w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 py-2 text-sm text-text placeholder:text-text-3 outline-none transition focus:border-[#e4572e]/50";
  return rows ? (
    <textarea aria-label={label} className={cx(cls, "resize-none leading-relaxed")} rows={rows} value={value} maxLength={maxLength}
      placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
  ) : (
    <input aria-label={label} className={cls} value={value} maxLength={maxLength} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
  );
}

/** Small chapter scope switch: "This chapter" vs "All so far". */
export function ScopeSwitch({ all, onChange }: { all: boolean; onChange: (all: boolean) => void }) {
  return (
    <div className="inline-flex rounded-full border border-white/[0.08] p-0.5">
      {[
        { v: false, l: "This chapter" },
        { v: true, l: "All so far" },
      ].map((o) => (
        <button
          key={o.l}
          onClick={() => onChange(o.v)}
          aria-pressed={all === o.v}
          className={cx(
            "rounded-full px-2.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] transition",
            all === o.v ? "bg-white/[0.07] text-text" : "text-text-3 hover:text-text-2",
          )}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-text-3">{children}</p>;
}

/** Fade-in for content the reader just caused to appear. */
export function Appear({ children, k }: { children: ReactNode; k?: string | number }) {
  return (
    <motion.div key={k} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease }}>
      {children}
    </motion.div>
  );
}

/** Play base64 WAV clips in order. */
export function playClips(audios: string[]) {
  let i = 0;
  const next = () => {
    if (i >= audios.length) return;
    const a = new Audio(`data:audio/wav;base64,${audios[i++]}`);
    a.onended = next;
    void a.play().catch(() => {});
  };
  next();
}
