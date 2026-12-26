"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Plus, X } from "lucide-react";
import { useState } from "react";
import { pct, type Envelope } from "@/lib/api";
import { Button, ComingSoon, Dots, ErrorNote, Sheet, cx, ease } from "@/components/ui";

/** A wax seal. `cracked` splits it in two. */
export function WaxSeal({ size = 44, cracked = false }: { size?: number; cracked?: boolean }) {
  const reduce = useReducedMotion();
  const half = (side: -1 | 1) => (
    <motion.div
      className="absolute inset-0"
      style={{
        clipPath:
          side < 0
            ? "polygon(0 0, 55% 0, 45% 50%, 58% 100%, 0 100%)"
            : "polygon(55% 0, 100% 0, 100% 100%, 58% 100%, 45% 50%)",
      }}
      initial={false}
      animate={
        cracked && !reduce ? { x: side * size * 0.22, rotate: side * 16, opacity: 0.25 } : { x: 0, rotate: 0, opacity: 1 }
      }
      transition={{ duration: 0.9, ease, delay: 0.5 }}
    >
      <div
        className="h-full w-full rounded-full"
        style={{
          background: "radial-gradient(circle at 35% 30%, #d46a5b, #8e2f25 60%, #5c1a14)",
          boxShadow:
            "inset 0 -3px 6px rgba(0,0,0,.35), inset 0 2px 3px rgba(255,255,255,.15), 0 4px 14px rgba(181,71,58,.35)",
        }}
      >
        <div
          className="grid h-full w-full place-items-center font-serif text-white/70 italic"
          style={{ fontSize: size * 0.42 }}
        >
          ?
        </div>
      </div>
    </motion.div>
  );
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} aria-hidden>
      {half(-1)}
      {half(1)}
    </div>
  );
}

export function EnvelopeSheet({
  open,
  onClose,
  envelopes,
  status,
  error,
  draftQuestion,
  composing,
  setComposing,
  onSeal,
}: {
  open: boolean;
  onClose: () => void;
  envelopes: Envelope[];
  status: "idle" | "loading" | "soon" | "error";
  error: string;
  draftQuestion: string;
  composing: boolean;
  setComposing: (v: boolean) => void;
  onSeal: (question: string, guess: string, confidence: number) => Promise<void>;
}) {
  const sealed = envelopes.filter((e) => e.status === "sealed");
  const opened = envelopes.filter((e) => e.status === "opened");
  return (
    <Sheet open={open} onClose={onClose} title="Sealed envelopes" kicker="Your predictions">
      {status === "soon" ? (
        <ComingSoon what="Sealed envelopes" />
      ) : (
        <>
          <AnimatePresence mode="wait" initial={false}>
            {composing ? (
              <NewEnvelope
                key={`new-${draftQuestion}`}
                draftQuestion={draftQuestion}
                onCancel={() => setComposing(false)}
                onSeal={onSeal}
              />
            ) : (
              <motion.div key="btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Button onClick={() => setComposing(true)} className="mb-6 w-full">
                  <Plus size={14} /> Make a prediction
                </Button>
              </motion.div>
            )}
          </AnimatePresence>

          {status === "loading" && !envelopes.length && <Dots label="Fetching your envelopes…" />}
          {status === "error" && <ErrorNote>{error}</ErrorNote>}

          {!!sealed.length && <div className="label mt-2 mb-3">Sealed · {sealed.length}</div>}
          <ul className="space-y-3">
            {sealed.map((e) => (
              <li key={e.id} className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
                <WaxSeal size={38} />
                <div className="min-w-0">
                  <p className="font-serif text-[16px] text-text">{e.question}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-text-3">sealed · {pct(e.confidence)}% sure</p>
                </div>
              </li>
            ))}
          </ul>

          {!!opened.length && <div className="label mt-8 mb-3">Opened · {opened.length}</div>}
          <ul className="space-y-3">
            {opened.map((e) => (
              <li key={e.id} className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-serif text-[16px] text-text">{e.question}</p>
                  <span
                    className={cx(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full",
                      e.correct ? "bg-glow/20 text-glow" : "bg-white/5 text-text-3",
                    )}
                  >
                    {e.correct ? <Check size={13} /> : <X size={13} />}
                  </span>
                </div>
                <p className="mt-2 text-sm text-text-2">
                  You guessed <span className="text-text">“{e.guess}”</span> at {pct(e.confidence)}%.
                </p>
                {e.outcome && <p className="mt-1 text-sm text-text-3">{e.outcome}</p>}
              </li>
            ))}
          </ul>

          {status === "idle" && !envelopes.length && !composing && (
            <p className="py-6 text-center font-serif text-text-3 italic">
              No predictions yet. Guess what happens; the book will tell you if you called it.
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}

function NewEnvelope({
  draftQuestion,
  onCancel,
  onSeal,
}: {
  draftQuestion: string;
  onCancel: () => void;
  onSeal: (question: string, guess: string, confidence: number) => Promise<void>;
}) {
  const [question, setQuestion] = useState(draftQuestion);
  const [guess, setGuess] = useState("");
  const [confidence, setConfidence] = useState(60);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <motion.form
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ ease }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr("");
        try {
          await onSeal(question.trim(), guess.trim(), confidence);
        } catch (x) {
          setErr(x instanceof Error ? x.message : "Couldn't seal it.");
        } finally {
          setBusy(false);
        }
      }}
      className="mb-8 space-y-4 rounded-2xl border border-glow/25 bg-glow/[0.04] p-5"
    >
      <label className="block">
        <span className="label">The question</span>
        <textarea
          value={question}
          rows={3}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What do you think happens next?"
          className="mt-2 w-full resize-none border-b border-line-2 bg-transparent pb-2 font-serif text-lg text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="label">Your guess</span>
        <textarea
          autoFocus
          value={guess}
          onChange={(e) => setGuess(e.target.value)}
          rows={2}
          placeholder="I think…"
          className="mt-2 w-full resize-none border-b border-line-2 bg-transparent pb-2 text-sm text-text placeholder:text-text-3 focus:border-glow/60 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="label flex justify-between">
          <span>How sure?</span>
          <span className="text-glow">{confidence}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={confidence}
          onChange={(e) => setConfidence(Number(e.target.value))}
          className="mt-2 w-full"
          aria-label="Confidence"
        />
      </label>
      {err && <ErrorNote>{err}</ErrorNote>}
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!question.trim() || !guess.trim() || busy}>
          {busy ? "Sealing…" : "Seal it"}
        </Button>
      </div>
    </motion.form>
  );
}

/** Full-screen moment when the book resolves a sealed prediction. */
export function EnvelopeReveal({ envelope, onClose }: { envelope: Envelope | null; onClose: () => void }) {
  return (
    <AnimatePresence>
      {envelope && (
        <motion.div
          className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-6 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          onKeyDown={(e) => e.key === "Escape" && onClose()}
          role="dialog"
          aria-modal="true"
          aria-label="An envelope opened"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ y: 20, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            transition={{ duration: 0.6, ease }}
            className="w-full max-w-md rounded-2xl border border-line-2 bg-ink-2 p-8 text-center"
          >
            <div className="mx-auto mb-6 w-fit">
              <WaxSeal size={72} cracked />
            </div>
            <div className="label mb-3">
              {envelope.correct
                ? "You called it"
                : typeof envelope.closeness === "number" && envelope.closeness >= 0.5
                  ? "Close"
                  : "The book had other plans"}
            </div>
            <p className="font-serif text-2xl text-text italic">{envelope.question}</p>
            <p className="mt-4 text-sm text-text-2">
              Your guess, {pct(envelope.confidence)}% sure: <span className="text-text">“{envelope.guess}”</span>
            </p>
            {envelope.outcome && <p className="mt-3 text-sm text-text-3">{envelope.outcome}</p>}
            <Button variant="ghost" onClick={onClose} className="mt-7">
              Back to the book
            </Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
