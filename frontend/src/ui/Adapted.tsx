import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { local } from "@/lib/local";
import { Scramble } from "@/ui/fx";

/** Every adaptation the reader model caused, newest first (shown in You · How it reads you). */
export type Adaptation = { at: number; book: string; what: string; why: string };

export function noteAdaptation(book: string, what: string, why: string) {
  const list = local.get<Adaptation[]>("adaptations", []);
  if (list[0]?.what === what && list[0]?.book === book && Date.now() - list[0].at < 60_000) return;
  local.set("adaptations", [{ at: Date.now(), book, what, why }, ...list].slice(0, 40));
}

/**
 * R3's visible sign: where the app bent itself to this reader, a chip bursts in (sparks, a radar ping,
 * the reason decoding), holds long enough to read, then folds to a pulsing dot that reopens on hover.
 * Tap it to see the whole reader model.
 */
export function Adapted({ what, why, book, hold = 7000, className = "" }: { what: string; why: string; book?: string; hold?: number; className?: string }) {
  const reduce = useReducedMotion();
  const nav = useNavigate();
  const [open, setOpen] = useState(true);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    if (book) noteAdaptation(book, what, why);
    const t = setTimeout(() => setOpen(false), hold);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what, why]);
  const show = open || hover;
  return (
    <motion.button
      type="button"
      layout
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={(e) => {
        e.stopPropagation();
        nav("/you#reads-you");
      }}
      initial={{ opacity: 0, scale: 0.6, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 22 }}
      className={`group relative inline-flex max-w-full items-center gap-2 overflow-hidden rounded-full border border-maroon-3/50 bg-[rgba(60,10,22,0.75)] py-1 pr-3 pl-1.5 text-left font-sans shadow-[0_0_30px_-8px_rgba(var(--glow),0.8)] backdrop-blur-md ${className}`}
      aria-label={`Adapted for you: ${what}. ${why}`}
    >
      {/* sparks on arrival */}
      {!reduce &&
        Array.from({ length: 8 }).map((_, i) => (
          <motion.span
            key={i}
            className="pointer-events-none absolute top-1/2 left-3 h-[2px] w-2 rounded-full bg-maroon-3"
            style={{ rotate: i * 45 }}
            initial={{ x: 0, opacity: 1 }}
            animate={{ x: [0, 18 * Math.cos((i * Math.PI) / 4)], y: [0, 18 * Math.sin((i * Math.PI) / 4)], opacity: [1, 0] }}
            transition={{ duration: 0.7, delay: 0.1 }}
          />
        ))}
      {/* the radar dot */}
      <span className="relative grid h-5 w-5 shrink-0 place-items-center">
        {!reduce && <motion.span className="absolute inset-0 rounded-full border border-maroon-3" animate={{ scale: [0.6, 1.8], opacity: [0.9, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />}
        <span className="h-2 w-2 rounded-full bg-[#ffd9dc] shadow-[0_0_10px_2px_rgba(var(--glow),0.9)]" />
      </span>
      <AnimatePresence initial={false}>
        {show ? (
          <motion.span key="txt" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: "auto" }} exit={{ opacity: 0, width: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} className="flex min-w-0 flex-col overflow-hidden whitespace-nowrap">
            <span className="font-mono text-[9.5px] tracking-[0.18em] text-maroon-3 uppercase">
              <Scramble text={`ADAPTED · ${what}`} duration={600} />
            </span>
            <span className="truncate text-[12px] text-ivory-2">{why}</span>
          </motion.span>
        ) : (
          <motion.span key="dot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="font-mono text-[9px] tracking-[0.18em] text-maroon-3">
            FOR YOU
          </motion.span>
        )}
      </AnimatePresence>
      {/* a light sweep across the chip */}
      {!reduce && show && <motion.span aria-hidden className="pointer-events-none absolute inset-y-0 w-16 -skew-x-12 bg-gradient-to-r from-transparent via-white/15 to-transparent" initial={{ left: "-20%" }} animate={{ left: "120%" }} transition={{ duration: 1.4, delay: 0.3, repeat: Infinity, repeatDelay: 2.5 }} />}
    </motion.button>
  );
}
