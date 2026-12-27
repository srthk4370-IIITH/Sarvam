import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { Pin } from "@/lib/api";
import { bouncy, cx } from "@/ui/kit";

/** A maroon push-pin, lit from above. */
export function PinHead({ size = 18, answered = false }: { size?: number; answered?: boolean }) {
  return (
    <svg width={size} height={size * 1.6} viewBox="0 0 20 32" aria-hidden>
      <defs>
        <radialGradient id={answered ? "pin-a" : "pin-h"} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={answered ? "#f3e4c8" : "#e07a88"} />
          <stop offset="55%" stopColor={answered ? "#b8a07a" : "#9b2536"} />
          <stop offset="100%" stopColor={answered ? "#6b5a3e" : "#4d0c16"} />
        </radialGradient>
      </defs>
      <line x1="10" y1="16" x2="10" y2="31" stroke="#c9c2bb" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx="10" cy="31" rx="3" ry="1" fill="rgba(0,0,0,0.35)" />
      <circle cx="10" cy="9" r="8" fill={`url(#${answered ? "pin-a" : "pin-h"})`} />
      <circle cx="7.4" cy="6.4" r="2.2" fill="rgba(255,255,255,0.55)" />
    </svg>
  );
}

/**
 * Pins in the margin beside the passage they were pinned on (PRD 6.3 "Hmm pins actually pin").
 * A new pin drops in with a spring and its paper note unfolds; an answered pin's note turns over
 * to say the book answered, and tapping it jumps to where.
 */
export function MarginPins({
  pins,
  tops,
  fresh,
  onJump,
}: {
  pins: Pin[];
  tops: Record<string, number>;
  fresh: string | null;
  onJump: (position: number) => void;
}) {
  return (
    <div className="pointer-events-none absolute top-0 left-full hidden h-full w-56 pl-8 xl:block">
      <AnimatePresence>
        {pins.map((p, i) =>
          tops[p.id] == null ? null : <PinNote key={p.id} pin={p} top={stagger(tops, p.id, i)} fresh={fresh === p.id} onJump={onJump} />,
        )}
      </AnimatePresence>
    </div>
  );
}

function stagger(tops: Record<string, number>, id: string, i: number) {
  return tops[id] + (i % 2) * 6;
}

function PinNote({ pin, top, fresh, onJump }: { pin: Pin; top: number; fresh: boolean; onJump: (p: number) => void }) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const tilt = ((pin.id.charCodeAt(0) % 7) - 3) * 0.9;
  return (
    <motion.div
      className="pointer-events-auto absolute left-8 w-48"
      style={{ top }}
      initial={fresh && !reduce ? { y: -140, opacity: 0, rotate: -14 } : { opacity: 0 }}
      animate={{ y: 0, opacity: 1, rotate: 0 }}
      exit={{ y: -30, opacity: 0, rotate: 8, transition: { duration: 0.4 } }}
      transition={fresh ? { ...bouncy, stiffness: 300, damping: 14 } : { duration: 0.6 }}
    >
      <div className="relative">
        <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2">
          <PinHead answered={pin.answered} />
        </div>
        <motion.button
          onClick={() => (pin.answered && pin.answer_position != null ? onJump(pin.answer_position) : setOpen((o) => !o))}
          initial={fresh && !reduce ? { scaleY: 0.1, rotate: 0 } : false}
          animate={{ scaleY: 1, rotate: [tilt, tilt - 1.6, tilt + 1, tilt] }}
          transition={{ scaleY: { delay: 0.25, ...bouncy }, rotate: { delay: 0.5, duration: 2.4, ease: "easeInOut" } }}
          whileHover={{ rotate: tilt * 0.3, y: -2 }}
          style={{ transformOrigin: "top center" }}
          className={cx(
            "mt-3 block w-full rounded-[3px] px-3.5 pt-4 pb-3 text-left shadow-[0_14px_30px_-12px_rgba(0,0,0,0.85)]",
            pin.answered ? "bg-[#efe3cc] text-[#3b2c1c]" : "bg-[#f4ece2] text-[#2b1d1c]",
          )}
        >
          <span className="block font-serif text-[15px] leading-snug italic" style={{ display: "-webkit-box", WebkitLineClamp: open ? 8 : 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {pin.question}
          </span>
          <span className="mt-2 block text-[10px] font-semibold tracking-[0.14em] text-[#8e1f2f] uppercase">
            {pin.answered ? "the book answered · go there" : "hmm · waiting for the book"}
          </span>
        </motion.button>
      </div>
    </motion.div>
  );
}
