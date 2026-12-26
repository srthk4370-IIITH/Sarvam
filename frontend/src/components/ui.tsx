"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PRODUCT_NAME } from "@/lib/brand";

export const ease = [0.22, 1, 0.36, 1] as const;

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* Data colours: used only where there is data                          */
/* ------------------------------------------------------------------ */

export type Layer = "people" | "places" | "threads" | "ideas";
export const LAYER_COLOR: Record<Layer, string> = {
  people: "var(--people)",
  places: "var(--places)",
  threads: "var(--threads)",
  ideas: "var(--ideas)",
};
export const LAYER_LABEL: Record<Layer, string> = {
  people: "People",
  places: "Places",
  threads: "Open questions",
  ideas: "Ideas",
};

/* ------------------------------------------------------------------ */
/* Brand                                                                */
/* ------------------------------------------------------------------ */

/** The wordmark: crisp display grotesk with a vermilion knot. The name comes from lib/brand.ts. */
export function Wordmark({ size = "sm", className }: { size?: "sm" | "md" | "xl"; className?: string }) {
  const cls =
    size === "xl" ? "text-[clamp(2.4rem,7vw,5.5rem)] leading-[0.95]" : size === "md" ? "text-2xl" : "text-[14px]";
  return (
    <span className={cx("display inline-flex items-center gap-2 font-semibold text-text", cls, className)}>
      <span className="h-[0.42em] w-[0.42em] rounded-full bg-glow shadow-[0_0_12px_var(--glow)]" aria-hidden />
      {PRODUCT_NAME}
    </span>
  );
}

/** The vermilion "yours / now" dot. */
export function EmberDot({ pulse = false, className }: { pulse?: boolean; className?: string }) {
  return (
    <span className={cx("relative inline-flex h-1.5 w-1.5", className)} aria-hidden>
      {pulse && <span className="absolute inset-0 animate-ping rounded-full bg-glow/60" />}
      <span className="relative h-1.5 w-1.5 rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                             */
/* ------------------------------------------------------------------ */

/** Floating translucent panel. */
export function Glass({
  children,
  className,
  title,
  meta,
  as: Tag = "section",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  meta?: ReactNode;
  as?: "section" | "div" | "aside";
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  return (
    <Tag className={cx("glass rounded-2xl", className)} {...rest}>
      {(title || meta) && (
        <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2">
          {title && <h2 className="text-[13px] font-medium text-text">{title}</h2>}
          {meta && <span className="label normal-case tracking-normal">{meta}</span>}
        </header>
      )}
      {children}
    </Tag>
  );
}

/** A slide-in glass panel floating off the screen edge. Hidden until summoned; Esc or the scrim closes it. */
export function Sheet({
  open,
  onClose,
  side = "right",
  title,
  kicker,
  width = "min(440px, calc(100vw - 16px))",
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  side?: "left" | "right";
  title: string;
  kicker?: string;
  width?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus();
    }, 60);
    return () => {
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open]);
  const x = side === "right" ? 32 : -32;
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/45"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={onClose}
            aria-hidden
          />
          <motion.aside
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                onClose();
              }
            }}
            style={{ width }}
            className={cx(
              "glass fixed top-2 bottom-2 z-50 flex flex-col rounded-2xl outline-none",
              side === "right" ? "right-2" : "left-2",
            )}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x }}
            transition={{ duration: 0.4, ease }}
          >
            <header className="flex items-start justify-between gap-4 border-b border-line px-5 pt-4 pb-3.5">
              <div>
                {kicker && <div className="label mb-1">{kicker}</div>}
                <h2 className="display text-lg font-semibold text-text">{title}</h2>
              </div>
              <button
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="-mr-2 rounded-full p-2 text-text-3 transition hover:bg-surface-2 hover:text-text"
              >
                <X size={16} />
              </button>
            </header>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="border-t border-line px-5 py-4">{footer}</div>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/* Controls                                                             */
/* ------------------------------------------------------------------ */

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line-2 bg-white/[0.03] px-1 font-mono text-[10px] leading-4 text-text-3">
      {children}
    </kbd>
  );
}

/** Round icon button for the control bar, with a hover hint and shortcut. */
export function BarButton({
  label,
  shortcut,
  onClick,
  active,
  children,
  disabled,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active}
      className={cx(
        "group relative grid h-10 w-10 place-items-center rounded-full transition disabled:opacity-40",
        active ? "bg-glow/15 text-glow" : "text-text-2 hover:bg-surface-2 hover:text-text",
      )}
    >
      {children}
      <span className="glass pointer-events-none absolute bottom-full mb-3 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs whitespace-nowrap text-text-2 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </span>
    </button>
  );
}

export function Button({
  children,
  onClick,
  variant = "ghost",
  disabled,
  type = "button",
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "ghost" | "quiet";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-40",
        variant === "primary" &&
          "bg-glow font-medium text-ink shadow-[0_0_24px_-6px_var(--glow)] hover:bg-glow-2",
        variant === "ghost" && "border border-line-2 bg-white/[0.02] text-text hover:border-glow/50 hover:text-glow-2",
        variant === "quiet" && "text-text-2 hover:text-text",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** The instrument switch: a small pill toggle. */
export function Toggle({
  on,
  onChange,
  label,
  color = "var(--glow)",
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cx(
        "relative h-[18px] w-[30px] shrink-0 rounded-full border transition disabled:opacity-40",
        on ? "border-transparent" : "border-line-2 bg-white/[0.03]",
      )}
      style={on ? { background: `color-mix(in oklab, ${color} 55%, transparent)` } : undefined}
    >
      <motion.span
        className="absolute top-[2px] h-3 w-3 rounded-full"
        animate={{ left: on ? 14 : 2, backgroundColor: on ? "#fff" : "rgba(255,255,255,0.45)" }}
        transition={{ type: "spring", stiffness: 500, damping: 34 }}
      />
    </button>
  );
}

/** One row in a layer list: colour dot, name, live count, toggle. */
export function LayerRow({
  color,
  label,
  count,
  on,
  onChange,
  hint,
}: {
  color: string;
  label: string;
  count?: number | string;
  on: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-2" title={hint}>
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
      <span className="flex-1 text-[13px] text-text">{label}</span>
      {count !== undefined && <span className="readout text-text-3">{count}</span>}
      <Toggle on={on} onChange={onChange} label={`Show ${label}`} color={color} />
    </div>
  );
}

/** A tiny mono readout: "23 people met". */
export function Readout({ value, label, color }: { value: ReactNode; label: string; color?: string }) {
  return (
    <span className="readout inline-flex items-baseline gap-1.5">
      <span className="text-text" style={color ? { color } : undefined}>
        {value}
      </span>
      <span className="text-text-3">{label}</span>
    </span>
  );
}

/**
 * Tick-mark progress line: N little ticks that fill left to right, the leading tick in ember.
 * `value` is 0..1, or null for indeterminate (a travelling highlight).
 */
export function TickProgress({
  value,
  ticks = 36,
  className,
  label,
}: {
  value: number | null;
  ticks?: number;
  className?: string;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (value !== null || reduce) return;
    const t = setInterval(() => setPhase((p) => (p + 1) % ticks), 70);
    return () => clearInterval(t);
  }, [value, reduce, ticks]);
  const filled = value === null ? -1 : Math.round(Math.max(0, Math.min(1, value)) * ticks);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.round(value * 100)}
      className={cx("flex h-3 items-end gap-[3px]", className)}
    >
      {Array.from({ length: ticks }, (_, i) => {
        const lit = value === null ? Math.abs(i - phase) < 3 : i < filled;
        const lead = value === null ? i === phase : i === filled - 1;
        return (
          <span
            key={i}
            className="w-px transition-colors duration-300"
            style={{
              height: i % 6 === 0 ? 12 : 8,
              background: lead ? "var(--glow)" : lit ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.14)",
              boxShadow: lead ? "0 0 6px var(--glow)" : undefined,
            }}
          />
        );
      })}
    </div>
  );
}

export function Dots({ label }: { label: string }) {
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

/** A narrated loading state: what is happening, with a tick line. */
export function Narrated({ lines, className }: { lines: string[]; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (lines.length < 2) return;
    const t = setInterval(() => setI((x) => Math.min(x + 1, lines.length - 1)), 1600);
    return () => clearInterval(t);
  }, [lines.length]);
  return (
    <div role="status" className={cx("space-y-3", className)}>
      <AnimatePresence mode="wait">
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          className="readout text-text-2"
        >
          {lines[i]}
        </motion.p>
      </AnimatePresence>
      <TickProgress value={null} ticks={28} />
    </div>
  );
}

export function ComingSoon({ what }: { what: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line-2 px-4 py-5 text-center">
      <div className="label mb-1">Coming soon</div>
      <p className="text-sm text-text-2">{what} is still being built on the server.</p>
    </div>
  );
}

export function ErrorNote({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-xl border border-seal/40 bg-seal/10 px-4 py-3 text-sm text-[#f1c9c2]"
    >
      <span>{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 font-mono text-xs uppercase tracking-wider underline-offset-4 hover:text-white hover:underline">
          Retry
        </button>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-line bg-white/[0.02] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-full px-3 py-1 text-xs transition",
            value === o.value ? "bg-white/[0.08] text-glow-2" : "text-text-3 hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toast                                                                */
/* ------------------------------------------------------------------ */

export type ToastMsg = { text: string; tone?: "glow" | "plain"; action?: { label: string; run: () => void } };

export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const show = useCallback((text: string, tone: "glow" | "plain" = "plain", action?: ToastMsg["action"]) => {
    setToast({ text, tone, action });
    setTimeout(() => setToast((t) => (t?.text === text ? null : t)), action ? 7000 : 4200);
  }, []);
  return { toast, show, clear: () => setToast(null) };
}

export function Toast({ toast, onClose }: { toast: ToastMsg | null; onClose?: () => void }) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -8, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8 }}
          className={cx(
            "glass fixed top-14 left-1/2 z-[70] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-full px-4 py-2 text-sm",
            toast.tone === "glow" ? "text-glow-2" : "text-text-2",
          )}
        >
          {toast.tone === "glow" && <EmberDot />}
          <span>{toast.text}</span>
          {toast.action && (
            <button
              onClick={() => {
                toast.action?.run();
                onClose?.();
              }}
              className="font-mono text-[11px] uppercase tracking-wider text-glow hover:text-glow-2"
            >
              {toast.action.label}
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
