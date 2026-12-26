"use client";

/** Shared pieces for the study blocks: instrument panel, verified quote chip, async state, audio queue. */

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Loader2, Quote, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, errorText } from "@/lib/api";
import type { Source } from "@/lib/api-study";
import { ErrorNote, cx, ease } from "@/components/ui";

/**
 * The one accent (vermilion) means "yours / now": the reader's stance, pins, guesses, kept cards, position.
 * Book quotes stay neutral; data colours (argument kinds, plan kinds) are only for data. See ui-psychology.md.
 */
export const ACCENT = "#e4572e";
export const acc = {
  text: "text-[#e4572e]",
  bg: "bg-[#e4572e]",
  soft: "bg-[#e4572e]/10",
  border: "border-[#e4572e]/45",
  ring: "ring-[#e4572e]/40",
};

/** Props every study block accepts. `position` is the reader's furthest sentence (spoiler wall). */
export type StudyProps = {
  bookId: string;
  position: number;
  chapter: number;
  language?: string;
  onJump?: (position: number) => void;
};

/** A dark instrument panel: hairline frame, mono kicker, serif title. */
export function Panel({
  kicker,
  title,
  aside,
  children,
  className,
}: {
  kicker: string;
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("glass relative rounded-2xl p-5", className)}>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <div className="label">{kicker}</div>
          {title && <h3 className="mt-1 font-serif text-xl italic text-text">{title}</h3>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

/** A quote verified against the book. Tapping jumps to it when the host supports it. */
export function SourceChip({ source, onJump, compact }: { source: Source; onJump?: (p: number) => void; compact?: boolean }) {
  if (!source) return null;
  const body = (
    <>
      <Quote size={11} className="mt-[3px] shrink-0 text-text-3" aria-hidden />
      <span className={cx("font-serif italic text-text-2", compact ? "line-clamp-2 text-[13px]" : "text-[14px]")}>{source.text}</span>
    </>
  );
  return onJump ? (
    <button
      onClick={() => onJump(source.position)}
      className="mt-2 flex w-full items-start gap-2 rounded-lg border border-line px-3 py-2 text-left transition hover:border-line-2 hover:bg-surface"
      title="Go to this passage"
    >
      {body}
    </button>
  ) : (
    <div className="mt-2 flex items-start gap-2 rounded-lg border border-line px-3 py-2">{body}</div>
  );
}

/** "Outside the book" label: anything not from the text is marked as such. */
export function Outside({ children = "Outside the book" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky/30 px-2 py-0.5 font-mono text-[10px] tracking-wider text-sky uppercase">
      <span className="h-1 w-1 rounded-full bg-sky" aria-hidden />
      {children}
    </span>
  );
}

/** Show the work on every wait: what is happening, and a live seconds counter (labor illusion, occupied time). */
export function Thinking({ label, steps }: { label: string; steps?: string[] }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setT(Math.floor((Date.now() - started) / 100) / 10), 100);
    return () => clearInterval(id);
  }, []);
  const step = steps?.length ? steps[Math.min(steps.length - 1, Math.floor(t / 3))] : label;
  return (
    <div role="status" className="flex items-center gap-2 py-3 font-mono text-[11px] tracking-wider text-text-3 uppercase">
      <Loader2 size={13} className="animate-spin text-text-2" aria-hidden />
      <span className="flex-1">{step}</span>
      <span className="readout tabular-nums">{t.toFixed(1)}s</span>
    </div>
  );
}

export function Failure({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const notReached = error instanceof ApiError && error.status === 403;
  if (notReached)
    return <p className="py-4 text-center font-serif text-text-3 italic">{errorText(error)} No peeking: it unlocks as you read.</p>;
  return <ErrorNote onRetry={onRetry}>{errorText(error)}</ErrorNote>;
}

/** Run an async call with loading + error state; slow calls stay visible, failures can be retried. */
export function useAsync<T>() {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const last = useRef<(() => Promise<T>) | null>(null);
  const run = useCallback(async (fn: () => Promise<T>) => {
    last.current = fn;
    setBusy(true);
    setError(null);
    try {
      const v = await fn();
      setData(v);
      return v;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  const retry = useCallback(() => {
    if (last.current) void run(last.current);
  }, [run]);
  return { data, setData, busy, error, run, retry };
}

/** Plays base64 WAV clips in order. One queue per component; stop() interrupts. */
export function useClips() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const token = useRef(0);
  const [playing, setPlaying] = useState(false);
  const stop = useCallback(() => {
    token.current += 1;
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  }, []);
  const play = useCallback(
    async (clips: string[]) => {
      stop();
      const mine = token.current;
      setPlaying(true);
      for (const b64 of clips) {
        if (token.current !== mine) return;
        await new Promise<void>((resolve) => {
          const a = new Audio(`data:audio/wav;base64,${b64}`);
          audio.current = a;
          a.onended = () => resolve();
          a.onerror = () => resolve();
          a.play().catch(() => resolve());
        });
      }
      if (token.current === mine) setPlaying(false);
    },
    [stop],
  );
  useEffect(() => stop, [stop]);
  return { play, stop, playing };
}

export function ListenButton({ clips, label = "Listen" }: { clips: string[]; label?: string }) {
  const { play, stop, playing } = useClips();
  if (!clips.length) return null;
  return (
    <button
      onClick={() => (playing ? stop() : void play(clips))}
      className="inline-flex items-center gap-1.5 rounded-full border border-line-2 px-3 py-1 text-xs text-text-2 transition hover:border-line-2 hover:text-text"
    >
      {playing ? <Square size={11} /> : <Volume2 size={12} />}
      {playing ? "Stop" : label}
    </button>
  );
}

/** 0-10 agreement dial: a hairline track with tick marks and one warm thumb. */
export function Dial({
  value,
  onChange,
  label,
  left = "Disagree",
  right = "Agree",
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  left?: string;
  right?: string;
}) {
  return (
    <div>
      <div className="relative h-8">
        <div className="absolute top-1/2 right-0 left-0 h-px bg-line-2" aria-hidden />
        {Array.from({ length: 11 }, (_, i) => (
          <span
            key={i}
            aria-hidden
            className={cx("absolute top-1/2 w-px -translate-y-1/2", i % 5 === 0 ? "h-3 bg-text-3" : "h-1.5 bg-line-2")}
            style={{ left: `${i * 10}%` }}
          />
        ))}
        <motion.span
          aria-hidden
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e4572e] shadow-[0_0_18px_rgba(228,87,46,0.65)]"
          animate={{ left: `${value * 10}%` }}
          transition={{ ease, duration: 0.25 }}
        />
        <input
          type="range"
          min={0}
          max={10}
          step={1}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] tracking-wider text-text-3 uppercase">
        <span>{left}</span>
        <span className="readout text-[#e4572e]">{value}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

/** Small fade-in wrapper for results. */
export function Reveal({ children, k }: { children: ReactNode; k?: string | number }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={k}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ ease, duration: 0.35 }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function TextBox({
  value,
  onChange,
  placeholder,
  rows = 3,
  onSubmit,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  rows?: number;
  onSubmit?: () => void;
  label: string;
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && onSubmit) {
          e.preventDefault();
          onSubmit();
        }
      }}
      className="w-full resize-none rounded-xl border border-line-2 bg-black/20 px-3 py-2.5 font-serif text-[16px] text-text placeholder:text-text-3 focus:border-[#e4572e]/60 focus:outline-none"
    />
  );
}

/** Pill tabs in the instrument voice. */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  tabs: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="mb-4 flex flex-wrap gap-1 border-b border-line pb-2">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx(
            "rounded-full px-3 py-1 font-mono text-[11px] tracking-wider uppercase transition",
            value === t.value ? "bg-surface-2 text-text" : "text-text-3 hover:text-text",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-text-3">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}
