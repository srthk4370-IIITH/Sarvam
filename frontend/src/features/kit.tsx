import { AnimatePresence, motion } from "motion/react";
import { Quote, Volume2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { errorText } from "@/lib/api";
import { VoiceQueue } from "@/lib/sound";
import { sentence } from "@/reader/Moments";
import { Button, ErrorLine, Ink, cx, spring } from "@/ui/kit";
import { StillThinking } from "@/ui/Slow";

/**
 * Building blocks for ported features. Look: the reading room (see features/STYLE.md).
 * Use these instead of inventing new panels, colours or loaders.
 */

export { Button, ErrorLine, Ink, cx, spring };

/**
 * A feature's small label. Living Book pass: a quiet sentence ("Who's who"), not tracked capitals,
 * so every one of the 60+ features reads like a book, not an instrument panel. `decode` is kept for
 * compatibility and now just fades in.
 */
export function Kicker({ children, tone, decode }: { children: string; tone?: "accent"; decode?: boolean }) {
  const text = sentence(children);
  return (
    <div className={cx("text-[12.5px] font-medium text-ivory-3", tone === "accent" && "text-maroon-3")}>
      {decode ? <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{text}</motion.span> : text}
    </div>
  );
}

/** Set by the tool sheet to its own title, so a tool inside it never stacks a second heading. */
export const PanelTitle = createContext("");

/** A titled block inside a feature. */
export function Block({ kicker, title, aside, children, className }: { kicker?: string; title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  const panel = useContext(PanelTitle);
  if (panel) {
    kicker = undefined;
    if (typeof title === "string" && title.toLowerCase() === panel.toLowerCase()) title = undefined;
  }
  return (
    <section className={cx("space-y-3", className)}>
      {(kicker || title || aside) && (
        <div className="flex items-end justify-between gap-3">
          <div>
            {kicker && <Kicker>{kicker}</Kicker>}
            {title && <h3 className="mt-1 font-serif text-2xl leading-tight text-ivory">{title}</h3>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** A card in a list. tone "yours" = the reader's own thing (maroon), "done" = resolved (dim). */
export function Card({ children, tone, onClick, i = 0, className }: { children: ReactNode; tone?: "yours" | "done"; onClick?: () => void; i?: number; className?: string }) {
  const C = onClick ? motion.button : motion.div;
  return (
    <C
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: Math.min(i, 10) * 0.04 }}
      whileHover={onClick ? { x: 3 } : undefined}
      onClick={onClick}
      className={cx(
        "block w-full rounded-xl border px-4 py-3 text-left",
        tone === "yours" ? "border-maroon-3/40 bg-maroon/10" : tone === "done" ? "border-line opacity-60" : "border-line-2 bg-white/[0.02]",
        onClick && "hover:border-ivory-3/40",
        className,
      )}
    >
      {children}
    </C>
  );
}

/** A quote from the book: serif italic, neutral, with an optional "go there" jump. Never invent text: only render text the API returned. */
export function BookQuote({ text, position, onJump, label }: { text: string; position?: number | null; onJump?: (p: number) => void; label?: string }) {
  return (
    <figure className="border-l border-ivory-3/30 pl-3">
      <blockquote className="whitespace-pre-line font-serif text-[15px] leading-relaxed text-ivory-2 italic">“{text}”</blockquote>
      {(label || (position != null && onJump)) && (
        <figcaption className="readout mt-1 flex items-center gap-2 text-[10px]">
          <Quote size={10} />
          {label}
          {position != null && onJump && (
            <button onClick={() => onJump(position)} className="text-maroon-3 hover:underline">
              GO THERE
            </button>
          )}
        </figcaption>
      )}
    </figure>
  );
}

/** "Outside the book" label for any context not from the text (PRD 10). */
export function Outside({ children }: { children?: ReactNode }) {
  return <span className="readout rounded border border-line-2 px-1.5 py-0.5 text-[9px]">OUTSIDE THE BOOK{children ? <> · {children}</> : null}</span>;
}

/** Text input styled for the room. */
export function Field({ value, onChange, placeholder, multiline, onSubmit, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean; onSubmit?: () => void; autoFocus?: boolean }) {
  const cls = "w-full rounded-xl border border-line-2 bg-transparent px-3.5 py-2.5 font-serif text-[16px] text-ivory placeholder:text-ivory-3 focus:border-maroon-3/60 focus:outline-none";
  return multiline ? (
    <textarea autoFocus={autoFocus} rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(cls, "resize-none")} />
  ) : (
    <input autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSubmit?.()} placeholder={placeholder} className={cls} />
  );
}

/** Pill choice (single select) with a sliding maroon pill. */
export function Choice<T extends string>({ options, value, onChange, id }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; id: string }) {
  return (
    <div className="flex gap-1 rounded-full border border-line p-1">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} className={cx("relative flex-1 rounded-full px-3 py-1.5 text-xs transition-colors", value === o.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
          {value === o.id && <motion.span layoutId={`choice-${id}`} className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** A 0-10 or 0-1 slider in the room's style. */
export function Slider({ value, min = 0, max = 10, step = 1, onChange, label }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; label?: string }) {
  return (
    <label className="flex items-center gap-3">
      {label && <span className="readout w-24 shrink-0">{label}</span>}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-[var(--maroon-3)]" />
      <span className="w-8 text-right font-mono text-sm text-ivory">{value}</span>
    </label>
  );
}

/** Empty state: one serif italic line that tells the reader how this fills up. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="font-serif text-[15px] leading-relaxed text-ivory-3 italic">{children}</p>;
}

/**
 * Load data with visible loading and error states.
 * const { data, error, loading, reload } = useLoad(() => api.x(bookId, position), [bookId, position]);
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(() => {
    setLoading(true);
    setError("");
    fnRef
      .current()
      .then(setData)
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps);
  return { data, setData, error, loading, reload };
}

/** Standard loading / error wrapper around useLoad results. */
export function Loaded<T>({ state, label, children }: { state: { data: T | null; error: string; loading: boolean; reload: () => void }; label?: string; children: (d: T) => ReactNode }) {
  if (state.loading && !state.data) return (
    <div className="space-y-2" role="status">
      <Ink label={label ?? "reading only up to your page…"} />
      {[100, 85, 70].map((w) => <div key={w} className="h-3 animate-pulse rounded bg-white/[0.06]" style={{ width: `${w}%` }} />)}
      <StillThinking pending />
    </div>
  );
  if (state.error) return <ErrorLine onRetry={state.reload}>{state.error}</ErrorLine>;
  if (!state.data) return null;
  return <>{children(state.data)}</>;
}

const queue = new VoiceQueue();
/** Play Sarvam audio clips (base64 or URLs as the API returns them). */
export function PlayButton({ audios, label = "hear it" }: { audios: string[] | undefined | null; label?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    queue.subscribe(setOn);
  }, []);
  if (!audios?.length) return null;
  return (
    <button onClick={() => (on ? queue.stop() : queue.play(audios))} className="readout inline-flex items-center gap-1 hover:text-ivory">
      <Volume2 size={11} /> {on ? "STOP" : label.toUpperCase()}
    </button>
  );
}

/** A reveal: content that arrives with a blur-in when `show` turns true. */
export function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0, y: 8, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} transition={spring}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
