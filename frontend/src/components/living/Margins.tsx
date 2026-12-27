"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Feather, Lock, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Ponder, Present, Wisp } from "@/lib/api-living";
import { ease, cx } from "@/components/ui";
import { MicButton } from "@/components/reader/MicButton";
import { initial } from "./PresenceCard";

/**
 * Presence rail (PRD 6.4): who is in this scene, as lit initials in the left margin. The one
 * speaking (while the cast reads) glows. Tap = talk to them.
 */
export function PresenceRail({
  present,
  speaking,
  onTalk,
  firstTime,
}: {
  present: Present[];
  speaking: string | null;
  onTalk: (name: string) => void;
  firstTime: boolean;
}) {
  const reduce = useReducedMotion();
  if (!present.length) return null;
  return (
    <aside
      aria-label="In this scene"
      className="fixed top-1/2 left-6 z-20 hidden -translate-y-1/2 flex-col items-center gap-6 lg:flex"
    >
      <span className="label mb-1 [writing-mode:vertical-rl] rotate-180 text-text-3/70">in the room</span>
      <AnimatePresence initial={false}>
        {present.slice(0, 6).map((p, i) => {
          const live = speaking === p.name;
          return (
            <motion.button
              key={p.id}
              layout
              initial={{ opacity: 0, x: -10, filter: "blur(6px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, x: -8, filter: "blur(6px)" }}
              transition={{ duration: 0.6, ease, delay: i * 0.08 }}
              onClick={() => onTalk(p.name)}
              className="group relative grid h-10 w-10 place-items-center rounded-full font-serif text-[15px] text-glow-2"
              style={{
                background: "radial-gradient(circle at 35% 30%, rgba(255,179,158,0.28), rgba(20,20,26,0.9) 70%)",
                boxShadow: live ? "0 0 0 1px var(--glow), 0 0 28px -2px var(--glow)" : "0 0 0 1px rgba(255,255,255,0.08)",
              }}
              aria-label={`Talk to ${p.name}`}
            >
              {live && !reduce && (
                <motion.span
                  className="absolute inset-0 rounded-full"
                  style={{ boxShadow: "0 0 0 1px var(--glow)" }}
                  animate={{ scale: [1, 1.35], opacity: [0.7, 0] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeOut" }}
                />
              )}
              {initial(p.name)}
              <span className="pointer-events-none absolute top-[2.65rem] w-16 truncate text-center font-sans text-[9px] tracking-wide text-text-3">
                {railName(p.name)}
              </span>
              <span className="pointer-events-none absolute left-12 whitespace-nowrap rounded-full border border-line bg-ink-2/90 px-2.5 py-1 font-sans text-xs text-text opacity-0 backdrop-blur transition group-hover:opacity-100 group-focus-visible:opacity-100">
                {p.name} <span className="text-text-3">· talk</span>
              </span>
            </motion.button>
          );
        })}
      </AnimatePresence>
      {firstTime && (
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2.4, duration: 1 }}
          className="mt-2 w-24 text-center font-serif text-[11px] leading-snug text-text-3 italic"
        >
          tap someone to talk to them
        </motion.span>
      )}
    </aside>
  );
}

/** "Mr Bingley" → "Mr B.", "Elizabeth Bennet" → "Elizabeth" */
function railName(name: string) {
  const m = name.match(/^(Mr|Mrs|Ms|Miss|Dr|Sir|Lady|Lord|Captain|Colonel)\.?\s+(.+)$/i);
  if (m) return `${m[1]} ${m[2].split(" ").pop()}`;
  return name.split(" ")[0];
}

/**
 * A wisp (PRD 6.4): one ember drifting into the margin when the book has noticed something.
 * Hover shows why now; tap opens it; ignoring it lets it fade by the page's end.
 */
export function WispEmber({
  wisp,
  top,
  onOpen,
  onDismiss,
}: {
  wisp: Wisp | null;
  top: number | null;
  onOpen: (w: Wisp) => void;
  onDismiss: (w: Wisp) => void;
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      setOpen(false);
      setShown(false);
    });
    if (!wisp) return;
    // it arrives a moment after the page settles, never with the page turn
    const t = setTimeout(() => setShown(true), 2600);
    return () => clearTimeout(t);
  }, [wisp]);
  if (!wisp || top == null) return null;
  return (
    <div className="absolute right-[-4.25rem] z-10 hidden md:block" style={{ top }}>
      <AnimatePresence>
        {shown && (
          <motion.div
            initial={{ opacity: 0, x: 18, y: 10, scale: 0.6 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6, filter: "blur(6px)" }}
            transition={{ duration: 1.4, ease }}
            className="relative"
          >
            <motion.button
              onClick={() => {
                if (!open) onOpen(wisp);
                setOpen((o) => !o);
              }}
              animate={reduce ? undefined : { y: [0, -5, 0], opacity: [0.75, 1, 0.75] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
              className="group relative grid h-7 w-7 place-items-center"
              aria-label={`The book noticed something: ${wisp.text}`}
            >
              <span className="absolute h-7 w-7 rounded-full bg-glow/25 blur-md" />
              <span className="relative h-2 w-2 rounded-full bg-glow shadow-[0_0_12px_3px_var(--glow)]" />
              {!open && (
                <span className="pointer-events-none absolute right-9 w-max max-w-[13rem] rounded-full border border-line bg-ink-2/90 px-2.5 py-1 text-left text-[11px] text-text-2 opacity-0 backdrop-blur transition group-hover:opacity-100">
                  {whyNow(wisp)}
                </span>
              )}
            </motion.button>
            <AnimatePresence>
              {open && (
                <motion.div
                  initial={{ opacity: 0, x: 8, filter: "blur(4px)" }}
                  animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, x: 8 }}
                  transition={{ duration: 0.35, ease }}
                  className="absolute top-[-0.5rem] right-9 w-64 rounded-2xl border border-line-2 bg-[#0e0e12]/95 p-4 backdrop-blur-xl"
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="label text-glow/80">{whyNow(wisp)}</span>
                    <button
                      onClick={() => {
                        setOpen(false);
                        setShown(false);
                        onDismiss(wisp);
                      }}
                      aria-label="Let it go"
                      className="text-text-3 hover:text-text"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <p className="font-serif text-[15px] leading-snug text-text">{wisp.text}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function whyNow(w: Wisp) {
  switch (w.kind) {
    case "return":
      return "someone's back";
    case "pin_near":
      return "near your question";
    case "word":
      return "a word that changed";
    case "clue":
      return "worth a second look";
    case "echo":
      return "you've seen this before";
    case "mood_shift":
      return "the air just changed";
    default:
      return "the book noticed";
  }
}

/**
 * A pondering stop (PRD 6.4): when the reader reaches the chosen passage and lingers, one open
 * question appears beside it. Answer by voice or text, seal it as a guess, or keep reading.
 */
export function PonderCard({
  ponder,
  top,
  language,
  onAnswer,
  onSeal,
  onSkip,
}: {
  ponder: Ponder | null;
  top: number | null;
  language: string;
  onAnswer: (text: string) => void;
  onSeal: (text: string) => void;
  onSkip: () => void;
}) {
  const [text, setText] = useState("");
  const [done, setDone] = useState<null | "kept" | "sealed">(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    queueMicrotask(() => {
      setText("");
      setDone(null);
    });
  }, [ponder]);
  if (!ponder || top == null) return null;
  return (
    <motion.div
      initial={{ opacity: 0, x: 24, filter: "blur(8px)" }}
      animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, x: 16, filter: "blur(6px)" }}
      transition={{ duration: 1.1, ease }}
      className={cx(
        "z-20 w-[min(22rem,calc(100vw-2rem))]",
        // wide screens: in the right margin beside the passage; narrow: floating at the bottom
        "fixed inset-x-4 bottom-24 mx-auto xl:absolute xl:inset-x-auto xl:right-[-25rem] xl:bottom-auto",
      )}
      style={{ top: typeof window !== "undefined" && window.innerWidth >= 1280 ? top : undefined }}
    >
      <div className="relative overflow-hidden rounded-2xl border border-line-2 bg-[#0e0e12]/95 p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.95)] backdrop-blur-xl">
        <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 h-44 w-44 rounded-full bg-glow/15 blur-3xl" />
        <div className="relative">
          <div className="mb-2 flex items-center justify-between">
            <span className="label inline-flex items-center gap-1.5 text-glow/80">
              <Feather size={11} /> a moment to wonder
            </span>
            <button onClick={onSkip} className="text-xs text-text-3 hover:text-text">
              keep reading
            </button>
          </div>
          <p className="font-serif text-[19px] leading-snug text-text italic">{ponder.question}</p>
          {done ? (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 text-sm text-glow-2">
              {done === "sealed" ? "Sealed. The book will open it when it knows." : "Kept in your margin. It will come back to you."}
            </motion.p>
          ) : (
            <>
              <textarea
                ref={box}
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={2}
                placeholder="Your thought, in a line…"
                aria-label="Your thought"
                className="mt-4 w-full resize-none rounded-xl border border-line-2 bg-transparent px-3 py-2 font-serif text-[15px] text-text placeholder:text-text-3 focus:border-glow/50 focus:outline-none"
              />
              <div className="mt-2 flex items-center gap-2">
                <MicButton language={language} onText={(t) => setText((v) => (v ? `${v} ${t}` : t))} onError={() => {}} />
                <span className="flex-1" />
                <button
                  disabled={!text.trim()}
                  onClick={() => {
                    onSeal(text.trim());
                    setDone("sealed");
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-line-2 px-3 py-1.5 text-xs text-text-2 transition hover:border-glow/50 hover:text-text disabled:opacity-30"
                  title="Seal it as a guess the book will open later"
                >
                  <Lock size={11} /> seal as a guess
                </button>
                <button
                  disabled={!text.trim()}
                  onClick={() => {
                    onAnswer(text.trim());
                    setDone("kept");
                  }}
                  className="rounded-full bg-glow px-3.5 py-1.5 text-xs text-ink disabled:opacity-30"
                >
                  keep it
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

