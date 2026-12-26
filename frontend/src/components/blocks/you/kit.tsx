"use client";

/**
 * Small self-contained primitives for the "You" blocks, in the app's instrument style:
 * glass panels, mono readouts, one warm accent (var(--glow)), data colours only for data.
 */
import { motion, useReducedMotion } from "motion/react";
import { Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { errorText as baseErrorText } from "@/lib/api";

export const easeOut = [0.22, 1, 0.36, 1] as const;

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function errorText(e: unknown, fallback = "Something went wrong."): string {
  return baseErrorText(e, fallback);
}

/** Floating glass panel with an optional mono kicker and serif title. */
export function Panel({
  kicker,
  title,
  actions,
  children,
  className,
}: {
  kicker?: string;
  title?: string;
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
            {kicker && <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-text-3">{kicker}</div>}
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

/** Big tabular number with a mono label underneath. */
export function Stat({ value, label, accent }: { value: ReactNode; label: string; accent?: string }) {
  return (
    <div className="min-w-0">
      <div className="font-mono text-2xl tabular-nums text-text" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
      <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">{label}</div>
    </div>
  );
}

export function Btn({
  children,
  onClick,
  variant = "ghost",
  disabled,
  type = "button",
  className,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "quiet" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" && "bg-glow font-medium text-ink hover:brightness-110",
        variant === "ghost" && "border border-white/[0.13] text-text hover:border-glow/60 hover:text-glow-2",
        variant === "quiet" && "text-text-2 hover:text-text",
        variant === "danger" && "border border-seal/50 text-[#f1b8ad] hover:bg-seal/15",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Accessible switch. */
export function Switch({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex cursor-pointer items-start justify-between gap-4 py-2.5", disabled && "cursor-not-allowed opacity-50")}>
      <span className="min-w-0">
        <span className="block text-sm text-text">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-text-3">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full border transition",
          checked ? "border-glow/60 bg-glow/25" : "border-white/[0.13] bg-white/[0.04]",
        )}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 500, damping: 34 }}
          className={cn("absolute top-[3px] h-4 w-4 rounded-full", checked ? "right-[3px] bg-glow" : "left-[3px] bg-text-3")}
        />
      </button>
    </label>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  maxLength,
  onBlur,
  autoFocus,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  onBlur?: () => void;
  autoFocus?: boolean;
}) {
  const cls =
    "w-full rounded-xl border border-white/[0.09] bg-white/[0.03] px-3.5 py-2.5 text-sm text-text placeholder:text-text-3 outline-none transition focus:border-glow/50 focus:bg-white/[0.05]";
  return (
    <label className="block">
      {label && <Kicker className="mb-1.5">{label}</Kicker>}
      {multiline ? (
        <textarea
          className={cn(cls, "min-h-[84px] resize-y leading-relaxed")}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          autoFocus={autoFocus}
        />
      ) : (
        <input
          className={cls}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          autoFocus={autoFocus}
        />
      )}
    </label>
  );
}

export function Pills<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T | null;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-full border px-3 py-1.5 text-xs transition",
            value === o.value
              ? "border-glow/60 bg-glow/15 text-glow-2"
              : "border-white/[0.09] text-text-2 hover:border-white/20 hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-text-2">
      <span className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="breathe h-1 w-1 rounded-full bg-glow" style={{ animationDelay: `${i * 0.25}s` }} />
        ))}
      </span>
      {label}
    </span>
  );
}

export function Alert({ children, onRetry, retryLabel = "Try again" }: { children: ReactNode; onRetry?: () => void; retryLabel?: string }) {
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-seal/40 bg-seal/10 px-4 py-3 text-sm text-[#f1c9c2]">
      <span>{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 underline underline-offset-4 hover:text-white">
          {retryLabel}
        </button>
      )}
    </div>
  );
}

/** A label for anything that isn't from the book's text (PRD section 10). */
export function OutsideTheBook({ text = "Outside the book" }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky/30 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-sky">
      <span className="h-1 w-1 rounded-full bg-sky" />
      {text}
    </span>
  );
}

// ---------------------------------------------------------------- recording

/** MediaRecorder wrapper: start/stop, returns the Blob. Releases the mic on stop. */
export function useRecorder() {
  const [state, setState] = useState<"idle" | "recording">("idle");
  const [level, setLevel] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const resolver = useRef<((b: Blob | null) => void) | null>(null);
  const raf = useRef<number>(0);

  const start = useCallback(async () => {
    if (rec.current?.state === "recording") return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const r = new MediaRecorder(stream);
    chunks.current = [];
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    // Live input level for the ring animation.
    try {
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += Math.abs(v - 128);
        setLevel(Math.min(1, sum / buf.length / 30));
        raf.current = requestAnimationFrame(tick);
      };
      tick();
      r.addEventListener("stop", () => {
        cancelAnimationFrame(raf.current);
        void ctx.close();
      });
    } catch {}
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
      setState("idle");
      setLevel(0);
      resolver.current?.(blob.size > 1500 ? blob : null);
      resolver.current = null;
    };
    rec.current = r;
    r.start();
    setState("recording");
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

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return { state, level, start, stop };
}

/** Hold-to-record button (pointer or Space/Enter). Calls onBlob with the recording. */
export function HoldMic({
  onBlob,
  onError,
  label,
  busy,
  size = "md",
}: {
  onBlob: (b: Blob) => void;
  onError: (msg: string) => void;
  label: string;
  busy?: boolean;
  size?: "md" | "lg";
}) {
  const { state, level, start, stop } = useRecorder();
  const reduce = useReducedMotion();
  const begin = async () => {
    if (busy) return;
    try {
      await start();
    } catch {
      onError("Microphone not available. Allow mic access, or type instead.");
    }
  };
  const end = async () => {
    const b = await stop();
    if (b) onBlob(b);
  };
  const dim = size === "lg" ? "h-20 w-20" : "h-12 w-12";
  return (
    <button
      type="button"
      aria-label={state === "recording" ? "Recording, release to send" : label}
      title={label}
      disabled={busy}
      onPointerDown={(e) => {
        e.preventDefault();
        void begin();
      }}
      onPointerUp={() => void end()}
      onPointerLeave={() => state === "recording" && void end()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          void begin();
        }
      }}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && void end()}
      className={cn(
        "relative grid shrink-0 select-none place-items-center rounded-full border transition disabled:opacity-40",
        dim,
        state === "recording" ? "border-glow bg-glow/20 text-glow" : "border-white/[0.15] text-text-2 hover:border-glow/60 hover:text-glow-2",
      )}
    >
      {state === "recording" && !reduce && (
        <motion.span
          aria-hidden
          className="absolute inset-0 rounded-full border border-glow/60"
          animate={{ scale: 1 + level * 0.9, opacity: 0.25 + level * 0.6 }}
          transition={{ duration: 0.08 }}
        />
      )}
      {state === "recording" ? <Square size={size === "lg" ? 22 : 16} /> : <Mic size={size === "lg" ? 26 : 18} />}
    </button>
  );
}

/** A number that counts up to its value (live readout feel). Respects reduced motion. */
export function Count({ value, duration = 900 }: { value: number; duration?: number }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, reduce]);
  return <span className="tabular-nums">{shown}</span>;
}
