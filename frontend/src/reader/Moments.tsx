import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { moment as play, type MomentSound } from "@/lib/sound";
import { cx, softSpring } from "@/ui/kit";

/**
 * Moments that sell themselves (PRD 6.3): when a feature fires, the reader is told what just
 * happened and why, once, cinematically: a caption drops in at the top (an instrument kicker
 * decoding into place, then a line in the book's voice), a small musical gesture plays, the
 * horizon brightens. One moment at a time; the rest wait their turn.
 */
export type Moment = {
  id: string;
  kicker: string; // "NEW PERSON · P-07"
  line: string; // "Mr. Collins enters your story"
  why?: string; // "you'll find him in the room on the left"
  sound?: MomentSound;
  ms?: number;
  /** element to lock a crosshair onto (a name, a passage) */
  target?: () => HTMLElement | null;
  action?: { label: string; run: () => void };
};

export function useMoments() {
  const [queue, setQueue] = useState<Moment[]>([]);
  const [current, setCurrent] = useState<Moment | null>(null);
  const [pulse, setPulse] = useState(0);
  const seen = useRef(new Set<string>());

  const push = useCallback((m: Moment) => {
    if (seen.current.has(m.id)) return;
    seen.current.add(m.id);
    setQueue((q) => [...q, m]);
  }, []);

  // IM1: a moment waits for a break: the reader paused (no scrolling, typing or turning for a moment)
  const busy = useRef(0);
  useEffect(() => {
    const mark = () => (busy.current = performance.now());
    addEventListener("wheel", mark, { passive: true });
    addEventListener("scroll", mark, { passive: true });
    addEventListener("keydown", mark);
    addEventListener("touchmove", mark, { passive: true });
    return () => {
      removeEventListener("wheel", mark);
      removeEventListener("scroll", mark);
      removeEventListener("keydown", mark);
      removeEventListener("touchmove", mark);
    };
  }, []);
  useEffect(() => {
    if (current || !queue.length) return;
    const t = setInterval(() => {
      if (performance.now() - busy.current < 1600 || (window as unknown as { __bbTour?: boolean }).__bbTour) return; // not during the tour
      clearInterval(t);
      const [next, ...rest] = queue;
      setQueue(rest);
      setCurrent(next);
    }, 400);
    return () => clearInterval(t);
  }, [current, queue]);

  // each moment plays once, lights the horizon, then leaves
  useEffect(() => {
    if (!current) return;
    if (current.sound) play(current.sound);
    setPulse(1);
    const p = setTimeout(() => setPulse(0), 1400);
    const t = setTimeout(() => setCurrent(null), current.ms ?? 5200);
    return () => {
      clearTimeout(p);
      clearTimeout(t);
    };
  }, [current]);

  return { current, push, pulse, dismiss: () => setCurrent(null) };
}

/** Where a moment sits: in the right margin beside its passage when there is room, else at the top. */
function place(m: Moment): React.CSSProperties | null {
  const art = document.querySelector("article");
  if (!art) return null;
  const a = art.getBoundingClientRect();
  const room = innerWidth - a.right - 96; // leave the desk tab its edge
  if (room < 250) return null;
  const t = m.target?.()?.getBoundingClientRect();
  const y = t ? Math.max(t.top - 10, a.top + 250) : Math.max(90, a.top + 300); // below the envelope that rests by the page
  return { left: a.right + 28, top: Math.min(Math.max(80, y), innerHeight - 260), width: Math.min(340, room) };
}

export function MomentCaption({ moment, onDismiss }: { moment: Moment | null; onDismiss: () => void }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  useEffect(() => {
    if (moment) setPos(place(moment));
  }, [moment]);
  return (
    <AnimatePresence>
      {moment && (
        <motion.div
          key={moment.id}
          initial={pos ? { opacity: 0, x: 30, filter: "blur(10px)" } : { opacity: 0, y: 14, filter: "blur(10px)" }}
          animate={{ opacity: 1, x: 0, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, x: pos ? 16 : 0, y: pos ? 0 : -12, filter: "blur(8px)" }}
          transition={softSpring}
          className={pos ? "fixed z-[55]" : "fixed bottom-24 left-1/2 z-[55] w-[min(420px,92vw)] -translate-x-1/2 lg:left-6 lg:translate-x-0"}
          style={pos ?? undefined}
          role="status"
        >
          {/* a hairline ties a margin moment to its passage */}
          {pos && <motion.span aria-hidden className="absolute top-5 -left-6 h-px w-5 origin-right bg-maroon-3/70" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.3 }} />}
          <div className="relative overflow-hidden rounded-xl border border-line-2 bg-room-2/90 px-5 py-3.5 shadow-[0_30px_80px_-30px_rgba(0,0,0,1)] backdrop-blur-2xl">
            {/* a light runs along the top edge as it arrives */}
            <motion.span
              className="absolute top-0 left-0 h-px w-1/3 bg-gradient-to-r from-transparent via-maroon-3 to-transparent"
              initial={{ x: "-100%" }}
              animate={{ x: "300%" }}
              transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
            />
            <div className="flex items-start gap-3">
              <motion.span
                className="mt-1 h-2 w-2 shrink-0 rounded-full bg-maroon-3"
                animate={{ boxShadow: ["0 0 0 0 rgba(var(--glow),0.8)", "0 0 0 8px rgba(var(--glow),0)"] }}
                transition={{ duration: 1.4, repeat: Infinity }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-medium text-maroon-3">{sentence(moment.kicker)}</div>
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="mt-0.5 font-serif text-[17px] leading-snug text-ivory">
                  {moment.line}
                </motion.div>
                {moment.why && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="mt-0.5 text-xs text-ivory-3">
                    {moment.why}
                  </motion.div>
                )}
              </div>
              {moment.action && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.6 }}
                  onClick={() => {
                    moment.action!.run();
                    onDismiss();
                  }}
                  className={cx("shrink-0 self-center rounded-full bg-maroon px-3.5 py-1.5 text-xs font-medium text-ivory hover:bg-maroon-2")}
                >
                  {moment.action.label}
                </motion.button>
              )}
            </div>
            {/* time left */}
            <motion.span className="absolute bottom-0 left-0 h-px bg-ivory-3/50" initial={{ width: "100%" }} animate={{ width: "0%" }} transition={{ duration: (moment.ms ?? 5200) / 1000, ease: "linear" }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Living Book pass: moment kickers are written in capitals ("YOUR PIN · ANSWERED"); show them as a
 * quiet sentence ("Your pin · answered"). Each "·" part starts with a capital.
 */
export function sentence(k: string) {
  if (k !== k.toUpperCase()) return k;
  return k
    .toLowerCase()
    .split(" · ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" · ");
}
