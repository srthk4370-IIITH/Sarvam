import { AnimatePresence, motion } from "motion/react";
import { CircleHelp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Wisp } from "@/lib/api-living";
import { softSpring } from "@/ui/kit";

const KIND: Record<string, string> = { return: "SOMEONE RETURNS", pin_near: "YOUR QUESTION", mood_shift: "THE AIR CHANGES", word: "A WORD", clue: "A CLUE", echo: "AN ECHO" };

/**
 * A wisp (PRD 6.4): the book noticing something with you. An ember drifts into the margin beside the
 * passage; hover shows one line, tap acts. Ignored, it cools and fades before the page ends.
 */
export function WispEmber({ wisp, note, onOpen, onIgnore }: { wisp: Wisp; note?: string; onOpen: (w: Wisp) => void; onIgnore: () => void }) {
  const [hover, setHover] = useState(false);
  const [gone, setGone] = useState(false);
  const used = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      if (!used.current) {
        setGone(true);
        onIgnore();
      }
    }, 45000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const acts = (wisp.action ?? "none") !== "none";
  return (
    <AnimatePresence>
      {!gone && (
        <motion.span
          initial={{ opacity: 0, x: -40, y: 18, scale: 0.4 }}
          animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
          exit={{ opacity: 0, scale: 0.3, filter: "blur(4px)", transition: { duration: 1.4 } }}
          transition={{ duration: 2.4, ease: [0.22, 1, 0.36, 1], delay: 1.2 }}
          className="absolute top-[0.45em] -left-11 z-10 font-sans not-italic max-sm:-left-6 sm:-left-14"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
        >
          <button
            type="button"
            aria-label={wisp.text}
            onClick={(e) => {
              e.stopPropagation();
              used.current = true;
              // no hover on touch: the first tap says what it noticed, the next one acts
              if (!hover && matchMedia("(hover: none)").matches) return setHover(true);
              setGone(true);
              if (acts) onOpen(wisp);
            }}
            className="relative grid h-5 w-5 place-items-center after:absolute after:-inset-2.5"
          >
            <motion.span
              className="absolute inset-0 rounded-full bg-maroon-3/40 blur-[6px]"
              animate={{ scale: [1, 1.7, 1], opacity: [0.7, 0.25, 0.7] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
            />
            <span className="relative h-2 w-2 rounded-full bg-[#ffd9dc] shadow-[0_0_10px_3px_rgba(var(--glow),0.85)]" />
          </button>
          <AnimatePresence>
            {hover && (
              <motion.span
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                transition={softSpring}
                className="pointer-events-none absolute top-1/2 left-7 w-60 max-sm:top-7 max-sm:left-0 max-sm:translate-y-0! indent-0 -translate-y-1/2 rounded-xl border border-line-2 bg-room-2/95 px-3.5 py-2.5 text-left shadow-[0_20px_50px_-20px_rgba(0,0,0,1)] backdrop-blur-xl"
              >
                <span className="readout block text-maroon-3">{KIND[wisp.kind] ?? "THE BOOK NOTICES"}</span>
                <span className="mt-1 block font-serif text-[15px] leading-snug text-ivory">{wisp.text}</span>
                {acts && <span className="readout mt-1.5 block">TAP THE EMBER</span>}
                {note && <span className="readout mt-1.5 block text-maroon-3">ADAPTED · {note}</span>}
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** A4 on the page: a faint ?? in the right margin of each paragraph of a study book. */
export function QueryMark({ onMark }: { onMark: () => void }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (done) return;
        setDone(true);
        onMark();
      }}
      aria-label="I'm confused here"
      title="Confused here? Mark it."
      className={
        "absolute top-[0.3em] -right-9 flex flex-col items-center font-mono transition-opacity after:absolute after:-inset-2 max-sm:-right-7 sm:-right-11 " +
        (done ? "text-maroon-3 opacity-100" : "text-ivory-3 opacity-0 [@media(hover:none)]:opacity-60 group-hover/p:opacity-60 hover:!opacity-100 focus:opacity-100")
      }
    >
      <CircleHelp size={13} />
      <span className="text-[9px]">lost?</span>
    </button>
  );
}
