"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";

export const ease = [0.22, 1, 0.36, 1] as const;

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** A slide-in panel. Hidden until summoned; Esc or the scrim closes it. */
export function Sheet({
  open,
  onClose,
  side = "right",
  title,
  kicker,
  width = "min(440px, 100vw)",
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
      // Keep an autofocused field focused; otherwise focus the panel so Esc works.
      if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus();
    }, 60);
    return () => {
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open]);
  const x = side === "right" ? 40 : -40;
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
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
              "fixed top-0 bottom-0 z-50 flex flex-col border-line bg-[#07080d]/95 shadow-[0_0_80px_rgba(0,0,0,0.6)] backdrop-blur-xl outline-none",
              side === "right" ? "right-0 border-l" : "left-0 border-r",
            )}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x }}
            transition={{ duration: 0.45, ease }}
          >
            <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
              <div>
                {kicker && <div className="label mb-1.5">{kicker}</div>}
                <h2 className="font-serif text-2xl italic text-text">{title}</h2>
              </div>
              <button
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="-mr-2 rounded-full p-2 text-text-3 transition hover:bg-surface-2 hover:text-text"
              >
                <X size={18} />
              </button>
            </header>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-6 pb-6">{children}</div>
            {footer && <div className="border-t border-line px-6 py-4">{footer}</div>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line-2 px-1 font-mono text-[10px] leading-4 text-text-3">{children}</kbd>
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
      <span className="pointer-events-none absolute bottom-full mb-3 flex items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-ink-2 px-2 py-1 text-xs text-text-2 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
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
        variant === "primary" && "bg-glow text-ink hover:bg-glow-2",
        variant === "ghost" && "border border-line-2 text-text hover:border-glow/50 hover:text-glow-2",
        variant === "quiet" && "text-text-2 hover:text-text",
        className,
      )}
    >
      {children}
    </button>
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
    <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-seal/40 bg-seal/10 px-4 py-3 text-sm text-[#f1c9c2]">
      <span>{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 underline underline-offset-4 hover:text-white">
          Try again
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
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-line p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-full px-3 py-1 text-xs transition",
            value === o.value ? "bg-surface-2 text-glow-2" : "text-text-3 hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
