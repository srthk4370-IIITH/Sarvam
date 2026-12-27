import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { moment } from "@/lib/sound";
import { Scramble } from "@/ui/fx";

/** A small paper envelope with a wax dot. */
function MiniEnvelope({ open = false }: { open?: boolean }) {
  return (
    <div className="relative h-[38px] w-[56px]">
      <div className="absolute inset-0 rounded-[3px] bg-[#ece2d2] shadow-[0_14px_28px_-10px_rgba(0,0,0,0.9)]" />
      <div className="absolute inset-0" style={{ clipPath: "polygon(0 0, 50% 58%, 100% 0, 100% 100%, 0 100%)", background: "#e3d7c4" }} />
      {!open && <div className="absolute inset-x-0 top-0 h-[60%]" style={{ clipPath: "polygon(0 0,100% 0,50% 100%)", background: "#d8cab4" }} />}
      <div className="absolute top-[42%] left-1/2 h-3 w-3 -translate-x-1/2 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #d0566a, #8a1c2e 60%, #4a0b15)" }} />
    </div>
  );
}

/**
 * The book offers a guess (PRD 6.3): an envelope glides in from the edge, travels once around the
 * page's top corner and settles in the margin, bobbing gently. Tap to seal a guess; leave it and
 * after a while it slips away to your desk. One small rising figure plays as it arrives.
 */
export function ArrivingEnvelope({
  anchor,
  question,
  onOpen,
  onExpire,
}: {
  anchor: DOMRect | null;
  question: string | null;
  onOpen: () => void;
  onExpire: () => void;
}) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<"fly" | "rest" | "leave">("fly");
  useEffect(() => {
    if (!anchor || !question) return;
    setPhase("fly");
    moment("arrive");
    const a = setTimeout(() => setPhase("rest"), reduce ? 0 : 3200);
    const b = setTimeout(() => setPhase("leave"), 32000);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [anchor, question, reduce]);
  useEffect(() => {
    if (phase !== "leave") return;
    const t = setTimeout(onExpire, 1100);
    return () => clearTimeout(t);
  }, [phase, onExpire]);

  if (!anchor || !question) return null;
  const land = { x: Math.min(anchor.right + 110, innerWidth - 120), y: anchor.top + 90 };
  const path = {
    x: [innerWidth + 80, anchor.right + 140, anchor.right - 60, anchor.left + anchor.width * 0.62, anchor.right - 10, land.x],
    y: [anchor.top + 220, anchor.top + 40, anchor.top - 46, anchor.top - 30, anchor.top - 8, land.y],
    rotate: [-18, -8, 6, -4, 8, -6],
  };
  return (
    <AnimatePresence>
      <motion.button
        key={question}
        onClick={onOpen}
        className="fixed top-0 left-0 z-40 hidden flex-col items-center gap-2 md:flex"
        initial={reduce ? { x: land.x, y: land.y, opacity: 0 } : { x: path.x[0], y: path.y[0], rotate: path.rotate[0], opacity: 0 }}
        animate={
          phase === "fly"
            ? reduce
              ? { opacity: 1 }
              : { x: path.x, y: path.y, rotate: path.rotate, opacity: [0, 1, 1, 1, 1, 1], transition: { duration: 3.2, ease: [0.45, 0.05, 0.3, 1], times: [0, 0.22, 0.42, 0.62, 0.82, 1] } }
            : phase === "rest"
              ? { x: land.x, y: [land.y, land.y - 5, land.y], rotate: [-6, -3, -6], opacity: 1, transition: { duration: 4, repeat: Infinity, ease: "easeInOut" } }
              : { x: innerWidth - 24, y: innerHeight / 2, scale: 0.3, rotate: 20, opacity: 0, transition: { duration: 1, ease: [0.55, 0, 0.3, 1] } }
        }
        style={{ translateX: "-50%", translateY: "-50%" }}
        whileHover={{ scale: 1.08 }}
        aria-label={`The book offers a guess: ${question}`}
      >
        <MiniEnvelope />
        {phase === "rest" && (
          <motion.span initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="max-w-[180px] rounded-md border border-line-2 bg-room-2/95 px-2.5 py-1.5 text-center backdrop-blur">
            <span className="readout block text-[9px] text-maroon-3">
              <Scramble text="A GUESS BEFORE YOU TURN?" duration={500} />
            </span>
            <span className="mt-0.5 block font-serif text-[13px] leading-snug text-ivory-2 italic">{question}</span>
          </motion.span>
        )}
      </motion.button>
    </AnimatePresence>
  );
}
