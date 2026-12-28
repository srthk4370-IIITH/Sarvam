import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { companionApi, pct, type Envelope } from "@/lib/api";
import { crack, moment } from "@/lib/sound";
import { Button, bouncy, softSpring } from "@/ui/kit";

const W = 380;
const H = 240;

/** The paper envelope: back, card, front pocket, flap and wax seal, each its own layer. */
function EnvelopeArt({
  flapOpen,
  cardUp,
  sealed,
  cracked,
  card,
}: {
  flapOpen: boolean;
  cardUp: boolean;
  sealed: boolean;
  cracked: boolean;
  card: React.ReactNode;
}) {
  return (
    <div className="relative" style={{ width: W, height: H, perspective: 900 }}>
      {/* back */}
      <div className="absolute inset-0 rounded-[6px] bg-[#e7dccb] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)]" />
      {/* flap, behind the card while open */}
      <motion.div
        className="absolute inset-x-0 top-0"
        style={{ height: H * 0.62, transformOrigin: "top center", zIndex: flapOpen ? 1 : 4, clipPath: "polygon(0 0, 100% 0, 50% 100%)", background: "linear-gradient(180deg, #d9ccb8, #cdbfa9)" }}
        animate={{ rotateX: flapOpen ? 180 : 0 }}
        transition={{ duration: 0.7, ease: [0.5, 0, 0.2, 1] }}
      />
      {/* the card */}
      <motion.div
        className="absolute left-[7%] w-[86%] rounded-[4px] bg-[#fbf8f2] p-5 text-[#2b1d1c] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)]"
        style={{ height: H * 0.86, zIndex: 2 }}
        animate={{ y: cardUp ? -H * 0.7 : H * 0.1 }}
        transition={softSpring}
      >
        {card}
      </motion.div>
      {/* front pocket */}
      <div
        className="absolute inset-0 rounded-[6px]"
        style={{ zIndex: 3, clipPath: "polygon(0 0, 50% 56%, 100% 0, 100% 100%, 0 100%)", background: "linear-gradient(180deg, #ebe1d1, #e2d6c3)" }}
      />
      <div className="absolute inset-0" style={{ zIndex: 3, clipPath: "polygon(0 0, 50% 56%, 100% 0, 100% 0.6%, 50% 57%, 0 0.6%)", background: "rgba(0,0,0,0.08)" }} />
      {/* wax seal */}
      <AnimatePresence>
        {sealed && !cracked && (
          <motion.div
            key="seal"
            className="absolute left-1/2 grid -translate-x-1/2 place-items-center"
            style={{ top: H * 0.5, zIndex: 5 }}
            initial={{ scale: 2.6, opacity: 0, rotate: -30 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ opacity: 0 }}
            transition={{ ...bouncy, stiffness: 380, damping: 15 }}
          >
            <Wax />
          </motion.div>
        )}
        {cracked &&
          [-1, 1].map((s) => (
            <motion.div
              key={`half${s}`}
              className="absolute left-1/2 -translate-x-1/2"
              style={{ top: H * 0.5, zIndex: 5, clipPath: s < 0 ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)" }}
              initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
              animate={{ x: s * 34, y: 70, rotate: s * 38, opacity: 0 }}
              transition={{ duration: 1.1, ease: [0.4, 0, 0.6, 1] }}
            >
              <Wax />
            </motion.div>
          ))}
      </AnimatePresence>
    </div>
  );
}

function Wax() {
  return (
    <div
      className="grid h-16 w-16 place-items-center rounded-full font-serif text-2xl text-[#f3cfd3] italic"
      style={{
        background: "radial-gradient(circle at 35% 30%, #c4485a, #8e1f2f 55%, #4f0d17)",
        boxShadow: "0 6px 14px rgba(0,0,0,0.45), inset 0 0 0 5px rgba(0,0,0,0.12), inset 0 2px 3px rgba(255,255,255,0.25)",
        borderRadius: "48% 52% 50% 50% / 52% 48% 52% 48%",
      }}
    >
      ?
    </div>
  );
}

/**
 * Seal a guess (PRD 6.3): write on the card, how sure you are, then watch it go into the
 * envelope, the flap fold and the wax stamp down. It flies off to your desk.
 */
export function SealComposer({
  open,
  bookId,
  chapter,
  seed,
  onClose,
  onSeal,
}: {
  open: boolean;
  bookId: string;
  chapter: number;
  seed?: string;
  onClose: () => void;
  onSeal: (question: string, guess: string, confidence: number) => Promise<void>;
}) {
  const reduce = useReducedMotion();
  const [question, setQuestion] = useState("");
  const [guess, setGuess] = useState("");
  const [sure, setSure] = useState(60);
  const [failed, setFailed] = useState(false);
  const [phase, setPhase] = useState<"write" | "in" | "fold" | "wax" | "away">("write");

  useEffect(() => {
    if (!open) return;
    setPhase("write");
    setGuess("");
    setSure(60);
    setQuestion(seed ?? "");
    if (!seed)
      companionApi
        .suggestEnvelope(bookId, chapter)
        .then((r) => setQuestion((q) => q || r.question))
        .catch(() => {});
  }, [open, seed, bookId, chapter]);

  useEffect(() => {
    if (!open || phase !== "write") return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [open, phase, onClose]);

  async function seal() {
    if (!question.trim() || !guess.trim()) return;
    setFailed(false);
    // saved at once, while the letter folds; a failure brings the page back
    const saved = onSeal(question.trim(), guess.trim(), sure).then(() => true, () => false);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));
    setPhase("in");
    await wait(650);
    setPhase("fold");
    await wait(700);
    setPhase("wax");
    crack();
    navigator.vibrate?.(30);
    await wait(1100);
    if (!(await saved)) {
      setFailed(true);
      setPhase("write");
      return;
    }
    setPhase("away");
    await wait(900);
    onClose();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div role="dialog" aria-modal="true" aria-label="Make a prediction" className="fixed inset-0 z-50 grid place-items-center bg-[rgba(8,2,3,0.7)] backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={phase === "write" ? onClose : undefined}>
          <motion.div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center gap-6"
            animate={phase === "away" ? { x: "46vw", y: "-10vh", scale: 0.12, rotate: 12, opacity: 0.4 } : { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }}
            transition={{ duration: 0.9, ease: [0.55, 0, 0.3, 1] }}
          >
            {failed && <p role="alert" className="text-sm text-maroon-3">Couldn't prepare this. Try again in a moment.</p>}
            <div className="kicker">{phase === "write" ? "make a prediction · the book opens it when it knows" : phase === "wax" || phase === "away" ? "sealed" : "sealing"}</div>
            <div style={{ paddingTop: phase === "write" ? H * 0.7 : 0, transition: "padding 0.6s" }}>
              <EnvelopeArt
                flapOpen={phase === "write" || phase === "in"}
                cardUp={phase === "write"}
                sealed={phase === "wax" || phase === "away"}
                cracked={false}
                card={
                  <div className="flex h-full flex-col">
                    <textarea
                      rows={3}
                      aria-label="The question"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="What will happen…?"
                      disabled={phase !== "write"}
                      className="w-full shrink-0 resize-none border-b border-[#2b1d1c]/15 bg-transparent pb-1 font-serif text-[15px] leading-snug text-[#2b1d1c] placeholder:text-[#2b1d1c]/40 focus:outline-none"
                    />
                    <textarea
                      autoFocus
                      value={guess}
                      onChange={(e) => setGuess(e.target.value)}
                      placeholder="My guess…"
                      disabled={phase !== "write"}
                      className="mt-2 min-h-0 w-full flex-1 resize-none bg-transparent font-serif text-[16px] text-[#5a1520] italic placeholder:text-[#5a1520]/40 focus:outline-none"
                    />
                    <div className="flex items-center gap-2 text-[11px] text-[#2b1d1c]/60">
                      <span>how sure</span>
                      <input type="range" min={5} max={100} value={sure} onChange={(e) => setSure(Number(e.target.value))} disabled={phase !== "write"} className="flex-1" />
                      <span className="w-8 text-right tabular-nums">{sure}%</span>
                    </div>
                  </div>
                }
              />
            </div>
            {phase === "write" && (
              <div className="flex gap-2">
                <Button tone="quiet" onClick={onClose}>
                  not now
                </Button>
                <Button tone="wax" onClick={() => void seal()} disabled={!question.trim() || !guess.trim()}>
                  Make a prediction
                </Button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * The book opened one of your envelopes: the seal cracks in two, the flap lifts, the card rises
 * with your guess beside what happened.
 */
export function EnvelopeReveal({ envelope, onClose }: { envelope: Envelope | null; onClose: () => void }) {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<"sealed" | "crack" | "open" | "read">("sealed");
  useEffect(() => {
    if (!envelope) return;
    setPhase("sealed");
    const t = [
      setTimeout(() => {
        setPhase("crack");
        crack();
        moment("reveal");
      }, reduce ? 0 : 900),
      setTimeout(() => setPhase("open"), reduce ? 0 : 1700),
      setTimeout(() => setPhase("read"), reduce ? 0 : 2400),
    ];
    return () => t.forEach(clearTimeout);
  }, [envelope, reduce]);

  useEffect(() => {
    if (!envelope) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [envelope, onClose]);

  return (
    <AnimatePresence>
      {envelope && (
        <motion.div role="dialog" aria-modal="true" aria-label="Your guess, opened" className="fixed inset-0 z-50 grid place-items-center bg-[rgba(8,2,3,0.75)] backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={phase === "read" ? onClose : undefined}>
          <motion.div initial={{ scale: 0.6, y: 60, rotate: -6 }} animate={{ scale: 1, y: 0, rotate: 0 }} transition={softSpring} className="flex flex-col items-center gap-6" onClick={(e) => e.stopPropagation()}>
            <div className="kicker text-maroon-3">the book just answered your sealed guess</div>
            <div style={{ paddingTop: phase === "read" ? H * 0.7 : 0, transition: "padding 0.7s cubic-bezier(.22,1,.36,1)" }}>
              <EnvelopeArt
                flapOpen={phase === "open" || phase === "read"}
                cardUp={phase === "read"}
                sealed
                cracked={phase !== "sealed"}
                card={
                  <div className="flex h-full flex-col gap-2 overflow-hidden">
                    <div className="font-serif text-[16px] leading-snug">{envelope.question}</div>
                    <div className="text-[11px] tracking-[0.12em] text-[#2b1d1c]/50 uppercase">you guessed · {pct(envelope.confidence)}% sure</div>
                    <div className="font-serif text-[15px] text-[#5a1520] italic">“{envelope.guess}”</div>
                    {envelope.outcome && (
                      <>
                        <div className="mt-1 text-[11px] tracking-[0.12em] text-[#2b1d1c]/50 uppercase">what happened</div>
                        <div className="font-serif text-[15px] leading-snug">{envelope.outcome}</div>
                      </>
                    )}
                  </div>
                }
              />
            </div>
            {phase === "read" && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3">
                {envelope.correct != null && (
                  <span className={envelope.correct ? "font-serif text-lg text-ivory italic" : "font-serif text-lg text-ivory-2 italic"}>
                    {envelope.correct ? "You saw it coming." : "The book surprised you."}
                  </span>
                )}
                <Button tone="ghost" onClick={onClose}>
                  keep reading
                </Button>
              </motion.div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
