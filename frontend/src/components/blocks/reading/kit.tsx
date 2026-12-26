"use client";

/**
 * Self-contained primitives for the reading blocks, in the app's instrument style:
 * glass panels, mono readouts, one warm accent (var(--glow)), data colours only for data.
 * Kept local so the blocks survive the app-wide redesign.
 */
import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Loader2, Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/api";

export const easeOut = [0.22, 1, 0.36, 1] as const;

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function errorText(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof ApiError) {
    if (e.status === 402) return "Sarvam credits have run out. Top up the account to continue.";
    if (e.status === 429 || e.status === 503) return "Sarvam is busy right now. Try again in a moment.";
    if (e.status === 404 && e.message === "Not Found") return "This tool isn't on the server yet.";
  }
  return e instanceof Error && e.message ? e.message : fallback;
}

export function Panel({
  kicker,
  title,
  actions,
  children,
  className,
}: {
  kicker?: string;
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.045] to-white/[0.015] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl",
        className,
      )}
    >
      {(kicker || title || actions) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            {kicker && <Kicker>{kicker}</Kicker>}
            {title && <h3 className="mt-1 font-serif text-xl italic text-text">{title}</h3>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("font-mono text-[10px] uppercase tracking-[0.16em] text-text-3", className)}>{children}</div>;
}

/** Small mono readout: "23 people met". */
export function Stat({ value, label, color }: { value: ReactNode; label: string; color?: string }) {
  return (
    <span className="inline-flex items-baseline gap-1.5 font-mono text-[11px] tabular-nums">
      <span className="text-text" style={color ? { color } : undefined}>
        {value}
      </span>
      <span className="text-text-3">{label}</span>
    </span>
  );
}

/** A number that counts up to its value (live-counting readouts). */
export function CountUp({ value, suffix = "", duration = 700 }: { value: number; suffix?: string; duration?: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduce || from.current === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      setShown(Math.round(a + (value - a) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduce]);
  return (
    <span className="tabular-nums">
      {shown}
      {suffix}
    </span>
  );
}

export function Btn({
  children,
  onClick,
  variant = "ghost",
  disabled,
  type = "button",
  className,
  busy,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "quiet" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  busy?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      aria-label={ariaLabel}
      aria-busy={busy}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" && "bg-glow font-medium text-ink hover:bg-glow-2",
        variant === "ghost" && "border border-white/[0.13] text-text hover:border-glow/50 hover:text-glow-2",
        variant === "quiet" && "text-text-2 hover:text-text",
        variant === "danger" && "border border-seal/60 text-[#f1c9c2] hover:bg-seal/15",
        className,
      )}
    >
      {busy && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Chip({
  children,
  active,
  onClick,
  title,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1 font-mono text-[11px] transition",
        active ? "border-glow/60 bg-glow/10 text-glow-2" : "border-white/[0.1] text-text-2 hover:border-white/25 hover:text-text",
      )}
    >
      {children}
    </button>
  );
}

export function Err({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-seal/40 bg-seal/10 px-4 py-3 text-sm text-[#f1c9c2]">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span className="flex-1">{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 underline underline-offset-4 hover:text-white">
          Try again
        </button>
      )}
    </div>
  );
}

export function Working({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-text-2">
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1 w-1 rounded-full bg-glow"
            animate={{ opacity: [0.25, 1, 0.25] }}
            transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

export function FadeIn({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: easeOut, delay }}
    >
      {children}
    </motion.div>
  );
}

/** One async call with busy / error state. */
export function useCall<T>() {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (fn: () => Promise<T>) => {
    setBusy(true);
    setError("");
    try {
      const r = await fn();
      setData(r);
      return r;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { data, setData, busy, error, setError, run };
}

// ---------- Audio ----------

/** Plays base64 WAV clips (or URLs) in order; reports the clip index and the time within it. */
export function usePlayer() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const queue = useRef<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [clip, setClip] = useState(-1);
  const [time, setTime] = useState(0);
  const rate = useRef(1);

  const stop = useCallback(() => {
    queue.current = [];
    if (audio.current) {
      audio.current.onended = null;
      audio.current.ontimeupdate = null;
      audio.current.pause();
      audio.current = null;
    }
    setPlaying(false);
  }, []);

  const playFrom = useCallback(
    (sources: string[], startClip = 0, startAt = 0, onDone?: () => void) => {
      stop();
      queue.current = sources;
      const go = (i: number, at: number) => {
        const src = queue.current[i];
        if (src === undefined) {
          setPlaying(false);
          setClip(-1);
          onDone?.();
          return;
        }
        const a = new Audio(src.startsWith("http") || src.startsWith("data:") || src.startsWith("blob:") ? src : `data:audio/wav;base64,${src}`);
        a.playbackRate = rate.current;
        audio.current = a;
        setClip(i);
        a.ontimeupdate = () => setTime(a.currentTime);
        a.onended = () => go(i + 1, 0);
        a.onloadedmetadata = () => {
          if (at > 0) a.currentTime = at;
        };
        setPlaying(true);
        a.play().catch(() => setPlaying(false));
      };
      go(startClip, startAt);
    },
    [stop],
  );

  const setRate = useCallback((r: number) => {
    rate.current = r;
    if (audio.current) audio.current.playbackRate = r;
  }, []);

  useEffect(() => stop, [stop]);
  return { playing, clip, time, play: (s: string[], onDone?: () => void) => playFrom(s, 0, 0, onDone), playFrom, stop, setRate };
}

// ---------- Recording ----------

export function useRecorder() {
  const [state, setState] = useState<"idle" | "recording">("idle");
  const [error, setError] = useState("");
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const resolver = useRef<((b: Blob | null) => void) | null>(null);

  const start = useCallback(async () => {
    if (rec.current?.state === "recording") return;
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        setState("idle");
        resolver.current?.(blob.size > 1500 ? blob : null);
        resolver.current = null;
      };
      rec.current = r;
      r.start();
      setState("recording");
    } catch {
      setError("Microphone not available. Allow mic access, or type instead.");
    }
  }, []);

  const stop = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        if (!rec.current || rec.current.state !== "recording") return resolve(null);
        resolver.current = resolve;
        rec.current.stop();
      }),
    [],
  );

  return { state, error, start, stop };
}

/** Hold to record; releases hand back the recording. Also tap-to-toggle for keyboard users. */
export function HoldMic({
  onAudio,
  disabled,
  label = "Hold to talk",
  size = 44,
}: {
  onAudio: (blob: Blob) => void;
  disabled?: boolean;
  label?: string;
  size?: number;
}) {
  const r = useRecorder();
  const finish = async () => {
    const b = await r.stop();
    if (b) onAudio(b);
  };
  return (
    <div className="inline-flex flex-col items-center gap-1">
      <button
        type="button"
        disabled={disabled}
        onPointerDown={(e) => {
          e.preventDefault();
          void r.start();
        }}
        onPointerUp={() => void finish()}
        onPointerLeave={() => r.state === "recording" && void finish()}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            void r.start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") void finish();
        }}
        aria-label={r.state === "recording" ? "Recording, release to send" : label}
        title={label}
        style={{ width: size, height: size }}
        className={cn(
          "relative grid shrink-0 place-items-center rounded-full border transition select-none disabled:opacity-40",
          r.state === "recording" ? "border-seal bg-seal/25 text-white" : "border-white/[0.14] text-text-2 hover:border-glow/50 hover:text-glow",
        )}
      >
        {r.state === "recording" && <span className="absolute inset-0 animate-ping rounded-full border border-seal/60" />}
        {r.state === "recording" ? <Square size={14} /> : <Mic size={16} />}
      </button>
      {r.error && <span className="max-w-[12rem] text-center text-[11px] text-[#f1c9c2]">{r.error}</span>}
    </div>
  );
}

export const LANG_LABEL: Record<string, string> = {
  "en-IN": "English",
  "hi-IN": "हिन्दी",
  "ta-IN": "தமிழ்",
  "te-IN": "తెలుగు",
  "kn-IN": "ಕನ್ನಡ",
  "mr-IN": "मराठी",
  "pa-IN": "ਪੰਜਾਬੀ",
  "bn-IN": "বাংলা",
  "gu-IN": "ગુજરાતી",
  "ml-IN": "മലയാളം",
  "od-IN": "ଓଡ଼ିଆ",
  "ur-IN": "اردو",
};
