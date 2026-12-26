"use client";

/**
 * A2 Guess the next step: the lead-up is shown, the next worked step is blurred; the reader predicts,
 * then Prism scores how close the prediction was (closeness, not a grade). Pretesting + generation.
 */

import { motion } from "motion/react";
import { Eye, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { studyApi, type NextStep, type StepCheck } from "@/lib/api-study";
import { Button, cx, ease } from "@/components/ui";
import { Failure, Panel, TextBox, Thinking, useAsync, type StudyProps } from "./kit";

export function GuessNextStep({ bookId, position, onJump, onDone }: StudyProps & { onDone?: (check: StepCheck | null) => void }) {
  const step = useAsync<NextStep>();
  const check = useAsync<StepCheck>();
  const [guess, setGuess] = useState("");
  const [peeked, setPeeked] = useState(false);
  const load = step.run;

  useEffect(() => {
    void load(() => studyApi.nextStep(bookId, position));
  }, [bookId, position, load]);

  const s = step.data;
  const c = check.data;
  const revealed = Boolean(c) || peeked;

  return (
    <Panel kicker="Guess the next step" title="What comes next?">
      {step.busy && <Thinking label="Finding the next step" />}
      <Failure error={step.error} onRetry={step.retry} />
      {s && !s.available && <p className="py-4 font-serif text-text-3 italic">{s.reason}</p>}
      {s && s.available && (
        <>
          <div className="space-y-1.5 font-serif text-[16px] leading-relaxed text-text-2">
            {s.lead.map((l) => (
              <p key={l.position}>{l.text}</p>
            ))}
          </div>
          <div className="relative mt-3 overflow-hidden rounded-xl border border-line-2 bg-black/20 px-4 py-3">
            <motion.p
              className="font-serif text-[17px] text-text"
              animate={{ filter: revealed ? "blur(0px)" : "blur(7px)", opacity: revealed ? 1 : 0.55 }}
              transition={{ ease, duration: 0.7 }}
              aria-hidden={!revealed}
            >
              {revealed && c ? c.actual : "█".repeat(Math.min(60, s.blank_words * 4))}
            </motion.p>
            {!revealed && (
              <span className="label absolute top-1/2 right-4 -translate-y-1/2 text-text-3">
                {s.blank_words} words hidden
              </span>
            )}
          </div>
          {!c && (
            <div className="mt-4">
              <TextBox
                label="Your prediction of the next step"
                value={guess}
                onChange={setGuess}
                rows={2}
                placeholder="Predict the next step in your own words…"
                onSubmit={() => guess.trim() && void check.run(() => studyApi.checkStep(bookId, s.blank_position, guess))}
              />
              <div className="mt-2 flex items-center gap-2">
                <Button
                  variant="primary"
                  disabled={!guess.trim() || check.busy}
                  onClick={async () => onDone?.(await check.run(() => studyApi.checkStep(bookId, s.blank_position, guess)))}
                >
                  <Sparkles size={14} /> Reveal and compare
                </Button>
                <Button
                  variant="quiet"
                  onClick={() => {
                    setPeeked(true);
                    void check.run(() => studyApi.checkStep(bookId, s.blank_position, "(no guess)"));
                  }}
                >
                  <Eye size={14} /> Just show me
                </Button>
              </div>
            </div>
          )}
          {check.busy && <Thinking label="Prism is comparing your step" />}
          <Failure error={check.error} onRetry={check.retry} />
          {c && !peeked && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ease }} className="mt-4">
              <Closeness value={c.closeness} label={c.label} />
              <p className="mt-2 text-sm text-text-3">{c.note}</p>
              {c.recent.of > 1 && (
                <p className="mt-1 font-mono text-[11px] text-text-3">
                  Close calls lately: {c.recent.close} of {c.recent.of}
                </p>
              )}
              {onJump && (
                <button onClick={() => onJump(c.position)} className="mt-2 text-xs text-text-2 underline-offset-4 hover:underline">
                  Read on from here
                </button>
              )}
            </motion.div>
          )}
        </>
      )}
    </Panel>
  );
}

/** Closeness meter: 5 hairline segments, lit up to the score. */
function Closeness({ value, label }: { value: number; label: string }) {
  const lit = Math.round(value * 4);
  return (
    <div>
      <div className="flex items-center gap-1.5" aria-label={`Closeness: ${label}`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <motion.span
            key={i}
            className={cx("h-1.5 flex-1 rounded-full", i <= lit ? "bg-[#e4572e]" : "bg-line-2")}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: i * 0.08, ease }}
            style={{ originX: 0 }}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[10px] tracking-wider text-text-3 uppercase">
        <span>different route</span>
        <span className="text-[#e4572e]">{label}</span>
        <span>same step</span>
      </div>
    </div>
  );
}
