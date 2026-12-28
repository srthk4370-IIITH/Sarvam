import { AnimatePresence, motion, type HTMLMotionProps } from "motion/react";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/** Motion presets: everything springs, nothing snaps. */
export const spring = { type: "spring", stiffness: 260, damping: 26 } as const;
export const softSpring = { type: "spring", stiffness: 140, damping: 22 } as const;
export const bouncy = { type: "spring", stiffness: 420, damping: 18 } as const;
export const ease = [0.22, 1, 0.36, 1] as const;

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

/** A pill button. `wax` is the maroon one: for things that are yours. */
export function Button({
  tone = "ghost",
  className,
  children,
  ...rest
}: HTMLMotionProps<"button"> & { tone?: "wax" | "ghost" | "quiet" }) {
  return (
    <motion.button
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.96 }}
      transition={bouncy}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40",
        tone === "wax" && "bg-maroon text-ivory shadow-[0_8px_30px_-10px_rgba(var(--glow-deep),0.8),inset_0_1px_0_rgba(255,255,255,0.12)] hover:bg-maroon-2",
        tone === "ghost" && "border border-line-2 text-ivory-2 hover:border-ivory-3 hover:text-ivory",
        tone === "quiet" && "text-ivory-3 hover:text-ivory",
        className,
      )}
      {...rest}
    >
      {children as ReactNode}
    </motion.button>
  );
}

/** Ink loading: three drops that swell in turn. */
export function Ink({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-sm text-ivory-3" role="status">
      <span className="inline-flex gap-1">
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-maroon-3"
            animate={{ scale: [0.6, 1.15, 0.6], opacity: [0.35, 1, 0.35] }}
            transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.16, ease: "easeInOut" }}
          />
        ))}
      </span>
      {label}
    </span>
  );
}

/** A panel that slides in from an edge, over a soft dim; drag it back to close. */
export function Panel({
  open,
  onClose,
  side = "right",
  width = "min(440px, 100vw)",
  title,
  kicker,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  side?: "right" | "left";
  width?: string;
  title?: ReactNode;
  kicker?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, onClose]);
  // keyboard: focus moves into the panel and goes back where it was on close
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, [open]);
  const dir = side === "right" ? 1 : -1;
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-[rgba(8,2,3,0.45)] backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === "string" ? title : undefined}
            className={cx(
              "fixed top-0 bottom-0 z-50 flex flex-col border-line bg-room-2/95 shadow-[0_0_80px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl",
              side === "right" ? "right-0 border-l" : "left-0 border-r",
            )}
            style={{ width }}
            initial={{ x: `${dir * 100}%` }}
            animate={{ x: 0 }}
            exit={{ x: `${dir * 100}%` }}
            transition={softSpring}
            drag="x"
            dragConstraints={{ left: side === "right" ? 0 : -400, right: side === "right" ? 400 : 0 }}
            dragElastic={0.08}
            onDragEnd={(_, i) => {
              if (i.offset.x * dir > 120 || i.velocity.x * dir > 600) onClose();
            }}
          >
            <header className="flex items-start justify-between gap-3 px-6 pt-6 pb-3">
              <div>
                {kicker && <div className="kicker mb-1">{kicker}</div>}
                {title && <h2 className="font-serif text-2xl text-ivory">{title}</h2>}
              </div>
              <button onClick={onClose} aria-label="Close" className="mt-1 rounded-full p-1.5 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
                <X size={16} />
              </button>
            </header>
            <div className="scroll-thin flex-1 overflow-y-auto px-6 pb-6">{children}</div>
            {footer && <div className="border-t border-line px-6 py-4">{footer}</div>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

// ---------- toasts: a small note that drifts up and away ----------

type Note = { id: number; text: ReactNode; tone: "plain" | "wax" };
const NoteCtx = createContext<(text: ReactNode, tone?: Note["tone"]) => void>(() => {});
export const useNote = () => useContext(NoteCtx);

export function NoteProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const n = useRef(0);
  const push = useCallback((text: ReactNode, tone: Note["tone"] = "plain") => {
    const id = ++n.current;
    setNotes((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => setNotes((l) => l.filter((x) => x.id !== id)), 4800);
  }, []);
  return (
    <NoteCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-[70] flex flex-col items-center gap-2" aria-live="polite">
        <AnimatePresence>
          {notes.map((x) => (
            <motion.div
              key={x.id}
              layout
              initial={{ opacity: 0, y: -14, scale: 0.96, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
              transition={spring}
              className={cx(
                "pointer-events-auto max-w-[min(520px,92vw)] rounded-2xl border px-4 py-2.5 text-sm shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl",
                x.tone === "wax" ? "border-maroon-2/50 bg-maroon/90 text-ivory" : "border-line-2 bg-room-3/90 text-ivory-2",
              )}
            >
              {x.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </NoteCtx.Provider>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line-2 px-1.5 py-px font-sans text-[10px] text-ivory-3">{children}</kbd>;
}

export function ErrorLine({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-maroon-2/40 bg-maroon/15 px-4 py-3 text-sm text-ivory-2">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-maroon-3" />
      <span className="flex-1">{children}</span>
      {onRetry && (
        <button onClick={onRetry} className="text-maroon-3 hover:underline">
          try again
        </button>
      )}
    </div>
  );
}
